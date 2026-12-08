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

  const rawToken = cookieToken || bearerToken;
  if (!rawToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(rawToken, SECRET);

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
      req.authViaCookie = Boolean(cookieToken && !bearerToken);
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
    const csrfHeader = req.headers['x-csrf-token'];
    if (!csrfHeader || csrfHeader !== req.session.csrf_token) {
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
