const buckets = new Map();

function createRateLimiter({ windowMs, max, message = 'Too many requests, please try again later.', keyGenerator }) {
  return (req, res, next) => {
    const key = keyGenerator ? keyGenerator(req) : `${req.ip}:${req.path}`;
    const now = Date.now();
    const entry = buckets.get(key);

    if (!entry || now > entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (entry.count >= max) {
      return res.status(429).json({ error: message, code: 'RATE_LIMITED' });
    }

    entry.count += 1;
    next();
  };
}

function clearRateLimits() {
  buckets.clear();
}

module.exports = { createRateLimiter, clearRateLimits };
