// 제보·메모 저장소. 가입이 없으므로 글마다 지우기 열쇠(token)를 쓴 사람의 브라우저에만 준다.
// 접속 주소(IP)는 그대로 저장하지 않는다. 날마다 바뀌는 임의 값과 섞은 해시만 저장하고, 그 값은 이틀 뒤 지운다.
import { findRegion, REPORT, TUNNEL, refuse } from '../../src/geo.js';

const DAY = 86400000, HIDE_AT = 3, LIMIT = { spots: 15, memos: 80, flags: 30 };
const out = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', ...h } });
class Bad extends Error { constructor(m, s = 400) { super(m); this.s = s; } }
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const rnd = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const same = async (a, b) => (await sha('x' + a)) === (await sha('x' + b));
const text = (v, min, max, what) => { const t = String(v ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\n{3,}/g, '\n\n').trim(); if (t.length < min) throw new Bad(`${what}: ${min}자 이상 적어 주세요.`); if (t.length > max) throw new Bad(`${what}: ${max}자까지 적을 수 있습니다.`); return t; };

async function who(req, db) {
  const day = new Date().toISOString().slice(0, 10); let r = await db.prepare('SELECT v FROM salts WHERE day=?').bind(day).first();
  if (!r) { await db.batch([db.prepare('INSERT OR IGNORE INTO salts(day,v) VALUES(?,?)').bind(day, rnd(16)), db.prepare('DELETE FROM salts WHERE day<?').bind(new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10))]); r = await db.prepare('SELECT v FROM salts WHERE day=?').bind(day).first(); }
  return (await sha(r.v + (req.headers.get('CF-Connecting-IP') || 'local'))).slice(0, 24);
}
async function limit(db, table, ip) {
  const r = await db.prepare(`SELECT COUNT(*) n, MAX(at) t FROM ${table} WHERE ip=? AND at>?`).bind(ip, Date.now() - DAY).first();
  if (r.n >= LIMIT[table]) throw new Bad('하루에 올릴 수 있는 수를 넘었습니다. 내일 다시 올려 주세요.', 429); if (r.t && Date.now() - r.t < 5000) throw new Bad('조금 뒤에 다시 눌러 주세요.', 429);
}
const asset = (env, url, p) => env.ASSETS.fetch(new URL(p, url)).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });

export async function onRequest({ request: req, env, params }) {
  const url = new URL(req.url), path = (params.path || []), [a, id, sub] = path, m = req.method, db = env.DB;
  try {
    if (!['spots', 'memos', 'flag', 'manage'].includes(a)) return out({ ok: false, error: 'not found' }, 404);
    if (!db) return out({ error: '제보 저장소가 아직 켜지지 않았습니다.' }, 503);
    let body = {};
    if (m !== 'GET') {
      const o = req.headers.get('Origin'); if (o && new URL(o).host !== url.host) throw new Bad('이 사이트에서만 보낼 수 있습니다.', 403);
      if (m === 'POST') { if (+req.headers.get('Content-Length') > 20000) throw new Bad('글이 너무 깁니다.', 413); body = await req.json().catch(() => { throw new Bad('글을 읽지 못했습니다.'); }); if (body.site) throw new Bad('올릴 수 없는 글입니다.'); }
    }
    if (a === 'spots' && !id && m === 'GET') {
      const r = await db.prepare('SELECT s.id,s.kind,s.lat,s.lng,s.name,s.at,(SELECT COUNT(*) FROM memos m WHERE m.spot=s.id AND m.hide=0) n FROM spots s WHERE s.hide=0 ORDER BY s.at DESC LIMIT 20000').all();
      return out({ spots: r.results.map((x) => [x.id, x.kind, x.lat, x.lng, x.name, x.n, x.at]) });
    }
    if (a === 'spots' && !id && m === 'POST') {
      let kind = body.kind; const lat = +body.lat, lng = +body.lng;
      if (!Number.isInteger(kind) || kind < 0 || kind >= REPORT) throw new Bad('어떤 곳인지 골라 주세요.'); if (!(lat > 32 && lat < 39.5 && lng > 123 && lng < 133)) throw new Bad('우리나라 땅 위를 골라 주세요.');
      const name = text(body.name, 2, 30, '이름').replace(/\n/g, ' '), memo = text(body.body, 5, 1500, '메모'), nick = text(body.nick, 0, 12, '별명').replace(/\n/g, ' '), no = refuse(name + '\n' + memo + '\n' + nick); if (no) throw new Bad(no);
      if (TUNNEL.test(name + memo)) kind = 4;                       // 확인할 수 없는 이야기는 메모로만 둔다
      const addr = await findRegion(await asset(env, url, '/data/adm.json'), (c) => asset(env, url, `/data/adm/${c}.json`), lat, lng); if (!addr) throw new Bad('우리나라 땅 위를 골라 주세요.');
      const ip = await who(req, db); await limit(db, 'spots', ip); const nid = 'u' + rnd(5), token = rnd(16), p = [+lat.toFixed(6), +lng.toFixed(6)];
      await db.prepare('INSERT INTO spots(id,kind,lat,lng,name,body,nick,addr,token,ip,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(nid, kind, ...p, name, memo, nick, addr, await sha(token), ip, Date.now()).run();
      return out({ id: nid, token, kind, lat: p[0], lng: p[1] }, 201);
    }
    if (a === 'spots' && /^[ukod][\w-]{1,40}$/.test(id || '')) {
      if (!sub && m === 'GET') {
        const [s, l] = await db.batch([db.prepare('SELECT id,kind,lat,lng,name,body,nick,addr,at FROM spots WHERE id=? AND hide=0').bind(id), db.prepare('SELECT id,body,nick,at FROM memos WHERE spot=? AND hide=0 ORDER BY id LIMIT 300').bind(id)]);
        if (id[0] === 'u' && !s.results[0]) return out({ error: '없는 곳입니다.' }, 404); return out({ spot: s.results[0] || null, memos: l.results });
      }
      if (!sub && m === 'DELETE') {
        const r = await db.prepare('SELECT token FROM spots WHERE id=?').bind(id).first(); if (!r || !(await same(r.token, await sha(req.headers.get('X-Token') || '')))) throw new Bad('올린 사람만 지울 수 있습니다.', 403);
        await db.batch([db.prepare('DELETE FROM memos WHERE spot=?').bind(id), db.prepare('DELETE FROM spots WHERE id=?').bind(id), db.prepare('DELETE FROM flags WHERE target=?').bind(id)]); return out({ ok: 1 });
      }
      if (sub === 'memos' && m === 'POST') {
        if (id[0] === 'u' && !(await db.prepare('SELECT 1 FROM spots WHERE id=? AND hide=0').bind(id).first())) throw new Bad('없는 곳입니다.', 404);
        const memo = text(body.body, 2, 500, '메모'), nick = text(body.nick, 0, 12, '별명').replace(/\n/g, ' '), no = refuse(memo + '\n' + nick); if (no) throw new Bad(no);
        const ip = await who(req, db); await limit(db, 'memos', ip); const token = rnd(16);
        const r = await db.prepare('INSERT INTO memos(spot,body,nick,token,ip,at) VALUES(?,?,?,?,?,?) RETURNING id').bind(id, memo, nick, await sha(token), ip, Date.now()).first(); return out({ id: r.id, token }, 201);
      }
    }
    if (a === 'memos' && /^\d+$/.test(id || '') && m === 'DELETE') {
      const r = await db.prepare('SELECT token FROM memos WHERE id=?').bind(+id).first(); if (!r || !(await same(r.token, await sha(req.headers.get('X-Token') || '')))) throw new Bad('쓴 사람만 지울 수 있습니다.', 403);
      await db.prepare('DELETE FROM memos WHERE id=?').bind(+id).run(); return out({ ok: 1 });
    }
    if (a === 'flag' && m === 'POST') {
      const t = String(body.target || ''), memo = /^m\d+$/.test(t); if (!memo && !/^u[0-9a-f]{10}$/.test(t)) throw new Bad('신고할 글을 찾지 못했습니다.'); const why = text(body.why, 1, 40, '이유'), ip = await who(req, db);
      const c = await db.prepare('SELECT COUNT(*) n FROM flags WHERE ip=? AND at>?').bind(ip, Date.now() - DAY).first(); if (c.n >= LIMIT.flags) throw new Bad('오늘 신고할 수 있는 수를 넘었습니다.', 429);
      const r = await db.prepare('INSERT OR IGNORE INTO flags(target,ip,why,at) VALUES(?,?,?,?)').bind(t, ip, why, Date.now()).run();
      if (r.meta.changes) await db.prepare(`UPDATE ${memo ? 'memos' : 'spots'} SET flags=flags+1, hide=CASE WHEN hide=0 AND flags+1>=${HIDE_AT} THEN 1 ELSE hide END WHERE id=?`).bind(memo ? +t.slice(1) : t).run(); return out({ ok: 1 });
    }
    if (a === 'manage') {                                            // 운영자 화면 /manage/ 에서만 쓴다
      let key = ''; try { key = decodeURIComponent(req.headers.get('X-Key') || ''); } catch {} if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 8 || !(await same(env.ADMIN_KEY, key))) throw new Bad('열쇠가 맞지 않습니다.', 403);
      if (m === 'GET') { const [s, l, f] = await db.batch([db.prepare('SELECT id,kind,name,body,nick,addr,at,flags,hide FROM spots ORDER BY flags>0 DESC, at DESC LIMIT 300'), db.prepare('SELECT id,spot,body,nick,at,flags,hide FROM memos ORDER BY flags>0 DESC, at DESC LIMIT 300'), db.prepare('SELECT target,why,at FROM flags ORDER BY at DESC LIMIT 300')]); return out({ spots: s.results, memos: l.results, flags: f.results }); }
      const t = String(body.target || ''), memo = t[0] === 'm', tb = memo ? 'memos' : 'spots', k = memo ? +t.slice(1) : t;
      if (body.do === 'hide') await db.prepare(`UPDATE ${tb} SET hide=2 WHERE id=?`).bind(k).run(); else if (body.do === 'show') await db.batch([db.prepare(`UPDATE ${tb} SET hide=0, flags=0 WHERE id=?`).bind(k), db.prepare('DELETE FROM flags WHERE target=?').bind(t)]);
      else if (body.do === 'delete') await db.batch([db.prepare(`DELETE FROM ${tb} WHERE id=?`).bind(k), db.prepare('DELETE FROM flags WHERE target=?').bind(t), ...(memo ? [] : [db.prepare('DELETE FROM memos WHERE spot=?').bind(k)])]); else throw new Bad('모르는 일입니다.'); return out({ ok: 1 });
    }
    return out({ ok: false, error: 'not found' }, 404);
  } catch (e) { if (e instanceof Bad) return out({ error: e.message }, e.s); console.error(e); return out({ error: '잠시 문제가 생겼습니다. 조금 뒤 다시 해 주세요.' }, 500); }
}
