// ── Init utama ──
function init(opts) {
opts = opts || {};
state.email = opts.email || localStorage.getItem('alu_user_email');
state.status = opts.status || localStorage.getItem('alu_user_status') || 'trial';
state.expiresAt = opts.expiresAt || localStorage.getItem('alu_user_expires');

var header = findHeader();

if (state.el && state.el.parentNode) state.el.parentNode.removeChild(state.el);

if (state.badge && state.badge.parentNode) state.badge.parentNode.removeChild(state.badge);

// Badge countdown (trial saja)

if (state.status === 'trial' && state.expiresAt) {

state.badge = document.createElement('span');

state.badge.style.cssText = 'background:rgba(56,189,248,.12);border:1px solid #38bdf8;color:#7dd3fc;font-size:11px;font-weight:700;padding:4px 10px;border-radius:99px;margin-left:8px;white-space:nowrap;';

header.appendChild(state.badge);

renderBadge();

if (!state.timer) state.timer = setInterval(renderBadge, 30000);

}

// Badge kuota x/5

if (state.status === 'trial') {

state.badgeQuota = document.createElement('span');

state.badgeQuota.textContent = '📶 ... sinyal';

state.badgeQuota.style.cssText = 'background:rgba(167,139,250,.12);border:1px solid #a78bfa;color:#c4b5fd;font-size:11px;font-weight:700;padding:4px 10px;border-radius:99px;margin-left:8px;white-space:nowrap;';

header.appendChild(state.badgeQuota);

refreshQuota();

setInterval(refreshQuota, 60000);

}

// Tombol UPGRADE (trial & monthly; lifetime tidak perlu)

if (state.status !== 'lifetime') {

state.el = document.createElement('button');

state.el.textContent = '⚡ UPGRADE';

state.el.style.cssText = 'background:linear-gradient(135deg,#f59e0b,#f97316);color:#1a0d00;font-weight:800;font-size:12px;letter-spacing:1px;padding:7px 16px;border:none;border-radius:99px;margin-left:10px;cursor:pointer;box-shadow:0 0 14px rgba(245,158,11,.4);';

state.el.onclick = openModal;

header.appendChild(state.el);

}

}

window.initUpgrade = init;
window._upgradeOpenModal = openModal;
})();
