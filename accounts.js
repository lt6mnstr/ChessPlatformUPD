/* accounts.js — аккаунты, почта с кодом, защита ников, сессии, админ-панель, поддержка. */
'use strict';
const crypto = require('crypto');
const support = require('./support.js');

const CATS = ['bullet', 'blitz', 'rapid', 'classical', 'chess960'];
const START_ELO = { 100: 1, 300: 1, 500: 1, 900: 1, 1500: 1 };
const NICK_RE = /^[A-Za-z0-9_.\-А-Яа-яЁёІіЇїЄєҐґ]{6,20}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const CODE_TTL = 30 * 60 * 1000, TOKEN_TTL = 180 * 864e5;
const RESERVED = ['chessplatform', 'admin', 'administrator', 'moderator', 'support', 'system', 'root', 'staff', 'owner', 'chesscom', 'lichess', 'stockfish', 'guest', 'gость'];
const LOOK = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'к': 'k', 'м': 'm', 'н': 'h', 'т': 't', 'в': 'b', 'і': 'i', 'ї': 'i', 'ѕ': 's', 'ј': 'j', 'ё': 'e', 'ь': 'b' };

function createAccounts(ctx) {
  const { store, reg, mailer, log, env, cleanAvatar, cleanBio, isOnline, kick, clamp, online } = ctx;
  const accounts = new Map(), tickets = new Map(), broadcasts = new Map(), adminlog = new Map();
  const nickIdx = new Map(), keyIdx = new Map(), emailIdx = new Map(), tokIdx = new Map();
  const codes = new Map(), regTokens = new Map(), rl = new Map(), loginTries = new Map();
  const adminNick = ctx.adminNick || env.ADMIN_NICK || 'ChessPlatform';
  const adminPw = ctx.adminPassword != null ? ctx.adminPassword : env.ADMIN_PASSWORD || '';
  const fetchImpl = ctx.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const RATE_MULT = Number(env.RATE_MULT) || 1;
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
  const rid = n => crypto.randomBytes(n).toString('hex');

  // ------------------------------------------------------------ ник / почта
  function nickKey(n) {
    let s = String(n || '').normalize('NFKC').toLowerCase();
    s = s.replace(/[а-яёіїѕј]/g, c => LOOK[c] || c).replace(/[_.\-\s]/g, '');
    return s.replace(/0/g, 'o').replace(/[1il]/g, 'l').replace(/rn/g, 'm').replace(/vv/g, 'w');
  }
  const emailKey = e => {
    e = String(e || '').trim().toLowerCase(); const m = /^([^@]+)@(.+)$/.exec(e); if (!m) return e;
    let [, u, d] = m; if (d === 'googlemail.com') d = 'gmail.com'; if (d === 'gmail.com') u = u.split('+')[0].replace(/\./g, ''); return u + '@' + d;
  };
  const RESERVED_KEYS = new Set(RESERVED.map(nickKey));
  function nickCheck(nm, internal) {
    nm = String(nm || '').trim();
    if (nm.length < 6) return { ok: false, free: false, reason: 'Минимум 6 символов' };
    if (!NICK_RE.test(nm)) return { ok: false, free: false, reason: 'Только буквы, цифры, _ . - (6–20 символов)' };
    const k = nickKey(nm);
    if (!internal && (RESERVED_KEYS.has(k) || k === nickKey(adminNick))) return { ok: true, free: false, reason: 'Этот ник зарезервирован' };
    const owner = keyIdx.get(k);
    if (owner) return { ok: true, free: false, reason: (accounts.get(owner) || {}).nick.toLowerCase() === nm.toLowerCase() ? 'Ник уже занят' : 'Ник слишком похож на занятый' };
    return { ok: true, free: true, reason: '' };
  }
  // ------------------------------------------------------------ безопасность
  const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
  function pwOk(a, pw) { try { return typeof pw === 'string' && crypto.timingSafeEqual(Buffer.from(hashPw(pw, a.salt), 'hex'), Buffer.from(a.hash, 'hex')); } catch (e) { return false; } }
  function limit(key, max, ms) {
    const now = Date.now(); let r = rl.get(key);
    if (!r || now - r.t > ms) { r = { t: now, n: 0 }; rl.set(key, r); if (rl.size > 5000) for (const [k, v] of rl) if (now - v.t > ms) rl.delete(k); }
    return ++r.n <= max * RATE_MULT;
  }
  function newToken(a) {
    const t = rid(24), h = sha(t), now = Date.now();
    a.toks = (a.toks || []).filter(x => x.exp > now); a.toks.push({ h, exp: now + TOKEN_TTL }); if (a.toks.length > 8) a.toks.shift();
    tokIdx.set(h, a.id); touch(a); return t;
  }
  function byToken(t) {
    if (!t) return null; const a = accounts.get(tokIdx.get(sha(t))); if (!a) return null;
    const rec = (a.toks || []).find(x => x.h === sha(t)); if (!rec || rec.exp < Date.now()) return null; return a;
  }
  const touch = a => store.touch('accounts', a.id);
  const cleanLine = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, n);
  function pub(a) {
    const prem = a.premium && a.premium.until > Date.now() ? { tier: a.premium.tier, until: a.premium.until } : null;
    return { id: a.id, nick: a.nick, email: a.email || '', emailVerified: !!a.emailVerified, startElo: a.startElo, first: a.first || '', last: a.last || '', country: a.country || '', location: a.location || '', emoji: a.emoji || '', bio: a.bio || '', avatar: a.avatar || null, created: a.created, views: a.views || 0, admin: !!a.admin, premium: prem, demoBlocked: !!a.demoBlocked };
  }
  function indexAcc(a) { keyIdx.set(nickKey(a.nick), a.id); nickIdx.set(a.nick.toLowerCase(), a.id); if (a.email) emailIdx.set(emailKey(a.email), a.id); for (const t of a.toks || []) tokIdx.set(t.h, a.id); }
  function unindexAcc(a) { for (const [k, v] of [...nickIdx]) if (v === a.id) nickIdx.delete(k); for (const [k, v] of [...keyIdx]) if (v === a.id) keyIdx.delete(k); for (const [k, v] of [...emailIdx]) if (v === a.id) emailIdx.delete(k); for (const [k, v] of [...tokIdx]) if (v === a.id) tokIdx.delete(k); }
  function audit(by, act, target, detail) {
    const id = Date.now().toString(36) + rid(2); adminlog.set(id, { id, ts: Date.now(), by, act, target: target || '', detail: detail || '' }); store.touch('adminlog', id);
    if (adminlog.size > 300) { const old = [...adminlog.values()].sort((x, y) => x.ts - y.ts).slice(0, adminlog.size - 300); old.forEach(o => { adminlog.delete(o.id); store.remove('adminlog', o.id); }); }
  }
  function notice(a, n) { a.inbox = a.inbox || []; a.inbox.push(Object.assign({ id: rid(5), ts: Date.now() }, n)); if (a.inbox.length > 60) a.inbox.shift(); touch(a); }
  function applyFields(a, m) {
    if (m.first !== undefined) a.first = cleanLine(m.first, 30);
    if (m.last !== undefined) a.last = cleanLine(m.last, 30);
    if (m.country !== undefined) a.country = /^[A-Z]{2}$/.test(m.country) ? m.country : '';
    if (m.location !== undefined) a.location = cleanLine(m.location, 40);
    if (m.emoji !== undefined) a.emoji = cleanLine(m.emoji, 8);
    if (m.bio !== undefined) a.bio = cleanBio(m.bio);
    if (m.avatar !== undefined) { const av = cleanAvatar(m.avatar); if (av) a.avatar = av; }
    const p = reg.get(a.id); if (p) { p.avatar = a.avatar || p.avatar; p.bio = a.bio || ''; p.first = a.first; p.last = a.last; p.country = a.country; p.location = a.location; p.emoji = a.emoji; store.touch('players', a.id); }
    touch(a);
  }

  // ------------------------------------------------------------ коды на почту
  async function sendCodeFor(kind, email, lang, ip) {
    const ek = emailKey(email), ck = kind + ':' + ek, now = Date.now();
    if (!EMAIL_RE.test(email)) return { status: 400, body: { ok: false, error: 'email', message: 'Некорректная почта' } };
    if (!limit('mail-ip:' + ip, 12, 3600e3) || !limit('mail-em:' + ek, 6, 3600e3)) return { status: 429, body: { ok: false, error: 'rate', message: 'Слишком много запросов, попробуйте позже' } };
    const prev = codes.get(ck); if (prev && now - prev.sent < 60e3) return { status: 429, body: { ok: false, error: 'cooldown', wait: Math.ceil((60e3 - (now - prev.sent)) / 1000), message: 'Повторно код можно запросить через минуту' } };
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'), salt = rid(8);
    try { await mailer.sendCode(email, code, lang, kind === 'reset' ? 'reset' : 'reg'); }
    catch (e) { log('Не удалось отправить письмо:', e.message); return { status: 502, body: { ok: false, error: 'mail', message: 'Не удалось отправить письмо. Проверьте адрес или попробуйте позже' } }; }
    codes.set(ck, { hash: sha(code + salt), salt, exp: now + CODE_TTL, tries: 0, sent: now });
    return { body: { ok: true, mail: true, ttl: CODE_TTL / 1000 } };
  }
  function checkCode(kind, email, code) {
    const ck = kind + ':' + emailKey(email), c = codes.get(ck);
    if (!c || c.exp < Date.now()) return 'Код истёк — запросите новый';
    if (c.tries >= 5) { codes.delete(ck); return 'Слишком много неверных попыток — запросите новый код'; }
    c.tries++;
    if (!/^\d{6}$/.test(String(code || '')) || sha(String(code) + c.salt) !== c.hash) return 'Неверный код (осталось попыток: ' + (5 - c.tries) + ')';
    codes.delete(ck); return '';
  }

  // ------------------------------------------------------------ основной API
  const bad = (status, error, message, extra) => ({ status, body: Object.assign({ ok: false, error, message }, extra || {}) });
  async function api(kind, m, ip) {
    ip = ip || '?'; m = m || {};
    const lang = ['ru', 'en', 'uk'].includes(m.lang) ? m.lang : 'ru';
    switch (kind) {
      case 'reg/start': {
        if (!mailer.enabled) return { body: { ok: true, mail: false } };
        const email = String(m.email || '').trim();
        if (EMAIL_RE.test(email) && emailIdx.has(emailKey(email))) return bad(409, 'email_taken', 'Эта почта уже зарегистрирована. Войдите или восстановите пароль');
        return sendCodeFor('reg', email, lang, ip);
      }
      case 'reg/verify': {
        const email = String(m.email || '').trim(); if (!limit('ver-ip:' + ip, 40, 3600e3)) return bad(429, 'rate', 'Слишком много попыток');
        const e = checkCode('reg', email, m.code); if (e) return bad(400, 'code', e);
        const t = rid(18); regTokens.set(t, { ek: emailKey(email), email, exp: Date.now() + CODE_TTL }); return { body: { ok: true, regToken: t } };
      }
      case 'register': {
        if (!limit('reg-ip:' + ip, 10, 3600e3)) return bad(429, 'rate', 'Слишком много регистраций с этого адреса, попробуйте позже');
        const nm = String(m.nick || '').trim(), c = nickCheck(nm);
        if (!c.ok) return bad(400, 'nick', c.reason);
        if (!c.free) return bad(409, 'taken', c.reason);
        if (typeof m.password !== 'string' || m.password.length < 6 || m.password.length > 100) return bad(400, 'password', 'Пароль: минимум 6 символов');
        const se = Number(m.startElo); if (!START_ELO[se]) return bad(400, 'elo', 'Выберите начальный уровень');
        let email = '', verified = false;
        if (mailer.enabled) {
          const rt = regTokens.get(String(m.regToken || '')); if (!rt || rt.exp < Date.now()) return bad(400, 'regtoken', 'Подтвердите почту заново');
          if (emailIdx.has(rt.ek)) return bad(409, 'email_taken', 'Эта почта уже зарегистрирована');
          email = rt.email; verified = true;
        } else if (m.email) { email = cleanLine(m.email, 80); if (!EMAIL_RE.test(email)) return bad(400, 'email', 'Некорректная почта'); if (emailIdx.has(emailKey(email))) return bad(409, 'email_taken', 'Эта почта уже зарегистрирована'); }
        // проверка и вставка — синхронно, гонок нет
        const c2 = nickCheck(nm); if (!c2.free) return bad(409, 'taken', c2.reason);
        const salt = rid(16);
        const a = { id: 'a' + rid(9), nick: nm, salt, hash: hashPw(m.password, salt), email, emailVerified: verified, startElo: se, created: Date.now(), views: 0, toks: [], inbox: [] };
        accounts.set(a.id, a); indexAcc(a); if (m.regToken) regTokens.delete(m.regToken);
        const p = { id: a.id, name: nm, avatar: null, bio: '', created: a.created, seen: a.created, r: {}, recent: [], start: se }; reg.set(a.id, p); store.touch('players', a.id);
        const t = newToken(a); return { body: { ok: true, token: t, account: pub(a) } };
      }
      case 'login': {
        const id = String(m.nick || '').trim().toLowerCase(), key = 'login:' + id;
        if (!limit('login-ip:' + ip, 40, 600e3)) return bad(429, 'rate', 'Слишком много попыток, подождите');
        const lt = loginTries.get(key) || { n: 0, t: 0 };
        if (lt.n >= 8 && Date.now() - lt.t < 60e3) return bad(429, 'rate', 'Слишком много попыток, подождите минуту');
        const aid = id.includes('@') ? emailIdx.get(emailKey(id)) : nickIdx.get(id);
        const a = accounts.get(aid);
        if (!a || !pwOk(a, m.password)) { loginTries.set(key, { n: lt.n + 1, t: Date.now() }); return bad(401, 'creds', 'Неверный ник/почта или пароль'); }
        if (a.banned && (!a.banned.until || a.banned.until > Date.now())) return bad(403, 'banned', 'Аккаунт заблокирован' + (a.banned.reason ? ': ' + a.banned.reason : ''), { banned: true });
        loginTries.delete(key); const t = newToken(a); return { body: { ok: true, token: t, account: pub(a) } };
      }
      case 'logout': { const a = byToken(m.token); if (a) { const h = sha(m.token); a.toks = a.toks.filter(x => x.h !== h); tokIdx.delete(h); touch(a); } return { body: { ok: true } }; }
      case 'profile': {
        const a = byToken(m.token); if (!a) return bad(401, 'auth', 'Войдите заново');
        applyFields(a, m); return { body: { ok: true, account: pub(a) } };
      }
      case 'me': {
        const a = byToken(m.token); if (!a) return bad(401, 'auth', 'Сессия недействительна');
        if (a.banned && (!a.banned.until || a.banned.until > Date.now())) return bad(403, 'banned', 'Аккаунт заблокирован' + (a.banned.reason ? ': ' + a.banned.reason : ''), { banned: true });
        const ack = Array.isArray(m.ack) ? m.ack.map(String) : [];
        if (ack.length && a.inbox && a.inbox.length) { a.inbox = a.inbox.filter(n => !ack.includes(n.id)); touch(a); }
        const since = Number(m.since) || 0, bc = [...broadcasts.values()].filter(b => b.ts > since).sort((x, y) => x.ts - y.ts).slice(-10);
        const mine = [...tickets.values()].filter(t => t.accId === a.id && t.userUnread).length;
        const p = reg.get(a.id); if (p) { p.seen = Date.now(); }
        return { body: { ok: true, account: pub(a), notices: (a.inbox || []).slice(0, 30), broadcasts: bc, tickets: mine, now: Date.now() } };
      }
      case 'delete': {
        const a = byToken(m.token); if (!a) return bad(401, 'auth', 'Войдите заново');
        if (a.admin) return bad(403, 'admin', 'Служебный аккаунт нельзя удалить');
        if (!pwOk(a, m.password)) return bad(401, 'creds', 'Неверный пароль');
        removeAccount(a); return { body: { ok: true } };
      }
      case 'reset/start': {
        if (!mailer.enabled) return bad(501, 'nomail', 'Восстановление по почте недоступно: почта на сервере не настроена. Напишите в поддержку.');
        const email = String(m.email || '').trim();
        if (!emailIdx.has(emailKey(email))) { if (!limit('mail-ip:' + ip, 12, 3600e3)) return bad(429, 'rate', 'Слишком много запросов'); return { body: { ok: true, mail: true, ttl: CODE_TTL / 1000 } }; }  // не раскрываем наличие
        return sendCodeFor('reset', email, lang, ip);
      }
      case 'reset/finish': {
        const email = String(m.email || '').trim(), a = accounts.get(emailIdx.get(emailKey(email)));
        if (!limit('ver-ip:' + ip, 40, 3600e3)) return bad(429, 'rate', 'Слишком много попыток');
        if (typeof m.password !== 'string' || m.password.length < 6 || m.password.length > 100) return bad(400, 'password', 'Пароль: минимум 6 символов');
        const e = checkCode('reset', email, m.code); if (e || !a) return bad(400, 'code', e || 'Неверный код');
        if (a.admin) return bad(403, 'admin', 'Для служебного аккаунта пароль задаётся на сервере');
        a.salt = rid(16); a.hash = hashPw(m.password, a.salt); a.toks = []; for (const [k, v] of [...tokIdx]) if (v === a.id) tokIdx.delete(k); touch(a);
        const t = newToken(a); return { body: { ok: true, token: t, account: pub(a) } };
      }
      case 'admin': return admin(m, ip);
      case 'support/ask': return supportAsk(m, ip, lang);
      case 'support/ticket': return supportTicket(m, ip);
      case 'support/my': {
        const a = byToken(m.token); if (!a) return bad(401, 'auth', 'Войдите заново');
        const list = [...tickets.values()].filter(t => t.accId === a.id).sort((x, y) => y.upd - x.upd).slice(0, 20).map(t => ({ id: t.id, subject: t.subject, status: t.status, upd: t.upd, msgs: t.msgs }));
        let changed = false; for (const t of tickets.values()) if (t.accId === a.id && t.userUnread) { t.userUnread = false; store.touch('tickets', t.id); changed = true; }
        return { body: { ok: true, tickets: list, changed } };
      }
      case 'support/reply': {
        const a = byToken(m.token); const t = tickets.get(String(m.id || '')); if (!a || !t || t.accId !== a.id) return bad(404, 'nf', 'Обращение не найдено');
        if (!limit('tk-reply:' + a.id, 20, 3600e3)) return bad(429, 'rate', 'Слишком много сообщений');
        t.msgs.push({ from: 'user', text: cleanLine(m.text, 1000), ts: Date.now() }); t.status = 'open'; t.upd = Date.now(); t.adminUnread = true; store.touch('tickets', t.id); return { body: { ok: true } };
      }
    }
    return bad(404, 'unknown', '');
  }
  function removeAccount(a) {
    unindexAcc(a); accounts.delete(a.id); store.remove('accounts', a.id);
    if (reg.has(a.id)) { reg.delete(a.id); store.remove('players', a.id); }
    kick(a.id, 'deleted');
  }

  // ------------------------------------------------------------ поддержка
  async function supportAsk(m, ip, lang) {
    if (!limit('ask-ip:' + ip, 30, 600e3)) return bad(429, 'rate', 'Слишком много вопросов, подождите несколько минут');
    const q = cleanLine(m.message, 800); if (q.length < 2) return bad(400, 'empty', 'Напишите вопрос');
    const faq = support.answerFaq(q, lang);
    let text = await support.askAI(env, fetchImpl, q, m.history, lang), source = 'ai';
    if (!text) { source = 'faq'; text = faq ? faq.text : support.DEFAULT_REPLY[lang] || support.DEFAULT_REPLY.ru; }
    return { body: { ok: true, answer: text, source, suggestTicket: source === 'faq' && !faq } };
  }
  function supportTicket(m, ip) {
    const a = byToken(m.token);
    if (!limit('tk-ip:' + ip, 6, 3600e3)) return bad(429, 'rate', 'Слишком много обращений, попробуйте позже');
    const text = cleanLine(m.message, 1500); if (text.length < 5) return bad(400, 'empty', 'Опишите проблему подробнее');
    const contact = cleanLine(m.contact, 100); if (!a && !EMAIL_RE.test(contact)) return bad(400, 'contact', 'Укажите почту, чтобы мы могли ответить');
    const id = 't' + rid(4), now = Date.now();
    tickets.set(id, { id, ts: now, upd: now, accId: a ? a.id : null, nick: a ? a.nick : '(гость)', contact: a ? a.email : contact, subject: cleanLine(m.subject, 80) || text.slice(0, 50), status: 'open', msgs: [{ from: 'user', text, ts: now }], adminUnread: true, userUnread: false });
    store.touch('tickets', id); if (tickets.size > 1500) { const old = [...tickets.values()].filter(t => t.status === 'closed').sort((x, y) => x.upd - y.upd)[0]; if (old) { tickets.delete(old.id); store.remove('tickets', old.id); } }
    return { body: { ok: true, id } };
  }

  // ------------------------------------------------------------ админ-панель
  const findAcc = m => accounts.get(m.id) || accounts.get(nickIdx.get(String(m.nick || '').trim().toLowerCase()));
  async function admin(m, ip) {
    const a = byToken(m.token); if (!a || !a.admin) return bad(403, 'forbidden', 'Нет доступа');
    const act = String(m.action || ''), target = () => { const t = findAcc(m); return t; };
    const NF = bad(404, 'nf', 'Игрок не найден');
    const ok = (extra, tgt, detail, logIt) => { if (logIt) audit(a.nick, act, tgt, detail); return { body: Object.assign({ ok: true }, extra || {}) }; };
    switch (act) {
      case 'stats': return ok({ accounts: accounts.size, online: online(), openTickets: [...tickets.values()].filter(t => t.status === 'open').length, banned: [...accounts.values()].filter(x => x.banned).length, premium: [...accounts.values()].filter(x => x.premium && x.premium.until > Date.now()).length, mail: mailer.enabled, mailProvider: mailer.provider, storage: store.mode, ai: !!(env.GEMINI_API_KEY || env.DEEPSEEK_API_KEY) ? (env.GEMINI_API_KEY ? 'gemini' : 'deepseek') : '' });
      case 'users': {
        const q = String(m.q || '').trim().toLowerCase(), page = Math.max(0, Number(m.page) || 0);
        const all = [...accounts.values()].filter(x => !q || x.nick.toLowerCase().includes(q) || (x.email || '').includes(q) || x.id === q).sort((x, y) => y.created - x.created);
        return ok({ total: all.length, page, users: all.slice(page * 30, page * 30 + 30).map(summary) });
      }
      case 'user': { const t = target(); if (!t) return NF; return ok({ user: Object.assign(summary(t), { first: t.first, last: t.last, country: t.country, location: t.location, bio: t.bio, ratings: (reg.get(t.id) || {}).r || {}, recent: (reg.get(t.id) || {}).recent || [], emailVerified: !!t.emailVerified }) }); }
      case 'ban': {
        const t = target(); if (!t) return NF; if (t.admin) return bad(403, 'admin', 'Администратора нельзя банить');
        const hrs = Number(m.hours) > 0 ? Number(m.hours) : 0;
        t.banned = { reason: cleanLine(m.reason, 120), at: Date.now(), by: a.nick, until: hrs ? Date.now() + hrs * 3600e3 : 0 }; touch(t); kick(t.id, 'banned'); return ok({}, t.nick, t.banned.reason + (hrs ? ' (' + hrs + ' ч)' : ''), true);
      }
      case 'unban': { const t = target(); if (!t) return NF; t.banned = null; touch(t); return ok({}, t.nick, '', true); }
      case 'elo': {
        const t = target(); if (!t) return NF; if (t.admin) return bad(403, 'admin', 'Служебный аккаунт');
        const val = Number(m.value); if (!isFinite(val)) return bad(400, 'value', 'Введите число');
        const mode = m.mode === 'add' ? 'add' : 'set', cat = m.cat === 'all' || !m.cat ? 'all' : String(m.cat);
        let p = reg.get(t.id); if (!p) { p = { id: t.id, name: t.nick, r: {}, recent: [], created: t.created, seen: t.created, start: t.startElo }; reg.set(t.id, p); }
        for (const c of (cat === 'all' ? CATS : CATS.includes(cat) ? [cat] : [])) { const R = p.r[c] || (p.r[c] = { r: p.start || t.startElo || 1000, g: 0, w: 0, l: 0, d: 0, peak: p.start || 1000 }); R.r = clamp(Math.round(mode === 'add' ? R.r + val : val), 100, 3500); R.peak = Math.max(R.peak, R.r); }
        store.touch('players', t.id);
        notice(t, { kind: 'elo', title: 'Рейтинг изменён администратором', text: (mode === 'add' ? (val >= 0 ? '+' : '') + Math.round(val) : 'Новое значение: ' + Math.round(val)) + ' Эло (' + (cat === 'all' ? 'все режимы' : cat) + ')', cmd: { t: 'elo', cat, mode, value: Math.round(val) } });
        return ok({}, t.nick, cat + ' ' + mode + ' ' + val, true);
      }
      case 'premium': {
        const t = target(); if (!t) return NF; const tier = ['premium', 'plus', 'free'].includes(m.tier) ? m.tier : 'premium', days = clamp(Number(m.days) || 30, 1, 3650);
        if (tier === 'free') { t.premium = null; t.demoBlocked = true; notice(t, { kind: 'premium', title: 'Premium', text: 'Подписка отключена администратором' }); }
        else { t.premium = { tier, until: Date.now() + days * 864e5 }; t.demoBlocked = false; notice(t, { kind: 'premium', title: 'Premium', text: 'Администратор выдал вам ' + (tier === 'plus' ? 'Premium Plus' : 'Premium') + ' на ' + days + ' дн.' }); }
        touch(t); return ok({}, t.nick, tier + ' ' + days, true);
      }
      case 'notify': {
        const text = cleanLine(m.text, 500); if (!text) return bad(400, 'empty', 'Пустое сообщение');
        if (m.nick === 'all' || m.all) { const id = rid(5); broadcasts.set(id, { id, ts: Date.now(), text, title: cleanLine(m.title, 60), by: a.nick }); store.touch('broadcasts', id); if (broadcasts.size > 30) { const o = [...broadcasts.values()].sort((x, y) => x.ts - y.ts)[0]; broadcasts.delete(o.id); store.remove('broadcasts', o.id); } return ok({}, 'ВСЕМ', text, true); }
        const t = target(); if (!t) return NF; notice(t, { kind: 'msg', title: cleanLine(m.title, 60) || 'Сообщение от администрации', text }); return ok({}, t.nick, text, true);
      }
      case 'kick': { const t = target(); if (!t) return NF; kick(t.id, 'kicked'); return ok({}, t.nick, '', true); }
      case 'delete': { const t = target(); if (!t) return NF; if (t.admin) return bad(403, 'admin', 'Служебный аккаунт'); const n = t.nick; removeAccount(t); return ok({}, n, '', true); }
      case 'resetpw': { const t = target(); if (!t) return NF; if (t.admin) return bad(403, 'admin', 'Служебный аккаунт'); if (typeof m.password !== 'string' || m.password.length < 6) return bad(400, 'password', 'Минимум 6 символов'); t.salt = rid(16); t.hash = hashPw(m.password, t.salt); t.toks = []; for (const [k, v] of [...tokIdx]) if (v === t.id) tokIdx.delete(k); touch(t); kick(t.id, 'password'); return ok({}, t.nick, '', true); }
      case 'verify': { const t = target(); if (!t) return NF; t.emailVerified = true; touch(t); return ok({}, t.nick, '', true); }
      case 'tickets': return ok({ tickets: [...tickets.values()].filter(t => m.status === 'all' || t.status === (m.status || 'open')).sort((x, y) => y.upd - x.upd).slice(0, 60) });
      case 'ticket_reply': {
        const t = tickets.get(String(m.id || '')); if (!t) return NF; const text = cleanLine(m.text, 1500); if (!text) return bad(400, 'empty', 'Пустое сообщение');
        t.msgs.push({ from: 'admin', text, ts: Date.now() }); t.upd = Date.now(); t.userUnread = true; t.adminUnread = false; if (m.close) t.status = 'closed'; store.touch('tickets', t.id);
        const acc = accounts.get(t.accId); if (acc) notice(acc, { kind: 'msg', title: 'Ответ поддержки', text });
        else if (mailer.enabled && EMAIL_RE.test(t.contact || '')) mailer.send(t.contact, 'Ответ поддержки Chess Platform', text, '<p>' + text.replace(/[<>&]/g, '') + '</p>').catch(() => { });
        return ok({}, t.id, text.slice(0, 60), true);
      }
      case 'ticket_close': { const t = tickets.get(String(m.id || '')); if (!t) return NF; t.status = m.open ? 'open' : 'closed'; store.touch('tickets', t.id); return ok({}, t.id, '', true); }
      case 'log': return ok({ log: [...adminlog.values()].sort((x, y) => y.ts - x.ts).slice(0, 80) });
    }
    return bad(404, 'unknown', 'Неизвестное действие');
  }
  const summary = t => { const p = reg.get(t.id) || {}; return { id: t.id, nick: t.nick, email: t.email || '', created: t.created, seen: p.seen || 0, online: isOnline(t.id), startElo: t.startElo, premium: t.premium && t.premium.until > Date.now() ? t.premium : null, banned: t.banned && (!t.banned.until || t.banned.until > Date.now()) ? t.banned : null, admin: !!t.admin, rating: p.r ? Object.fromEntries(Object.entries(p.r).map(([c, v]) => [c, v.r])) : {} }; };

  // ------------------------------------------------------------ интеграция с сервером
  /** Проверка токена в hello. null — гость; {banned} — заблокирован; иначе аккаунт */
  function authHello(token) {
    const a = byToken(token); if (!a) return null;
    if (a.banned && (!a.banned.until || a.banned.until > Date.now())) return { banned: a.banned };
    return a;
  }
  async function init() {
    await store.load('players', reg); await store.load('accounts', accounts); await store.load('tickets', tickets); await store.load('broadcasts', broadcasts); await store.load('adminlog', adminlog);
    for (const a of accounts.values()) indexAcc(a);
    if (adminPw) {
      const id = 'aadmin000000000000'; let a = accounts.get(id);
      if (!a) { a = { id, nick: adminNick, admin: true, startElo: 1500, created: Date.now(), views: 0, toks: [], inbox: [], emailVerified: true, email: String(env.ADMIN_EMAIL || '').toLowerCase() }; accounts.set(id, a); indexAcc(a); }
      if (!a.salt || !pwOk(a, adminPw)) { a.salt = rid(16); a.hash = hashPw(adminPw, a.salt); a.toks = []; touch(a); }
      if (a.nick !== adminNick) { unindexAcc(a); a.nick = adminNick; } if (!a.email && env.ADMIN_EMAIL) { a.email = String(env.ADMIN_EMAIL).toLowerCase(); a.emailVerified = true; touch(a); } a.admin = true; indexAcc(a);
      if (!reg.has(id)) { reg.set(id, { id, name: adminNick, r: {}, recent: [], created: a.created, seen: a.created, start: 1500 }); store.touch('players', id); }
    } else log('ADMIN_PASSWORD не задан — служебный аккаунт ' + adminNick + ' отключён.');
    // имена в реестре — как у аккаунтов
    for (const a of accounts.values()) { const p = reg.get(a.id); if (p) p.name = a.nick; }
  }
  return { init, api, nickCheck, authHello, byToken, accounts, tickets, pub, notice, touch, bump(id) { const a = accounts.get(id); if (a) { a.views = (a.views || 0) + 1; touch(a); } }, get: id => accounts.get(id), adminNick, nickKey };
}
module.exports = { createAccounts, CATS };
