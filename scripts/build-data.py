"""행정구역 경계와 첫 장소 자료를 사이트용으로 줄인다.
data-src/ 원본(깃에 넣지 않음) → site/data/
  adm.geojson   vuski/admdongkor ver20261001 (CC BY 4.0, 원자료 통계청 SGIS 공공누리 1유형)
  osm_kr.json   OpenStreetMap Overpass (ODbL)
  khs_sel.json  국가유산청 국가유산 검색 오픈API
"""
import json, math, os, re, html, glob
S, O = 'data-src', 'site/data'
for f in glob.glob(O + '/**/*.json', recursive=True): os.remove(f)
os.makedirs(O + '/adm', exist_ok=True)

# ---------- 행정구역 ----------
def rdp(P, eps):
    keep = [False] * len(P); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        ax, ay = P[a]; bx, by = P[b]; dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy); m = 0; mi = a
        for i in range(a + 1, b):
            x, y = P[i]
            d = abs((x - ax) * dy - (y - ay) * dx) / L if L else math.hypot(x - ax, y - ay)
            if d > m: m, mi = d, i
        if m > eps: keep[mi] = True; st += [(a, mi), (mi, b)]
    return [p for p, k in zip(P, keep) if k]

def ring(r, eps):
    # 닫힌 고리는 둘로 나눠 줄인다
    h = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)
    q = rdp(r[:h + 1], eps)[:-1] + rdp(r[h:], eps); return q

K = math.cos(math.radians(36.5))
F = json.load(open(S + '/adm.geojson', encoding='utf-8'))['features']
for f in F:
    if f['geometry']['type'] == 'Polygon': f['geometry']['coordinates'] = [f['geometry']['coordinates']]
G = {}
for f in F:
    p = f['properties']; polys = []
    for poly in f['geometry']['coordinates']:
        r = [(x * K, y) for x, y in poly[0]]
        q = ring(r, .00018)                      # 약 20 m
        if len(q) < 4: continue
        c = [(round(x / K * 1e4), round(y * 1e4)) for x, y in q]
        d = [c[0][0], c[0][1]]
        for a, b in zip(c, c[1:]): d += [b[0] - a[0], b[1] - a[1]]
        polys.append(d)
    xs = [x for poly in f['geometry']['coordinates'] for x, _ in poly[0]]; ys = [y for poly in f['geometry']['coordinates'] for _, y in poly[0]]
    nm = p['adm_nm'][len(p['sidonm']):].strip(); sg = p['sggnm'].strip()
    dong = nm[len(sg):].strip() if nm.startswith(sg) else nm.split()[-1]
    G.setdefault(p['sgg'], dict(n=re.sub(r'^세종특별자치시 세종시$', '세종특별자치시', (p['sidonm'] + ' ' + re.sub(r'(시)(?=\S+구$)', r'\1 ', sg)).strip()), d=[]))['d'].append([dong, [round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4)], polys])
idx = []
for k, g in sorted(G.items()):
    b = [min(d[1][0] for d in g['d']), min(d[1][1] for d in g['d']), max(d[1][2] for d in g['d']), max(d[1][3] for d in g['d'])]
    idx.append([k, g['n'], b, [[d[0], round((d[1][0] + d[1][2]) / 2, 3), round((d[1][1] + d[1][3]) / 2, 3)] for d in g['d']]])
    json.dump([[d[0], d[1], d[2]] for d in g['d']], open(f'{O}/adm/{k}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(idx, open(O + '/adm.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('시군구', len(G), '읍면동', len(F), '조각', sum(os.path.getsize(f) for f in glob.glob(O + '/adm/*.json')) // 1024, 'KB', '목차', os.path.getsize(O + '/adm.json') // 1024, 'KB')

def inside(d, X, Y):
    x, y = d[0], d[1]; P = [(x, y)]
    for i in range(2, len(d), 2): x += d[i]; y += d[i + 1]; P.append((x, y))
    c = False; j = len(P) - 1
    for i in range(len(P)):
        (xi, yi), (xj, yj) = P[i], P[j]
        if (yi > Y) != (yj > Y) and X < (xj - xi) * (Y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c
def region(la, lo):
    for k, g in G.items():
        for n, b, ps in g['d']:
            if b[0] <= lo <= b[2] and b[1] <= la <= b[3] and any(inside(p, lo * 1e4, la * 1e4) for p in ps): return g['n'] + ' ' + n
    return ''

# ---------- 첫 장소 ----------
# kind: 0 동굴 1 폐가·폐건물 2 빈집 3 미지·옛터 4 메모
out = []; seen = []
def add(kind, name, la, lo, addr, txt, src, lim=0, sid=''):
    for a in seen:
        if a[0] == kind and abs(a[1] - la) < .0012 and abs(a[2] - lo) < .0015 and (a[3] == name or not name): return
    seen.append((kind, la, lo, name)); out.append([sid, kind, round(la, 6), round(lo, 6), name, addr, txt, src, lim])
def clean(t):
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t)); t = re.sub(r'※.*', '', t, flags=re.S); return re.sub(r'\s+', ' ', t).strip()
def cut(t, n=420):
    if len(t) <= n: return t
    i = max(t.rfind('다. ', 0, n), t.rfind('다.', 0, n)); return t[:i + 2] if i > 120 else t[:n].rstrip() + '…'

BAD = re.compile(r'묘|태실|서당|비각|비$|폐탑|세보|귀후재|폐색기|갱생원|교사$')
for a in json.load(open(S + '/khs_sel.json', encoding='utf-8')):
    la, lo, n = float(a['latitude'] or 0), float(a['longitude'] or 0), a['ccbaMnm1']
    if la < 32 or BAD.search(n): continue
    t = clean(a['txt'])
    if re.search(r'노랑굴|검은굴', n): k = 3          # 제주 가마터
    elif re.search(r'굴$|동굴|굴\(|진지$', n): k = 0
    elif re.search(r'사지$|폐사지|절터|산성$|토성$|봉수|가마터|요지$|광산', n): k = 3
    else: continue
    if k == 3 and re.search(r'남한산성|행궁|서울 한양', n): continue
    ad = re.sub(r'\s+', ' ', a['addr']).strip(); ad = re.sub(r'^충북 ', '충청북도 ', ad); ad = re.sub(r'^경북 ', '경상북도 ', ad); ad = re.sub(r'^경남 ', '경상남도 ', ad); ad = re.sub(r'^충남 ', '충청남도 ', ad); ad = re.sub(r'^제주 ', '제주특별자치도 ', ad); ad = re.sub(r'^전북 ', '전북특별자치도 ', ad)
    lim = 1 if re.search(r'공개제한|출입을? ?제한|출입금지|출입이 제한', t) else 0
    add(k, n, la, lo, ad, cut(t), 'k', lim, 'k' + a['ccbaKdcd'] + a['ccbaCtcd'] + a['ccbaAsno'].rstrip('0').zfill(4))

SKIP = re.compile(r'경주문화관|인화학교|세월호|건물지$|막국수|철거|간첩|스카이크루즈|Cave Temple|석굴암|은신처|릉$|석각상|카페|영업|펜션|아파트|^사요$')
MIL = re.compile(r'군부대|부대$|사령부|벙커|탄약|초소|GP$|GOP')
U = {'station': '옛 역', 'train_station': '옛 역', 'disused_station': '옛 역', 'school': '문 닫은 학교', 'university': '문 닫은 대학'}   # 가게·병원·숙소는 이름만 남고 다른 데 쓰이는 일이 많아 넣지 않는다
NAMED = re.compile(r'폐건물|폐축사|노동당사|폐역|폐교|학교|분교|성지$|왜성| 터$')
for e in json.load(open(S + '/osm_kr.json', encoding='utf-8'))['elements']:
    t = e['tags']; c = e.get('center') or e; la, lo = c['lat'], c['lon']; n = t.get('name:ko') or t.get('name') or ''
    if any(k.startswith('military') or k == 'landuse' and v == 'military' for k, v in t.items()) or MIL.search(n): continue
    sid = 'o' + e['type'][0] + str(e['id']); k = None; w = ''
    if t.get('natural') == 'cave_entrance': k = 0; w = '동굴 입구'
    elif t.get('historic') in ('mine', 'mine_shaft', 'mine_adit') or t.get('man_made') in ('adit', 'mineshaft'): k = 3; w = '옛 광산'
    else:
        for q, v in t.items():
            if q.split(':')[0] in ('abandoned', 'disused', 'ruins') and ':' in q and v in U: k = 1; w = U[v]
        if k is None and (t.get('building') == 'ruins' or (t.get('abandoned') == 'yes' or t.get('ruins') == 'yes') and t.get('building')): k = 1; w = '버려진 건물'
        if k is None and t.get('historic') == 'ruins' and re.search(r'사지|절터|산성|토성|봉수|광산|마을', n): k = 3; w = '옛터'
    if k is None or SKIP.search(n): continue
    if k == 1 and w == '버려진 건물' and n and not NAMED.search(n): continue
    if k == 1 and re.search(r'역\s?\(?폐역', n): w = '옛 역'
    if w == '옛 역' and n:
        n = re.sub(r'\s*\(.*?\)| 폐역$| 터$|^구 |^옛 ', '', n).strip(); n = '옛 ' + (n if n.endswith('역') else n + '역')
    if k == 1 and re.search(r'산성|토성|사지$|왜성|성지$', n): k = 3; w = '옛터'
    if n == '동굴': n = ''
    if k == 0 and t.get('fee') == 'yes': w = '관광 동굴 입구'
    add(k, n or w, la, lo, '', w if n else '', 'o', 1 if t.get('access') in ('no', 'private') else 0, sid)

for r in out:
    g = region(r[2], r[3])
    if not g: r[0] = None; continue                 # 바다·국경 밖
    if not r[5]: r[5] = g
    elif not re.match(r'\S+(특별시|광역시|특별자치시|특별자치도|도|통합특별시) ', r[5]):
        a = r[5].split(); h = g.split()
        r[5] = ' '.join((h[:h.index(a[0])] if a[0] in h else [x for x in h[:-1] if x not in a]) + a)
    r[5] = re.sub(r'^(서울|부산|대구|인천|광주|대전|울산|경기|강원|충북|충남|전북|전남|경북|경남|제주) ', '', r[5])
    w = r[5].split()
    if len(w) > 1 and w[0] != g.split()[0] and w[0] in g.split(): r[5] = ' '.join(g.split()[:g.split().index(w[0])] + w)
    w = r[5].split()                                  # '경기도 경기 하남시'처럼 두 번 적힌 도 이름
    if len(w) > 2 and w[1] in '서울 부산 대구 인천 광주 대전 울산 경기 강원 충북 충남 전북 전남 경북 경남 제주'.split(): r[5] = ' '.join([w[0]] + w[2:])
    r[5] = re.sub(r'번지\s*,', '번지,', r[5]); r[5] = re.sub(r'^강원도 ', '강원특별자치도 ', re.sub(r'^전라북도 ', '전북특별자치도 ', r[5]))
out = [r for r in out if r[0]]
# 같은 동굴이 두 자료에 있으면 국가유산청 것만 남긴다
core = lambda n: re.sub(r'\s|동굴지대|동굴|굴|유적|입구', '', n.split()[-1] if ' ' in n else n)
K1 = [r for r in out if r[1] == 0 and r[7] == 'k']; done = []
def dup(r):
    if r[1] or r[7] == 'k' or not core(r[4]): return False
    for q in K1 + done:
        if abs(q[2] - r[2]) < .012 and abs(q[3] - r[3]) < .015 and core(q[4]) == core(r[4]): return True
    done.append(r); return False
out = [r for r in out if not dup(r)]
out.sort(key=lambda r: (r[1], -r[2]))
meta = [[r[0], r[1], r[2], r[3], r[4], r[8]] for r in out]       # 지도용: 가볍게
json.dump(meta, open(O + '/places.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
os.makedirs(O + '/p', exist_ok=True)
B = {}
def bucket(i):                                       # src/app.js와 같은 식
    h = 0
    for c in i: h = (h * 31 + ord(c)) & 0xffffffff
    return h % 32
for r in out: B.setdefault(bucket(r[0]), {})[r[0]] = [r[5], r[6], r[7]]
for k, v in B.items(): json.dump(v, open(f'{O}/p/{k}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({r[0]: r[1:] for r in out}, open(S + '/all.json', 'w', encoding='utf-8'), ensure_ascii=False)
from collections import Counter
print('장소', len(out), Counter((r[1], r[7]) for r in out), '지도용', os.path.getsize(O + '/places.json') // 1024, 'KB')
for r in out[:3] + out[-2:]: print(r)
