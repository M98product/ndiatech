// La scène : rendue dans un buffer 4× plus petit puis agrandie sans lissage, pour que ce soit
// du vrai pixel art qui bouge. Monolithes d'obsidienne, le coffre (lock) avec son cadenas,
// le brasier (burn) et ses braises, des gravats au pied. Tout est procédural, rien d'importé.

const P = {
  void: [6, 6, 5], hot: [253, 247, 238], bone: [231, 219, 202], metal: [198, 186, 170], stone: [145, 134, 122],
  shade: [109, 100, 93], deep: [69, 69, 63], ink: [18, 19, 16],
  obs0: [14, 13, 18], obs1: [24, 22, 31], obs2: [38, 35, 48], obs3: [62, 58, 78],
  patina: [72, 113, 97], patinaLit: [216, 242, 217], grass: [40, 66, 52],
  ember: [224, 112, 58], emberLit: [246, 178, 107], emberDeep: [122, 52, 24], emberHot: [255, 230, 170],
};

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function mountScene(host) {
  const SCALE = 4;
  const view = document.createElement('canvas');
  host.appendChild(view);
  const vctx = view.getContext('2d');
  const buf = document.createElement('canvas');
  const ctx = buf.getContext('2d');
  let W = 0, H = 0, img, data, base, items = {}, embers = [], dust = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const put = (x, y, c, a = 1) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    if (a >= 1) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; }
    else { data[i] += (c[0] - data[i]) * a; data[i + 1] += (c[1] - data[i + 1]) * a; data[i + 2] += (c[2] - data[i + 2]) * a; }
  };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
  const inPoly = (x, y, pts) => {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  };
  const poly = (pts, c) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
        if (inPoly(x + 0.5, y + 0.5, pts)) put(x, y, c);
  };
  const line = (x0, y0, x1, y1, c) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i++) put(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), c);
  };

  // monolithe d'obsidienne : deux faces, arête éclairée, éclats de patine
  function shard(cx, gy, w, h, lean, seed) {
    const r = rng(seed);
    const tip = [cx + lean, gy - h];
    const L = [cx - w / 2, gy], R = [cx + w / 2, gy];
    const shL = [cx - w / 2 + w * 0.08 + lean * 0.35, gy - h * 0.62];
    const shR = [cx + w / 2 - w * 0.05 + lean * 0.4, gy - h * 0.7];
    const ridge = [cx + lean * 0.2 + w * 0.06, gy];
    poly([L, shL, tip, shR, R], P.obs1);
    poly([ridge, tip, shR, R], P.obs2);
    poly([L, shL, tip, [tip[0] - 1, tip[1] + 3], [cx - w * 0.15, gy]], P.obs0);
    line(shL[0], shL[1], tip[0], tip[1], P.shade);
    line(tip[0], tip[1], ridge[0], ridge[1], P.obs3);
    line(tip[0], tip[1], shR[0], shR[1], P.stone);
    line(shR[0], shR[1], R[0], R[1], P.deep);
    put(tip[0], tip[1], P.bone); put(tip[0], tip[1] + 1, P.metal);
    for (let i = 0; i < 4; i++) {
      const y = gy - h * (0.15 + r() * 0.6), x = cx + (r() - 0.3) * w * 0.5 + lean * (1 - (gy - y) / h) * 0;
      line(x, y, x + 2 + r() * 3, y - 1 - r() * 2, P.obs3);
    }
    const glints = [];
    for (let i = 0; i < 3; i++) glints.push([cx + (r() - 0.2) * w * 0.45 + lean * 0.5, gy - h * (0.25 + r() * 0.55), r() * 6.28]);
    return glints;
  }

  function stones(x0, x1, gy, n, seed) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const w = 4 + (r() * 10) | 0, h = 3 + (r() * 6) | 0, x = (x0 + r() * (x1 - x0)) | 0, y = gy - h + 1;
      rect(x, y, w, h, P.stone); rect(x, y, w, 1, P.bone); rect(x, y + 1, 1, h - 1, P.metal);
      rect(x + w - 1, y + 1, 1, h - 1, P.shade); rect(x + 1, y + h - 1, w - 1, 1, P.deep);
      if (r() > 0.5) put(x + 1 + r() * (w - 2), y + 1 + r() * (h - 2), P.shade);
    }
  }

  function vault(cx, gy) {
    const w = 38, h = 26, x = (cx - w / 2) | 0, y = gy - h;
    rect(x, y, w, h, P.stone);
    rect(x, y, w, 2, P.bone); rect(x, y + 2, w, 1, P.metal);
    rect(x, y, 2, h, P.metal); rect(x + w - 3, y + 2, 3, h - 2, P.shade);
    rect(x, y + h - 2, w, 2, P.deep);
    for (const bx of [x + 7, x + w - 10]) { rect(bx, y, 3, h, P.deep); rect(bx, y, 1, h, P.shade); }
    rect(x - 1, y + 8, w + 2, 2, P.deep); rect(x - 1, y + 8, w + 2, 1, P.shade);
    for (const [rx, ry] of [[x + 2, y + 3], [x + w - 4, y + 3], [x + 2, y + h - 4], [x + w - 4, y + h - 4]]) put(rx, ry, P.hot);
    rect(x + 4, y + h, w - 8, 1, P.ink);
    return { lockX: cx | 0, lockY: y + 12 };
  }

  function padlock(lx, ly, t) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 1.6);
    // halo
    for (let j = -9; j <= 12; j++) for (let i = -10; i <= 10; i++) {
      const d = Math.hypot(i, j * 1.1);
      if (d < 11) put(lx + i, ly + j, P.patina, (1 - d / 11) * 0.28 * pulse);
    }
    // anse
    const sx = lx - 3, sy = ly - 5;
    rect(sx, sy + 1, 1, 4, P.bone); rect(sx + 6, sy + 1, 1, 4, P.metal); rect(sx + 1, sy, 5, 1, P.bone);
    // corps
    rect(lx - 4, ly, 9, 7, P.patina); rect(lx - 4, ly, 9, 1, P.patinaLit); rect(lx - 4, ly, 1, 7, P.patinaLit);
    rect(lx + 4, ly + 1, 1, 6, P.grass);
    rect(lx, ly + 2, 1, 3, P.void); put(lx, ly + 2, P.ink);
    if (pulse > 0.85) put(lx - 2, ly + 1, P.hot);
  }

  function tokenStack(cx, gy, n) {
    for (let k = 0; k < n; k++) {
      const y = gy - 3 - k * 3, x = cx - 7 + ((k * 7) % 3) - 1;
      rect(x, y, 15, 3, P.metal); rect(x, y, 15, 1, P.bone); rect(x, y + 2, 15, 1, P.shade); rect(x + 14, y, 1, 3, P.deep);
      put(x + 3, y + 1, P.stone); put(x + 9, y + 1, P.stone);
    }
  }

  function brazier(cx, gy) {
    rect(cx - 2, gy - 9, 5, 9, P.deep); rect(cx - 2, gy - 9, 1, 9, P.shade);
    rect(cx - 6, gy - 1, 13, 1, P.deep);
    poly([[cx - 11, gy - 15], [cx + 12, gy - 15], [cx + 8, gy - 9], [cx - 7, gy - 9]], P.stone);
    rect(cx - 11, gy - 15, 24, 1, P.bone); rect(cx - 11, gy - 16, 24, 1, P.metal);
    line(cx - 7, gy - 9, cx + 8, gy - 9, P.deep);
    return { fx: cx, fy: gy - 16, fw: 22 };
  }

  function fire(f, t) {
    const { fx, fy, fw } = f;
    for (let i = 0; i < fw; i++) {
      const x = fx - fw / 2 + i + 1;
      const e = 1 - Math.abs(i - fw / 2) / (fw / 2);
      const hgt = (4 + e * 17) * (0.75 + 0.25 * Math.sin(t * 7 + i * 0.9) + 0.12 * Math.sin(t * 13.3 + i * 2.1));
      for (let j = 0; j < hgt; j++) {
        const k = j / hgt;
        const c = k < 0.25 && e > 0.45 ? P.emberHot : k < 0.5 ? P.emberLit : k < 0.82 ? P.ember : P.emberDeep;
        const sway = Math.round(Math.sin(t * 4 + j * 0.3) * k * 1.5);
        put(x + sway, fy - j, c);
      }
    }
    for (let j = -26; j <= 4; j++) for (let i = -20; i <= 20; i++) {
      const d = Math.hypot(i, j * 0.9 + 6);
      if (d < 22) put(fx + i, fy + j, P.ember, (1 - d / 22) * 0.16);
    }
  }

  function build() {
    const r = rng(7);
    ctx.fillStyle = 'rgb(6,6,5)'; ctx.fillRect(0, 0, W, H);
    img = ctx.getImageData(0, 0, W, H); data = img.data;
    const gy = H - Math.ceil((innerWidth >= 860 ? 86 : 74) / SCALE); // le sol passe au-dessus de la barre du bas
    for (let y = gy + 2; y < H; y++) for (let x = 0; x < W; x++) if (r() < 0.04) put(x, y, P.ink);
    const k = Math.min(1.25, Math.max(0.7, H / 220));
    items.glints = [
      ...shard(W * 0.1, gy, 24 * k, 118 * k, 6 * k, 3),
      ...shard(W * 0.2, gy, 15 * k, 52 * k, -4 * k, 11),
      ...shard(W * 0.83, gy, 26 * k, 96 * k, -7 * k, 21),
      ...shard(W * 0.93, gy, 14 * k, 44 * k, 3 * k, 5),
    ];
    stones(W * 0.03, W * 0.3, gy, Math.max(4, W / 40), 9);
    stones(W * 0.7, W * 0.99, gy, Math.max(4, W / 40), 13);
    tokenStack(W * 0.39, gy, 6 + ((k * 3) | 0));
    tokenStack(W * 0.35, gy, 3);
    items.vault = vault(W * 0.5, gy);
    items.fire = brazier(W * 0.64, gy);
    for (let x = 0; x < W; x++) {
      if (r() < 0.22) put(x, gy - 1, P.grass);
      if (r() < 0.06) { put(x, gy - 2, P.grass); put(x, gy - 3, P.patina); }
      put(x, gy, P.ink); put(x, gy + 1, P.void);
    }
    base = new Uint8ClampedArray(data);
    dust = Array.from({ length: Math.max(14, (W * H) / 1600) | 0 }, () => ({ x: Math.random() * W, y: Math.random() * H * 0.9, v: 0.02 + Math.random() * 0.06, p: Math.random() * 6.28 }));
    embers = [];
  }

  function resize() {
    const w = Math.ceil(innerWidth / SCALE), h = Math.ceil(innerHeight / SCALE);
    if (w === W && h === H) return;
    W = w; H = h; buf.width = W; buf.height = H;
    view.width = W * SCALE; view.height = H * SCALE;
    vctx.imageSmoothingEnabled = false;
    build();
  }

  let last = 0;
  function frame(now) {
    const t = now / 1000;
    if (now - last > 50 || reduce) {
      const dtf = Math.min(3, (now - last) / 50); last = now;
      data.set(base);
      for (const [gx, gy, ph] of items.glints) { const s = Math.sin(t * 1.3 + ph); if (s > 0.92) put(gx, gy, P.patinaLit); else if (s > 0.7) put(gx, gy, P.patina); }
      padlock(items.vault.lockX, items.vault.lockY, t);
      fire(items.fire, t);
      if (Math.random() < 0.6 * dtf) embers.push({ x: items.fire.fx + (Math.random() - 0.5) * 14, y: items.fire.fy - 8, vx: (Math.random() - 0.5) * 0.25, vy: -0.35 - Math.random() * 0.45, life: 1 });
      embers = embers.filter((e) => e.life > 0);
      for (const e of embers) {
        e.x += (e.vx + Math.sin(t * 2 + e.y * 0.1) * 0.12) * dtf; e.y += e.vy * dtf; e.life -= 0.012 * dtf;
        put(e.x, e.y, e.life > 0.66 ? P.emberHot : e.life > 0.33 ? P.emberLit : P.emberDeep, Math.min(1, e.life * 2));
      }
      for (const d of dust) {
        d.y -= d.v * dtf; d.x += Math.sin(t * 0.6 + d.p) * 0.05;
        if (d.y < 0) { d.y = H * 0.9; d.x = Math.random() * W; }
        put(d.x, d.y, P.shade, 0.35 + 0.25 * Math.sin(t + d.p));
      }
      ctx.putImageData(img, 0, 0);
      vctx.drawImage(buf, 0, 0, view.width, view.height);
    }
    if (!reduce) requestAnimationFrame(frame);
  }

  resize();
  addEventListener('resize', resize);
  requestAnimationFrame(frame);
}
