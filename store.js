/* store.js — хранилище данных сервера.
 * Режим 1 (по умолчанию): JSON-файлы в DATA_DIR (на бесплатном Render стираются при засыпании!).
 * Режим 2: внешняя база Upstash Redis (бесплатно) — переменные UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN.
 *   Данные не пропадают при перезапусках. Используется REST API (HTTPS), поэтому работает на любом хостинге.
 * Таблица = Map(id -> объект). После изменения вызывайте kv.touch(table, id) или kv.remove(table, id). */
'use strict';
const fs = require('fs');
const path = require('path');

function createStore({ dataDir, log, env, fetchImpl }) {
  env = env || process.env; log = log || (() => { });
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const url = (env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''), token = env.UPSTASH_REDIS_REST_TOKEN || '';
  const remote = !!(url && token && f);
  const tables = new Map();          // name -> Map
  const dirty = new Map();           // name -> Set(id)
  let timer = null, flushing = Promise.resolve(), fileOk = false;
  try { if (dataDir) { fs.mkdirSync(dataDir, { recursive: true }); fileOk = true; } } catch (e) { log('Каталог данных недоступен:', e.message); }

  async function call(cmds, ms) {      // pipeline: [[ 'HSET', k, f, v ], ...]
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms || 15000);
    try {
      const r = await f(url + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds), signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(tm); }
  }
  const key = name => 'chess:' + name;

  /** Загружает таблицу целиком в переданный Map. */
  async function load(name, map) {
    tables.set(name, map);
    if (remote) {
      try {
        const out = await call([['HGETALL', key(name)]], 30000);
        const arr = (out && out[0] && out[0].result) || [];
        for (let i = 0; i + 1 < arr.length; i += 2) { try { map.set(arr[i], JSON.parse(arr[i + 1])); } catch (e) { /* битая запись */ } }
        log('Из Upstash загружено «' + name + '»: ' + map.size);
      } catch (e) { log('ОШИБКА чтения Upstash (' + name + '):', e.message); throw e; }
    } else if (fileOk) {
      const file = path.join(dataDir, name + '.json');
      try { if (fs.existsSync(file)) for (const o of JSON.parse(fs.readFileSync(file, 'utf8'))) if (o && o.id) map.set(o.id, o); } catch (e) { log('Не удалось прочитать ' + name + '.json:', e.message); }
    }
    return map;
  }
  function schedule() { if (!timer) { timer = setTimeout(() => { timer = null; flushing = flushing.then(flushNow).catch(() => { }); }, remote ? 1200 : 1500); if (timer.unref) timer.unref(); } }
  function touch(name, id) { let s = dirty.get(name); if (!s) dirty.set(name, s = new Set()); s.add(id); schedule(); }
  function remove(name, id) { touch(name, id); }
  async function flushNow() {
    const batch = new Map(dirty); dirty.clear();
    if (!batch.size) return;
    if (remote) {
      const cmds = [];
      for (const [name, ids] of batch) { const map = tables.get(name); if (!map) continue; for (const id of ids) { if (map.has(id)) cmds.push(['HSET', key(name), id, JSON.stringify(map.get(id))]); else cmds.push(['HDEL', key(name), id]); } }
      for (let i = 0; i < cmds.length; i += 200) {
        try { await call(cmds.slice(i, i + 200)); } catch (e) { log('ОШИБКА записи в Upstash:', e.message); for (const c of cmds.slice(i, i + 200)) { let s = dirty.get(c[1].slice(6)); if (!s) dirty.set(c[1].slice(6), s = new Set()); s.add(c[2]); } schedule(); }
      }
    } else if (fileOk) {
      for (const name of batch.keys()) {
        const map = tables.get(name); if (!map) continue;
        const file = path.join(dataDir, name + '.json');
        await new Promise(res => fs.writeFile(file + '.tmp', JSON.stringify(Array.from(map.values())), e => { if (e) return res(); fs.rename(file + '.tmp', file, () => res()); }));
      }
    }
  }
  async function flush() { if (timer) { clearTimeout(timer); timer = null; } flushing = flushing.then(flushNow).catch(() => { }); await flushing; }
  return { mode: remote ? 'upstash' : 'file', remote, load, touch, remove, flush, dir: dataDir };
}
module.exports = { createStore };
