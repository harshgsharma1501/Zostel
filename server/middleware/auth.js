const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { queryOne } = require('../db/helpers');

const SECRET = config.jwt.secret;
const SESSION_COOKIE = 'zostel_session';
const CSRF_COOKIE = 'zostel_csrf';

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  }
  return cookies;
}

function authenticate(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE];
  const header = req.headers.authorization;
  const bearerToken = header && header.startsWith('Bearer ') ? header.split(' ')[1] : null;

  const rawToken = bearerToken || cookieToken;
  if (!rawToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(rawToken, SECRET, { algorithms: ['HS256'] });

    if (decoded.sid) {
      const session = queryOne(
        `SELECT s.id, s.csrf_token, u.is_active, u.role
         FROM sessions s
         JOIN users u ON s.user_id = u.id
         WHERE s.id = ? AND s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > datetime('now')`,
        [decoded.sid, hashToken(rawToken)]
      );
      if (!session || !session.is_active) {
        return res.status(401).json({ error: 'Session expired or revoked' });
      }
      req.session = session;
      req.authViaCookie = Boolean(!bearerToken && cookieToken);
    } else {
      const activeUser = queryOne('SELECT is_active, role FROM users WHERE id = ?', [decoded.id]);
      if (!activeUser || !activeUser.is_active) {
        return res.status(401).json({ error: 'Account is inactive or not found' });
      }
      req.authViaCookie = Boolean(!bearerToken && cookieToken);
    }

    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function csrfProtect(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  if (req.authViaCookie && req.session) {
    const csrfHeader = String(req.headers['x-csrf-token'] || '');
    const expected = String(req.session.csrf_token || '');
    const a = Buffer.from(csrfHeader, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (!csrfHeader || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: 'Invalid CSRF token', code: 'CSRF_INVALID' });
    }
  }
  next();
}

function authorize(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (allowed.length && !allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

module.exports = {
  authenticate,
  authorize,
  csrfProtect,
  hashToken,
  parseCookies,
  SECRET,
  SESSION_COOKIE,
  CSRF_COOKIE,
};
