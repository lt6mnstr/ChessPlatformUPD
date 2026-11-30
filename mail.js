/* mail.js — отправка писем по HTTPS (Brevo или Resend). SMTP на бесплатных хостингах заблокирован, поэтому API.
 *   Brevo:  BREVO_API_KEY + MAIL_FROM (подтверждённый отправитель) [+ MAIL_FROM_NAME]
 *   Resend: RESEND_API_KEY + MAIL_FROM
 *   Для тестов: MAIL_API_URL — адрес, куда POST'ится письмо в формате Brevo. */
'use strict';
function createMailer({ env, log, fetchImpl }) {
  env = env || process.env; log = log || (() => { });
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const from = env.MAIL_FROM || '', fromName = env.MAIL_FROM_NAME || 'Chess Platform';
  const provider = env.MAIL_API_URL ? 'test' : env.BREVO_API_KEY ? 'brevo' : env.RESEND_API_KEY ? 'resend' : '';
  const enabled = !!(provider && f && from);
  async function send(to, subject, text, html) {
    if (!enabled) throw new Error('Почта не настроена');
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    try {
      let r;
      if (provider === 'resend') r = await f('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: fromName + ' <' + from + '>', to: [to], subject, text, html }), signal: ctl.signal });
      else r = await f(provider === 'test' ? env.MAIL_API_URL : 'https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY || 'test', accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ sender: { name: fromName, email: from }, to: [{ email: to }], subject, textContent: text, htmlContent: html }), signal: ctl.signal });
      if (!r.ok) { let b = ''; try { b = (await r.text()).slice(0, 200); } catch (e) { /* */ } throw new Error('почтовый сервис ответил ' + r.status + ' ' + b); }
      return true;
    } finally { clearTimeout(tm); }
  }
  const T = {
    ru: { sub: 'Код подтверждения: ', hi: 'Ваш код подтверждения', ttl: 'Код действует 30 минут. Если вы не запрашивали код — просто проигнорируйте письмо.', reset: 'Сброс пароля' },
    en: { sub: 'Verification code: ', hi: 'Your verification code', ttl: 'The code is valid for 30 minutes. If you did not request it, just ignore this email.', reset: 'Password reset' },
    uk: { sub: 'Код підтвердження: ', hi: 'Ваш код підтвердження', ttl: 'Код дійсний 30 хвилин. Якщо ви його не запитували — просто проігноруйте лист.', reset: 'Скидання пароля' },
  };
  async function sendCode(to, code, lang, kind) {
    const t = T[lang] || T.ru, title = kind === 'reset' ? t.reset : t.hi;
    const text = title + ': ' + code + '\n\n' + t.ttl;
    const html = '<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border:1px solid #d9c3a0;border-radius:12px;background:#fbf6ee"><h2 style="margin:0 0 12px;color:#4a2f18">♞ Chess Platform</h2><p style="color:#333">' + title + ':</p><p style="font-size:34px;letter-spacing:8px;font-weight:800;color:#2b1a0c;margin:8px 0 16px">' + code + '</p><p style="color:#666;font-size:13px">' + t.ttl + '</p></div>';
    return send(to, t.sub + code, text, html);
  }
  return { enabled, provider, send, sendCode };
}
module.exports = { createMailer };
