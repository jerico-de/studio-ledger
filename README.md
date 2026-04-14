# 🎵 Studio Payment Tracker

A full-stack web app for dance team finance officers to track studio rental fees, member payments, and team expenses.

---

## Tech Stack

- **Backend**: Node.js + Express
- **Database**: Supabase (PostgreSQL)
- **Frontend**: Vanilla HTML/CSS/JS (dark purple theme)
- **Auth**: JWT via cookies

---

## Setup Guide

### 1. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a new project
2. Note your **Project URL** and **API Keys** (from Settings → API)

### 2. Run the Database Schema

1. In Supabase dashboard, go to **SQL Editor**
2. Open `supabase/schema.sql`
3. Paste the entire contents and click **Run**

This creates all tables and a default admin account:
- **Email**: `admin@studio.com`
- **Password**: `admin123`
> ⚠️ Change this password after first login!

### 3. Install & Configure

```bash
# Install dependencies
npm install

# Copy and fill in your environment variables
cp .env.example .env
```

Edit `.env`:
```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
SESSION_SECRET=any-long-random-string-here
PORT=3000
```

### 4. Run the App

```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

Open [http://localhost:3000](http://localhost:3000)

---

## Features

### Finance Admin
- **Overview** — Total sessions, collected, pending debts, active members
- **Sessions** — Create sessions with fixed or split-rate fees; auto-assigns to active members
- **Members** — View all members, their session history, total paid, total debt; set active/inactive
- **Wallet** — Track income and expenses (costumes, rent, etc.) with balance summary
- **Approvals** — Approve or reject new member registrations; notification dot for pending

### Members
- **Dashboard** — Total debt, total paid, session count, current status
- **My Sessions** — All, paid, and unpaid tabs with full history
- **Activity Status** — Toggle active/inactive with optional notes; full history log

---

## How Fee Calculation Works

| Fee Type | How it works |
|----------|-------------|
| **Fixed** | Every active member pays the same set amount |
| **Split** | Total rent is divided by number of active members, rounded up to nearest whole number |

When a session is created, only members who are **currently active** are added as attendees.
Members who are inactive at the time of session creation are not charged.

---

## File Structure

```
studio-tracker/
├── src/
│   ├── server.js           # Express app entry point
│   ├── supabase.js         # Supabase client
│   ├── middleware/
│   │   └── auth.js         # JWT auth middleware
│   └── routes/
│       ├── auth.js         # Login, register, logout
│       ├── admin.js        # Finance admin APIs
│       └── member.js       # Member APIs
├── public/
│   ├── css/style.css       # Global dark purple styles
│   ├── js/utils.js         # Shared JS utilities
│   └── pages/
│       ├── login.html
│       ├── register.html
│       ├── pending.html
│       ├── admin-dashboard.html
│       └── member-dashboard.html
├── supabase/
│   └── schema.sql          # Full database schema
├── .env.example
└── package.json
```
