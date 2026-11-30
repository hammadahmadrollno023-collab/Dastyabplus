'use strict';
window.toggleFav = async id => {
  if (!isUser()) return showToast('Only customers can save favorites', true);
  try {
    const r = await api.post('/favorites/toggle', { serviceId: id });
    state.favorites = r.favorites;
  } catch(err){ return showToast(err.message || 'Could not update favorites', true); }
  const isNowFav = state.favorites.includes(id);
  showToast(isNowFav ? 'Added to favorites' : 'Removed from favorites', isNowFav ? undefined : 'info');
  if (state.currentView === 'home') $('mainContent').innerHTML = safeRender(renderUserHome);
  else if (state.currentView === 'favorites') navigate('favorites');
};
window.shareProvider = function(id){ window.openShare(id); };

window.openBooking = id => {
  if (!isUser()) return showToast('Only customers can book services', true);
  const s = state.services.find(x => x.id === id); if (!s) return;
  state.bookingTarget = s;
  state.urgent = false;
  $('urgentCheck').checked = false;
  $('urgentToggle').classList.remove('on');
  $('bookingWho').innerHTML = 'Booking <b>' + esc(s.name) + '</b> — ' + esc(s.skill) + ' — ' + money(s.price);
  const d = new Date(); d.setDate(d.getDate() + 1);
  $('bookDate').value = d.toISOString().slice(0,10);
  $('bookAddress').value = ''; $('bookNotes').value = '';
  updateBookingSummary();
  $('bookingModal').classList.add('show');
};
document.getElementById('urgentCheck').addEventListener('change', e => {
  state.urgent = e.target.checked;
  $('urgentToggle').classList.toggle('on', state.urgent);
  updateBookingSummary();
});
function updateBookingSummary(){
  const s = state.bookingTarget; if (!s) return;
  const base = s.price;
  const urgFee = state.urgent ? 500 : 0;
  const total = base + urgFee;
  $('bookingSummary').innerHTML =
    '<div style="display:flex;justify-content:space-between;margin-bottom:5px;"><span>Base</span><span>' + money(base) + '</span></div>' +
    (urgFee ? '<div style="display:flex;justify-content:space-between;margin-bottom:5px;color:#ff6b6b;"><span>Urgent</span><span>+' + money(urgFee) + '</span></div>' : '') +
    '<div style="display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--glass-border);padding-top:6px;margin-top:6px;"><span>Total</span><span style="color:var(--accent);">' + money(total) + '</span></div>';
  state._total = total;
}
window.confirmBooking = async function(){
  if (!isUser()) return showToast('Only customers can book services', true);
  const s = state.bookingTarget; if (!s) return;
  const date = $('bookDate').value, addr = $('bookAddress').value.trim();
  if (!date) return showToast('Please choose a date', true);
  if (addr.length < 5) return showToast('Please enter a valid address', true);
  const total = state._total || s.price;
  let res;
  try {
    res = await api.post('/bookings/create', { serviceId: s.id, date, address: addr, notes: $('bookNotes').value.trim(), urgent: !!state.urgent });
    if (window.DP_Supabase && res && res.id) {
      window.DP_Supabase.saveRow('bookings', {
        id: res.id, service_id: s.id, skill: s.skill, price: s.price, total, urgent: state.urgent ? 1 : 0,
        booking_date: date, address: addr, notes: $('bookNotes').value.trim(), status: 'pending', payment_status: 'unpaid'
      }).catch(() => {});
    }
    await syncState();
  } catch(err){ return showToast(err.message || 'Could not save booking', true); }
  window.closeModal('bookingModal');
  if (res && res.id) {
    window._payNav = { bookingId: res.id };
    navigate('payment', { bookingId: res.id });
    showToast('Booking created — complete payment to hold funds in escrow');
  } else {
    navigate('bookings');
    showToast('Booking request sent — the provider will confirm it');
  }
};
window.declineBooking = async function(id){
  if (!isProvider()) return;
  if (!window.confirm('Decline this request? The customer will be told and will not be charged.')) return;
  try { await api.post('/bookings/decline', { id }); await syncState(); showToast('Request declined'); }
  catch(err){ return showToast(err.message || 'Could not decline', true); }
  navigate(state.currentView);
};
window.closeModal = id => { const m = $(id); if (m) m.classList.remove('show'); };
window.advanceBooking = async function(id){
  const b = state.bookings.find(x => x.id === id); if (!b) return;
  try {
    const r = await api.post('/bookings/advance', { id });
    await syncState();
    showToast(r.status === 'completed' ? 'Job completed' : 'Job started');
  } catch(err){ return showToast(err.message || 'Not allowed', true); }
  navigate(state.currentView === 'gig' ? 'bookings' : state.currentView);
};

function computeRefund(booking){
  const total = booking.total || booking.price || 0;
  const bookedDate = booking.date ? new Date(booking.date + 'T09:00:00') : null;
  if (!bookedDate || isNaN(bookedDate.getTime())) return { refund: total, forfeit: 0, policy: 'Full refund' };
  const now = new Date();
  const hoursUntil = (bookedDate.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hoursUntil > 48)       return { refund: total,        forfeit: 0,           policy: 'More than 48 hours before service — full refund' };
  if (hoursUntil > 24)       return { refund: Math.round(total * 0.5), forfeit: total - Math.round(total * 0.5), policy: '24–48 hours before service — 50% refund' };
  if (hoursUntil > 0)        return { refund: 0,            forfeit: total,       policy: 'Less than 24 hours before service — no refund' };
  return { refund: total, forfeit: 0, policy: 'Service date has passed — full refund as a courtesy' };
}

window.openCancel = function(id){
  if (!isUser()) return showToast('Only customers can cancel bookings', true);
  const b = state.bookings.find(x => x.id === id);
  if (!b) return;
  if (b.status === 'completed' || b.status === 'cancelled') return showToast('This booking cannot be cancelled', true);
  state.cancelTarget = id;
  const r = computeRefund(b);
  $('cancelPolicy').innerHTML =
    '<div style="font-weight:600;margin-bottom:6px;">' + esc(r.policy) + '</div>' +
    '<div class="row"><span>Booking total</span><span>' + money(b.total || b.price) + '</span></div>' +
    '<div class="row"><span class="refund-amt">You will not be charged</span><span class="refund-amt">' + money(r.refund) + '</span></div>' +
    (r.forfeit > 0 ? '<div class="row"><span class="forfeit-amt">Cancellation fee</span><span class="forfeit-amt">' + money(r.forfeit) + '</span></div>' : '') +
    '<div class="row total"><span>You will pay</span><span class="' + (r.forfeit > 0 ? 'forfeit-amt' : 'refund-amt') + '">' + money(r.forfeit) + '</span></div>';
  $('cancelModal').classList.add('show');
};
window.confirmCancel = async () => {
  if (!isUser()) return;
  const b = state.bookings.find(x => x.id === state.cancelTarget); if (!b) return;
  let r;
  try {
    r = await api.post('/bookings/cancel', { id: b.id, reason: $('cancelReason').value });
    await syncState();
  } catch(err){ return showToast(err.message || 'Could not cancel booking', true); }
  window.closeModal('cancelModal');
  navigate(state.currentView === 'gig' ? 'bookings' : state.currentView);
  showToast(r.forfeit > 0 ? 'Cancelled — cancellation fee ' + money(r.forfeit) + ' applies' : 'Cancelled — you will not be charged', r.forfeit > 0 ? 'info' : undefined);
};
window.openReview = id => {
  if (!isUser()) return showToast('Only customers can leave reviews', true);
  const s = state.services.find(x => x.id === id); if (!s) return;
  state.reviewTarget = s; state.reviewStars = 0;
  $('reviewWho').textContent = 'Reviewing ' + s.name;
  $('reviewText').value = '';
  document.querySelectorAll('#stars span').forEach(sp => sp.classList.remove('on'));
  $('reviewModal').classList.add('show');
};
document.querySelectorAll('#stars span').forEach(sp => {
  sp.addEventListener('click', () => {
    state.reviewStars = parseInt(sp.dataset.v, 10);
    document.querySelectorAll('#stars span').forEach(s2 => s2.classList.toggle('on', parseInt(s2.dataset.v, 10) <= state.reviewStars));
  });
});
window.submitReview = async function(){
  if (!isUser()) return;
  if (!state.reviewStars) return showToast('Please pick a rating', true);
  const s = state.reviewTarget; if (!s) return;
  try {
    await api.post('/services/review', { serviceId: s.id, stars: state.reviewStars, text: $('reviewText').value.trim() });
    await syncState();
  } catch(err){ return showToast(err.message || 'Could not submit review', true); }
  window.closeModal('reviewModal');
  showToast('Review submitted');
  navigate(state.currentView === 'gig' ? 'bookings' : state.currentView);
};
