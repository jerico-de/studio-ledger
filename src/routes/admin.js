const express = require('express');
const router = express.Router();
const supabase = require('../supabase');
const { requireAdmin } = require('../middleware/auth');

router.use(requireAdmin);

// ── HELPERS ──────────────────────────────────────────────────

async function getActivityStatus(userId, asOfDate) {
  const cutoff = asOfDate
    ? new Date(asOfDate + 'T23:59:59').toISOString()
    : new Date().toISOString();

  const { data: latest } = await supabase
    .from('member_status')
    .select('status, effective_from')
    .eq('user_id', userId)
    .eq('approval_status', 'approved')
    .lte('effective_from', cutoff)
    .order('effective_from', { ascending: false })
    .limit(1);

  return latest?.[0]?.status || 'active';
}

// ── USERS ────────────────────────────────────────────────────

router.get('/users', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, username, role, status, created_at')
      .order('created_at', { ascending: false });
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

router.patch('/users/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['approved', 'rejected', 'pending'].includes(status))
      return res.json({ error: 'Invalid status' });
    const { data, error } = await supabase
      .from('users').update({ status }).eq('id', req.params.id).select().single();
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

// Admin can directly set activity (bypasses request flow)
router.patch('/users/:id/activity', async (req, res) => {
  try {
    const { activity_status, notes } = req.body;
    if (!['active', 'inactive'].includes(activity_status))
      return res.json({ error: 'Invalid activity status' });

    // Close previous open status (set end_date)
    const { data: current } = await supabase
      .from('member_status')
      .select('id')
      .eq('user_id', req.params.id)
      .eq('approval_status', 'approved')
      .is('end_date', null)
      .order('effective_from', { ascending: false })
      .limit(1);

    if (current?.[0]) {
      await supabase.from('member_status').update({ end_date: new Date().toISOString() })
        .eq('id', current[0].id);
    }

    const { data, error } = await supabase.from('member_status').insert({
      user_id: req.params.id,
      status: activity_status,
      notes: notes || null,
      set_by: req.user.id,
      approval_status: 'approved'
    }).select().single();
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

// ── STATUS CHANGE REQUESTS ────────────────────────────────────

// GET all pending status requests
router.get('/status-requests', async (req, res) => {
  try {
    const { status } = req.query; // pending | approved | rejected | all
    let query = supabase
      .from('status_change_requests')
      .select('*, users!status_change_requests_user_id_fkey(full_name, username)')
      .order('created_at', { ascending: false });

    if (status && status !== 'all') query = query.eq('approval_status', status);

    const { data, error } = await query;
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

// PATCH approve/reject a status request
router.patch('/status-requests/:id', async (req, res) => {
  try {
    const { approval_status } = req.body;
    if (!['approved', 'rejected'].includes(approval_status))
      return res.json({ error: 'Invalid action' });

    const { data: req_data, error: fetchErr } = await supabase
      .from('status_change_requests').select('*').eq('id', req.params.id).single();
    if (fetchErr || !req_data) return res.json({ error: 'Request not found' });

    // Update the request record
    await supabase.from('status_change_requests').update({
      approval_status,
      reviewed_by: req.user.id,
      reviewed_at: new Date().toISOString()
    }).eq('id', req.params.id);

    // If approved → write the actual member_status row
    if (approval_status === 'approved') {
      // Close previous open status
      const { data: current } = await supabase
        .from('member_status')
        .select('id')
        .eq('user_id', req_data.user_id)
        .eq('approval_status', 'approved')
        .is('end_date', null)
        .order('effective_from', { ascending: false })
        .limit(1);

      if (current?.[0]) {
        await supabase.from('member_status').update({ end_date: new Date().toISOString() })
          .eq('id', current[0].id);
      }

      await supabase.from('member_status').insert({
        user_id: req_data.user_id,
        status: req_data.requested_status,
        notes: req_data.reason || null,
        set_by: req.user.id,
        approval_status: 'approved'
      });
    }

    res.json({ success: true });
  } catch { res.json({ error: 'Server error' }); }
});

// ── MEMBERS ──────────────────────────────────────────────────

router.get('/members/activity', async (req, res) => {
  try {
    const { data: users } = await supabase
      .from('users')
      .select('id, full_name, username, status, role')
      .eq('status', 'approved')
      .in('role', ['member', 'finance_admin'])
      .order('full_name');

    const memberStatuses = await Promise.all(users.map(async (u) => {
      const { data: latest } = await supabase
        .from('member_status')
        .select('status, effective_from')
        .eq('user_id', u.id)
        .eq('approval_status', 'approved')
        .order('effective_from', { ascending: false })
        .limit(1);
      return {
        ...u,
        activity_status: latest?.[0]?.status || 'active',
        status_since: latest?.[0]?.effective_from || u.created_at
      };
    }));
    res.json({ data: memberStatuses });
  } catch { res.json({ error: 'Server error' }); }
});

router.get('/members/:id/detail', async (req, res) => {
  try {
    const { data: user } = await supabase
      .from('users')
      .select('id, full_name, username, status, role, created_at')
      .eq('id', req.params.id).single();

    const { data: attendees } = await supabase
      .from('session_attendees')
      .select('*, training_sessions(title, session_date, fee_type, computed_fee)')
      .eq('user_id', req.params.id)
      .order('training_sessions(session_date)', { ascending: false });

    const total_debt = (attendees || [])
      .filter(a => a.payment_status === 'unpaid')
      .reduce((sum, a) => sum + parseFloat(a.fee_amount), 0);
    const total_paid = (attendees || [])
      .filter(a => a.payment_status === 'paid')
      .reduce((sum, a) => sum + parseFloat(a.fee_amount), 0);

    // Activity history with end dates computed
    const { data: rawHistory } = await supabase
      .from('member_status')
      .select('id, status, effective_from, end_date, notes, approval_status, set_by')
      .eq('user_id', req.params.id)
      .eq('approval_status', 'approved')
      .order('effective_from', { ascending: false });

    res.json({
      data: {
        user,
        attendees: attendees || [],
        total_debt,
        total_paid,
        activity_history: rawHistory || []
      }
    });
  } catch { res.json({ error: 'Server error' }); }
});

// ── SESSIONS ─────────────────────────────────────────────────

router.get('/sessions', async (req, res) => {
  try {
    const { data: sessions, error } = await supabase
      .from('training_sessions')
      .select('*, users!training_sessions_created_by_fkey(full_name)')
      .order('session_date', { ascending: false });
    if (error) return res.json({ error: error.message });

    const enriched = await Promise.all(sessions.map(async (s) => {
      const { data: attendees } = await supabase
        .from('session_attendees')
        .select('payment_status')
        .eq('session_id', s.id);
      const paid   = attendees?.filter(a => a.payment_status === 'paid').length  || 0;
      const unpaid = attendees?.filter(a => a.payment_status === 'unpaid').length || 0;
      return { ...s, paid_count: paid, unpaid_count: unpaid, total_attendees: (attendees||[]).length };
    }));
    res.json({ data: enriched });
  } catch { res.json({ error: 'Server error' }); }
});

router.get('/sessions/:id', async (req, res) => {
  try {
    const { data: session, error } = await supabase
      .from('training_sessions').select('*').eq('id', req.params.id).single();
    if (error) return res.json({ error: error.message });

    const { data: attendees } = await supabase
      .from('session_attendees')
      .select('*, users(full_name, username)')
      .eq('session_id', req.params.id);

    const sorted = (attendees || []).sort((a, b) =>
      (a.users?.full_name || '').localeCompare(b.users?.full_name || ''));

    res.json({ data: { ...session, attendees: sorted } });
  } catch { res.json({ error: 'Server error' }); }
});

router.post('/sessions', async (req, res) => {
  try {
    const { title, session_date, fee_type, fixed_amount, total_rent, notes } = req.body;
    if (!title || !session_date || !fee_type)
      return res.json({ error: 'title, session_date, fee_type required' });

    // Get active members (with finance_admin) at the session date
    const { data: approved_users } = await supabase
      .from('users').select('id').eq('status', 'approved').in('role', ['member', 'finance_admin']);

    const activeMembers = await Promise.all((approved_users || []).map(async (u) => {
      const status = await getActivityStatus(u.id, session_date);
      return status === 'active' ? u.id : null;
    }));
    const activeMemberIds = activeMembers.filter(Boolean);
    const count = activeMemberIds.length;

    const computed_fee = fee_type === 'fixed'
      ? parseFloat(fixed_amount)
      : (count > 0 ? Math.ceil(parseFloat(total_rent) / count) : 0);

    const { data: session, error } = await supabase.from('training_sessions').insert({
      title, session_date, fee_type,
      fixed_amount: fee_type === 'fixed' ? parseFloat(fixed_amount) : null,
      total_rent:   fee_type === 'split' ? parseFloat(total_rent)   : null,
      computed_fee,
      active_member_count: count,
      notes: notes || null,
      created_by: req.user.id
    }).select().single();
    if (error) return res.json({ error: error.message });

    if (activeMemberIds.length > 0) {
      await supabase.from('session_attendees').insert(
        activeMemberIds.map(uid => ({
          session_id: session.id,
          user_id: uid,
          fee_amount: computed_fee,
          payment_status: 'unpaid'
        }))
      );
    }

    res.json({ data: session, active_members: count });
  } catch { res.json({ error: 'Server error' }); }
});

router.delete('/sessions/:id', async (req, res) => {
  try {
    await supabase.from('session_attendees').delete().eq('session_id', req.params.id);
    const { error } = await supabase.from('training_sessions').delete().eq('id', req.params.id);
    if (error) return res.json({ error: error.message });
    res.json({ success: true });
  } catch { res.json({ error: 'Server error' }); }
});

// Single attendee payment toggle (used in session panel inline)
router.patch('/attendees/:id/payment', async (req, res) => {
  try {
    const { payment_status } = req.body;
    const update = { payment_status };
    if (payment_status === 'paid') update.paid_at = new Date().toISOString();
    else update.paid_at = null;

    const { data, error } = await supabase
      .from('session_attendees').update(update).eq('id', req.params.id).select().single();
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

// BULK payment update — used by "Save" in member detail modal
router.post('/attendees/bulk-payment', async (req, res) => {
  try {
    const { updates } = req.body;
    // updates: [{ id, payment_status }]
    if (!Array.isArray(updates) || updates.length === 0)
      return res.json({ error: 'No updates provided' });

    const results = await Promise.all(updates.map(({ id, payment_status }) => {
      const update = { payment_status };
      if (payment_status === 'paid') update.paid_at = new Date().toISOString();
      else update.paid_at = null;
      return supabase.from('session_attendees').update(update).eq('id', id);
    }));

    const errs = results.filter(r => r.error);
    if (errs.length) return res.json({ error: `${errs.length} update(s) failed` });
    res.json({ success: true, count: updates.length });
  } catch { res.json({ error: 'Server error' }); }
});

// ── OVERVIEW ─────────────────────────────────────────────────

router.get('/overview', async (req, res) => {
  try {
    const { data: sessions } = await supabase
      .from('training_sessions')
      .select('id, title, session_date, computed_fee, fee_type')
      .order('session_date', { ascending: false });

    const { data: allAttendees } = await supabase
      .from('session_attendees')
      .select('session_id, user_id, payment_status, fee_amount');

    const total_sessions     = sessions?.length || 0;
    const total_collected    = (allAttendees || []).filter(a => a.payment_status === 'paid')
                                .reduce((s, a) => s + parseFloat(a.fee_amount), 0);
    const total_pending      = (allAttendees || []).filter(a => a.payment_status === 'unpaid')
                                .reduce((s, a) => s + parseFloat(a.fee_amount), 0);
    const total_paid_entries   = (allAttendees || []).filter(a => a.payment_status === 'paid').length;
    const total_unpaid_entries = (allAttendees || []).filter(a => a.payment_status === 'unpaid').length;

    const { data: members } = await supabase
      .from('users').select('id, full_name').eq('status', 'approved')
      .in('role', ['member', 'finance_admin']);

    const member_summaries = (members || []).map(m => {
      const mA = (allAttendees || []).filter(a => a.user_id === m.id);
      return {
        ...m,
        total_debt: mA.filter(a => a.payment_status === 'unpaid').reduce((s, a) => s + parseFloat(a.fee_amount), 0),
        total_paid: mA.filter(a => a.payment_status === 'paid').reduce((s, a) => s + parseFloat(a.fee_amount), 0),
        session_count: mA.length
      };
    });

    res.json({
      data: {
        total_sessions, total_collected, total_pending,
        total_paid_entries, total_unpaid_entries,
        members: members?.length || 0,
        member_summaries
      }
    });
  } catch { res.json({ error: 'Server error' }); }
});

// ── WALLET ────────────────────────────────────────────────────

router.get('/wallet', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('*, users!wallet_transactions_recorded_by_fkey(full_name)')
      .order('transaction_date', { ascending: false });
    if (error) return res.json({ error: error.message });

    const income  = (data || []).filter(t => t.type === 'income') .reduce((s, t) => s + parseFloat(t.amount), 0);
    const expense = (data || []).filter(t => t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
    res.json({ data, summary: { income, expense, balance: income - expense } });
  } catch { res.json({ error: 'Server error' }); }
});

router.post('/wallet', async (req, res) => {
  try {
    const { type, category, amount, description, transaction_date } = req.body;
    if (!type || !category || !amount || !description)
      return res.json({ error: 'All fields required' });

    const { data, error } = await supabase.from('wallet_transactions').insert({
      type, category, amount: parseFloat(amount), description,
      transaction_date: transaction_date || new Date().toISOString().split('T')[0],
      recorded_by: req.user.id
    }).select().single();
    if (error) return res.json({ error: error.message });
    res.json({ data });
  } catch { res.json({ error: 'Server error' }); }
});

router.delete('/wallet/:id', async (req, res) => {
  try {
    const { error } = await supabase.from('wallet_transactions').delete().eq('id', req.params.id);
    if (error) return res.json({ error: error.message });
    res.json({ success: true });
  } catch { res.json({ error: 'Server error' }); }
});

module.exports = router;