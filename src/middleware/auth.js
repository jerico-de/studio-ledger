const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) return res.redirect('/login');
  try {
    const decoded = jwt.verify(token, process.env.SESSION_SECRET);
    req.user = decoded;
    next();
  } catch {
    res.clearCookie('token');
    return res.redirect('/login');
  }
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'finance_admin') {
      return res.status(403).json({ error: 'Finance admin access required' });
    }
    next();
  });
}

function requireApproved(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.status !== 'approved') {
      return res.redirect('/pending');
    }
    next();
  });
}

module.exports = { requireAuth, requireAdmin, requireApproved };
