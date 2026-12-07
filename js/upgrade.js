m.querySelectorAll('.up-pkg').forEach(el =>

el.onclick = () => {

SEL = el.dataset.k;

m.querySelectorAll('.up-pkg').forEach(x => x.classList.remove('sel'));

el.classList.add('sel');

});

m.querySelector('#upWaBtn').onclick = () => {

const pkgNames = { trial: 'Free Trial 1 Bulan', monthly: 'Monthly', lifetime: 'Lifetime' };

const email = m.querySelector('#upEmail').value;

const price = PRICES[SEL] != null ? rp(PRICES[SEL]) : 'Akan diinformasikan admin';

const msg =

`Halo Admin, saya ingin upgrade layanan:\n\n` +

`📧 Email: ${email}\n` +

`📦 Paket: ${pkgNames[SEL]}\n` +

`💰 Harga: ${price}\n\n` +

`Mohon diproses, terima kasial.`;

if (WA_NUMBER) {

window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank');

} else {

navigator.clipboard?.writeText(msg);

alert('Nomor WA admin belum diatur.\nTemplate pesan sudah dicopy, kirim manual ke admin:\n\n' + msg);

}

};

m.classList.add('active');

}

// ---- Init ----
window.initUpgrade = function (user) {
USER = user; // { email, status, expiresAt }
ensureHeaderWidgets();
loadAdminSettings().then(refreshBadge);
setInterval(refreshBadge, 60000); // refresh waktu mundur tiap menit
};

// Template chat request (bisa dipakai tempat lain)
window.requestUpgradeTemplate = function (pkgKey) {
const pkgNames = { trial: 'Free Trial 1 Bulan', monthly: 'Monthly', lifetime: 'Lifetime' };
const price = PRICES[pkgKey] != null ? rp(PRICES[pkgKey]) : 'Akan diinformasikan admin';
return Halo Admin, saya ingin upgrade layanan:\n\n📧 Email: ${USER?.email || '-'}\n +
📦 Paket: ${pkgNames[pkgKey]}\n💰 Harga: ${price}\n\nMohon diproses, terima kasih.;
};
})();
