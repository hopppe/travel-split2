// Transactional email through Resend. Configured by RESEND_API_KEY and RESEND_FROM.
export const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM);

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.RESEND_FROM, to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function resetEmail(link: string, lang: 'en' | 'ar') {
  const ar = lang === 'ar';
  const subject = ar ? 'إعادة تعيين كلمة مرور EquiSplit' : 'Reset your EquiSplit password';
  const lines = ar
    ? ['طلبت إعادة تعيين كلمة المرور لحسابك في EquiSplit.', 'تعيين كلمة مرور جديدة', 'ينتهي الرابط خلال ساعة. إذا لم تطلب ذلك فتجاهل هذه الرسالة.']
    : ['Someone asked to reset the password for your EquiSplit account.', 'Set a new password', 'The link works for one hour. If this wasn’t you, ignore this email.'];
  const html = `<div dir="${ar ? 'rtl' : 'ltr'}" style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;padding:24px;color:#14151f">
<h2 style="margin:0 0 12px">EquiSplit</h2><p>${esc(lines[0])}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#D9500A;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">${esc(lines[1])}</a></p>
<p style="color:#666;font-size:14px">${esc(lines[2])}</p></div>`;
  return { subject, html, text: `${lines[0]}\n\n${lines[1]}: ${link}\n\n${lines[2]}` };
}
