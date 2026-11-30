'use strict';
function renderProfile(role){
  const u = state.session;
  const icons = { user:'fa-user', provider:'fa-store', admin:'fa-user-shield' };
  const av = resolveImg(u.avatar) || u.avatar || PLACEHOLDER_IMG;
  const isCustom = typeof u.avatar === 'string' && u.avatar.startsWith('uploads/');
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-user-gear"></i>My Profile</div>' +
    '<div class="card" style="max-width:560px;padding:20px;border-radius:16px;border:1px solid var(--glass-border);background:var(--glass);">' +
      '<input type="file" id="profileAvatarInput" accept="image/*" style="display:none" onchange="window.handleProfileImage(event)">' +
      '<div style="display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap;">' +
        '<div class="img-upload profile" style="width:100px;height:100px;border-radius:50%;flex-shrink:0;" role="button" tabindex="0" aria-label="Change profile photo" title="Click to change profile photo" onclick="document.getElementById(\'profileAvatarInput\').click()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();document.getElementById(\'profileAvatarInput\').click()}">' +
          '<img src="' + esc(av) + '" alt="Your profile photo">' +
          '<div class="ov"><i class="fas fa-camera"></i></div>' +
        '</div>' +
        '<div style="flex:1;min-width:180px;">' +
          '<b style="font-size:calc(17px * var(--font-scale, 1));">' + esc(u.name) + '</b>' +
          '<div style="font-size:calc(12px * var(--font-scale, 1));color:var(--text-dim);margin-top:2px;">' + esc(u.email) + '</div>' +
          '<div class="status available" style="margin-top:8px;"><i class="fas ' + icons[role] + '"></i> ' + ROLE_META[role].label + '</div>' +
          '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">' +
            '<button class="secondary" style="width:auto;padding:8px 14px;font-size:calc(12px * var(--font-scale, 1));min-height:auto;" onclick="document.getElementById(\'profileAvatarInput\').click()"><i class="fas fa-camera"></i> Upload photo</button>' +
            (isCustom ? '<button class="secondary" style="width:auto;padding:8px 14px;font-size:calc(12px * var(--font-scale, 1));min-height:auto;" onclick="window.removeProfileImage()"><i class="fas fa-trash"></i> Remove</button>' : '') +
          '</div>' +
          '<div class="helper" style="margin-top:8px;">JPG or PNG · max 8MB · square images look best</div>' +
        '</div>' +
      '</div>' +
      '<div class="auth-field" style="margin-top:18px;"><input id="profileNameInput" placeholder=" " value="' + esc(u.name) + '" oninput="window.filterName(this)"><label for="profileNameInput">Name</label><i class="fas fa-user field-icon"></i></div>' +
      '<button class="primary" style="margin-top:12px;width:100%;" onclick="window.saveProfile()"><i class="fas fa-floppy-disk"></i> Save</button>' +
      (role === 'user' ? '<div class="settings-row" style="margin-top:12px;"><div class="label"><i class="fas fa-gift"></i>Referral</div><b style="color:var(--accent);font-family:\'Space Grotesk\';">' + esc(u.referral) + '</b></div>' : '') +
    '</div></div>';
}

window.handleProfileImage = async function(e){
  const input = e && e.target;
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file || !state.session) return;
  if (state._avatarUploading) return showToast('Upload already in progress', true);
  if (!file.type.startsWith('image/')) return showToast('Please select an image file', true);
  if (file.size > 8 * 1024 * 1024) return showToast('Image too large (max 8MB)', true);
  state._avatarUploading = true;
  try {
    showToast('Uploading…', 'info');
    const dataUrl = await compressImage(file, 400, 0.85);
    await api.post('/profile/avatar', { image: dataUrl });
    await syncState();
    showToast('Profile photo updated');
    navigate('profile');
  } catch(err){
    showToast(err.message || 'Could not process image', true);
  } finally {
    state._avatarUploading = false;
  }
};
window.removeProfileImage = async function(){
  if (!state.session) return;
  if (state._avatarUploading) return showToast('Please wait a moment', true);
  if (!confirm('Remove your profile photo?')) return;
  state._avatarUploading = true;
  try {
    await api.post('/profile/avatar/remove', {});
    await syncState();
    showToast('Profile photo removed');
    navigate('profile');
  } catch(err){ showToast(err.message || 'Could not save. Please try again.', true); }
  finally { state._avatarUploading = false; }
};

window.saveProfile = async function(){
  const u = state.session; if (!u) return;
  const newName = $('profileNameInput').value.trim();
  if (!/^[A-Za-z ]{4,30}$/.test(newName)) return showToast('Name must be 4 to 30 characters: letters and spaces only', true);
  try { await api.post('/profile/update', { name: newName }); await syncState(); }
  catch(err){ return showToast(err.message || 'Could not save', true); }
  showToast('Profile updated');
  navigate('profile');
};
