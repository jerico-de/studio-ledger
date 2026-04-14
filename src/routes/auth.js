const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../supabase');

router.get('/login', (req, res) => {
  const token = req.cookies?.token;

  if (token) {
    try {
      const user = jwt.verify(token, process.env.SESSION_SECRET);

      if (user.role === 'admin') {
        return res.redirect('/admin-dashboard');
      } else {
        return res.redirect('/member-dashboard');
      }
    } catch (err) {
      // invalid token → ignore
    }
  }

  res.sendFile('login.html', { root: './public/pages' });
});

router.get('/register', (req, res) => {
  res.sendFile('register.html', { root: './public/pages' });
});

router.get('/pending', (req, res) => {
  res.sendFile('pending.html', { root: './public/pages' });
});

// POST /api/auth/register
router.post('/api/auth/register', async (req, res) => {
  try {
    const { full_name, username, password } = req.body;
    if (!full_name || !username || !password)
      return res.json({ error: 'All fields required' });

    if (!/^[a-z0-9_]{3,30}$/.test(username))
      return res.json({ error: 'Username must be 3–30 characters: lowercase letters, numbers, underscores only' });

    const { data: existing } = await supabase
      .from('users').select('id').eq('username', username).single();
    if (existing) return res.json({ error: 'Username already taken' });

    const password_hash = await bcrypt.hash(password, 10);
    const { data, error } = await supabase.from('users').insert({
      full_name, username, password_hash, role: 'member', status: 'pending'
    }).select().single();

    if (error) return res.json({ error: error.message });
    res.json({ success: true, message: 'Registration submitted. Await admin approval.' });
  } catch {
    res.json({ error: 'Server error' });
  }
});

router.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username)
      .single();

    if (error || !user) {
      return res.json({ error: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.json({ error: 'Invalid credentials' });
    }

    //status checks
    if (user.status === 'pending') {
      return res.json({ redirect: '/pending' });
    }

    if (user.status === 'rejected') {
      return res.json({ error: 'Account rejected by admin' });
    }

    const role = user.role?.trim().toLowerCase();

    // define admin roles
    const adminRoles = ['admin', 'finance_admin', 'super_admin'];

    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
        role,
        status: user.status,
        full_name: user.full_name
      },
      process.env.SESSION_SECRET,
      { expiresIn: '7d' }
    );

    res.cookie('token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 3600 * 1000
    });

    // role-based redirect
    if (adminRoles.includes(role)) {
      return res.json({ success: true, redirect: '/admin-dashboard' });
    }

    return res.json({ success: true, redirect: '/member-dashboard' });

  } catch (err) {
    console.error('LOGIN ERROR:', err);
    res.json({ error: 'Server error' });
  }
});

router.post('/api/auth/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true });
});

router.get('/api/auth/me', (req, res) => {
  const token = req.cookies?.token;
  if (!token) return res.json({ user: null });
  try {
    const user = jwt.verify(token, process.env.SESSION_SECRET);
    res.json({ user });
  } catch {
    res.json({ user: null });
  }
});

// POST /api/auth/change-password
router.post('/api/auth/change-password', async (req, res) => {
  try {
    const token = req.cookies?.token;
    if (!token) return res.json({ error: 'Not authenticated' });

    let decoded;
    try { decoded = jwt.verify(token, process.env.SESSION_SECRET); }
    catch { return res.json({ error: 'Session expired, please log in again' }); }

    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
      return res.json({ error: 'All fields required' });
    if (new_password.length < 6)
      return res.json({ error: 'New password must be at least 6 characters' });

    const { data: user, error } = await supabase
      .from('users').select('password_hash').eq('id', decoded.id).single();
    if (error || !user) return res.json({ error: 'User not found' });

    const valid = await bcrypt.compare(current_password, user.password_hash);
    if (!valid) return res.json({ error: 'Current password is incorrect' });

    const password_hash = await bcrypt.hash(new_password, 10);
    const { error: updateErr } = await supabase
      .from('users').update({ password_hash }).eq('id', decoded.id);
    if (updateErr) return res.json({ error: updateErr.message });

    res.json({ success: true });
  } catch {
    res.json({ error: 'Server error' });
  }
});

// POST /api/auth/change-username
router.post('/api/auth/change-username', async (req, res) => {
  try {
    const token = req.cookies?.token;
    if (!token) return res.json({ error: 'Not authenticated' });

    let decoded;
    try { decoded = jwt.verify(token, process.env.SESSION_SECRET); }
    catch { return res.json({ error: 'Session expired, please log in again' }); }

    const { new_username } = req.body;
    if (!new_username) return res.json({ error: 'Username required' });
    if (!/^[a-z0-9_]{3,30}$/.test(new_username))
      return res.json({ error: 'Username must be 3–30 characters: lowercase letters, numbers, underscores only' });

    const { data: existing } = await supabase
      .from('users').select('id').eq('username', new_username).single();
    if (existing && existing.id !== decoded.id)
      return res.json({ error: 'Username already taken' });

    const { error } = await supabase
      .from('users').update({ username: new_username }).eq('id', decoded.id);
    if (error) return res.json({ error: error.message });

    const { data: updatedUser } = await supabase
      .from('users').select('*').eq('id', decoded.id).single();
    const newToken = jwt.sign(
      { id: updatedUser.id, username: updatedUser.username, role: updatedUser.role, status: updatedUser.status, full_name: updatedUser.full_name },
      process.env.SESSION_SECRET,
      { expiresIn: '7d' }
    );
    res.cookie('token', newToken, { httpOnly: true, maxAge: 7 * 24 * 3600 * 1000 });
    res.json({ success: true });
  } catch {
    res.json({ error: 'Server error' });
  }
});

module.exports = router;