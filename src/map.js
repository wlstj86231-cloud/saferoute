// 트립마킹 지도 엔진. 그림 조각과 점만 그린다. 화면은 캔버스 한 장이고, 바뀔 때만 다시 그린다.
// 좌표: 세계 좌표 [0,1) 웹 메르카토르. z는 소수 확대 단계(256px 조각 기준).
const TAU = Math.PI * 2, T = 256;
export const lngX = (lng) => lng / 360 + 0.5;
export const latY = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
export const xLng = (x) => (x - 0.5) * 360;
export const yLat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BOX = [lngX(123.2), latY(39.6), lngX(133.2), latY(31.8)];

export class TripMap {
  constructor(el, { center, zoom, layers, minZoom = 6, maxZoom = 20, maxTile = 19, onMove, onTap, onHold, drawPoint }) {
    this.el = el; this.cv = document.createElement('canvas'); this.cv.className = 'map-canvas'; el.prepend(this.cv);
    this.g = this.cv.getContext('2d', { alpha: false, desynchronized: true });
    Object.assign(this, { layers, minZoom, maxZoom, maxTile, onMove, onTap, onHold, drawPoint });
    this.x = lngX(center[0]); this.y = latY(center[1]); this.z = zoom;
    this.tiles = new Map(); this.queue = new Map(); this.busy = 0; this.tick = 0;
    this.pts = []; this.clusters = new Map(); this.sel = null; this.me = null;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.frame = this.frame.bind(this);
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize(); this.bind();
  }

  // ---------- 크기와 다시 그리기 ----------
  resize() {
    const r = this.el.getBoundingClientRect(); if (!r.width) return;
    this.w = r.width; this.h = r.height; this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
    // 선명한 화면에서는 한 단계 자세한 조각을 쓴다. 글자가 번지지 않는다.
    this.sharp = this.dpr > 1.3; this.snap = this.sharp ? 0.6 : 0;
    this.limit = this.w < 700 ? 260 : 520;
    this.clampCenter(); this.draw(); // 크기를 바꾸면 캔버스가 비므로 바로 그린다
  }
  wake() { if (!this.raf) this.raf = requestAnimationFrame(this.frame); }
  frame(now) {
    this.raf = 0; let more = false;
    if (this.anim) more = this.anim(now) || more;
    more = this.draw(now) || more;
    if (more) this.wake();
  }
  get scale() { return T * 2 ** this.z; }
  clampCenter() {
    this.z = clamp(this.z, this.minZoom, this.maxZoom);
    this.x = clamp(this.x, BOX[0], BOX[2]); this.y = clamp(this.y, BOX[1], BOX[3]);
  }
  toScreen(x, y) { const s = this.scale; return [(x - this.x) * s + this.w / 2, (y - this.y) * s + this.h / 2]; }
  toWorld(px, py) { const s = this.scale; return [this.x + (px - this.w / 2) / s, this.y + (py - this.h / 2) / s]; }
  center() { return [xLng(this.x), yLat(this.y)]; }
  bounds() { const a = this.toWorld(0, 0), b = this.toWorld(this.w, this.h); return [xLng(a[0]), yLat(b[1]), xLng(b[0]), yLat(a[1])]; }

  draw(now = performance.now()) {
    const { g, w, h, dpr } = this; if (!w) return false;
    this.tick++;
    const s = this.scale, tz = clamp(Math.round(this.z + (this.sharp ? 0.4 : 0)), this.minZoom, this.maxTile), n = 2 ** tz, ts = s / n;
    const ox = this.x * s - w / 2, oy = this.y * s - h / 2;
    const x0 = Math.floor(ox / ts), x1 = Math.floor((ox + w) / ts), y0 = Math.floor(oy / ts), y1 = Math.floor((oy + h) / ts);
    const cxT = (x0 + x1) / 2, cyT = (y0 + y1) / 2;
    let fading = false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.fillStyle = this.layers[0].bg; g.fillRect(0, 0, this.cv.width, this.cv.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = this.moving || this.anim ? 'low' : 'medium';
    for (const t of this.queue.values()) t.want = 0;
    const px = (v) => Math.round((v * ts - ox) * dpr), py = (v) => Math.round((v * ts - oy) * dpr);
    for (let li = 0; li < this.layers.length; li++) {
      const L = this.layers[li];
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const dist = Math.hypot(tx - cxT, ty - cyT);
        const t = this.get(L, tz, tx, ty, 1000 - dist - li * 2);
        const X = px(tx), Y = py(ty), W = px(tx + 1) - X, H = py(ty + 1) - Y;
        const age = t.img ? (li || this.reduced ? 1 : Math.min(1, (now - t.at) / 140)) : 0;
        if (age < 1) { this.under(L, tz, tx, ty, X, Y, W, H); if (t.img) fading = true; }
        if (t.img) { g.globalAlpha = age; g.drawImage(t.img, X, Y, W, H); g.globalAlpha = 1; }
      }
    }
    // 넓은 그림을 먼저 깔아 빈 화면이 보이지 않게 한다
    const cz = tz - 3;
    if (cz >= this.minZoom) for (let ty = y0 >> 3; ty <= y1 >> 3; ty++) for (let tx = x0 >> 3; tx <= x1 >> 3; tx++) this.get(this.layers[0], cz, tx, ty, 2000);
    // 가장자리 한 줄을 미리 받는다(움직이지 않을 때만)
    if (!this.moving && !this.anim && this.busy < 4) for (const L of this.layers) {
      for (let tx = x0 - 1; tx <= x1 + 1; tx++) { this.get(L, tz, tx, y0 - 1, 1); this.get(L, tz, tx, y1 + 1, 1); }
      for (let ty = y0; ty <= y1; ty++) { this.get(L, tz, x0 - 1, ty, 1); this.get(L, tz, x1 + 1, ty, 1); }
    }
    this.pump(); this.trim();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawPoints();
    if (this.onMove) this.onMove(this);
    return fading;
  }

  // ---------- 조각 ----------
  get(L, z, x, y, want) {
    const k = L.id + z + '/' + x + '/' + y; let t = this.tiles.get(k);
    if (!t) { t = { k, url: L.url(z, x, y), img: null, at: 0, want, fail: 0 }; this.tiles.set(k, t); this.queue.set(k, t); }
    else if (!t.img && t.fail !== 9 && !t.load && !this.queue.has(k) && performance.now() > (t.retry || 0)) this.queue.set(k, t);
    t.want = Math.max(t.want, want); t.use = this.tick; return t;
  }
  under(L, z, x, y, X, Y, W, H) {
    const g = this.g;
    for (let d = 1; d <= 6 && z - d >= this.minZoom; d++) {
      const p = this.tiles.get(L.id + (z - d) + '/' + (x >> d) + '/' + (y >> d));
      if (p && p.img) { const c = T >> d, m = (1 << d) - 1; p.use = this.tick; g.drawImage(p.img, (x & m) * c, (y & m) * c, c, c, X, Y, W, H); return; }
    }
    // 축소할 때는 이미 있는 자세한 조각을 이어 붙인다
    const w2 = W >> 1, h2 = H >> 1;
    for (let i = 0; i < 4; i++) {
      const q = this.tiles.get(L.id + (z + 1) + '/' + (x * 2 + (i & 1)) + '/' + (y * 2 + (i >> 1)));
      if (q && q.img) { q.use = this.tick; g.drawImage(q.img, X + (i & 1) * w2, Y + (i >> 1) * h2, i & 1 ? W - w2 : w2, i >> 1 ? H - h2 : h2); }
    }
  }
  pump() {
    if (this.busy >= 10 || !this.queue.size) return;
    const list = [...this.queue.values()].filter((t) => { if (t.want > 0) return true; this.queue.delete(t.k); this.tiles.delete(t.k); return false; }).sort((a, b) => b.want - a.want);
    for (const t of list) { if (this.busy >= 10) break; this.queue.delete(t.k); this.load(t); }
  }
  async load(t) {
    this.busy++; t.load = new AbortController();
    try {
      const r = await fetch(t.url, { signal: t.load.signal, mode: 'cors', credentials: 'omit' });
      if (r.status === 404) { t.fail = 9; return; }
      if (!r.ok) throw 0;
      t.img = await createImageBitmap(await r.blob()); t.at = performance.now();
    } catch { if (t.fail !== 9) { t.fail++; t.retry = performance.now() + 1500 * t.fail; if (t.fail < 4) setTimeout(() => this.wake(), 1600 * t.fail); } }
    finally { t.load = null; this.busy--; this.wake(); }
  }
  trim() {
    if (this.tiles.size <= this.limit) return;
    const old = [...this.tiles.values()].filter((t) => t.use < this.tick - 1 && !t.load).sort((a, b) => a.use - b.use);
    for (let i = 0; i < old.length && this.tiles.size > this.limit * 0.8; i++) { old[i].img && old[i].img.close(); this.queue.delete(old[i].k); this.tiles.delete(old[i].k); }
  }
  setLayers(l) { this.layers = l; this.queue.clear(); for (const [k, t] of this.tiles) if (!t.img && !t.load) this.tiles.delete(k); this.wake(); }

  // ---------- 점 ----------
  setPoints(p) { this.pts = p; this.clusters.clear(); this.wake(); }
  level(z) {
    const lv = clamp(Math.floor(z), this.minZoom, 16); let c = this.clusters.get(lv); if (c) return c;
    c = [];
    if (lv >= 16) for (const p of this.pts) c.push({ x: p.x, y: p.y, n: 1, p });
    else {
      // 가까운 묶음에 넣고, 없으면 새로 만든다. 이웃 칸까지 봐서 동그라미가 겹치지 않는다.
      const px = lv < 8 ? 62 : lv < 11 ? 54 : 44, cell = px / (T * 2 ** lv), m = new Map();
      for (const p of this.pts) {
        const i = Math.floor(p.x / cell), j = Math.floor(p.y / cell); let best = null, d = cell * cell;
        for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const q of m.get(a * 1e6 + b) || []) { const e = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (e < d) { d = e; best = q; } }
        if (best) best.n++; else { const q = { x: p.x, y: p.y, n: 1, p }, k = i * 1e6 + j; m.has(k) ? m.get(k).push(q) : m.set(k, [q]); c.push(q); }
      }
    }
    this.clusters.set(lv, c); return c;
  }
  drawPoints() {
    const { g, w, h } = this, s = this.scale, ox = this.x * s - w / 2, oy = this.y * s - h / 2, hit = (this.hits = []), lab = [];
    for (const c of this.level(this.z)) {
      const X = c.x * s - ox, Y = c.y * s - oy; if (X < -30 || Y < -30 || X > w + 30 || Y > h + 40) continue;
      if (this.sel && c.n === 1 && c.p.id === this.sel.id) continue;
      this.drawPoint(g, c, X, Y, false, this.z); hit.push([X, Y, c]);
      if (c.n === 1 && this.z >= 12.5) lab.push([X, Y, c.p]);
    }
    if (this.z >= 12.5) this.drawLabels(lab);
    if (this.me) {
      const [X, Y] = this.toScreen(this.me.x, this.me.y), r = (this.me.acc / (40075016 * Math.cos((yLat(this.me.y) * Math.PI) / 180))) * s;
      if (r > 12) { g.fillStyle = 'rgba(28,110,242,.13)'; g.beginPath(); g.arc(X, Y, Math.min(r, 2000), 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(X, Y, 9, 0, TAU); g.fill(); g.fillStyle = '#1c6ef2'; g.beginPath(); g.arc(X, Y, 6.5, 0, TAU); g.fill();
    }
    if (this.sel) { const [X, Y] = this.toScreen(this.sel.x, this.sel.y); this.drawPoint(g, { n: 1, p: this.sel }, X, Y, true, this.z); }
  }
  drawLabels(lab) {
    const g = this.g, box = []; g.font = '600 12px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round'; g.lineWidth = 3.5;
    for (const [X, Y, p] of lab) {
      const t = (p.lb ||= ((n) => (n.length > 14 ? n.slice(0, 13) + '…' : n))(p.name.replace(/ 유물 출토지$/, ''))), W = (p.lw ||= g.measureText(t).width) / 2 + 3, y = Y + 12;
      if (box.some((b) => X - W < b[2] && X + W > b[0] && y < b[3] && y + 15 > b[1])) continue;
      box.push([X - W, y, X + W, y + 15]); g.strokeStyle = 'rgba(255,255,255,.95)'; g.strokeText(t, X, y); g.fillStyle = '#17211b'; g.fillText(t, X, y);
    }
  }
  hitTest(px, py) { let b = null, d = 24 * 24; for (const [X, Y, c] of this.hits || []) { const e = (X - px) ** 2 + (Y - py) ** 2; if (e < d) { d = e; b = c; } } return b; }

  // ---------- 움직임 ----------
  stop() { this.anim = null; }
  zoomAt(z, px, py) { const [wx, wy] = this.toWorld(px, py); this.z = clamp(z, this.minZoom, this.maxZoom); const s = this.scale; this.x = wx - (px - this.w / 2) / s; this.y = wy - (py - this.h / 2) / s; this.clampCenter(); }
  // 목표 단계로 부드럽게 다가간다. 연달아 굴리면 목표만 바뀐다.
  zoomTo(z, px = this.w / 2, py = this.h / 2) {
    z = clamp(z, this.minZoom, this.maxZoom); if (this.reduced) { this.zoomAt(z, px, py); this.zt = null; return this.wake(); }
    this.zt = z; this.zp = [px, py]; if (this.anim && this.anim.zoom) return;
    let last = performance.now();
    const f = (now) => { const dt = Math.min(50, now - last); last = now; const d = this.zt - this.z; if (Math.abs(d) < 0.004) { this.zoomAt(this.zt, ...this.zp); this.anim = this.zt = null; return false; } this.zoomAt(this.z + d * (1 - Math.exp(-dt / 65)), ...this.zp); return true; };
    f.zoom = 1; this.anim = f; this.wake();
  }
  step(d, px, py) { const base = this.zt ?? this.z; this.zoomTo((d > 0 ? Math.floor(base - this.snap + 1.02) : Math.ceil(base - this.snap - 1.02)) + this.snap, px, py); }
  flyTo(lng, lat, z = this.z, dy = 0) {
    const x0 = this.x, y0 = this.y, z0 = this.z, x1 = lngX(lng); z = clamp(z, this.minZoom, this.maxZoom); const y1 = latY(lat) + dy / (T * 2 ** z);
    const far = Math.hypot(x1 - x0, y1 - y0) * T * 2 ** Math.min(z0, z) / Math.max(this.w, this.h);
    if (this.reduced) { this.x = x1; this.y = y1; this.z = z; this.clampCenter(); return this.wake(); }
    const dip = Math.max(0, Math.log2(far / 1.2)), ms = clamp(260 + far * 130, 260, 900); const t0 = performance.now();
    this.anim = (now) => {
      const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      this.z = clamp(z0 + (z - z0) * e - dip * Math.sin(Math.PI * t), this.minZoom, this.maxZoom); this.x = x0 + (x1 - x0) * e; this.y = y0 + (y1 - y0) * e;
      if (t === 1) { this.anim = null; this.clampCenter(); return false; } return true;
    }; this.wake();
  }
  bind() {
    const c = this.cv, P = new Map(); let start, trail = [], moved = false, pinch = null, tapAt = 0, tapPos, hold, dragZoom = null, rect;
    const at = (e) => [e.clientX - rect.left, e.clientY - rect.top];
    c.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; rect = c.getBoundingClientRect(); c.setPointerCapture(e.pointerId); const p = at(e); P.set(e.pointerId, p); this.stop(); this.zt = null; this.moving = true;
      clearTimeout(hold);
      if (P.size === 1) {
        start = p; moved = false; trail = [[performance.now(), ...p]];
        if (performance.now() - tapAt < 300 && tapPos && Math.hypot(p[0] - tapPos[0], p[1] - tapPos[1]) < 36) dragZoom = { y: p[1], z: this.z };
        else if (e.pointerType !== 'mouse') hold = setTimeout(() => { if (!moved && P.size === 1) { moved = true; this.onHold && this.onHold(...this.toWorld(...p)); } }, 520);
      } else { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: this.z, w: this.toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; moved = true; dragZoom = null; }
    });
    c.addEventListener('pointermove', (e) => {
      const q = P.get(e.pointerId); if (!q) { if (e.pointerType === 'mouse' && this.hits) { rect = c.getBoundingClientRect(); c.style.cursor = this.hitTest(...at(e)) ? 'pointer' : ''; } return; }
      const p = at(e);
      if (P.size === 1) {
        if (!moved && Math.hypot(p[0] - start[0], p[1] - start[1]) < (e.pointerType === 'mouse' ? 3 : 8)) return;
        if (!moved) { moved = true; clearTimeout(hold); P.set(e.pointerId, p); c.style.cursor = 'grabbing'; if (!dragZoom) return; }
        if (dragZoom) this.zoomAt(dragZoom.z + (p[1] - dragZoom.y) / 110, this.w / 2, this.h / 2);
        else { const s = this.scale; this.x -= (p[0] - q[0]) / s; this.y -= (p[1] - q[1]) / s; this.clampCenter(); const now = performance.now(); trail.push([now, ...p]); while (trail.length > 2 && now - trail[0][0] > 90) trail.shift(); }
        P.set(e.pointerId, p);
      } else {
        P.set(e.pointerId, p); const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
        this.z = clamp(pinch.z + Math.log2(d / pinch.d), this.minZoom, this.maxZoom); const s = this.scale;
        this.x = pinch.w[0] - ((a[0] + b[0]) / 2 - this.w / 2) / s; this.y = pinch.w[1] - ((a[1] + b[1]) / 2 - this.h / 2) / s; this.clampCenter();
      }
      this.wake();
    });
    const up = (e) => {
      if (!P.delete(e.pointerId)) return; clearTimeout(hold); c.style.cursor = '';
      if (P.size === 1) { const p = [...P.values()][0]; start = p; trail = [[performance.now(), ...p]]; pinch = null; return; }
      if (P.size) return; pinch = null; this.moving = false; const now = performance.now();
      if (!moved && e.type === 'pointerup') {
        if (dragZoom) { dragZoom = null; tapAt = 0; this.step(1, ...start); return; }
        tapAt = now; tapPos = start; const h = this.hitTest(...start), p = start;
        if (h) { tapAt = 0; this.onTap(h, ...p); } else setTimeout(() => { if (tapAt === now) this.onTap(null, ...p); }, 310);
        return;
      }
      if (dragZoom) { dragZoom = null; tapAt = 0; this.wake(); return; }
      // 놓는 순간의 빠르기로 미끄러진다
      const a = trail[0], b = trail[trail.length - 1], dt = b && a ? b[0] - a[0] : 0;
      if (!this.reduced && dt > 12 && now - b[0] < 60) {
        let vx = (b[1] - a[1]) / dt, vy = (b[2] - a[2]) / dt, last = now; const v = Math.hypot(vx, vy);
        if (v > 0.12) { const k = Math.min(1, 4 / v); vx *= k; vy *= k; this.anim = (n) => { const d = Math.min(40, n - last); last = n; const s = this.scale; this.x -= (vx * d) / s; this.y -= (vy * d) / s; this.clampCenter(); const q = Math.exp(-d / 300); vx *= q; vy *= q; if (Math.hypot(vx, vy) < 0.015) { this.anim = null; return true; } return true; }; }
      }
      this.wake();
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    let settle;
    c.addEventListener('wheel', (e) => {
      e.preventDefault(); const r = c.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top]; const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(dy) >= 90 && !e.ctrlKey) return this.step(-dy, ...p);
      this.zoomTo((this.zt ?? this.z) - dy * (e.ctrlKey ? 0.012 : 0.006), ...p);
      if (!this.sharp) { clearTimeout(settle); settle = setTimeout(() => this.zoomTo(Math.round(this.zt ?? this.z), ...p), 260); }
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.pointerType === 'touch') return; const r = c.getBoundingClientRect(); this.onHold && this.onHold(...this.toWorld(e.clientX - r.left, e.clientY - r.top)); });
    c.tabIndex = 0; c.setAttribute('role', 'application'); c.setAttribute('aria-label', '지도. 화살표로 옮기고 더하기 빼기로 확대하거나 줄입니다.');
    c.addEventListener('keydown', (e) => {
      const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (m) { e.preventDefault(); const s = this.scale; this.flyTo(xLng(this.x + (m[0] * 120) / s), yLat(clamp(this.y + (m[1] * 120) / s, 0.01, 0.99))); } else if (e.key === '+' || e.key === '=') this.step(1); else if (e.key === '-') this.step(-1);
    });
  }
}
export const FONT = 'Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
