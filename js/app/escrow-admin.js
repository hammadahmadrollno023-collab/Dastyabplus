'use strict';
/* ================================================================
   escrow-admin.js — Admin escrow payment panel
   Renders a full payment management dashboard in the admin UI.
================================================================ */

const PAY_STATUS_META = {
  pending_payment: { label: 'Pending',          color: '#f59e0b' },
  failed:          { label: 'Failed',           color: '#dc2626' },
  in_escrow:       { label: 'Held in Escrow',   color: '#3b82f6' },
  delivered:       { label: 'Delivered',        color: '#8b5cf6' },
  on_hold:         { label: 'On Hold',          color: '#ef4444' },
  released:        { label: 'Released',         color: '#10b981' },
  refund_pending:  { label: 'Refund Pending',   color: '#f97316' },
  refunded:        { label: 'Refunded',         color: '#6b7280' },
};

function payStatusBadge(s) {
  const m = PAY_STATUS_META[s] || { label: s, color: '#6b7280' };
  return `<span style="background:${m.color}22;color:${m.color};padding:2px 8px;border-radius:20px;font-size:.78rem;font-weight:600;">${m.label}</span>`;
}

function fmt(n) { return 'Rs ' + (parseInt(n)||0).toLocaleString('en-PK'); }
function fmtDate(ts) { return ts ? new Date(ts*1000).toLocaleString('en-PK',{dateStyle:'medium',timeStyle:'short'}) : '—'; }

// ── Main admin payments view ─────────────────────────────────────────────────
window.renderAdminPayments = async function(statusFilter='', page=1) {
  const q   = window._paySearch || '';
  const res = await admApi('GET', `/payments?status=${statusFilter}&q=${encodeURIComponent(q)}&page=${page}`);
  if (!res || res.error) return `<div class="alert alert-danger">${res?.error||'Failed to load payments'}</div>`;
  const { payments, totals, total, pages } = res;

  const statusTabs = ['','pending_payment','in_escrow','delivered','on_hold','released','refund_pending','refunded','failed'].map(s =>
    `<button class="tab-btn ${s===statusFilter?'active':''}" onclick="window.reloadAdminPayments('${s}',1)" style="font-size:.8rem;padding:5px 10px;">
      ${s ? (PAY_STATUS_META[s]?.label||s) : 'All'}</button>`
  ).join('');

  const rows = payments.map(p => `
    <tr>
      <td><a href="#" onclick="window.viewPaymentDetail(${p.id});return false;" style="font-weight:600;">#${p.orderId}</a><br><small style="color:#6b7280;font-family:monospace;">${esc(p.transactionId||p.paymentRef||'—')}</small></td>
      <td>${esc(p.payerName)}<br><small style="color:#6b7280;">${esc(p.payerEmail)}</small></td>
      <td>${esc(p.providerName)}<br><small style="color:#6b7280;">${esc(p.providerEmail)}</small></td>
      <td>${esc(p.skill)}</td>
      <td style="font-weight:700;">${fmt(p.amount)}</td>
      <td style="color:#10b981;">${fmt(p.commission)}<br><small>${p.commissionPct}%</small></td>
      <td style="color:#3b82f6;">${fmt(p.providerShare)}</td>
      <td>${esc(p.method)}<br><small style="color:#6b7280;">${esc(p.maskedAccount||'')}</small></td>
      <td>${payStatusBadge(p.status)}${p.hasDispute?'<br><span style="color:#ef4444;font-size:.75rem;">⚠ Dispute</span>':''}</td>
      <td>${fmtDate(p.createdAt)}</td>
      <td>
        ${['in_escrow','delivered','on_hold'].includes(p.status) ? `<button class="btn btn-sm btn-success" onclick="window.adminRelease(${p.id})">Release</button>` : ''}
        ${['in_escrow','delivered'].includes(p.status)           ? `<button class="btn btn-sm btn-warn"    onclick="window.adminHold(${p.id})">Hold</button>` : ''}
        ${['in_escrow','delivered','on_hold','refund_pending'].includes(p.status) ? `<button class="btn btn-sm btn-danger" onclick="window.adminRefund(${p.id})">${p.status==='refund_pending'?'Approve Refund':'Refund'}</button>` : ''}
        ${p.status==='refund_pending' ? `<button class="btn btn-sm" style="background:#6b7280;color:#fff;" onclick="window.adminRejectRefund(${p.id})">Reject</button>` : ''}
        <button class="btn btn-sm" onclick="window.viewPaymentDetail(${p.id})"><i class="fas fa-eye"></i></button>
      </td>
    </tr>`).join('');

  return `
    <div class="adm-section">
      <div class="adm-section-title"><i class="fas fa-shield-alt"></i> Escrow Payments & Transactions</div>
      <div class="stats-row" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-bottom:16px;">
        <div class="stat-mini"><small>Held in Escrow</small><strong>${fmt(totals?.held)}</strong></div>
        <div class="stat-mini"><small>Total Released</small><strong style="color:#10b981;">${fmt(totals?.released)}</strong></div>
        <div class="stat-mini"><small>Commission Earned</small><strong style="color:#8b5cf6;">${fmt(totals?.commission)}</strong></div>
        <div class="stat-mini"><small>Refund Pending</small><strong style="color:#f97316;">${fmt(totals?.refund_pending)}</strong></div>
        <div class="stat-mini"><small>Total Refunded</small><strong style="color:#ef4444;">${fmt(totals?.refunded)}</strong></div>
        <div class="stat-mini"><small>Successful / Failed</small><strong><span style="color:#10b981;">${totals?.successful_count||0}</span> / <span style="color:#ef4444;">${totals?.failed_count||0}</span></strong></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        ${statusTabs}
        <input type="text" placeholder="Search payer/provider/order/TXN…" value="${esc(q)}" oninput="window._paySearch=this.value" onkeydown="if(event.key==='Enter')window.reloadAdminPayments('${statusFilter}',1)" style="margin-left:auto;width:240px;padding:5px 10px;border-radius:8px;border:1px solid #e5e7eb;">
      </div>
      <div style="overflow-x:auto;">
        <table class="adm-table">
          <thead><tr>
            <th>Order / TXN</th><th>Payer</th><th>Provider</th><th>Service</th>
            <th>Amount</th><th>Commission</th><th>Provider</th>
            <th>Method</th><th>Status</th><th>Date</th><th>Actions</th>
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="11" style="text-align:center;padding:24px;color:#6b7280;">No payments found.</td></tr>'}</tbody>
        </table>
      </div>
      ${pages > 1 ? `<div style="display:flex;gap:6px;justify-content:center;margin-top:12px;">
        ${Array.from({length:pages},(_,i)=>`<button class="btn btn-sm ${i+1===page?'btn-success':''}" onclick="window.reloadAdminPayments('${statusFilter}',${i+1})">${i+1}</button>`).join('')}
      </div>` : ''}
    </div>`;
};

// ── Payment detail modal ─────────────────────────────────────────────────────
window.viewPaymentDetail = async function(id) {
  const res = await admApi('GET', `/payments/detail?id=${id}`);
  if (!res || res.error) { alert(res?.error || 'Error'); return; }
  const { payment: p, disputes, transactions } = res;
  const modalBody = `
    <div style="max-height:80vh;overflow-y:auto;padding:4px;">
      <h3 style="margin-bottom:12px;">Order #${p.orderId} — Payment Detail</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
        <div><small>Payer</small><div><b>${esc(p.payerName)}</b> <small>${esc(p.payerEmail)}</small></div></div>
        <div><small>Provider</small><div><b>${esc(p.providerName)}</b> <small>${esc(p.providerEmail)}</small></div></div>
        <div><small>Service</small><div><b>${esc(p.skill)}</b> — ${esc(p.bookingDate)}</div></div>
        <div><small>Payment Method</small><div><b>${esc(p.method)}</b> — Ref: ${esc(p.paymentRef||'—')}</div></div>
        <div><small>Total Amount</small><div><b style="font-size:1.1rem;">${fmt(p.amount)}</b></div></div>
        <div><small>Commission (${p.commissionPct}%)</small><div><b style="color:#8b5cf6;">${fmt(p.commission)}</b></div></div>
        <div><small>Provider Share (${100-p.commissionPct}%)</small><div><b style="color:#3b82f6;">${fmt(p.providerShare)}</b></div></div>
        <div><small>Status</small><div>${payStatusBadge(p.status)}</div></div>
      </div>
      <div style="font-size:.82rem;color:#6b7280;margin-bottom:12px;">
        Paid: ${fmtDate(p.paidAt)} &nbsp;|&nbsp; Delivered: ${fmtDate(p.deliveredAt)} &nbsp;|&nbsp;
        Released: ${fmtDate(p.releasedAt)} &nbsp;|&nbsp; Refunded: ${fmtDate(p.refundedAt)}
        ${p.receiptNo ? `&nbsp;|&nbsp; Receipt: <b>${esc(p.receiptNo)}</b>` : ''}
        ${p.holdReason ? `<div style="color:#ef4444;margin-top:4px;">Hold Reason: ${esc(p.holdReason)}</div>` : ''}
      </div>
      ${disputes.length ? `<div class="alert" style="background:#fef2f2;color:#ef4444;border:1px solid #fca5a5;border-radius:8px;padding:10px;margin-bottom:12px;">
        <b>Disputes:</b><br>${disputes.map(d=>`${esc(d.raised_by_name)}: ${esc(d.reason)} (${d.status})`).join('<br>')}
      </div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
        ${['in_escrow','delivered','on_hold'].includes(p.status) ? `<button class="btn btn-success" onclick="window.adminRelease(${p.id})">✅ Release Payment</button>` : ''}
        ${['in_escrow','delivered'].includes(p.status) ? `<button class="btn btn-warn" onclick="window.adminHold(${p.id})">⏸ Hold Payment</button>` : ''}
        ${['in_escrow','delivered','on_hold'].includes(p.status) ? `<button class="btn btn-danger" onclick="window.adminRefund(${p.id})">↩️ Refund</button>` : ''}
      </div>
      <div style="font-size:.85rem;">
        <b>Transactions:</b>
        <table class="adm-table" style="font-size:.8rem;margin-top:4px;">
          <thead><tr><th>Type</th><th>Amount</th><th>Method</th><th>Ref</th><th>Notes</th><th>Date</th></tr></thead>
          <tbody>${transactions.map(t=>`<tr><td>${esc(t.type)}</td><td>${fmt(t.amount)}</td><td>${esc(t.method)}</td><td>${esc(t.reference)}</td><td>${esc(t.notes)}</td><td>${fmtDate(t.created_at)}</td></tr>`).join('')||'<tr><td colspan="6" style="text-align:center;color:#6b7280;">None</td></tr>'}</tbody>
        </table>
      </div>
    </div>`;
  window.openAdminModal(modalBody);
};

window.reloadAdminPayments = function(statusFilter='', page=1) {
  window.renderAdminPayments(statusFilter, page).then(h => {
    const t = document.getElementById('main');
    if (t) t.innerHTML = h;
  });
};

// ── Admin actions ────────────────────────────────────────────────────────────
window.adminRelease = async function(id) {
  const note = prompt('Release note (optional):') || 'Released by admin';
  const res = await admApi('POST', '/payments/release', { id, note });
  if (res?.error) { alert(res.error); return; }
  alert('✅ Payment released successfully!');
  window.closeAdminModal?.();
  window.reloadAdminPayments();
};
window.adminHold = async function(id) {
  const reason = prompt('Hold reason (required):');
  if (!reason || reason.trim().length < 3) { alert('Please provide a reason.'); return; }
  const res = await admApi('POST', '/payments/hold', { id, reason: reason.trim() });
  if (res?.error) { alert(res.error); return; }
  alert('Payment placed on hold.');
  window.closeAdminModal?.();
  window.reloadAdminPayments();
};
window.adminRefund = async function(id) {
  const reason = prompt('Refund reason (required):');
  if (!reason || reason.trim().length < 3) { alert('Please provide a reason.'); return; }
  if (!confirm('Are you sure you want to refund this payment? This cannot be undone.')) return;
  const res = await admApi('POST', '/payments/refund', { id, reason: reason.trim() });
  if (res?.error) { alert(res.error); return; }
  alert('↩️ Refund issued.');
  window.closeAdminModal?.();
  window.reloadAdminPayments();
};
window.adminRejectRefund = async function(id) {
  const reason = prompt('Reason for rejecting refund request (required):');
  if (!reason || reason.trim().length < 3) { alert('Please provide a reason.'); return; }
  const res = await admApi('POST', '/payments/refund-reject', { id, reason: reason.trim() });
  if (res?.error) { alert(res.error); return; }
  alert('Refund request declined.');
  window.closeAdminModal?.();
  window.reloadAdminPayments();
};

// ── Disputes ─────────────────────────────────────────────────────────────────
window.renderAdminDisputes = async function() {
  const res = await admApi('GET', '/disputes');
  if (!res || res.error) return `<div class="alert alert-danger">${res?.error||'Error'}</div>`;
  const rows = (res.disputes||[]).map(d => `
    <tr>
      <td>#${d.booking_id}</td>
      <td>${esc(d.raised_by_name)}</td>
      <td style="max-width:300px;">${esc(d.reason)}</td>
      <td>${fmt(d.amount)} (${esc(d.payment_method)})</td>
      <td>${payStatusBadge(d.payment_status||'')}</td>
      <td><span style="color:${d.status==='open'?'#ef4444':'#10b981'};font-weight:600;">${d.status}</span></td>
      <td>${fmtDate(d.created_at)}</td>
      <td>${d.status==='open'?`
        <button class="btn btn-sm btn-success" onclick="window.resolveDispute(${d.id},'release')">Release</button>
        <button class="btn btn-sm btn-danger"  onclick="window.resolveDispute(${d.id},'refund')">Refund</button>
      `:esc(d.resolution||'—')}</td>
    </tr>`).join('');
  return `<div class="adm-section">
    <div class="adm-section-title"><i class="fas fa-flag"></i> Disputes</div>
    <div style="overflow-x:auto;"><table class="adm-table">
      <thead><tr><th>Order</th><th>Raised By</th><th>Reason</th><th>Amount</th><th>Payment</th><th>Status</th><th>Date</th><th>Action</th></tr></thead>
      <tbody>${rows||'<tr><td colspan="8" style="text-align:center;padding:24px;color:#6b7280;">No disputes.</td></tr>'}</tbody>
    </table></div>
  </div>`;
};
window.resolveDispute = async function(id, action) {
  const resolution = prompt(`Resolution note (required):\nAction: ${action.toUpperCase()}`);
  if (!resolution || resolution.trim().length < 5) { alert('Please provide a resolution.'); return; }
  const res = await admApi('POST', '/disputes/resolve', { id, action, resolution: resolution.trim() });
  if (res?.error) { alert(res.error); return; }
  alert(`Dispute resolved: ${action}.`);
  window.renderAdminDisputes();
};

// ── Withdrawals ───────────────────────────────────────────────────────────────
window.renderAdminWithdrawals = async function() {
  const res = await admApi('GET', '/withdrawals');
  if (!res || res.error) return `<div class="alert alert-danger">${res?.error||'Error'}</div>`;
  const rows = (res.withdrawals||[]).map(w => `
    <tr>
      <td>${esc(w.provider_name)}<br><small>${esc(w.provider_email)}</small></td>
      <td style="font-weight:700;">${fmt(w.amount)}</td>
      <td>${esc(w.method)}</td>
      <td>${esc(w.account_no)}<br><small>${esc(w.account_name)}</small></td>
      <td><span style="color:${w.status==='pending'?'#f59e0b':w.status==='approved'?'#10b981':'#ef4444'};font-weight:600;">${w.status}</span></td>
      <td>${fmtDate(w.created_at)}</td>
      <td>${w.status==='pending'?`
        <button class="btn btn-sm btn-success" onclick="window.processWithdrawal(${w.id},'approve')">Approve</button>
        <button class="btn btn-sm btn-danger"  onclick="window.processWithdrawal(${w.id},'reject')">Reject</button>
      `:esc(w.ref||w.note||'—')}</td>
    </tr>`).join('');
  return `<div class="adm-section">
    <div class="adm-section-title"><i class="fas fa-money-bill-wave"></i> Withdrawal Requests</div>
    <div style="overflow-x:auto;"><table class="adm-table">
      <thead><tr><th>Provider</th><th>Amount</th><th>Method</th><th>Account</th><th>Status</th><th>Date</th><th>Action</th></tr></thead>
      <tbody>${rows||'<tr><td colspan="7" style="text-align:center;padding:24px;color:#6b7280;">No withdrawals.</td></tr>'}</tbody>
    </table></div>
  </div>`;
};
window.processWithdrawal = async function(id, action) {
  const ref  = action==='approve' ? (prompt('Payment Reference / Transaction ID:')||'') : '';
  const note = prompt(action==='approve' ? 'Note (optional):' : 'Rejection reason:') || '';
  if (action==='reject' && !note.trim()) { alert('Rejection reason required.'); return; }
  const res = await admApi('POST', '/withdrawals/process', { id, action, ref, note });
  if (res?.error) { alert(res.error); return; }
  alert(`Withdrawal ${action}d.`);
  window.renderAdminWithdrawals();
};
