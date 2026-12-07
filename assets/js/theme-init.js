/**
 * راه‌انداز تم — پیش از نخستین رنگ‌آمیزی اجرا می‌شود تا «فلش تم نادرست» نباشد.
 *
 * چرا فایل جداگانه؟ با CSP بدون 'unsafe-inline'، اسکریپت درون‌خطی head
 * اجرا نمی‌شد. این فایل همان منطق قبلی است و کلید ذخیره با
 * assets/js/util.js (storage) هم‌ساز می‌ماند.
 *
 * بارگذاری غیرمسدودکنندهٔ CSS فونت هم اینجا برگردانده می‌شود: لینک با
 * media="print" می‌آید و پس از load به all تغییر می‌کند (به‌جای onload
 * درون‌خطی که CSP آن را مسدود می‌کند).
 */
(function () {
  try {
    var raw = localStorage.getItem('bankradar.v2.bank-radar-theme');
    var t = raw == null ? null : JSON.parse(raw);
    if (t !== 'light' && t !== 'dark') {
      t = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = t;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }

  window.addEventListener('load', function () {
    var link = document.getElementById('font-css');
    if (link) link.media = 'all';
  });
})();
