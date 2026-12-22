// The page people see when they open an invite link without the app. Rendered on the server so chat
// apps can show "Join “Dubai weekend”" with a picture when the link is pasted.
const SITE = 'https://equisplit.ingenuitylabs.net';
const IOS = 'https://apps.apple.com/app/id6744609929';
const PLAY = 'https://play.google.com/store/apps/details?id=com.ingenuitylabsllc.freesplitapp';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const TEXT = {
  en: {
    invited: "You're invited to",
    generic: "You're invited to a group",
    ogTitle: (n: string) => `Join “${n}” on EquiSplit`,
    ogGeneric: 'Join my group on EquiSplit',
    ogBody: 'See who paid what and settle up. Free, no account needed.',
    members: (n: number) => (n === 1 ? '1 member' : `${n} members`),
    sub: 'EquiSplit keeps track of who paid what. Free, no ads, no account needed.',
    open: 'I already have the app',
    either: 'Open or install EquiSplit',
    ios: 'Download for iPhone',
    android: 'Download for Android',
    after: 'After installing, tap this link again or enter the code:',
    copy: 'Copy invite link',
    copied: 'Copied ✓',
    missing: 'This invite no longer works',
    missingSub: 'The group may have been deleted. Ask your friend for a new link.',
  },
  ar: {
    invited: 'أنت مدعو إلى',
    generic: 'أنت مدعو إلى مجموعة',
    ogTitle: (n: string) => `انضم إلى «${n}» في EquiSplit`,
    ogGeneric: 'انضم إلى مجموعتي في EquiSplit',
    ogBody: 'اعرف من دفع ماذا وسوِّ الحساب. مجاني وبدون حساب.',
    members: (n: number) => (n === 1 ? 'عضو واحد' : n === 2 ? 'عضوان' : n <= 10 ? `${n} أعضاء` : `${n} عضواً`),
    sub: 'يتابع EquiSplit من دفع ماذا. مجاني، بلا إعلانات وبلا حاجة لحساب.',
    open: 'التطبيق لدي بالفعل',
    either: 'افتح EquiSplit أو ثبّته',
    ios: 'حمّل على iPhone',
    android: 'حمّل على Android',
    after: 'بعد التثبيت، اضغط هذا الرابط مرة أخرى أو أدخل الرمز:',
    copy: 'نسخ رابط الدعوة',
    copied: 'تم النسخ ✓',
    missing: 'هذه الدعوة لم تعد صالحة',
    missingSub: 'ربما حُذفت المجموعة. اطلب من صديقك رابطاً جديداً.',
  },
};

export function renderJoinPage(o: { code: string; lang: 'en' | 'ar'; missing: boolean; group: { name: string; emoji: string; members: number } | null }) {
  const t = TEXT[o.lang];
  const g = o.group;
  const code = encodeURIComponent(o.code);
  const link = `${SITE}/join/${code}`;
  const title = g ? t.ogTitle(g.name) : t.ogGeneric;
  const intent = `intent://equisplit.ingenuitylabs.net/join/${code}#Intent;scheme=https;package=com.ingenuitylabsllc.freesplitapp;S.browser_fallback_url=${encodeURIComponent(PLAY)};end`;
  const main = o.missing
    ? `<div class="emoji">🔍</div><h1>${t.missing}</h1><p>${t.missingSub}</p>`
    : `<div class="emoji">${esc(g?.emoji || '🧾')}</div>
    ${g ? `<p class="over">${t.invited}</p><h1>${esc(g.name)}</h1><p class="count">${t.members(g.members)}</p>` : `<h1>${t.generic}</h1>`}
    <p>${t.sub}</p>`;
  return `<!DOCTYPE html>
<html lang="${o.lang}" dir="${o.lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>${esc(title)}</title>
<meta name="description" content="${t.ogBody}" />
<meta property="og:site_name" content="EquiSplit" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${link}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${t.ogBody}" />
<meta property="og:image" content="${SITE}/og.jpg" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="apple-itunes-app" content="app-id=6744609929, app-argument=${link}" />
<meta name="theme-color" content="#FFF8F1" />
<link rel="icon" href="/app-icon.png" />
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFF8F1;color:#1E1510;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
main{background:#fff;border-radius:28px;padding:32px 24px;max-width:420px;width:100%;text-align:center;box-shadow:0 10px 40px rgba(120,60,10,.09)}
.brand{display:flex;gap:8px;align-items:center;justify-content:center;font-weight:800;margin-bottom:22px}
.brand img{width:30px;height:30px;border-radius:8px}
.emoji{font-size:44px;width:88px;height:88px;border-radius:26px;background:#FBF0E6;display:flex;align-items:center;justify-content:center;margin:0 auto 16px}
h1{font-size:27px;line-height:1.2;letter-spacing:-.4px;overflow-wrap:anywhere}
p{color:#6F6259;margin-top:10px;line-height:1.5}
.over{margin:0 0 4px}.count{margin-top:4px;font-weight:600}
.btn{display:block;width:100%;margin-top:12px;padding:16px;border:0;border-radius:16px;font-family:inherit;font-weight:700;font-size:16px;line-height:1.2;text-decoration:none;cursor:pointer;background:#FFEBDB;color:#B84300}
.primary{background:#D9500A;color:#fff}
.btns{margin-top:22px}
.after{font-size:14px;margin-top:22px}
.code{margin-top:8px;font:800 24px ui-monospace,Menlo,monospace;letter-spacing:4px;background:#FBF0E6;border-radius:14px;padding:12px;direction:ltr;overflow-wrap:anywhere}
[hidden]{display:none}
</style>
</head>
<body>
<main>
  <div class="brand"><img src="/app-icon.png" alt="" />EquiSplit</div>
  ${main}
  <div class="btns">
    <a class="btn primary" id="ios" href="${IOS}">${t.ios}</a>
    <a class="btn primary" id="android" href="${PLAY}">${t.android}</a>
    <a class="btn" id="open" href="equisplit://join/${code}" hidden>${t.open}</a>
  </div>
  ${o.missing ? '' : `<p class="after">${t.after}</p><div class="code">${esc(o.code)}</div>
  <button class="btn" id="copy">${t.copy}</button>`}
</main>
<script>
(function () {
  var ua = navigator.userAgent || '', $ = function (id) { return document.getElementById(id); };
  var android = /android/i.test(ua), ios = /iphone|ipod|ipad/i.test(ua), missing = ${o.missing};
  if (android) {
    $('ios').hidden = true;
    // Opens the group in the app when it is installed, otherwise the Play Store.
    if (!missing) { $('android').href = ${JSON.stringify(intent)}; $('android').textContent = ${JSON.stringify(t.either)}; }
  }
  if (ios) { $('android').hidden = true; $('open').hidden = missing; }
  var copy = $('copy'), link = ${JSON.stringify(link)};
  if (copy) copy.onclick = function () {
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { copy.textContent = ${JSON.stringify(t.copied)}; }, function () { prompt('', link); });
  };
})();
</script>
</body>
</html>`;
}
