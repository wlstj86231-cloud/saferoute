// 좌표 계산. 브라우저와 서버(Functions)가 같이 쓴다.
// 국가지점번호: EPSG:5179(GRS80, 원점 38°N 127.5°E, 축척 0.9996)에서 동쪽 700 km, 북쪽 1,300 km를 시작으로 100 km마다 글자 하나.
const A = 6378137, F = 1 / 298.257222101, E2 = F * (2 - F), EP = E2 / (1 - E2), K0 = 0.9996, R = Math.PI / 180, L0 = 127.5 * R;
const arc = (p) => A * ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * p - ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * p) + ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * p) - ((35 * E2 ** 3) / 3072) * Math.sin(6 * p));
const M0 = arc(38 * R), GA = '가나다라마바사아자차카타파하';

export function toTM(lat, lng) {
  const p = lat * R, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p), N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP * c * c, a = (lng * R - L0) * c;
  return [1e6 + K0 * N * (a + ((1 - T + C) * a ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * EP) * a ** 5) / 120),
    2e6 + K0 * (arc(p) - M0 + N * t * ((a * a) / 2 + ((5 - T + 9 * C + 4 * C * C) * a ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * EP) * a ** 6) / 720))];
}
export function fromTM(x, y) {
  let lat = 38 + (y - 2e6) / 111000, lng = 127.5 + (x - 1e6) / 88000;
  for (let i = 0; i < 12; i++) { const [a, b] = toTM(lat, lng); lat += (y - b) / 111000; lng += (x - a) / (111320 * Math.cos(lat * R)); }
  return [lat, lng];
}
export function gridNo(lat, lng) {
  const [x, y] = toTM(lat, lng), i = Math.floor((x - 7e5) / 1e5), j = Math.floor((y - 13e5) / 1e5); if (i < 0 || j < 0 || i > 6 || j > 7) return '';
  const n = (v) => String(Math.floor((v % 1e5) / 10)).padStart(4, '0'); return GA[i] + GA[j] + ' ' + n(x) + ' ' + n(y);
}
// "37.25, 128.50" · "라사 1234 5678" 을 위치로 바꾼다
export function parsePoint(s) {
  let m = s.trim().match(/^([가-하])([가-하])\s*(\d{4})\s*(\d{4})$/);
  if (m && GA.indexOf(m[1]) >= 0 && GA.indexOf(m[2]) >= 0) return fromTM(7e5 + GA.indexOf(m[1]) * 1e5 + +m[3] * 10 + 5, 13e5 + GA.indexOf(m[2]) * 1e5 + +m[4] * 10 + 5);
  m = s.trim().match(/^(\d{2,3}\.\d+)\s*[, ]\s*(\d{2,3}\.\d+)$/); if (!m) return null;
  let [a, b] = [+m[1], +m[2]]; if (a > 90) [a, b] = [b, a]; return a > 32 && a < 39.5 && b > 123 && b < 133 ? [a, b] : null;
}
function inside(d, X, Y) {
  let c = false, x = d[0], y = d[1]; const sx = x, sy = y;
  for (let i = 2; i <= d.length; i += 2) {
    const nx = i < d.length ? x + d[i] : sx, ny = i < d.length ? y + d[i + 1] : sy;
    if ((y > Y) !== (ny > Y) && X < ((nx - x) * (Y - y)) / (ny - y) + x) c = !c; x = nx; y = ny;
  } return c;
}
// idx = data/adm.json, load(code) = data/adm/{code}.json
export async function findRegion(idx, load, lat, lng) {
  const X = lng * 1e4, Y = lat * 1e4, hit = idx.filter(([, , b]) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]);
  const all = await Promise.all(hit.map((h) => load(h[0])));
  for (let i = 0; i < hit.length; i++) for (const [name, b, polys] of all[i]) if (lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3] && polys.some((p) => inside(p, X, Y))) return hit[i][1] + ' ' + name;
  return '';
}
// 앞의 REPORT개만 이용자가 올릴 수 있다. 유물과 의심 가는 곳은 공개 자료와 기사로만 채운다.
export const KINDS = ['동굴', '폐가', '빈집', '미지·옛터', '메모', '유물·보물', '의심 가는 곳'], REPORT = 5;
export const TUNNEL = /땅굴|남침|북한\s*굴/;
// 공개하면 안 되는 내용. 제보와 메모에 똑같이 적용한다.
export function refuse(t) {
  if (/(https?:\/\/|www\.|\.(com|net|kr|io|me|gg)\b)/i.test(t)) return '인터넷 주소는 적을 수 없습니다.';
  if (/01[016789][\s.\-]?\d{3,4}[\s.\-]?\d{4}|0\d{1,2}[\s.\-)]\d{3,4}[\s.\-]\d{4}/.test(t)) return '전화번호는 적을 수 없습니다.';
  if (/\d{6}\s?-\s?[1-8]\d{6}/.test(t)) return '주민등록번호처럼 보이는 숫자가 있습니다.';
  if (/군부대|사격장|탄약고|미사일|레이더\s?기지|군사\s?(기지|시설)|사령부|지휘소|GOP|GP\s?초소/i.test(t)) return '군부대와 군사시설은 법으로 공개가 금지되어 올릴 수 없습니다.';
  return '';
}
