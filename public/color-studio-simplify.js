// Adds the "Sửa vai trò màu" switch to the colour-role panel once the Studio draws it.
const tab = document.getElementById('tab-color');
function addToggle() {
  const head = document.querySelector('#colorRolePanel .color-role-head');
  if (!head || head.querySelector('.cs-roles-toggle')) return Boolean(head);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'cs-roles-toggle';
  const label = () => { toggle.textContent = tab.classList.contains('cs-roles-open') ? 'Ẩn vai trò từng màu' : 'Sửa vai trò từng màu'; };
  toggle.onclick = () => { tab.classList.toggle('cs-roles-open'); label(); };
  label();
  head.append(toggle);
  return true;
}
if (tab && !addToggle()) {
  const watcher = new MutationObserver(() => { if (addToggle()) watcher.disconnect(); });
  watcher.observe(tab, {childList:true, subtree:true});
}
