// 장소마다 주소 하나. 글자를 미리 채워 보내서 공유 미리보기와 검색에 내용이 보인다.
import { gridNo, KINDS } from '../../src/geo.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bucket = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 32; };
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url), id = params.id, get = (p) => env.ASSETS.fetch(new URL(p, url)); let s = null, memos = [];
  if (/^[uko][\w-]{1,40}$/.test(id)) {
    if (id[0] === 'u') { if (env.DB) s = await env.DB.prepare('SELECT id,kind,lat,lng,name,body,addr,at FROM spots WHERE id=? AND hide=0').bind(id).first(); }
    else { const [l, b] = await Promise.all([get('/data/places.json').then((r) => r.json()), get(`/data/p/${bucket(id)}.json`).then((r) => r.json())]), p = l.find((x) => x[0] === id); if (p) s = { id, kind: p[1], lat: p[2], lng: p[3], name: p[4], addr: b[id]?.[0] || '', body: b[id]?.[1] || '', src: b[id]?.[2] }; }
    if (s && env.DB) memos = (await env.DB.prepare('SELECT body,nick FROM memos WHERE spot=? AND hide=0 ORDER BY id LIMIT 50').bind(id).all().catch(() => ({ results: [] }))).results;
  }
  let h = await get('/').then((r) => r.text()); const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (!s) return new Response(h.replace('content="index,follow"', 'content="noindex,follow"'), { status: 404, headers: { ...head, 'X-Robots-Tag': 'noindex, follow' } });
  const t = `${s.name} (${s.addr.split(' ').slice(0, 3).join(' ')}) - 트립마킹`, d = `${KINDS[s.kind]} · ${s.addr}. ${s.body}`.replace(/\s+/g, ' ').slice(0, 150), link = `https://tripmarking.com/spot/${id}`;
  // 검색에는 내용이 있는 곳만 보낸다. '메모'는 확인되지 않은 이야기라 빼 둔다.
  const index = s.kind !== 4 && s.body.length >= 40;
  h = h.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(t)}</title>`).replace(/(<meta (?:name|property)="(?:og:)?description" content=")[^"]*/g, (_, a) => a + esc(d)).replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + esc(t)).replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*/g, (_, a) => a + link);
  if (!index) h = h.replace('content="index,follow"', 'content="noindex,follow"');
  h = h.replace('data-s="peek" data-m="home"', 'data-s="half" data-m="spot"').replace('<section id="v-home">', '<section id="v-home" hidden>').replace('<section id="v-spot" hidden><!--SPOT-->', () => `<section id="v-spot"><div class="pad"><p class="tag">${KINDS[s.kind]}</p><h2>${esc(s.name)}</h2><p class="txt">${esc(s.body).replace(/\n/g, '<br>')}</p><dl id="addr"><div><dt>주소</dt><dd>${esc(s.addr)}</dd></div><div><dt>지점번호</dt><dd>${gridNo(s.lat, s.lng)}</dd></div><div><dt>좌표</dt><dd>${s.lat}, ${s.lng}</dd></div></dl><h3>메모</h3><ul class="memos">${memos.map((m) => `<li><p>${esc(m.body)}</p></li>`).join('')}</ul></div>`)
    .replace('<!--HEAD-->', () => `<script id="boot" type="application/json">${JSON.stringify({ ...s, body: s.body }).replace(/</g, '\\u003c')}</script>`);
  return new Response(h, { headers: head });
}
