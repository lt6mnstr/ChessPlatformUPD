/* defaults.js — значения по умолчанию (переменные окружения Render, если заданы, главнее). ДЕРЖИТЕ РЕПОЗИТОРИЙ PRIVATE! */
'use strict';
const D = {
  UPSTASH_REDIS_REST_URL: 'https://flexible-sole-153411.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'gQAAAAAAAldDAAIgcDFmZTcyOWFlZGJkMDE0N2ZlYTBiZjA0Yzg5ZDhlYzQ5NQ',
  ADMIN_NICK: 'ChessPlatform',
  ADMIN_PASSWORD: 'REZZKA12345',
  ADMIN_EMAIL: 'lt6monstter@gmail.com',
  MAIL_FROM: 'lt6monstter@gmail.com',
  // BREVO_API_KEY: 'вставьте сюда ключ Brevo (xkeysib-...)',
};
for (const k in D) if (!process.env[k]) process.env[k] = D[k];
