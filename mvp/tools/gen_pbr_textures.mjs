#!/usr/bin/env node
// CatMaster CR-0030 — PBR 細節貼圖集產生器（原創程序生成，CC0-1.0，可重現）
// 產出可無縫平鋪（tileable）的 2K/4K 貼圖：
//   skin_normal.png / skin_orm.png            膚質微表面（毛孔、皮溝）
//   hair_normal.png / hair_orm.png            髮絲流向（縱向絲束、各向異性粗糙度）
//   cloth_<fabric>_normal.png / _orm.png      六種高訂布料組織（斜紋毛呢／緞面／針織／防撕裂／人字呢／府綢）
// ORM 編碼採 glTF 標準：R = Ambient Occlusion、G = Roughness、B = Metalness。
// 用法：node tools/gen_pbr_textures.mjs [--out DIR] [--size 2048]
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function arg(name, dflt) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; }
const SIZE = Number(arg('--size', 2048));
const OUT = path.resolve(arg('--out', path.join(__dirname, '..', 'app', 'public', 'assets', 'pbr')));
fs.mkdirSync(OUT, { recursive: true });
const TAU = Math.PI * 2;

// ---------- PNG 編碼（RGB8，filter 0 + zlib；無第三方依賴） ----------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgb) {
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- 可平鋪雜訊 ----------
function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
// 以整數格點週期 (px, py) 平鋪的 value noise，回傳 [-1, 1]
function vnoise(x, y, px, py, seed) {
  const fx = (x / SIZE) * px, fy = (y / SIZE) * py;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = smooth(fx - x0), ty = smooth(fy - y0);
  const ix0 = ((x0 % px) + px) % px, iy0 = ((y0 % py) + py) % py;
  const ix1 = (ix0 + 1) % px, iy1 = (iy0 + 1) % py;
  const a = hash2(ix0, iy0, seed), b = hash2(ix1, iy0, seed), c = hash2(ix0, iy1, seed), d = hash2(ix1, iy1, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
function fbm(x, y, px, py, seed, oct = 3) {
  let v = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    v += amp * (vnoise(x, y, px << o, py << o, seed + o * 17) * 2 - 1);
    norm += amp; amp *= 0.5;
  }
  return v / norm;
}
function worley(x, y, cells, seed) {
  const fx = (x / SIZE) * cells, fy = (y / SIZE) * cells;
  const cx = Math.floor(fx), cy = Math.floor(fy);
  let best = 9;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const ix = ((cx + ox) % cells + cells) % cells, iy = ((cy + oy) % cells + cells) % cells;
    const jx = (cx + ox) + hash2(ix, iy, seed), jy = (cy + oy) + hash2(ix, iy, seed + 7);
    const d = Math.hypot(fx - jx, fy - jy);
    if (d < best) best = d;
  }
  return best; // 0..~1.4
}

// ---------- 高度圖 → 法線圖 + ORM ----------
function buildMaps(name, h, opt) {
  const N = SIZE;
  const { strength = 1.5, aoStrength = 0.5, roughBase = 0.75, roughVar = 0.08, metal = 0 } = opt;
  // 正規化高度到 0..1
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N * N; i++) { const v = h[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const inv = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < N * N; i++) h[i] = (h[i] - lo) * inv;

  const nrm = Buffer.alloc(N * N * 3);
  const orm = Buffer.alloc(N * N * 3);
  const roughFn = opt.roughFn || null;
  for (let y = 0; y < N; y++) {
    const ym = ((y - 1 + N) % N) * N, y0 = y * N, yp = ((y + 1) % N) * N;
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N;
      const dx = (h[y0 + xp] - h[y0 + xm]) * strength * N / 512;
      const dy = (h[yp + x] - h[ym + x]) * strength * N / 512;
      const il = 1 / Math.hypot(dx, dy, 1);
      const o = (y0 + x) * 3;
      nrm[o] = Math.round((-dx * il * 0.5 + 0.5) * 255);
      nrm[o + 1] = Math.round((-dy * il * 0.5 + 0.5) * 255);
      nrm[o + 2] = Math.round((il * 0.5 + 0.5) * 255);
      // AO：以鄰居平均高度差做 cavity
      const around = (h[y0 + xm] + h[y0 + xp] + h[ym + x] + h[yp + x]) * 0.25;
      const cavity = Math.max(0, Math.min(1, 1 - aoStrength * (around - h[y0 + x]) * 2.4));
      const rr = roughFn ? roughFn(x, y, h[y0 + x]) : roughBase + roughVar * (vnoise(x, y, 48, 48, 911) * 2 - 1);
      orm[o] = Math.round(Math.max(0, Math.min(1, cavity)) * 255);
      orm[o + 1] = Math.round(Math.max(0, Math.min(1, rr)) * 255);
      orm[o + 2] = Math.round(Math.max(0, Math.min(1, metal)) * 255);
    }
  }
  const pn = path.join(OUT, `${name}_normal.png`), po = path.join(OUT, `${name}_orm.png`);
  fs.writeFileSync(pn, encodePNG(N, N, nrm));
  fs.writeFileSync(po, encodePNG(N, N, orm));
  const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
  return {
    normal: `${name}_normal.png`, normalBytes: fs.statSync(pn).size, normalSha16: sha(pn),
    orm: `${name}_orm.png`, ormBytes: fs.statSync(po).size, ormSha16: sha(po),
    stats: { meanRough: Number((roughBase).toFixed(2)), aoStrength, normalStrength: strength },
  };
}

// 1) 膚質：皮溝網絡（Worley 邊緣）＋毛孔凹陷＋細微起伏
function skinHeight(x, y) {
  const w = worley(x, y, 96, 21); // 皮溝網絡單元
  const ridge = Math.min(1, Math.abs(w - 0.42) / 0.30); // 0 在溝線上
  const pore = worley(x, y, 256, 33);
  const dimple = Math.max(0, 1 - pore / 0.34);
  return 0.5 + 0.16 * ridge + 0.05 * fbm(x, y, 24, 24, 5, 2) - 0.10 * dimple * dimple;
}

// 2) 髮絲：近乎筆直的縱向長絲束（僅低頻同向擺動）＋次級細絲＋細微毛鱗起伏
function hairHeight(x, y) {
  const u = x / SIZE;
  // 低頻、小幅度的同向擺動：絲束保持縱向，不會交錯成辮紋／魚鱗
  const sway = (vnoise(x, y, 2, 2, 71) * 2 - 1) * 0.45;
  const sway2 = (vnoise(x, y, 3, 2, 72) * 2 - 1) * 0.35;
  const n1 = 131, n2 = 211, n3 = 67;
  const s1 = Math.sin(TAU * (u * n1 + sway));
  const s2 = Math.sin(TAU * (u * n2 + sway2) + 1.3);
  const s3 = Math.sin(TAU * (u * n3 + sway * 0.6) + 0.4);
  const env = 0.62 + 0.38 * vnoise(x, y, 3, 2, 73); // 髮束寬窄沿縱向緩慢變化
  return 0.5 + (0.20 * s1 + 0.09 * s2 + 0.13 * s3) * env + 0.045 * fbm(x, y, 128, 16, 74, 2);
}

// 3) 六種布料組織
const CLOTH = {
  academy: { // 精紡羊毛斜紋（2/2 twill）：斜向緞紋稜線＋羊毛絨毛
    height(x, y) {
      const P = SIZE / 48; // 線距
      const s = (((x * 0.92 + y * 0.92) % P) + P) % P / P;
      const tw = 1 - Math.abs(2 * s - 1);
      const cross = 0.5 + 0.5 * Math.sin(TAU * (y / SIZE) * 96);
      return 0.5 + 0.30 * tw + 0.07 * cross + 0.10 * fbm(x, y, 96, 96, 301, 2);
    },
    opt: { strength: 1.05, aoStrength: 0.34, roughBase: 0.80, roughVar: 0.07 },
  },
  satin_lace: { // 絲緞長浮線：低粗糙度、柔和緞光
    height(x, y) {
      const P = SIZE / 56;
      const s = (((x * 0.96 + y * 0.28) % P) + P) % P / P;
      const sat = Math.sin(Math.PI * s); // 圓潤長浮線
      return 0.5 + 0.22 * sat + 0.05 * fbm(x, y, 12, 56, 311, 2);
    },
    opt: { strength: 0.55, aoStrength: 0.20, roughBase: 0.34, roughVar: 0.05 },
  },
  tartan_knit: { // 細針織 V 形針目（高密度細針，近拍才看得到針目）
    height(x, y) {
      const P = SIZE / 64;
      const col = Math.floor(x / P);
      const u = (x / P) - col;
      const ch = 1 - Math.abs(2 * u - 1); // 0..1 針目中央
      const v = ((((y / P) + (col % 2 ? 0.5 : 0) + ch * 0.72) % 1) + 1) % 1;
      const loop = Math.pow(Math.abs(Math.sin(Math.PI * v)), 0.7);
      return 0.5 + 0.26 * loop * (0.55 + 0.45 * ch) + 0.07 * fbm(x, y, 64, 64, 321, 2);
    },
    opt: { strength: 0.95, aoStrength: 0.30, roughBase: 0.86, roughVar: 0.06 },
  },
  street_block: { // 機能防撕裂方格：每 1/64 週期凸起格線＋平紋底
    height(x, y) {
      const G = SIZE / 64, P = SIZE / 128;
      const gx = (x % G) < Math.max(2, G * 0.09) ? 1 : 0;
      const gy = (y % G) < Math.max(2, G * 0.09) ? 1 : 0;
      const grid = Math.max(gx, gy);
      const plain = 0.5 + 0.5 * Math.sin(TAU * x / P) * Math.sin(TAU * y / P);
      return 0.5 + 0.26 * grid + 0.13 * plain + 0.05 * fbm(x, y, 48, 48, 331, 2);
    },
    opt: { strength: 1.0, aoStrength: 0.32, roughBase: 0.58, roughVar: 0.06 },
  },
  tweed: { // 復古人字呢：交錯斜向粗毛線
    height(x, y) {
      const C = SIZE / 16, P = SIZE / 40;
      const col = Math.floor(x / C), cx = x - col * C;
      const diag = (col % 2 === 0) ? (cx + y) : (cx - y);
      const s = ((diag % P) + P) % P / P;
      const rib = 1 - Math.abs(2 * s - 1);
      const knot = 0.5 + 0.5 * Math.sin(TAU * y / (P * 0.47));
      return 0.5 + 0.30 * rib + 0.07 * knot + 0.12 * fbm(x, y, 96, 96, 341, 2);
    },
    opt: { strength: 1.05, aoStrength: 0.36, roughBase: 0.88, roughVar: 0.07 },
  },
  sailor: { // 棉府綢平紋：細密十字交織
    height(x, y) {
      const P = SIZE / 128;
      const wx = Math.sin(TAU * x / P), wy = Math.sin(TAU * y / P);
      return 0.5 + 0.19 * wx * wy + 0.06 * (Math.sin(TAU * (x + y) / (P * 2)) * 0.5) + 0.05 * fbm(x, y, 64, 64, 351, 2);
    },
    opt: { strength: 0.85, aoStrength: 0.26, roughBase: 0.72, roughVar: 0.06 },
  },
};

const manifest = {
  schema: 'catmaster-pbr-detail-v1',
  generatedBy: 'mvp/tools/gen_pbr_textures.mjs',
  license: 'CC0-1.0 (original procedural work generated for CatMaster; no third-party inputs)',
  encoding: { normal: 'tangent-space RGB, OpenGL +Y', orm: 'R=AO, G=Roughness, B=Metalness' },
  size: SIZE,
  sets: {},
};
const t0 = Date.now();
const h = new Float32Array(SIZE * SIZE);

for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = skinHeight(x, y);
manifest.sets.skin = buildMaps('skin', h, { strength: 0.55, aoStrength: 0.18, roughBase: 0.46, roughVar: 0.09, roughFn: (x, y) => 0.46 + 0.10 * (vnoise(x, y, 24, 24, 921) * 2 - 1) + 0.08 * (1 - worley(x, y, 96, 21)) });
console.log('skin done', ((Date.now() - t0) / 1000).toFixed(1) + 's');

for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = hairHeight(x, y);
manifest.sets.hair = buildMaps('hair', h, { strength: 0.85, aoStrength: 0.30, roughBase: 0.34, roughVar: 0.10, roughFn: (x, y, hv) => 0.30 + 0.24 * (1 - hv) + 0.05 * (vnoise(x, y, 64, 8, 931) * 2 - 1) });

for (const [name, def] of Object.entries(CLOTH)) {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = def.height(x, y);
  manifest.sets[`cloth_${name}`] = buildMaps(`cloth_${name}`, h, def.opt);
  console.log('cloth_' + name, 'done', ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
fs.writeFileSync(path.join(OUT, 'pbr-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const total = Object.values(manifest.sets).reduce((a, s) => a + s.normalBytes + s.ormBytes, 0);
console.log(`WROTE ${Object.keys(manifest.sets).length} sets (${Object.keys(manifest.sets).length * 2} PNG) at ${SIZE}px → ${OUT}  total ${(total / 1048576).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
