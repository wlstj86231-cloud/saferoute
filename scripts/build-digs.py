"""2000년 이후 유물이 나온 곳과 의심 가는 곳을 사이트용으로 묶는다.
data-src/digs.json (깃에 넣지 않음)  국가유산청 '출토유물 국가귀속문화유산 현황'(2026-09-09)과 '발굴보고서 제출목록'(2023-06-30)에
                                  동네·유산 좌표를 맞춘 것. 한 줄 = [종류, 시군구코드, 이름, 위도, 경도, 허가 연도, 유적명, 점수, 지번, 시대, 조사기관, 보관기관]
                                  종류: g 동네 가운데, k 유적·시설 자리, s 시군구까지만 앎
src/picks.json                    이름난 출토지(k 5)와 의심 가는 곳(k 6, g는 갈래). 글은 직접 썼고 근거 주소(s)를 함께 둔다
→ site/data/digs.json (지도용), site/data/d/{0..127}.json (한 곳씩 볼 때)
"""
import json, math, re, hashlib, glob, os, collections
O = 'site/data'; os.makedirs(O + '/d', exist_ok=True)
for f in glob.glob(O + '/d/*.json') + glob.glob(O + '/digs.json'): os.remove(f)
rd = lambda f: json.load(open(f, encoding='utf-8'))
idx = rd(O + '/adm.json'); CODE = {r[0]: r for r in idx}; ADM = {}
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
    for k, n, b, _ in idx:
        if not (b[0] <= lo <= b[2] and b[1] <= la <= b[3]): continue
        if k not in ADM: ADM[k] = rd(f'{O}/adm/{k}.json')
        for d, bb, ps in ADM[k]:
            if bb[0] <= lo <= bb[2] and bb[1] <= la <= bb[3] and any(inside(p, lo * 1e4, la * 1e4) for p in ps): return n, d
    return '', ''
def short(n):                                       # '경상북도 경주시' → '경주', '서울특별시 종로구' → '서울 종로구'
    w = n.split()
    if len(w) == 1: return {'세종특별자치시': '세종'}.get(n, n)
    if w[0].startswith('전남광주') and (w[1].endswith('구') or w[1] == '광주'): return '광주' + (' ' + w[1] if w[1] != '광주' else '')
    if w[0][:2] in ('서울', '부산', '대구', '인천', '대전', '울산') and w[1].endswith('구'): return w[0][:2] + ' ' + w[1]
    return w[1][:-1] if len(w[1]) > 2 else w[1]
def centre(name):                                   # 시군구·시도의 가운데에 가장 가까운 읍면동 자리
    q = '전남광주통합특별시' if name.endswith(' 광주') else name
    pts = [(d[2], d[1]) for k, n, b, ds in idx if name == '전국' or (n + ' ').startswith(q + ' ') and (not name.endswith(' 광주') or n.endswith('구')) for d in ds]
    la = sum(p[0] for p in pts) / len(pts); lo = sum(p[1] for p in pts) / len(pts); return min(pts, key=lambda p: (p[0] - la) ** 2 + (p[1] - lo) ** 2)
sid = lambda *a: 'd' + hashlib.sha1('|'.join(a).encode()).hexdigest()[:8]
km = lambda a, b: math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 89)

G = {}
for t, code, nm, la, lo, *it in rd('data-src/digs.json'):
    if t == 'g':
        rn, dong = region(la, lo) if not code else (CODE[code][1], '')
        key = ('g', rn, nm)
    elif t == 'k': key = ('k', nm, f'{la:.2f}')
    else: key = ('s', nm, '')
    g = G.setdefault(key, dict(t=t, nm=nm, la=la, lo=lo, it=[])); g['it'].append(it)
    if t == 'g': g['rn'] = rn
for key, g in G.items():
    if g['t'] == 's':
        g['la'], g['lo'] = centre(g['nm']); s = short(g['nm']); g['name'] = s + ' 유물 출토지 모음'; g['addr'] = g['nm']; continue
    rn, dong = region(g['la'], g['lo']); rn = g.get('rn') or rn; s = short(rn) if rn else ''
    if g['t'] == 'g': g['name'] = f"{s} {g['nm']} 유물 출토지"; g['addr'] = ' '.join([rn] + ([dong] if dong and dong != g['nm'] and re.search('[읍면]$', dong) else []) + [g['nm']])
    else:
        n = g['nm']; c = s.split()[0] if s else ''; g['name'] = (n if not c or n.startswith(c) else f'{c} {n}') + ' 유물 출토지'; v = n.split()[-1]; g['addr'] = (rn + ' ' + (v if re.fullmatch('[가-힣]+[동리]', v) else dong)).strip() or n
# 동네와 시설이 같은 이름으로 가까이 있으면 합친다
for key in [k for k, g in G.items() if g['t'] == 'k']:
    for k2, h in G.items():
        if h['t'] == 'g' and h['name'] == G[key]['name'] and km((h['la'], h['lo']), (G[key]['la'], G[key]['lo'])) < 6: h['it'] += G.pop(key)['it']; break
# 같은 이름이 두 곳이면 읍면동을 붙인다
cnt = collections.Counter(g['name'] for g in G.values())
for g in G.values():
    if cnt[g['name']] > 1 and g['t'] == 's': g['name'] = {'전남광주': '광주광역시', '강원특별': '강원 고성', '경상남도': '경남 고성'}.get(g['nm'][:4] if '고성' in g['nm'] or g['nm'][:2] == '전남' else '', '경기 ' + short(g['nm'])) + ' 유물 출토지 모음'
    elif cnt[g['name']] > 1: d = region(g['la'], g['lo'])[1]; g['name'] = g['name'].replace(' 유물 출토지', f' ({d}) 유물 출토지') if d else g['name']

picks = rd('src/picks.json'); left = dict(G)
for p in picks:                                     # 이름난 곳과 같은 유적의 발굴은 한 자리에 모은다
    p['it'] = []
    if p['k'] != 5 or re.search('자리 미공개|앞바다', p['a']): continue
    near = [(km(p['p'], (g['la'], g['lo'])), k) for k, g in left.items() if g['t'] == 'k']
    for d, k in sorted(near, key=lambda x: x[0]):
        if d > .5: break
        w = re.sub(r'.* ', '', left[k]['nm']); w = re.sub(r'(유적|고분군|토성|산성|사지|지)$', '', w)
        if len(w) >= 2 and w in p['n'] or d < .06: p['it'] += left.pop(k)['it']

used = collections.defaultdict(list)
def free(la, lo, m=.075): i, j = round(la * 100), round(lo * 100); return all(km((la, lo), q) >= m for a in (-1, 0, 1) for b in (-1, 0, 1) for q in used[i + a, j + b])
def settle(la, lo):                                 # 지도에서 표시가 포개지면 누를 수 없으니 조금 비켜 놓는다
    x, y = la, lo; n = 0
    while not free(x, y): n += 1; r = .085 + .02 * n; a = n * 2.4; x = la + r * math.sin(a) / 111; y = lo + r * math.cos(a) / 89
    used[round(x * 100), round(y * 100)].append((x, y)); return round(x, 5), round(y, 5)
for q in rd(O + '/places.json'): used[round(q[2] * 100), round(q[3] * 100)].append((q[2], q[3]))
B = [{} for _ in range(128)]; rows = []
def bucket(i):
    h = 0
    for c in i: h = (h * 31 + ord(c)) & 0xffffffff
    return h % 128
def put(i, k, la, lo, name, addr, body, src, it, note, grp=''):
    it = sorted(it, key=lambda x: (-x[0], x[1])); assert i not in B[bucket(i)], i
    rows.append([i, k, la, lo, name, len(it)]); B[bucket(i)][i] = [addr, body, src, it, note, k, la, lo, name] + ([grp] if grp else [])
han = lambda v: f'{v:,}'
for p in picks: la, lo = settle(*p['p']); put(sid('p', p['n']), p['k'], la, lo, p['n'], p['a'], p['t'], p['s'], p['it'], '', p.get('g', ''))
NOTE = {'g': '표시는 이 동네의 가운데입니다. 실제로 발굴한 자리는 아래 이름으로 찾아야 합니다.', 'k': '표시는 유적이 있는 자리입니다. 발굴한 지점과는 조금 다를 수 있습니다.', 's': '공공 자료에 동네 이름이 없어 한데 모아 둔 목록입니다. 표시 자리는 실제 발굴한 자리와 관계가 없습니다.'}
for key, g in sorted(left.items(), key=lambda x: -len(x[1]['it'])):
    it = g['it']; y = [i[0] for i in it]; n = sum(i[2] for i in it); la, lo = settle(g['la'], g['lo'])
    yr = f'{min(y)}년' if min(y) == max(y) else f'{min(y)}년부터 {max(y)}년까지'
    body = f"{yr} 허가를 받아 발굴한 {han(len(it))}곳에서 유물 {han(n)}점이 나와 나라 소유로 등록됐습니다."
    put(sid(*key), 5, la, lo, g['name'], g['addr'], body, 'd', it, NOTE[g['t']])
json.dump(rows, open(O + '/digs.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for i, b in enumerate(B): json.dump(b, open(f'{O}/d/{i}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('표시', len(rows), collections.Counter(g['t'] for g in left.values()), '발굴', sum(r[5] for r in rows), '이름난 곳에 합친 발굴', sum(len(p['it']) for p in picks))
sz = [os.path.getsize(f'{O}/d/{i}.json') for i in range(128)]; print('지도용', os.path.getsize(O + '/digs.json') // 1024, 'KB / 조각 평균', sum(sz) // 128 // 1024, '최대', max(sz) // 1024, 'KB')
