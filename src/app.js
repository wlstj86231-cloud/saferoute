import { TripMap, lngX, latY, xLng, yLat, FONT } from './map.js';
import { gridNo, parsePoint, findRegion, KINDS, TUNNEL, refuse } from './geo.js';
import { VWORLD_KEY } from './config.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const COLOR = ['#1f2d27', '#b3301a', '#b87400', '#0b6f69', '#2f5fc4', '#6f3aa0', '#b01f66'];
const ICON = ['M5 20v-7a7 7 0 0 1 14 0v7h-4.4v-5.6a2.6 2.6 0 0 0-5.2 0V20z', 'M3.6 11.4 12 4.6l3 2.4-2 3 2.6 2.6L14 16l2 4H5.6v-7.4zM17 8.6l3.4 2.8-2 1.2V20h-1.2l-1.4-4 1.6-3.6-2-2.2z', 'M12 4.6l8.4 6.8-2 1.2V20H5.6v-7.4l-2-1.2zM9.6 12.6V16h4.8v-3.4z', '', 'M6 6.4h12v2.2H6zM6 10.9h12v2.2H6zM6 15.4h7.6v2.2H6z', 'M8.4 3.6h7.2v2.2l-1.3 1.7c2.8 1 4.5 3.1 4.5 5.8 0 3-1.5 5.3-3.4 7.1H8.6c-1.9-1.8-3.4-4.1-3.4-7.1 0-2.7 1.7-4.8 4.5-5.8L8.4 5.8zM7.3 12.3v1.9h9.4v-1.9z', 'M7.2 5h9.6l4.2 5.2L12 20.4 3 10.2zM8.3 11.1l3.7 5.6 3.7-5.6z'];
const svgIcon = (k) => (k === 3 ? '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="18.4" text-anchor="middle" font-size="18" font-weight="800" fill="currentColor">?</text></svg>' : `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ICON[k]}"/></svg>`);
const phone = () => innerWidth < 820;

// ---------- 자료 ----------
const json = (u, o) => fetch(u, o).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || '지금은 연결할 수 없습니다.'); return d; });
const V = document.documentElement.dataset.v, once = new Map();
const data = (n) => { if (!once.has(n)) { const p = json(`/data/${n}.json?v=${V}`); p.catch(() => once.delete(n)); once.set(n, p); } return once.get(n); };
const bucket = (id, n = 32) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % n; };
const region = async (lat, lng) => findRegion(await data('adm'), (c) => data('adm/' + c), lat, lng);
let jn = 0;
const vworld = (path, q) => new Promise((ok, no) => {
  const cb = '_vw' + ++jn, s = document.createElement('script'), end = (f, v) => { clearTimeout(t); s.remove(); window[cb] = () => {}; f(v); };
  const t = setTimeout(() => end(no, new Error('시간 초과')), 6000);
  window[cb] = (d) => end(ok, d.response); s.onerror = () => end(no, new Error('연결 실패'));
  s.src = `https://api.vworld.kr/req/${path}?` + new URLSearchParams({ version: '2.0', crs: 'epsg:4326', format: 'json', key: VWORLD_KEY, ...q, callback: cb }); document.head.append(s);
});
const addrCache = new Map();
async function exactAddress(lat, lng) {
  if (!VWORLD_KEY) return {}; const k = lat.toFixed(5) + lng.toFixed(5); if (addrCache.has(k)) return addrCache.get(k);
  try { const r = await vworld('address', { service: 'address', request: 'getAddress', type: 'both', point: `${lng},${lat}` }), o = {}; for (const x of r.result || []) o[x.type] = x.text; addrCache.set(k, o); return o; } catch { return {}; }
}

// ---------- 지도 ----------
const vw = (n, e) => (z, x, y) => `https://xdworld.vworld.kr/2d/${n}/service/${z}/${x}/${y}.${e}`;
const LAYERS = { map: [{ id: 'b', url: vw('Base', 'png'), bg: '#e9ece4' }], sat: [{ id: 's', url: vw('Satellite', 'jpeg'), bg: '#2b332d' }, { id: 'h', url: vw('Hybrid', 'png') }] };
const sprites = new Map(); let glyphs;
function sprite(k, big, dpr) {
  const key = k + (big ? 'b' : 's') + dpr; let c = sprites.get(key); if (c) return c;
  const r = big ? 15 : 11, S = (r + 4) * 2; c = document.createElement('canvas'); c.width = c.height = Math.ceil(S * dpr); c.s = S;
  const g = c.getContext('2d'); g.scale(dpr, dpr); g.translate(S / 2, S / 2);
  g.fillStyle = 'rgba(10,20,14,.22)'; g.beginPath(); g.arc(0, 1.4, r + 0.6, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = COLOR[k]; g.beginPath(); g.arc(0, 0, r - 2, 0, 7); g.fill();
  const q = (r - 2) / 12 * 0.86; g.scale(q, q); g.fillStyle = '#fff';
  if (k === 3) { g.font = '800 19px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('?', 0, 6.8); } else { g.translate(-12, -12.4); g.fill((glyphs ||= ICON.map((d) => new Path2D(d)))[k], 'evenodd'); }
  sprites.set(key, c); return c;
}
function drawPoint(g, c, X, Y, sel) {
  const p = c.p;
  if (c.n > 1) {
    const r = 11.5 + Math.min(8, Math.log2(c.n) * 1.15); g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.arc(X, Y, r + 2, 0, 7); g.fill();
    g.fillStyle = '#17211b'; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 12px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.n, X, Y + 0.5); return;
  }
  if (sel) {
    g.fillStyle = 'rgba(10,20,14,.25)'; g.beginPath(); g.ellipse(X, Y, 8, 3.2, 0, 0, 7); g.fill();
    g.fillStyle = '#cf3f0d'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X, Y); g.bezierCurveTo(X - 5, Y - 9, X - 17, Y - 15, X - 17, Y - 27); g.arc(X, Y - 27, 17, Math.PI, 0); g.bezierCurveTo(X + 17, Y - 15, X + 5, Y - 9, X, Y); g.closePath(); g.fill(); g.stroke();
    const s = sprite(p.kind ?? 4, true, map.dpr); g.drawImage(s, X - s.s / 2, Y - 27 - s.s / 2, s.s, s.s); return;
  }
  const s = sprite(p.kind, p.user, map.dpr); g.drawImage(s, X - s.s / 2, Y - s.s / 2, s.s, s.s);
}
const boot = JSON.parse($('#boot')?.textContent || 'null');
const last = store.get('tm.view', null), h0 = location.hash.match(/^#([\d.]+)\/([\d.]+)\/([\d.]+)/);
const view0 = boot ? [boot.lat, boot.lng, 16] : h0 ? [+h0[2], +h0[3], +h0[1]] : last || phone() ? [35.75, 127.75, 6.55] : [36.1, 127.9, 7];
let base = store.get('tm.base', 'map');
const map = new TripMap($('#map'), { center: [view0[1], view0[0]], zoom: view0[2], layers: LAYERS[base], drawPoint, onMove: moved, onTap: tapped, onHold: (x, y) => startPick(yLat(y), xLng(x)) });
window.__map = map;

// ---------- 장소 ----------
const all = new Map(); let filter = new Set(store.get('tm.kinds', [])), mode = 'home', cur = null, pick = null;
const make = (id, kind, lat, lng, name, x) => ({ id, kind, lat, lng, name, x: lngX(lng), y: latY(lat), ...x });
const put = (id, k, la, lo, n, x) => { const o = all.get(id); if (o) Object.assign(o, x, { kind: k, name: n }); else all.set(id, make(id, k, la, lo, n, x)); };
if (boot) put(boot.id, boot.kind, boot.lat, boot.lng, boot.name, { user: boot.id[0] === 'u' ? 1 : 0, addr: boot.addr, body: boot.body });
function refresh() { const l = [...all.values()]; map.setPoints(filter.size ? l.filter((p) => filter.has(p.kind)) : l); near(); }
async function loadPlaces() {
  const seeds = data('places').then((l) => { for (const [id, k, la, lo, n, lim] of l) put(id, k, la, lo, n, { lim }); refresh(); });
  const users = json('/api/spots').then((l) => { for (const [id, k, la, lo, n, memos, at] of l.spots) put(id, k, la, lo, n, { memos, at, user: 1 }); refresh(); recent(); }).catch(() => recent(true));
  await seeds.catch(() => {}); (window.requestIdleCallback || setTimeout)(() => data('digs').then((l) => { for (const [id, k, la, lo, n, c] of l) put(id, k, la, lo, n, { digs: c }); refresh(); }).catch(() => {})); await users;   // 유물 나온 곳은 첫 화면이 그려진 뒤에
}
const ago = (t) => { const m = (Date.now() - t) / 60000; return m < 1 ? '방금' : m < 60 ? Math.floor(m) + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : m < 43200 ? Math.floor(m / 1440) + '일 전' : new Date(t).toLocaleDateString('ko-KR'); };
const row = (p, sub) => `<li><a href="/spot/${esc(p.id)}" data-id="${esc(p.id)}"><i class="dot" style="background:${COLOR[p.kind]}">${svgIcon(p.kind)}</i><span><b>${esc(p.name)}</b><small>${sub}</small></span></a></li>`;
function recent(fail) {
  const l = [...all.values()].filter((p) => p.user).sort((a, b) => b.at - a.at).slice(0, 6), el = $('#recent');
  el.innerHTML = l.length ? l.map((p) => row(p, `${KINDS[p.kind]} · ${ago(p.at)}${p.memos ? ` · 메모 ${p.memos}` : ''}`)).join('') : `<li class="empty">${fail ? '제보 목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.' : '아직 제보가 없습니다. 아는 곳을 지도에서 길게 눌러 첫 번째로 남겨 보세요.'}</li>`;
}
let nearT;
function near() {
  clearTimeout(nearT); nearT = setTimeout(() => {
    if (mode !== 'home' || document.body.dataset.s === 'peek' && phone()) return; const b = map.bounds(), c = [map.x, map.y];
    const l = map.pts.filter((p) => p.lng > b[0] && p.lng < b[2] && p.lat > b[1] && p.lat < b[3]); $('#near-n').textContent = l.length ? l.length.toLocaleString() + '곳' : '';
    l.sort((p, q) => (p.x - c[0]) ** 2 + (p.y - c[1]) ** 2 - (q.x - c[0]) ** 2 - (q.y - c[1]) ** 2);
    const plain = (p) => p.name === '버려진 건물' || p.name === '동굴 입구', s = l.slice(0, 120); // 이름 있는 곳을 먼저
    $('#near').innerHTML = l.length ? [...s.filter((p) => !plain(p)), ...s.filter(plain)].slice(0, 30).map((p) => row(p, KINDS[p.kind] + (p.lim ? ' · 들어갈 수 없음' : p.digs ? ` · 발굴 ${p.digs}건` : ''))).join('') : '<li class="empty">이 화면에는 표시된 곳이 없습니다.</li>';
  }, 260);
}

// ---------- 지도가 움직일 때 ----------
let saveT, barZ;
function moved(m) {
  clearTimeout(saveT); saveT = setTimeout(() => { const [lng, lat] = m.center(), v = [+lat.toFixed(5), +lng.toFixed(5), +m.z.toFixed(2)]; store.set('tm.view', v); if (mode === 'home') history.replaceState(history.state, '', `/#${v[2]}/${v[0]}/${v[1]}`); near(); }, 350);
  const z = Math.round(m.z * 20) + '|' + Math.round(m.center()[1] * 2); if (z !== barZ) { barZ = z; scaleBar(m); }
  if (pick && !pick.form) pickMoved();
}
function scaleBar(m) { const mpp = (40075016.7 * Math.cos((m.center()[1] * Math.PI) / 180)) / m.scale; let d = 10 ** Math.floor(Math.log10(mpp * 110)); for (const k of [5, 2]) if ((d * k) / mpp <= 110) { d *= k; break; } const e = $('#scale'); e.style.width = d / mpp + 'px'; e.textContent = d >= 1000 ? d / 1000 + ' km' : d + ' m'; }
function tapped(c) {
  if (pick) return;
  if (!c) { if (cur) go('/'); else if (phone()) sheet('peek'); return; }
  if (c.n > 1) return map.flyTo(xLng(c.x), yLat(c.y), Math.min(Math.floor(map.z) + 2.6, 17)); go('/spot/' + c.p.id);
}

// ---------- 아래에서 올라오는 판(휴대폰) ----------
function sheet(s) { document.body.dataset.s = s; $('#panel').style.transform = ''; if (s !== 'peek') near(); }
(() => {
  const p = $('#panel'), h = $('#grip'); let y0, base0, v = [];
  h.addEventListener('pointerdown', (e) => { if (!phone()) return; y0 = e.clientY; base0 = p.getBoundingClientRect().top; v = [[e.timeStamp, y0]]; h.setPointerCapture(e.pointerId); p.style.transition = 'none'; });
  h.addEventListener('pointermove', (e) => { if (y0 == null) return; const top = Math.max(innerHeight - p.offsetHeight, base0 + e.clientY - y0); p.style.transform = `translateY(${top - (innerHeight - p.offsetHeight)}px)`; v.push([e.timeStamp, e.clientY]); if (v.length > 5) v.shift(); });
  const up = (e) => {
    if (y0 == null) return; p.style.transition = ''; const d = e.clientY - y0, top = p.getBoundingClientRect().top / innerHeight, sp = (v.at(-1)[1] - v[0][1]) / Math.max(1, v.at(-1)[0] - v[0][0]); y0 = null; const s = document.body.dataset.s, up1 = { peek: 'half', half: 'full', full: 'full' }, dn = { full: 'half', half: 'peek', peek: 'peek' };
    if (Math.abs(d) < 6) return sheet(s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek'); sheet(Math.abs(sp) > 0.45 ? (sp < 0 ? up1 : dn)[s] : top < 0.3 ? 'full' : top < 0.72 ? 'half' : 'peek');
  };
  h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sheet(document.body.dataset.s === 'full' ? 'peek' : 'full'); } });
})();

// ---------- 화면 바꾸기 ----------
function show(m) { mode = m; document.body.dataset.m = m; for (const s of $$('#panel > .body > section')) s.hidden = s.id !== 'v-' + m; $('#panel .body').scrollTop = 0; }
function go(path, push = true) { if (push) history.pushState({ in: 1 }, '', path); const m = path.match(/^\/spot\/([\w-]+)/); m ? openSpot(m[1]) : home(); }
addEventListener('popstate', () => { endPick(); go(location.pathname, false); });
function home() { cur = map.sel = null; show('home'); document.title = '트립마킹 - 동굴·폐가·빈집·유물 출토지 탐사 지도'; if (phone()) sheet('peek'); near(); map.wake(); }
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => (e.className = ''), 2600); };
const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('복사했습니다'); } catch { prompt('길게 눌러 복사하세요', t); } };

// ---------- 장소 보기 ----------
const SRC = { k: ['공공 자료', '국가유산청 국가유산 검색'], o: ['지도 자료', 'OpenStreetMap 참여자(ODbL)'], d: ['발굴 기록', '국가유산청 출토유물 국가귀속문화유산 현황, 발굴보고서 제출목록'] };
async function openSpot(id) {
  const el = $('#v-spot'); show('spot'); let p = all.get(id); cur = id;
  if (p) { paint(p); map.sel = p; fly(p); } else el.innerHTML = '<p class="wait">불러오는 중입니다.</p>';
  if (phone()) sheet('half');
  const seed = !id.startsWith('u'), dig = id[0] === 'd', [st, api] = await Promise.all([seed ? data(dig ? 'd/' + bucket(id, 128) : 'p/' + bucket(id)).then((b) => b[id]).catch(() => null) : null, json('/api/spots/' + id).catch((e) => ({ err: e.message }))]);
  if (cur !== id) return;
  if (!p && st && dig) { p = make(id, st[5], st[6], st[7], st[8], { digs: st[3].length }); all.set(id, p); }
  if (!p && seed) { await data('places').catch(() => {}); p = all.get(id); }
  if (!p && api.spot) { const s = api.spot; p = make(id, s.kind, s.lat, s.lng, s.name, { user: 1, at: s.at }); all.set(id, p); }
  if (cur !== id) return;
  if (!p) { el.innerHTML = '<div class="pad"><h2>없는 곳입니다</h2><p>지워졌거나 주소가 잘못되었습니다.</p><button class="btn" data-go="/">지도로 돌아가기</button></div>'; return; }
  const s = api.spot || {}; Object.assign(p, { addr: st ? st[0] : s.addr, body: st ? st[1] : s.body, src: st ? st[2] : 'u', it: dig && st ? st[3] : null, note: dig && st ? st[4] : '', grp: dig && st ? st[9] : '', nick: s.nick, at: s.at ?? p.at, list: api.memos || [], err: api.err });
  if (map.sel !== p) { map.sel = p; fly(p); } paint(p, true); map.wake();
  exactAddress(p.lat, p.lng).then((a) => { if (cur === id && (a.road || a.parcel)) { p.road = a.road; p.parcel = a.parcel; paintAddr(p); } });
}
function fly(p) { const dy = phone() ? map.h * 0.24 : 0; map.flyTo(p.lng, p.lat, Math.max(map.z, 15 + (map.sharp ? 0.6 : 0)), dy); }
const line = (k, v, c) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd><button class="cp" data-copy="${esc(c || v)}" aria-label="${k} 복사">복사</button></div>` : '');
const addrRows = (p) => line('도로명', p.road) + line('지번', p.parcel) + (p.parcel ? '' : line('주소', p.addr)) + line('지점번호', gridNo(p.lat, p.lng)) + line('좌표', p.lat.toFixed(6) + ', ' + p.lng.toFixed(6));
const paintAddr = (p) => { const e = $('#addr'); if (e) e.innerHTML = addrRows(p); };
const mine = () => store.get('tm.mine', {});
const digRow = ([y, t, n, ad, era, by, keep]) => `<li><b>${y}</b><span>${esc(t)}<small>${[`유물 ${n.toLocaleString()}점`, era, ad, by && '조사 ' + by, keep && '보관 ' + keep].filter(Boolean).map(esc).join(' · ')}</small></span></li>`;
const digs = (l) => (l?.length ? `<h3>발굴 기록 <small>${l.length.toLocaleString()}건 · 앞의 숫자는 발굴 허가를 받은 해</small></h3><ul class="digs">${l.slice(0, 12).map(digRow).join('')}</ul>${l.length > 12 ? `<details><summary>나머지 ${l.length - 12}건 보기</summary><ul class="digs">${l.slice(12).map(digRow).join('')}</ul></details>` : ''}` : '');
function paint(p, done) {
  const n = encodeURIComponent(p.name), at = `${p.lat},${p.lng}`, me = mine()[p.id];
  const warn = p.lim ? '공개하지 않거나 출입을 막아 둔 곳입니다. 들어갈 수 없습니다.' : p.kind === 1 || p.kind === 2 ? '주인 허락 없이 들어가면 처벌받을 수 있습니다. <a href="/rules/">지킬 것</a>' : p.kind === 0 && p.user ? '처음 찾은 천연동굴은 손대지 말고 30일 안에 신고해야 합니다. <a href="/rules/">신고 방법</a>' : p.kind === 5 ? '허가 없이 땅을 파면 처벌받습니다. 유물을 우연히 찾았다면 그대로 두고 30일 안에 신고하세요. <a href="/rules/#relic">신고 방법과 보상</a>' : p.kind === 6 ? '아직 확인되지 않은 곳입니다. 허가 없이 땅을 파거나 물속을 뒤지면 처벌받습니다. <a href="/rules/#relic">지킬 것</a>' : '', links = Array.isArray(p.src) ? p.src : null;
  $('#v-spot').innerHTML = `<div class="pad"><button class="back" data-go="/">‹ 지도</button>
  <p class="tag"><i class="dot" style="background:${COLOR[p.kind]}">${svgIcon(p.kind)}</i>${KINDS[p.kind]}<em>${p.user ? '제보 · 확인 전' : links ? p.grp || '기사와 공공 자료' : SRC[p.src || p.id[0]]?.[0] || ''}</em></p>
  <h2>${esc(p.name)}</h2>${warn ? `<p class="warn">${warn}</p>` : ''}
  <dl id="addr">${addrRows(p)}</dl>
  <div class="acts"><a class="btn" target="_blank" rel="noopener" href="https://map.kakao.com/link/to/${n},${at}">카카오맵 길찾기</a><a class="btn" target="_blank" rel="noopener" href="https://map.kakao.com/link/roadview/${at}">로드뷰</a><a class="btn" target="_blank" rel="noopener" href="https://map.naver.com/p/search/${encodeURIComponent(p.lat.toFixed(6) + ',' + p.lng.toFixed(6))}">네이버지도</a>${navigator.maxTouchPoints > 0 ? `<a class="btn" href="tmap://route?goalx=${p.lng}&goaly=${p.lat}&goalname=${n}">티맵</a>` : ''}<button class="btn" data-share>공유</button></div><p class="by">로드뷰는 찻길에서 가까운 곳만 열립니다.</p>
  ${p.body ? `<p class="txt">${esc(p.body).replace(/\n/g, '<br>')}</p>` : ''}${p.note ? `<p class="by">${esc(p.note)}</p>` : ''}${links ? `<p class="by">근거: ${links.map((x) => `<a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a>`).join(', ')}</p>` : ''}${digs(p.it)}${p.user && done ? `<p class="by">${esc(p.nick || '이름 없음')} · ${ago(p.at)}</p>` : ''}
  <h3>메모 ${p.list?.length || ''}</h3>
  <ul class="memos">${(p.list || []).map((m) => `<li><p>${esc(m.body).replace(/\n/g, '<br>')}</p><small>${esc(m.nick || '이름 없음')} · ${ago(m.at)} ${mine()['m' + m.id] ? `<button data-delmemo="${m.id}">지우기</button>` : `<button data-flag="m${m.id}">신고</button>`}</small></li>`).join('') || `<li class="empty">${p.err ? esc(p.err) : done ? '아직 메모가 없습니다.' : '불러오는 중입니다.'}</li>`}</ul>
  <form id="memo"><textarea name="body" rows="2" maxlength="500" required placeholder="가 본 이야기, 입구 상태, 바뀐 점" aria-label="메모"></textarea><input class="hp" name="site" tabindex="-1" autocomplete="off" aria-hidden="true"><div><input name="nick" maxlength="12" placeholder="별명 (안 적어도 됨)" aria-label="별명" value="${esc(store.get('tm.nick', ''))}"><button class="btn main">메모 남기기</button></div><p class="err" role="alert"></p></form>
  <p class="foot-s">${p.user ? (me ? '<button data-del>내 제보 지우기</button>' : `<button data-flag="${p.id}">이 제보 신고</button>`) : links && !p.it?.length ? '' : `자료: ${SRC[p.id[0]]?.[1] || ''}`}</p></div>`;
}

// ---------- 제보 ----------
function startPick(lat, lng) {
  if (pick?.form) return; cur = map.sel = null; pick = { lat, lng }; show('pick'); document.body.classList.add('picking'); if (phone()) sheet('peek');
  map.flyTo(lng ?? map.center()[0], lat ?? map.center()[1], lat == null ? map.z : Math.max(map.z, 16 + map.snap)); pickMoved();
}
function endPick() { pick = null; document.body.classList.remove('picking'); }
let pickT;
function pickMoved() {
  const [lng, lat] = map.center(); pick.lat = lat; pick.lng = lng; const far = map.z < 14.5; $('#pick-ok').textContent = far ? '더 확대하기' : '여기로 정하기'; $('#pick-ok').dataset.far = far ? 1 : ''; $('#pick-no').textContent = gridNo(lat, lng) || '';
  clearTimeout(pickT); pickT = setTimeout(async () => { const r = await region(lat, lng).catch(() => null); if (!pick || pick.lat !== lat) return; pick.region = r; $('#pick-ad').textContent = r === '' ? '우리나라 땅 위를 골라 주세요' : r || '주소를 불러오지 못했습니다'; const a = await exactAddress(lat, lng); if (pick && pick.lat === lat && (a.road || a.parcel)) $('#pick-ad').textContent = a.road || a.parcel; }, 220);
}
function pickDone() {
  if ($('#pick-ok').dataset.far) return map.zoomTo(16 + map.snap); if (pick.region === '') return toast('우리나라 땅 위를 골라 주세요');
  pick.form = 1; show('form'); if (phone()) sheet('full'); $('#form-ad').textContent = $('#pick-ad').textContent + ' · ' + gridNo(pick.lat, pick.lng); $('#form [name=nick]').value = store.get('tm.nick', ''); if (!phone()) $('#form [name=name]').focus();
}
$('#form').addEventListener('input', () => { const t = $('#form [name=name]').value + $('#form [name=body]').value, e = $('#form .note'); if (TUNNEL.test(t)) { $('#form [value="4"]').checked = true; e.textContent = '이 내용은 확인할 수 없는 이야기라서 메모로만 저장됩니다.'; } else e.textContent = ''; });
$('#form').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target, b = $('button.main', f), err = $('.err', f), v = Object.fromEntries(new FormData(f)); err.textContent = '';
  const bad = v.kind == null ? '어떤 곳인지 골라 주세요.' : refuse(v.name + '\n' + v.body + '\n' + v.nick); if (bad) return (err.textContent = bad); b.disabled = true;
  try {
    const r = await json('/api/spots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, kind: +v.kind, lat: pick.lat, lng: pick.lng }) });
    store.set('tm.mine', { ...mine(), [r.id]: r.token }); store.set('tm.nick', v.nick); all.set(r.id, make(r.id, r.kind, r.lat, r.lng, v.name.trim(), { user: 1, at: Date.now(), memos: 0 })); f.reset(); endPick(); refresh(); recent(); go('/spot/' + r.id); toast('지도에 올렸습니다');
  } catch (e) { err.textContent = e.message; } finally { b.disabled = false; }
});

// ---------- 누르는 것들 ----------
const flagBox = $('#flag');
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-id],[data-go],[data-copy],[data-share],[data-flag],[data-del],[data-delmemo]'); if (!a || e.ctrlKey || e.metaKey) return; const d = a.dataset; e.preventDefault();
  if (d.id) go('/spot/' + d.id); else if (d.go) { endPick(); go(d.go); } else if (d.copy) copy(d.copy);
  else if ('share' in d) { const u = location.origin + '/spot/' + cur, t = all.get(cur)?.name; navigator.share && phone() ? navigator.share({ title: t, url: u }).catch(() => {}) : copy(u); }
  else if (d.flag) { flagBox.dataset.t = d.flag; flagBox.showModal(); }
  else try {
    const id = 'del' in d ? cur : 'm' + d.delmemo; if (!confirm('지우면 되돌릴 수 없습니다. 지울까요?')) return;
    await json('del' in d ? '/api/spots/' + cur : '/api/memos/' + d.delmemo, { method: 'DELETE', headers: { 'X-Token': mine()[id] } }); const m = mine(); delete m[id]; store.set('tm.mine', m);
    if ('del' in d) { all.delete(cur); refresh(); recent(); go('/'); } else { const p = all.get(cur); p.list = p.list.filter((x) => 'm' + x.id !== id); paint(p, true); } toast('지웠습니다');
  } catch (x) { toast(x.message); }
});
flagBox.addEventListener('close', async () => { if (!flagBox.returnValue || flagBox.returnValue === 'no') return; try { await json('/api/flag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: flagBox.dataset.t, why: flagBox.returnValue }) }); toast('신고를 받았습니다'); } catch (x) { toast(x.message); } flagBox.returnValue = ''; });
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'memo') return; e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f)), err = $('.err', f), p = all.get(cur), b = $('button.main', f), bad = refuse(v.body + '\n' + v.nick); if (bad) return (err.textContent = bad); b.disabled = true;
  try { const r = await json(`/api/spots/${cur}/memos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }); store.set('tm.mine', { ...mine(), ['m' + r.id]: r.token }); store.set('tm.nick', v.nick); p.err = ''; p.list = [...(p.list || []), { id: r.id, body: v.body.trim(), nick: v.nick.trim(), at: Date.now() }]; p.memos = p.list.length; paint(p, true); } catch (x) { err.textContent = x.message; b.disabled = false; }
});
$('#add').onclick = () => startPick(); $('#pick-ok').onclick = pickDone; $('#re-pick').onclick = () => { pick.form = 0; show('pick'); if (phone()) sheet('peek'); };
$$('[data-cancel]').forEach((b) => (b.onclick = () => { endPick(); home(); }));
$('#zin').onclick = () => map.step(1); $('#zout').onclick = () => map.step(-1);
function setBase(b) { base = b; store.set('tm.base', b); map.setLayers(LAYERS[b]); $$('#base button').forEach((x) => x.setAttribute('aria-pressed', x.value === b)); }
$('#base').onclick = (e) => e.target.value && setBase(e.target.value); $$('#base button').forEach((x) => x.setAttribute('aria-pressed', x.value === base));
let watch = null, first;
$('#loc').onclick = () => {
  if (!navigator.geolocation) return toast('이 기기에서는 내 위치를 쓸 수 없습니다'); const b = $('#loc'); if (watch != null) { if (map.me) map.flyTo(xLng(map.me.x), yLat(map.me.y), Math.max(map.z, 15 + map.snap)); return; } first = true; b.classList.add('on');
  watch = navigator.geolocation.watchPosition((p) => { const c = p.coords; map.me = { x: lngX(c.longitude), y: latY(c.latitude), acc: c.accuracy }; if (first) { first = false; map.flyTo(c.longitude, c.latitude, Math.max(map.z, 15 + map.snap)); } map.wake(); }, (e) => { navigator.geolocation.clearWatch(watch); watch = null; b.classList.remove('on'); toast(e.code === 1 ? '위치 사용을 허용해 주세요' : '내 위치를 찾지 못했습니다'); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
};
$$('#kinds button').forEach((b) => { const k = +b.value; b.setAttribute('aria-pressed', filter.has(k)); b.onclick = () => { filter.has(k) ? filter.delete(k) : filter.add(k); b.setAttribute('aria-pressed', filter.has(k)); store.set('tm.kinds', [...filter]); refresh(); }; });

// ---------- 찾기 ----------
const q = $('#q'), box = $('#hits'); let qn = 0, qt;
async function search() {
  const s = q.value.trim(), n = ++qn; if (!s) { box.hidden = true; return; } const out = [], pt = parsePoint(s), key = s.replace(/\s/g, '');
  if (pt) out.push({ t: s, u: '이 위치로 가기', lat: pt[0], lng: pt[1], z: 17 });
  for (const p of all.values()) if (p.name.replace(/\s/g, '').includes(key)) out.push({ t: p.name, u: KINDS[p.kind] + (p.digs ? ` · 발굴 ${p.digs}건` : ''), id: p.id, k: p.kind, r: p.digs === undefined ? -1 : -p.digs / 1e3 });
  out.sort((a, b) => (a.r === undefined ? -9 : a.r === -1 ? -2 : a.r) - (b.r === undefined ? -9 : b.r === -1 ? -2 : b.r)).splice(6);
  const ad = await data('adm').catch(() => []), words = s.split(/\s+/), spots = [];
  for (const [, name, b, dongs] of ad) { const sgg = words.every((w) => name.includes(w)); if (sgg) spots.push({ t: name, u: '시군구', lat: (b[1] + b[3]) / 2, lng: (b[0] + b[2]) / 2, z: 11, r: name.length }); if (spots.length < 60) for (const [d, x, y] of dongs) if (d.includes(words.at(-1)) && words.slice(0, -1).every((w) => name.includes(w))) spots.push({ t: name + ' ' + d, u: '읍면동', lat: y, lng: x, z: 13, r: 20 + d.length }); }
  out.push(...spots.sort((a, b) => a.r - b.r).slice(0, 6));
  if (n !== qn) return; render(out);
  if (VWORLD_KEY && !pt) { const r = await Promise.allSettled([['address', 'road'], ['address', 'parcel'], ['place', '']].map(([type, c]) => vworld('search', { service: 'search', request: 'search', size: 5, query: s, type, ...(c && { category: c }) }))); if (n !== qn) return; const more = []; for (const x of r) for (const i of x.value?.result?.items || []) more.push({ t: i.title || i.address.road || i.address.parcel, u: i.title ? i.address.road || i.address.parcel : '주소', lat: +i.point.y, lng: +i.point.x, z: 17 }); render([...more.slice(0, 8), ...out]); }
}
let hits = [];
function render(l) { hits = l; box.hidden = false; box.innerHTML = l.length ? l.map((h, i) => `<li><button type="button" data-h="${i}"><b>${esc(h.t)}</b><small>${esc(h.u)}</small></button></li>`).join('') : '<li class="empty">찾는 곳이 없습니다. 시군구나 읍면동, 좌표, 국가지점번호로도 찾을 수 있습니다.</li>'; }
function choose(h) { if (!h) return; box.hidden = true; q.blur(); if (h.id) return go('/spot/' + h.id); if (cur) go('/'); if (phone() && !pick) sheet('peek'); map.flyTo(h.lng, h.lat, h.z + map.snap); }
q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(search, 160); }); q.addEventListener('focus', () => q.value && search());
box.addEventListener('click', (e) => { const b = e.target.closest('[data-h]'); if (b) choose(hits[+b.dataset.h]); });
$('#find').addEventListener('submit', async (e) => { e.preventDefault(); clearTimeout(qt); await search(); choose(hits[0]); });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#find')) box.hidden = true; }); addEventListener('keydown', (e) => { if (e.key === 'Escape') { box.hidden = true; if (pick) { endPick(); home(); } else if (cur) go('/'); } });

// ---------- 시작 ----------
const id0 = location.pathname.match(/^\/spot\/([\w-]+)/)?.[1];
loadPlaces(); if (id0) openSpot(id0); else { show('home'); sheet('peek'); }
if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {});
