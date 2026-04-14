// ── FORMAT ────────────────────────────────────────────────────
const ini      = n => (n||'?').split(' ').map(x=>x[0]).join('').toUpperCase().slice(0,2);
const fmt      = v => '₱'+parseFloat(v||0).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtDate  = d => d ? new Date(d).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) : '—';
const fmtDt    = d => d ? new Date(d).toLocaleString('en-PH',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';
const monthOf  = d => d ? new Date(d+'T00:00:00').toLocaleDateString('en-PH',{month:'short',year:'numeric'}) : '';

// ── TOAST ─────────────────────────────────────────────────────
let _toastTimer;
function showToast(msg, type='') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.borderLeft = type==='success' ? '3px solid var(--success)'
                      : type==='error'   ? '3px solid var(--danger)'
                      :                    '3px solid var(--accent)';
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

// ── MODALS ────────────────────────────────────────────────────
function openModal(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.add('open'); document.body.style.overflow = 'hidden'; }
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.remove('open'); document.body.style.overflow = ''; }
}

// Close modal when clicking the overlay backdrop (but not confirm modal by accident)
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay') && e.target.id !== 'modal-confirm') {
    // For member modal, use discardAndClose so unsaved-changes logic runs
    if (e.target.id === 'modal-member' && typeof discardAndClose === 'function') {
      discardAndClose();
    } else {
      closeModal(e.target.id);
    }
  }
});

// ── CONFIRM MODAL ─────────────────────────────────────────────
let _confirmCallback = null;

function showConfirm({ icon='⚠️', iconType='warning', title='Are you sure?', desc='This action cannot be undone.', okLabel='Confirm', okClass='btn-danger-sm', onOk }) {
  const iconEl = document.getElementById('confirm-icon');
  if (iconEl) { iconEl.textContent = icon; iconEl.className = `confirm-icon ${iconType}`; }
  const titleEl = document.getElementById('confirm-title'); if (titleEl) titleEl.textContent = title;
  const descEl  = document.getElementById('confirm-desc');  if (descEl)  descEl.textContent  = desc;
  const btn     = document.getElementById('confirm-ok-btn');
  if (btn) { btn.textContent = okLabel; btn.className = `btn-sm ${okClass}`; }
  _confirmCallback = onOk;
  openModal('modal-confirm');
}

function confirmOk() {
  closeModal('modal-confirm');
  if (_confirmCallback) _confirmCallback();
  _confirmCallback = null;
}

function confirmLogout() {
  showConfirm({
    icon: '⏏', iconType: 'info',
    title: 'Sign Out?',
    desc: 'You will be logged out of Bawz Ledger.',
    okLabel: 'Sign Out', okClass: 'btn-ghost',
    onOk: doLogout
  });
}

async function doLogout() {
  await fetch('/api/auth/logout', { method: 'POST' });
  location.href = '/login';
}

// ── MONTH OPTIONS ─────────────────────────────────────────────
function buildMonthOptions(dates, selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const cur = sel.value;
  sel.querySelectorAll('[data-dyn]').forEach(o => o.remove());
  [...new Set(dates.map(d => d.slice(0,7)))].sort().reverse().forEach(m => {
    const o = document.createElement('option');
    o.value = m;
    o.setAttribute('data-dyn','1');
    o.textContent = monthOf(m+'-01');
    sel.appendChild(o);
  });
  if (cur) sel.value = cur;
}