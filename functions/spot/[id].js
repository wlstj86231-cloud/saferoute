// 장소마다 주소 하나. 글자를 미리 채워 보내서 공유 미리보기와 검색에 내용이 보인다.
import { gridNo, KINDS } from '../../src/geo.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bucket = (id, n = 32) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % n; };
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url), id = params.id, get = (p) => env.ASSETS.fetch(new URL(p, url)); let s = null, memos = [];
  if (/^[ukod][\w-]{1,40}$/.test(id)) {
    if (id[0] === 'u') { if (env.DB) s = await env.DB.prepare('SELECT id,kind,lat,lng,name,body,addr,at FROM spots WHERE id=? AND hide=0').bind(id).first(); }
    else if (id[0] === 'd') { const p = (await get(`/data/d/${bucket(id, 128)}.json`).then((r) => r.json()))[id]; if (p) s = { id, kind: p[5], lat: p[6], lng: p[7], name: p[8], addr: p[0], body: p[1], src: p[2], it: p[3], note: p[4], grp: p[9] }; }
    else { const [l, b] = await Promise.all([get('/data/places.json').then((r) => r.json()), get(`/data/p/${bucket(id)}.json`).then((r) => r.json())]), p = l.find((x) => x[0] === id); if (p) s = { id, kind: p[1], lat: p[2], lng: p[3], name: p[4], addr: b[id]?.[0] || '', body: b[id]?.[1] || '', src: b[id]?.[2] }; }
    if (s && env.DB) memos = (await env.DB.prepare('SELECT body,nick FROM memos WHERE spot=? AND hide=0 ORDER BY id LIMIT 50').bind(id).all().catch(() => ({ results: [] }))).results;
  }
  let h = await get('/').then((r) => r.text()); const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (!s) return new Response(h.replace('content="index,follow"', 'content="noindex,follow"'), { status: 404, headers: { ...head, 'X-Robots-Tag': 'noindex, follow' } });
  const t = `${s.name} (${s.addr.split(' ').slice(0, 3).join(' ')}) - 트립마킹`, d = `${KINDS[s.kind]} · ${s.addr}. ${s.body}`.replace(/\s+/g, ' ').slice(0, 150), link = `https://tripmarking.com/spot/${id}`;
  // 검색에는 내용이 있는 곳만 보낸다. '메모'는 확인되지 않은 이야기라 빼 둔다.
  // 동네마다 모은 발굴 목록(근거가 기사 묶음이 아닌 것)은 서로 비슷한 쪽이라 검색에 내지 않는다.
  const index = s.kind !== 4 && s.body.length >= (id[0] === 'd' ? 30 : 40) && (id[0] !== 'd' || Array.isArray(s.src)), it = s.it || [], src = Array.isArray(s.src) ? s.src : [];
  h = h.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(t)}</title>`).replace(/(<meta (?:name|property)="(?:og:)?description" content=")[^"]*/g, (_, a) => a + esc(d)).replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + esc(t)).replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*/g, (_, a) => a + link);
  if (!index) h = h.replace('content="index,follow"', 'content="noindex,follow"');
  h = h.replace('data-s="peek" data-m="home"', 'data-s="half" data-m="spot"').replace('<section id="v-home">', '<section id="v-home" hidden>').replace('<section id="v-spot" hidden><!--SPOT-->', () => `<section id="v-spot"><div class="pad"><p class="tag">${KINDS[s.kind]}${s.grp ? ` · ${s.grp}` : ''}</p><h2>${esc(s.name)}</h2><p class="txt">${esc(s.body).replace(/\n/g, '<br>')}</p><dl id="addr"><div><dt>주소</dt><dd>${esc(s.addr)}</dd></div><div><dt>지점번호</dt><dd>${gridNo(s.lat, s.lng)}</dd></div><div><dt>좌표</dt><dd>${s.lat}, ${s.lng}</dd></div></dl>${s.note ? `<p class="by">${esc(s.note)}</p>` : ''}${it.length ? `<h3>발굴 기록 ${it.length}</h3><ul class="digs">${it.slice(0, 100).map((x) => `<li><b>${x[0]}</b><span>${esc(x[1])}<small>유물 ${x[2].toLocaleString()}점</small></span></li>`).join('')}</ul>` : ''}${src.length ? `<p class="by">근거: ${src.map((x) => `<a href="${esc(x[1])}" rel="noopener">${esc(x[0])}</a>`).join(', ')}</p>` : ''}<h3>메모</h3><ul class="memos">${memos.map((m) => `<li><p>${esc(m.body)}</p></li>`).join('')}</ul></div>`)
    .replace('<!--HEAD-->', () => `<script id="boot" type="application/json">${JSON.stringify({ ...s, it: undefined }).replace(/</g, '\\u003c')}</script>`);
  return new Response(h, { headers: head });
}
