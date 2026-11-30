'use strict';
function renderInbox(){
  const myEmail = state.session.id;
  const convs = [];
  Object.keys(state.chats).forEach(k => {
    if (k.indexOf(myEmail) === -1) return;
    const other = k.split('__').find(p => p !== myEmail);
    const msgs = state.chats[k] || [];
    const last = msgs[msgs.length - 1];
    if (!last) return;
    const otherAcc = getAllAccounts().find(a => a.id === other);
    const svc = state.services.find(s => s.ownerId === other || s.ownerId === myEmail);
    convs.push({
      key: k, other,
      name: otherAcc ? otherAcc.name : 'Conversation',
      avatar: resolveImg(otherAcc && otherAcc.avatar) || (otherAcc ? otherAcc.avatar : '') || PLACEHOLDER_IMG,
      service: svc ? svc.skill : 'Direct message',
      last, unread: msgs.filter(m => !m.me && !m.read).length
    });
  });
  convs.sort((a,b) => b.last.time - a.last.time);
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-inbox"></i>Inbox</div>' +
    '<div class="view-sub">' + convs.length + ' conversation' + (convs.length === 1 ? '' : 's') + '</div>' +
    (convs.length ? '<div class="inbox-list">' + convs.map(c =>
      '<div class="inbox-item ' + (c.unread ? 'unread' : '') + '" onclick="window.openChatKey(\'' + escJs(c.key) + '\')">' +
        '<img class="inbox-avatar" src="' + esc(c.avatar) + '">' +
        '<div class="inbox-body">' +
          '<div class="inbox-name">' + esc(c.name) + '<span class="time">' + new Date(c.last.time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) + '</span></div>' +
          '<div class="inbox-preview">' + (c.last.me ? 'You: ' : '') + esc(c.last.text) + '</div>' +
          '<div class="inbox-service"><i class="fas fa-tag"></i> ' + esc(c.service) + '</div>' +
        '</div>' +
      '</div>').join('') + '</div>'
      : emptyState({
        icon: 'fa-comments',
        title: 'No messages yet.',
        body: 'Message a provider or make a booking to start a conversation.',
        cta: { label: 'Go to dashboard', action: "window.navigate('home')" }
      })) +
  '</div>';
}
window.startChatWith = function(otherId){
  if (!state.session) return;
  if (state.session.id === otherId){ showToast('You can\'t message yourself', true); return; }
  const parts = [state.session.id, otherId].sort();
  const key = parts.join('__');
  state._chatKey = key;
  if (!state.chats[key]) state.chats[key] = [];
  const otherAcc = getAllAccounts().find(a => a.id === otherId);
  const svc = state.services.find(s => s.ownerId === otherId) || state.services.find(s => s.ownerId === state.session.id);
  $('chatAvatar').src = resolveImg(otherAcc && otherAcc.avatar) || (otherAcc ? otherAcc.avatar : '') || PLACEHOLDER_IMG;
  $('chatName').textContent = otherAcc ? otherAcc.name : 'User';
  $('chatSub').textContent = svc ? svc.skill + ' · Online' : 'Online';
  markChatRead(otherId);
  renderChatBody();
  renderInboxBadge();
  $('chatModal').classList.add('show');
  setTimeout(() => $('chatInput').focus(), 200);
};
window.openChatKey = function(key){
  state._chatKey = key;
  const myEmail = state.session.id;
  const other = key.split('__').find(p => p !== myEmail);
  const otherAcc = getAllAccounts().find(a => a.id === other);
  const svc = state.services.find(s => s.ownerId === other) || state.services.find(s => s.ownerId === myEmail);
  $('chatAvatar').src = resolveImg(otherAcc && otherAcc.avatar) || (otherAcc ? otherAcc.avatar : '') || PLACEHOLDER_IMG;
  $('chatName').textContent = otherAcc ? otherAcc.name : 'User';
  $('chatSub').textContent = svc ? svc.skill + ' · Online' : 'Online';
  markChatRead(other);
  renderChatBody();
  renderInboxBadge();
  $('chatModal').classList.add('show');
};
function renderChatBody(){
  const list = state.chats[state._chatKey] || [];
  const body = $('chatBody');
  body.innerHTML = list.map(m => '<div class="chat-msg ' + (m.me ? 'me' : 'them') + '">' + esc(m.text) + '<span class="time">' + new Date(m.time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) + '</span></div>').join('');
  body.scrollTop = body.scrollHeight;
}
function markChatRead(other){
  if (!state.session) return;
  const key = [state.session.id, other].sort().join('__');
  let changed = false;
  (state.chats[key] || []).forEach(m => { if (!m.me && !m.read){ m.read = true; changed = true; } });
  if (changed) api.post('/chat/read', { with: other }).catch(() => {});
  renderInboxBadge();
}
window.sendChat = async function(){
  const input = $('chatInput'); const text = input.value.trim(); if (!text) return;
  const key = state._chatKey;
  const other = key.split('__').find(p => p !== state.session.id);
  if (!state.chats[key]) state.chats[key] = [];
  const msg = { me:true, text, time: Date.now(), read:true };
  state.chats[key].push(msg);
  input.value = ''; renderChatBody();
  try { await api.post('/chat/send', { to: other, text }); }
  catch(err){
    state.chats[key] = state.chats[key].filter(m => m !== msg);
    renderChatBody(); input.value = text;
    showToast(err.message || 'Message not sent', true);
  }
};
