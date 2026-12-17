import assert from 'node:assert/strict';
import fs from 'node:fs';
import proj4 from 'proj4';
import { toTM, fromTM, gridNo, parsePoint, findRegion, refuse } from '../src/geo.js';

proj4.defs('T', '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs');
let worst = 0;
for (let la = 33; la <= 38.6; la += 0.37) for (let lo = 124.6; lo <= 131.9; lo += 0.41) {
  const a = toTM(la, lo), b = proj4('T', [lo, la]), c = fromTM(...a);
  worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
  assert(Math.abs(c[0] - la) < 1e-6 && Math.abs(c[1] - lo) < 1e-6);
}
console.log('평면 좌표 최대 오차', worst.toFixed(4), 'm'); assert(worst < 0.5);
console.log('서울시청', gridNo(37.56664, 126.97794), '| 한라산', gridNo(33.3617, 126.5292), '| 해운대', gridNo(35.1587, 129.1604), '| 독도', gridNo(37.2426, 131.8655));
const p = parsePoint(gridNo(37.25534, 128.50422)); assert(Math.hypot((p[0] - 37.25534) * 111000, (p[1] - 128.50422) * 88000) < 8);
const idx = JSON.parse(fs.readFileSync('site/data/adm.json')), load = async (c) => JSON.parse(fs.readFileSync(`site/data/adm/${c}.json`));
for (const [la, lo, want] of [[37.56664, 126.97794, '서울특별시 중구'], [33.2541, 126.5601, '제주특별자치도 서귀포시'], [37.1837, 128.4617, '강원특별자치도 영월군 영월읍'], [36.6424, 127.489, '충청북도 청주시'], [37.2426, 131.8655, '경상북도 울릉군 울릉읍']]) {
  const r = await findRegion(idx, load, la, lo); console.log(la, lo, r); assert(r.startsWith(want), r);
}
assert.equal(await findRegion(idx, load, 38.9, 125.7), '');
assert(refuse('010-1234-5678') && refuse('www.a.com') && refuse('군부대 옆') && !refuse('2024년 10월 12일에 다녀옴. 입구 높이 1.5m'));
if (process.argv[2] && fs.existsSync(process.argv[2])) {
  let ok = 0, n = 0;
  for (const e of JSON.parse(fs.readFileSync(process.argv[2])).elements) {
    const m = ((e.tags.ref || '') + ' ' + (e.tags.name || '')).match(/([가-하]{2})\s?(\d{4})\s?(\d{4})/); if (!m) continue; n++;
    const q = parsePoint(`${m[1]} ${m[2]} ${m[3]}`), d = q && Math.hypot((q[0] - e.lat) * 111000, (q[1] - e.lon) * 88000);
    if (d < 150) ok++; else console.log('다름', m[0], Math.round(d), 'm');
  }
  console.log('실제 표지판과 맞음', ok + '/' + n);
}
console.log('통과');
