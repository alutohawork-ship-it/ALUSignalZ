// quota-access-fix.js — Disabled (Clean No-Quota Mode)
(function () {
  const keysToRemove = [
    'sz_active_user',
    'sz_users_registry',
    'sz_tracked_trades',
    'sz_last_hist_email'
  ];
  keysToRemove.forEach((k) => {
    try { localStorage.removeItem(k); } catch (e) {}
  });
  ['sz_sig_quota', 'sz_vis_quota', 'sz_bot_quota', 'sz_expires', 'sz_plan', 'sz_topup_ts'].forEach((c) => {
    document.cookie = `${c}=; Path=/; Max-Age=0`;
  });
})();
