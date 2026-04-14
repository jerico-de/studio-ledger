const express = require('express');
const router = express.Router();
const supabase = require('../supabase');
const { requireApproved } = require('../middleware/auth');

router.use(requireApproved);

// GET my dashboard summary
router.get('/my/summary', async (req, res) => {
  try {
    const { data: attendees } = await supabase
      .from('session_attendees')
      .select('*, training_sessions(title, session_date, fee_type, computed_fee)')
      .eq('user_id', req.user.id)
      .order('training_sessions(session_date)', { ascending: false });

    const total_debt         = (attendees || []).filter(a => a.payment_status === 'unpaid').reduce((s, a) => s + parseFloat(a.fee_amount), 0);
    const total_paid_amount  = (attendees || []).filter(a => a.payment_status === 'paid').reduce((s, a) => s + parseFloat(a.fee_amount), 0);
    const paid_sessions      = (attendees || []).filter(a => a.payment_status === 'paid').length;
    const unpaid_sessions    = (attendees || []).filter(a => a.payment_status === 'unpaid').length;

    // Current approved activity status
    const { data: latestStatus } = await supabase
      .from('member_status')
      .select('status, effective_from')
      .eq('user_id', req.user.id)
      .eq('approval_status', 'approved')
      .order('effective_from', { ascending: false })
      .limit(1);

    // Any pending request
    const { data: pendingReq } = await supabase
      .from('status_change_requests')
      .select('id, requested_status, reason, created_at')
      .eq('user_id', req.user.id)
      .eq('approval_status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);

    res.json({
      data: {
        attendees: attendees || [],
        total_debt, total_paid_amount,
        paid_sessions, unpaid_sessions,
        total_sessions: (attendees || []).length,
        current_status: latestStatus?.[0]?.status || 'active',
        pending_request: pendingReq?.[0] || null
      }
    });
  } catch { res.json({ error: 'Server error' }); }
});

// POST request a status change (goes to admin approval queue)
router.post('/my/status-request', async (req, res) => {
  try {
    const { requested_status, reason } = req.body;
    if (!['active', 'inactive'].includes(requested_status))
      return res.json({ error: 'Invalid status' });

    // Check no duplicate pending request
    const { data: existing } = await supabase
      .from('status_change_requests')
      .select('id')
      .eq('user_id', req.user.id)
      .eq('approval_status', 'pending')
      .limit(1);

    if (existing?.length > 0)
      return res.json({ error: 'You already have a pending status request. Wait for admin review.' });

    // Check current status isn't already what they're requesting
    const { data: current } = await supabase
      .from('member_status')
      .select('status')
      .eq('user_id', req.user.id)
      .eq('approval_status', 'approved')
      .order('effective_from', { ascending: false })
      .limit(1);

    const currentStatus = current?.[0]?.status || 'active';
    if (currentStatus === requested_status)
      return res.json({ error: `You are already ${requested_status}.` });

    const { data, error } = await supabase.from('status_change_requests').insert({
      user_id: req.user.id,
      requested_status,
      reason: reason || null
    }).select().single();

    if (error) return res.json({ error: error.message });
    res.json({ data, message: 'Request submitted. Awaiting admin approval.' });
  } catch { res.json({ error: 'Server error' }); }
});

// GET my status change request history
router.get('/my/status-requests', async (req, res) => {
  try {
    const { data } = await supabase
      .from('status_change_requests')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false });
    res.json({ data: data || [] });
  } catch { res.json({ error: 'Server error' }); }
});

// GET my activity history (approved changes only)
router.get('/my/activity', async (req, res) => {
  try {
    const { data } = await supabase
      .from('member_status')
      .select('id, status, effective_from, end_date, notes, approval_status')
      .eq('user_id', req.user.id)
      .eq('approval_status', 'approved')
      .order('effective_from', { ascending: false });
    res.json({ data: data || [] });
  } catch { res.json({ error: 'Server error' }); }
});

module.exports = router;