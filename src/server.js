require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const authRoutes  = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const memberRoutes = require('./routes/member');

const app = express();
const PORT = process.env.PORT || 3000;

// Security headers FIRST
app.use((req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    `
      default-src 'self';
      script-src 'self' 'unsafe-inline' 'unsafe-eval';
      style-src 'self' 'unsafe-inline';
      img-src 'self' data: blob:;
      connect-src 'self' ws://localhost:3000;
      font-src 'self' data:;
    `.replace(/\n/g, '')
  );
  next();
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Static files
app.use(express.static(path.join(__dirname, '../public')));

// Clean routes (no /pages in URL)
app.get('/', (req, res) => {
  res.redirect('/login');
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/pages/login.html'));
});

app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/pages/register.html'));
});

app.get('/admin-dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/pages/admin-dashboard.html'));
});

app.get('/member-dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/pages/member-dashboard.html'));
});

// API routes
app.use('/api/admin', adminRoutes);
app.use('/api/member', memberRoutes);

// Auth routes (if they handle POST/login logic etc.)
app.use('/', authRoutes);

app.listen(PORT, () => {
  console.log(`\n🎵 Bawz Ledger running on http://localhost:${PORT}\n`);
});