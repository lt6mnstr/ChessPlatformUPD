/* support.js — поддержка: база знаний (работает без интернета/ключей) + бесплатная ИИ-модель (Gemini или DeepSeek).
 * ИИ получает ту же базу знаний в системной инструкции, поэтому отвечает по типичным проблемам платформы.
 * Если ключа нет, лимит бесплатной квоты исчерпан или API недоступен — отвечает база знаний, а при необходимости
 * предлагается создать обращение администратору. */
'use strict';

const KB = [
  { id: 'nick_taken', k: ['ник занят', 'is taken', 'занят', 'уже занят', 'nickname taken', 'nick taken', 'username taken', 'нік зайнятий', 'зайнятий', 'похож'],
    ru: 'Ник должен быть уникальным. Если система пишет «занят» или «слишком похож на занятый» — выберите другой: добавьте цифры или слово. Похожие ники (например, с русскими буквами вместо латинских, 0 вместо O, l вместо I) тоже считаются занятыми. Минимум 6 символов: буквы, цифры, _ . -',
    en: 'A nickname must be unique. If it says "taken" or "too similar to a taken one", choose another: add digits or a word. Look-alike nicknames (Cyrillic letters instead of Latin, 0 instead of O, l instead of I) also count as taken. Minimum 6 characters: letters, digits, _ . -',
    uk: 'Нік має бути унікальним. Якщо пише «зайнятий» або «надто схожий на зайнятий» — оберіть інший: додайте цифри або слово. Схожі ніки (кириличні літери замість латинських, 0 замість O, l замість I) теж вважаються зайнятими. Мінімум 6 символів: літери, цифри, _ . -' },
  { id: 'no_code', k: ['код', 'не приходит', 'письмо', 'почта', 'не пришел', 'не пришёл', 'code', 'email', 'not received', 'verification', 'spam', 'лист', 'не приходить', 'пошта', 'спам', 'код підтвердження'],
    ru: 'Код приходит на почту в течение 1–2 минут и действует 30 минут. Проверьте папку «Спам» и «Промоакции», убедитесь, что адрес написан без ошибок. Повторно запросить код можно через 60 секунд. Если код не приходит совсем — напишите в поддержку (кнопка «Написать администратору»), указав почту.',
    en: 'The code arrives by email within 1–2 minutes and is valid for 30 minutes. Check the Spam/Promotions folder and make sure the address has no typos. You can request a new code after 60 seconds. If it never arrives, contact the administrator (button below) and include your email.',
    uk: 'Код надходить на пошту протягом 1–2 хвилин і діє 30 хвилин. Перевірте папку «Спам» і чи правильно вказано адресу. Повторно запросити код можна через 60 секунд. Якщо код не надходить зовсім — напишіть адміністратору (кнопка нижче) і вкажіть пошту.' },
  { id: 'login_lost', k: ['не могу войти', 'слетает', 'выкидывает', 'каждый раз', 'авторизац', 'не сохраняется', 'разлогин', 'login', 'logged out', 'cannot log in', "can't log in", 'не можу увійти', 'вилітає', 'авторизація'],
    ru: 'Вход сохраняется на устройстве. Если приходится входить заново: 1) не очищайте данные сайта/браузера; 2) не открывайте приложение в режиме инкогнито; 3) убедитесь, что вы входите ТЕМ ЖЕ ником и паролем — вход возможен и по почте. Забыли пароль — нажмите «Забыли пароль?» в окне входа, на почту придёт код.',
    en: 'Your login is stored on the device. If you must log in again: 1) do not clear site/browser data; 2) do not use incognito mode; 3) make sure you use the same nickname and password (email login also works). Forgot the password? Press "Forgot password?" in the login window and a code will be emailed.',
    uk: 'Вхід зберігається на пристрої. Якщо доводиться входити знову: 1) не очищайте дані сайту/браузера; 2) не використовуйте режим інкогніто; 3) входьте тим самим ніком і паролем (можна й за поштою). Забули пароль — натисніть «Забули пароль?», на пошту прийде код.' },
  { id: 'forgot_pw', k: ['забыл пароль', 'забыли пароль', 'сброс пароля', 'восстановить', 'forgot', 'reset password', 'забув пароль', 'скинути пароль'],
    ru: 'В окне входа нажмите «Забыли пароль?», введите почту, привязанную к аккаунту, затем 6-значный код из письма и новый пароль.',
    en: 'In the login window press "Forgot password?", enter the email linked to your account, then the 6-digit code from the email and a new password.',
    uk: 'У вікні входу натисніть «Забули пароль?», введіть пошту акаунта, потім 6-значний код з листа та новий пароль.' },
  { id: 'online_wait', k: ['онлайн', 'не находит', 'ищет соперника', 'долго', 'поиск', 'опонент', 'opponent', 'finding', 'matchmaking', 'search for opponent', 'сервер спит', 'шукає', 'суперник'],
    ru: 'Для онлайн-игры нужен аккаунт (гости играют только с ботами). Бесплатный сервер «засыпает» без активности — первое подключение может занять до минуты. Сыграть можно только с живым игроком: если сейчас никто не ищет игру, поиск продлится, пока не появится соперник. Попросите друга тоже нажать «Найти соперника» или создайте комнату и отправьте ссылку.',
    en: 'Online play needs an account (guests can only play bots). The free server sleeps when idle — the first connection can take up to a minute. You are matched only with real players: if nobody is searching, the search continues until someone appears. Ask a friend to press "Find opponent" too, or create a room and send the link.',
    uk: 'Для онлайн-гри потрібен акаунт (гості грають лише з ботами). Безкоштовний сервер «засинає» без активності — перше підключення може тривати до хвилини. Гра можлива лише з живою людиною: якщо ніхто не шукає гру, пошук триває. Попросіть друга теж натиснути «Знайти суперника» або створіть кімнату й надішліть посилання.' },
  { id: 'guest', k: ['гость', 'гостевой', 'без регистрации', 'guest', 'анализ недоступен', 'анализ закрыт', 'гість', 'без реєстрації'],
    ru: 'Гость может играть против ботов и на одном устройстве. Анализ партий, онлайн-игра, турниры, лидерборд и профили игроков доступны после регистрации (это бесплатно).',
    en: 'A guest can play bots and local games. Game analysis, online play, tournaments, the leaderboard and player profiles need a (free) account.',
    uk: 'Гість може грати з ботами та на одному пристрої. Аналіз партій, онлайн-гра, турніри, лідерборд і профілі гравців доступні після (безкоштовної) реєстрації.' },
  { id: 'elo', k: ['эло', 'рейтинг', 'elo', 'rating', 'стартовый', 'начальный', 'рейтинг не', 'рейтинг змін'],
    ru: 'При регистрации вы выбираете уровень: Новичок 100, Начинающий 300, Любитель 500, Профессионал 900, Турнирный игрок 1500 Эло. Победы дают больше очков, чем поражения отнимают. Рейтинг ведётся отдельно по Блицу, Пуле, Рапиду и Классике. Если рейтинг изменила администрация, вы получите уведомление.',
    en: 'At registration you pick a level: Beginner 100, 300, 500, 900 or Tournament player 1500 Elo. Wins give more points than losses take. Ratings are kept separately for Blitz, Bullet, Rapid and Classical. If an administrator changed your rating you get a notification.',
    uk: 'Під час реєстрації ви обираєте рівень: 100, 300, 500, 900 або Турнірний гравець 1500 Ело. Перемоги дають більше очок, ніж забирають поразки. Рейтинг окремий для Бліцу, Кулі, Рапіду та Класики. Якщо рейтинг змінила адміністрація, ви отримаєте сповіщення.' },
  { id: 'premium', k: ['премиум', 'premium', 'подписка', 'subscription', 'оплата', 'платный', 'преміум', 'підписка'],
    ru: 'Premium в этой версии демонстрационный: оплата не подключена. Тариф может выдать администратор. Откройте раздел «Премиум», чтобы посмотреть возможности.',
    en: 'Premium in this version is a demo: payments are not connected. An administrator can grant it. Open the Premium section to see features.',
    uk: 'Premium у цій версії демонстраційний: оплата не підключена. Тариф може видати адміністратор. Відкрийте розділ «Преміум», щоб побачити можливості.' },
  { id: 'banned', k: ['бан', 'забанили', 'заблокирован', 'blocked', 'banned', 'ban', 'заблокований', 'забанено'],
    ru: 'Аккаунт блокируется за нарушения (читы, оскорбления, мошенничество). Если вы считаете блокировку ошибкой — создайте обращение администратору через форму ниже и укажите ник.',
    en: 'Accounts are blocked for violations (cheating, abuse, fraud). If you think it is a mistake, create a ticket for the administrator using the form below and include your nickname.',
    uk: 'Акаунт блокують за порушення (чити, образи, шахрайство). Якщо вважаєте блокування помилкою — створіть звернення до адміністратора і вкажіть нік.' },
  { id: 'stockfish', k: ['stockfish', 'стокфиш', 'движок', 'engine', 'анализ не работает', 'не загружается движок', 'двигун'],
    ru: 'Сильный движок Stockfish загружается из интернета. Без интернета включается встроенный (слабее). Проверьте соединение и обновите страницу. В приложении для Android/Windows интернет тоже нужен для первой загрузки движка.',
    en: 'The strong Stockfish engine is downloaded from the internet. Offline, the built-in (weaker) engine is used. Check your connection and reload. The Android/Windows apps also need internet for the first engine download.',
    uk: 'Потужний рушій Stockfish завантажується з інтернету. Офлайн працює вбудований (слабший). Перевірте з’єднання й оновіть сторінку.' },
  { id: 'video', k: ['видео', 'ролик', 'не воспроизводится', 'ошибка 153', 'video', 'youtube', 'error 153', 'відео', 'не відтворюється'],
    ru: 'Видео и эфиры работают только когда сайт открыт по адресу https:// (например, ваш сайт на Render) или в приложении. При открытии файла index.html с диска YouTube показывает ошибку 153. Откройте сайт по ссылке.',
    en: 'Videos and streams work only when the site is opened over https:// (e.g. your Render URL) or in the app. Opening index.html from disk gives YouTube error 153. Open the site by its link.',
    uk: 'Відео та ефіри працюють лише коли сайт відкрито за адресою https:// або в застосунку. Якщо відкрити index.html з диска, YouTube показує помилку 153.' },
  { id: 'slow', k: ['долго грузится', 'тормозит', 'лагает', 'сервер не отвечает', 'slow', 'lag', 'не отвечает', 'повільно', 'не відповідає', 'проснуться', 'спит'],
    ru: 'Бесплатный сервер засыпает после 15 минут без активности и просыпается около минуты. Подождите и повторите. Если проблема постоянная — проверьте интернет и обновите страницу.',
    en: 'The free server sleeps after 15 minutes idle and takes about a minute to wake. Wait and retry. If it persists, check your connection and reload.',
    uk: 'Безкоштовний сервер засинає після 15 хвилин без активності й прокидається приблизно за хвилину. Зачекайте й повторіть.' },
  { id: 'delete', k: ['удалить аккаунт', 'удаление', 'delete account', 'видалити акаунт', 'удалить учётную', 'удалить учетную'],
    ru: 'Профиль → шестерёнка → «Удалить аккаунт». Потребуется пароль. Ник освободится, данные удалятся безвозвратно.',
    en: 'Profile → gear → "Delete account". Your password is required. The nickname is released and data is deleted permanently.',
    uk: 'Профіль → шестерня → «Видалити акаунт». Потрібен пароль. Нік звільниться, дані видаляться безповоротно.' },
  { id: 'language', k: ['язык', 'language', 'english', 'українська', 'мова', 'перевод', 'translate'],
    ru: 'Язык меняется в Настройки → Язык: русский, English, українська. Крупные обучающие тексты (уроки, описания дебютов) пока на русском.',
    en: 'Change the language in Settings → Language: Russian, English, Ukrainian. Large learning texts (lessons, opening descriptions) are still in Russian.',
    uk: 'Мову можна змінити в Налаштування → Мова. Великі навчальні тексти (уроки, описи дебютів) поки російською.' },
  { id: 'cheat', k: ['читер', 'чит', 'cheater', 'cheating', 'жалоба', 'report', 'скарга'],
    ru: 'Пожаловаться на игрока можно через обращение администратору: укажите ник нарушителя и номер/время партии.',
    en: 'To report a player, create a ticket for the administrator with the player\'s nickname and the game time.',
    uk: 'Поскаржитись на гравця можна через звернення до адміністратора: вкажіть нік порушника та час партії.' },
  { id: 'apk', k: ['apk', 'exe', 'установить', 'приложение', 'android', 'windows', 'install', 'застосунок', 'встановити'],
    ru: 'Приложения для Android (APK) и Windows (EXE) собираются из того же сайта. Они подключаются к тому же серверу, поэтому аккаунт и рейтинг общие.',
    en: 'The Android (APK) and Windows (EXE) apps are built from the same site and use the same server, so your account and rating are shared.',
    uk: 'Застосунки Android (APK) і Windows (EXE) збираються з того ж сайту й підключаються до того ж сервера — акаунт і рейтинг спільні.' },
];

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
function answerFaq(msg, lang) {
  const q = norm(msg); let best = null, bs = 0;
  for (const e of KB) { let s = 0; for (const k of e.k) if (q.includes(norm(k))) s += norm(k).length > 4 ? 2 : 1; if (s > bs) { bs = s; best = e; } }
  if (!best || bs < 1) return null;
  return { id: best.id, text: best[lang] || best.ru };
}
const DEFAULT_REPLY = {
  ru: 'Не нашёл точного ответа. Опишите проблему подробнее (что нажимали и что произошло) или нажмите «Написать администратору» — он ответит вам.',
  en: 'I could not find an exact answer. Describe the problem in more detail (what you pressed and what happened) or press "Contact administrator".',
  uk: 'Не знайшов точної відповіді. Опишіть проблему детальніше (що натискали і що сталося) або натисніть «Написати адміністратору».',
};
function systemPrompt(lang) {
  const L = { ru: 'русском', en: 'English', uk: 'українською' }[lang] || 'русском';
  return 'Ты — помощник поддержки шахматной платформы Chess Platform (аналог Chess.com: игра с ботами, онлайн-партии, анализ, дебюты, задачи, обучение, турниры, лидерборд, ChessTV). ' +
    'Отвечай кратко (до 6 предложений), дружелюбно, на языке пользователя (по умолчанию: ' + L + '). Опирайся ТОЛЬКО на базу знаний ниже; если ответа там нет — честно скажи, что не знаешь, и предложи нажать «Написать администратору». ' +
    'Никогда не проси пароль и коды. Не придумывай функции. Не обещай возврат денег (платежей нет, премиум демонстрационный). Правила: ник от 6 символов, уникальный, не меняется; гости не могут анализировать/играть онлайн; код на почту действует 30 минут; бесплатный сервер просыпается до минуты.\n\nБАЗА ЗНАНИЙ:\n' +
    KB.map(e => '- [' + e.id + '] ' + e.ru).join('\n');
}
async function askAI(env, f, message, history, lang) {
  const gk = env.GEMINI_API_KEY, dk = env.DEEPSEEK_API_KEY;
  if (!f || (!gk && !dk && !env.SUPPORT_AI_URL)) return null;
  const msgs = (Array.isArray(history) ? history : []).slice(-8).map(m => ({ role: m.role === 'bot' ? 'assistant' : 'user', text: String(m.text || '').slice(0, 600) }));
  msgs.push({ role: 'user', text: String(message).slice(0, 800) });
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
  try {
    let r, text = '';
    if (gk || env.SUPPORT_AI_URL) {
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const u = env.SUPPORT_AI_URL || ('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(gk));
      r = await f(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt(lang) }] }, contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })), generationConfig: { maxOutputTokens: 400, temperature: 0.3 } }) });
      if (!r.ok) return null;
      const j = await r.json(); text = (((j.candidates || [])[0] || {}).content || {}).parts; text = text ? text.map(p => p.text || '').join('') : '';
    } else {
      r = await f('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + dk }, signal: ctl.signal, body: JSON.stringify({ model: env.DEEPSEEK_MODEL || 'deepseek-chat', max_tokens: 400, temperature: 0.3, messages: [{ role: 'system', content: systemPrompt(lang) }].concat(msgs.map(m => ({ role: m.role, content: m.text }))) }) });
      if (!r.ok) return null;
      const j = await r.json(); text = (((j.choices || [])[0] || {}).message || {}).content || '';
    }
    text = String(text).trim().slice(0, 1500);
    return text || null;
  } catch (e) { return null; } finally { clearTimeout(tm); }
}
module.exports = { KB, answerFaq, askAI, DEFAULT_REPLY, systemPrompt };
