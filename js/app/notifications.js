'use strict';
// Notifications are created by the server (booking, review, payment events...).
async function notify(){ /* kept for compatibility - nothing to do on the client */ }
function getMyNotifications(){ return state.notifications || []; }
function renderNotifications(){
  const list = $('notificationList');
  const mine = getMyNotifications();
  if (!mine.length){ list.innerHTML = '<div class="notif-empty">No notifications</div>'; }
  else {
    list.innerHTML = mine.map(n =>
      '<div class="notification-item ' + (n.unread ? 'unread' : '') + '" onclick="window.readNotif(' + n.id + ')">' +
        '<div class="notification-title">' + esc(n.title) + '</div>' +
        '<div class="notification-message">' + esc(n.message) + '</div>' +
        '<div class="notification-time">' + esc(n.time) + '</div>' +
      '</div>').join('');
  }
  const unread = mine.filter(n => n.unread).length;
  const b = $('notificationCount');
  if (unread){ b.textContent = unread; b.style.display = 'flex'; } else b.style.display = 'none';
  renderInboxBadge();
}
window.readNotif = async id => {
  try { await api.post('/notifications/read', { id }); await syncState(); } catch(e){ showToast(e.message, true); }
};
window.markAllRead = async () => {
  try { await api.post('/notifications/read', { all: true }); await syncState(); showToast('All marked read'); } catch(e){ showToast(e.message, true); }
};
window.clearNotifications = async () => {
  try { await api.post('/notifications/clear', {}); await syncState(); showToast('Cleared'); } catch(e){ showToast(e.message, true); }
};
window.toggleNotifications = () => $('notificationPanel').classList.toggle('show');

function renderInboxBadge(){
  if (!state.session) return;
  const b = $('inboxCount'); if (!b) return;
  let count = 0;
  Object.keys(state.chats).forEach(k => {
    if (k.split('__').indexOf(state.session.id) !== -1){
      count += (state.chats[k] || []).filter(m => !m.me && !m.read).length;
    }
  });
  if (count){ b.textContent = count; b.style.display = 'flex'; } else b.style.display = 'none';
}
