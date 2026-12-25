// CatMaster CR-0033 (v1.10.0)：真髮絲幾何層（Hair Strands）＋ TSL 各向異性髮絲著色
// 來源：VRoid 素體的髮片（Hair001 的每個 ribbon 是一條有 4–5 個截面欄位的髮束管）。
// 以每條 ribbon 的截面弧長決定髮絲數，沿 ribbon 中心線生成數千根「三角截面微管」，
// 繼承 ribbon 的 UV（沿用既有貓毛花紋烘焙貼圖）、骨骼權重（node 彈簧骨動畫照常擺動）與長度參數。
// 著色：Kajiya–Kay 雙瓣各向異性高光（主光＋暖輪廓逆光）＋根深梢淺 AO＋菲涅爾暖邊＋背光透射。
// 這個模組只建立幾何與材質；由 aaaRenderer.enhanceMaterialsForAAA() 呼叫並同步貼圖切換。
import * as THREE from 'three';
import {
  attribute, vec3, vec4, float, uniform, dot, normalize, pow, max, saturate, mix, texture, uv,
  positionViewDirection, normalView, cameraViewMatrix, oneMinus, smoothstep, sin, cos, abs,
} from 'three/tsl';

// 主光／輪廓光方向（view space；aaaRenderer.render() 每幀更新）
export const hairLights = {
  key: uniform(new THREE.Vector3(0.42, 0.62, 0.66)),
  rim: uniform(new THREE.Vector3(0.5, 0.5, -0.7)),
  cool: uniform(new THREE.Vector3(-0.6, 0.35, -0.65)),
};

export const STRAND_DEFAULTS = {
  radius: 0.00040,     // 單根髮絲基準半徑（m）
  spacing: 0.00036,    // 截面弧長上每根髮絲佔用的間距（m）
  rings: 11,           // 每根髮絲沿長度的截面環數
  maxPerRibbon: 140,
  minLen: 0.03,        // 短於此長度（m）的髮片不生成
  minArc: 0.004,
  liftMid: 0.0013,     // 中段浮起高度（讓髮絲有層次厚度）
  flyProb: 0.055,       // 飛散髮絲比例
  flyAmp: 0.0026,
  shortProb: 0.22,     // 短層髮絲比例
  // 著色
  spec1: 0.78, spec2: 0.20, exp1: 110, exp2: 22, shift: 0.20,
  rimSpec: 0.36, rimPow: 38, fresnel: 0.085, fresPow: 2.8, trans: 0.07,
  aoMin: 0.44, rootDark: 0.72, baseDim: 0.74,
};
const P = { ...STRAND_DEFAULTS };
const _q = new URLSearchParams(location.search);
for (const k of Object.keys(STRAND_DEFAULTS)) if (_q.has('hs_' + k)) { const v = parseFloat(_q.get('hs_' + k)); if (Number.isFinite(v)) P[k] = v; }
export function getStrandParams() { return { ...P }; }

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const _sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const _len = (a) => Math.hypot(a[0], a[1], a[2]);
const _norm = (a) => { const l = _len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const _cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const _lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// 把一條 ribbon 的索引集合解析成「列（沿長度）× 欄（截面）」網格
function parseRibbon(geo, idxArr, start, count) {
  const pos = geo.attributes.position, uvA = geo.attributes.uv, nrmA = geo.attributes.normal;
  const sIdx = geo.attributes.skinIndex, sWt = geo.attributes.skinWeight;
  const vset = new Set();
  for (let i = start; i < start + count; i++) vset.add(idxArr[i]);
  const rowMap = new Map();
  for (const v of vset) {
    const key = Math.round(uvA.getY(v) * 4000);
    let a = rowMap.get(key); if (!a) { a = []; rowMap.set(key, a); } a.push(v);
  }
  const keys = [...rowMap.keys()].sort((a, b) => a - b);
  const rows = [];
  for (const k of keys) {
    const vs = rowMap.get(k).sort((a, b) => uvA.getX(a) - uvA.getX(b));
    const cols = [];
    for (const v of vs) {
      const px = pos.getX(v), py = pos.getY(v), pz = pos.getZ(v);
      let dup = false;
      for (const c of cols) if (Math.abs(c.p[0] - px) + Math.abs(c.p[1] - py) + Math.abs(c.p[2] - pz) < 1.4e-4) { dup = true; break; }
      if (dup) continue;
      const col = { p: [px, py, pz], u: uvA.getX(v), v: uvA.getY(v) };
      if (nrmA) col.n = [nrmA.getX(v), nrmA.getY(v), nrmA.getZ(v)];
      if (sIdx && sWt) col.si = [sIdx.getX(v), sIdx.getY(v), sIdx.getZ(v), sIdx.getW(v)], col.sw = [sWt.getX(v), sWt.getY(v), sWt.getZ(v), sWt.getW(v)];
      cols.push(col);
    }
    if (cols.length < 2) continue;
    // 欄位間累積弧長
    const cum = [0];
    for (let c = 1; c < cols.length; c++) cum.push(cum[c - 1] + _len(_sub(cols[c].p, cols[c - 1].p)));
    const arc = cum[cum.length - 1];
    const center = [0, 0, 0];
    for (const c of cols) { center[0] += c.p[0]; center[1] += c.p[1]; center[2] += c.p[2]; }
    center[0] /= cols.length; center[1] /= cols.length; center[2] /= cols.length;
    const ctr = cols.reduce((a, c) => (a.si ? a : (c.si ? c : a)), {});
    rows.push({ cols, cum, arc, center, si: ctr.si, sw: ctr.sw });
  }
  return rows;
}

// 在某一列（可為小數列）上依「截面弧長參數 t∈[0,1]」取樣
function sampleRow(row, t) {
  const { cols, cum, arc } = row;
  if (cols.length === 1 || arc < 1e-7) return { p: cols[0].p, n: [0, 1, 0], c0: 0, c1: 0, w: 0 };
  const s = Math.min(Math.max(t, 0), 1) * arc;
  let c1 = 1; while (c1 < cum.length - 1 && cum[c1] < s) c1++;
  const c0 = c1 - 1;
  const w = (s - cum[c0]) / Math.max(1e-9, cum[c1] - cum[c0]);
  return { p: _lerp(cols[c0].p, cols[c1].p, w), rad: _norm(_sub(_lerp(cols[c0].p, cols[c1].p, w), row.center)), u: cols[c0].u + (cols[c1].u - cols[c0].u) * w, v: cols[c0].v, c0, c1, w };
}

function buildStrandsForGeometry(geo, groups, rng, out, stats) {
  const idxAttr = geo.index; if (!idxAttr) return;
  const idxArr = idxAttr.array;
  for (const g of groups) {
    const rows = parseRibbon(geo, idxArr, g.start, g.count);
    const R = rows.length; if (R < 3) { stats.skipped++; continue; }
    // 長度
    let len = 0; const ctr = []; for (let r = 0; r < R; r++) { let c = [0, 0, 0]; for (const col of rows[r].cols) { c[0] += col.p[0]; c[1] += col.p[1]; c[2] += col.p[2]; } c = c.map((x) => x / rows[r].cols.length); ctr.push(c); if (r) len += _len(_sub(c, ctr[r - 1])); }
    const rootArc = rows[0].arc + rows[0].arc * 0 + (rows[1].arc || rows[0].arc);
    const arc0 = (rows[0].arc + rows[1].arc + (rows[2]?.arc || rows[1].arc)) / 3;
    if (len < P.minLen || arc0 < P.minArc) { stats.skipped++; continue; }
    const nStrands = Math.min(P.maxPerRibbon, Math.max(3, Math.round(arc0 / P.spacing)));
    stats.ribbons++; stats.estStrands += nStrands;

    // 中心線累積長度 → 依弧長均勻取樣位置
    const cumL = [0]; for (let r = 1; r < R; r++) cumL.push(cumL[r - 1] + _len(_sub(ctr[r], ctr[r - 1])));
    const sampleR = (f) => { const s = Math.min(Math.max(f, 0), 1) * cumL[R - 1]; let r1 = 1; while (r1 < R - 1 && cumL[r1] < s) r1++; const r0 = r1 - 1; return r0 + (s - cumL[r0]) / Math.max(1e-9, cumL[r1] - cumL[r0]); };

    for (let s = 0; s < nStrands; s++) {
      const rnd = rng();
      const rnd2 = rng(); const rnd3 = rng(); const rnd4 = rng();
      const tBase = (s + 0.5) / nStrands + (rnd - 0.5) * (0.55 / nStrands);
      const isFly = rnd2 < P.flyProb;
      const fEnd = (rnd3 < P.shortProb) ? (0.42 + rnd4 * 0.5) : 1.0;
      const nr = Math.max(4, Math.round(P.rings * fEnd));
      const layer = 0.00035 + rnd3 * 0.0019;                 // 分層浮起
      const rad = P.radius * (0.5 + rnd * 1.0);
      const flyAmp = isFly ? P.flyAmp * (0.35 + rnd2 * 0.9) : 0;
      const flyPh = rnd * 6.283; const flyFreq = 5.0 + rnd4 * 7.0;
      const aoBase = Math.min(1.0, Math.max(0.42, P.aoMin + layer * 190 + (rnd4 - 0.5) * 0.24));
      const lateralDrift = (rnd2 - 0.5) * 0.05;
      const base = out.positions.length / 3;
      let prevT = null; const ringPos = [];
      const ringMeta = [];
      for (let k = 0; k < nr; k++) {
        const sl = k / (nr - 1);                 // 0..1 沿這根髮絲
        const f = sl * fEnd;                      // 0..1 沿 ribbon 全長
        const rr = sampleR(f);
        const r0 = Math.floor(rr), r1 = Math.min(R - 1, r0 + 1), a = rr - r0;
        const t = Math.min(1, Math.max(0, tBase + lateralDrift * f));
        const A = sampleRow(rows[r0], t), B = sampleRow(rows[r1], t);
        let p = _lerp(A.p, B.p, a);
        const radDir = _norm(_lerp(A.rad || [0, 1, 0], B.rad || [0, 1, 0], a));
        const lift = layer + P.liftMid * Math.pow(f, 0.65) * (1 - 0.35 * smooth01(0.7, 1.0, f));
        p = [p[0] + radDir[0] * lift, p[1] + radDir[1] * lift, p[2] + radDir[2] * lift];
        if (flyAmp > 0) {
          const env = smooth01(0.22, 1.0, f); const env2 = env * env;
          const wSide = _norm(_sub(sampleRow(rows[r1], Math.min(1, t + 0.3)).p, sampleRow(rows[r1], Math.max(0, t - 0.3)).p));
          const sw = Math.sin(f * flyFreq + flyPh) * flyAmp * env2;
          const sn = Math.cos(f * flyFreq * 0.83 + flyPh * 1.7) * flyAmp * 0.75 * env2;
          p = [p[0] + wSide[0] * sw + radDir[0] * sn + radDir[0] * 0.0035 * env2, p[1] + wSide[1] * sw + radDir[1] * sn + radDir[1] * 0.0035 * env2, p[2] + wSide[2] * sw + radDir[2] * sn + radDir[2] * 0.0035 * env2];
        }
        // 髮絲半徑：根部粗、梢端細
        const r = Math.max(0.000045, rad * (1 - 0.86 * Math.pow(sl, 1.7)));
        ringPos.push(p); ringMeta.push({ r, radDir, u: A.u + (B.u - A.u) * a, v: A.v + (B.v - A.v) * a, va: a, r0, r1 });
      }
      // 截面環（3 邊）
      const SIDE = 3;
      const tmpN = [[], [], []];
      for (let k = 0; k < nr; k++) {
        const pPrev = ringPos[Math.max(0, k - 1)], pNext = ringPos[Math.min(nr - 1, k + 1)];
        let T = _norm(_sub(pNext, pPrev)); if (!Number.isFinite(T[0]) || _len(T) < 1e-6) T = [0, -1, 0];
        const meta = ringMeta[k];
        let Bv = _cross(T, meta.radDir); if (_len(Bv) < 1e-5) Bv = _cross(T, [1, 0, 0]); Bv = _norm(Bv);
        const Nv = _norm(_cross(Bv, T));
        for (let j = 0; j < SIDE; j++) {
          const ang = (j / SIDE) * Math.PI * 2;
          const nx = Math.cos(ang) * Bv[0] + Math.sin(ang) * Nv[0], ny = Math.cos(ang) * Bv[1] + Math.sin(ang) * Nv[1], nz = Math.cos(ang) * Bv[2] + Math.sin(ang) * Nv[2];
          out.positions.push(ringPos[k][0] + nx * meta.r, ringPos[k][1] + ny * meta.r, ringPos[k][2] + nz * meta.r);
          out.normals.push(nx, ny, nz);
          out.uvs.push(meta.u, meta.v);
          out.t4.push(T[0], T[1], T[2], k / (nr - 1));
          out.a2.push(aoBase, rnd);
        }
      }
      // 骨骼權重（每列取中間欄位的關節）
      for (let k = 0; k < nr; k++) {
        const m = ringMeta[k]; const rowA = rows[m.r0];
        let si = rowA.si, sw = rowA.sw;
        if (!si) { // 從最近欄位找
          for (const col of rowA.cols) { if (col.si) { si = col.si; sw = col.sw; break; } }
        }
        if (!si) { si = [0, 0, 0, 0]; sw = [1, 0, 0, 0]; }
        for (let j = 0; j < SIDE; j++) { out.skinI.push(si[0], si[1], si[2], si[3]); out.skinW.push(sw[0], sw[1], sw[2], sw[3]); }
      }
      // 索引
      for (let k = 0; k < nr - 1; k++) {
        const a0 = base + k * SIDE, b0 = base + (k + 1) * SIDE;
        for (let j = 0; j < SIDE; j++) {
          const j1 = (j + 1) % SIDE;
          out.indices.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1);
        }
      }
      stats.strands++;
    }
  }
}
function smooth01(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

// 髮絲顏色 = 烘焙貓毛花紋貼圖（依 ribbon UV）× 內層遮蔽（aoMin..1）× 根深梢淺
function makeStrandColorNode(map) {
  const ao = attribute('aHairA2', 'vec2').x;
  const tip = attribute('aHairT4', 'vec4').w;
  const aoMul = mix(float(P.aoMin), float(1.0), ao).mul(mix(float(P.rootDark), float(1.0), smoothstep(0.0, 0.45, tip)));
  return texture(map, uv()).rgb.mul(aoMul);
}

function makeStrandMaterial(map) {
  const mat = new THREE.MeshStandardNodeMaterial({ name: 'HairStrands_TSL' });
  mat.side = THREE.DoubleSide;
  mat.roughness = 0.52; mat.metalness = 0.0;
  if (map) mat.colorNode = makeStrandColorNode(map);
  const col = map ? texture(map, uv()).rgb : vec3(0.6, 0.45, 0.35);
  const T = normalize(cameraViewMatrix.mul(vec4(attribute('aHairT4', 'vec4').xyz, 0.0)).xyz);
  const N = normalize(normalView);
  const V = normalize(positionViewDirection);
  const tip = attribute('aHairT4', 'vec4').w;
  const rnd = attribute('aHairA2', 'vec2').y;
  const ao = attribute('aHairA2', 'vec2').x;
  const rootAO = mix(float(P.rootDark), float(1.0), smoothstep(0.0, 0.26, tip));
  // Kajiya–Kay：切線沿法線位移，主高光與副高光
  const shift = float(-0.12).add(tip.mul(P.shift * 2.0)).add(rnd.sub(0.5).mul(0.08));
  const Ts = normalize(T.add(N.mul(shift)));
  const specFn = (L, expB, expSpan) => {
    const H = normalize(L.add(V));
    const th = dot(Ts, H);
    const sinTH = pow(max(float(0.0), float(1.0).sub(th.mul(th))), float(0.5));
    const e1 = float(P.exp1).add(rnd.mul(expSpan));
    return { lobe1: pow(sinTH, e1), lobe2: pow(sinTH, float(P.exp2)), ndl: saturate(dot(N, L).mul(0.55).add(0.45)) };
  };
  const k = specFn(hairLights.key, P.exp1, 70);
  const hiTint = mix(vec3(1.0, 0.985, 0.95), col.rgb.mul(1.6).add(0.35), float(0.14));
  const keySpec = k.lobe1.mul(hiTint).mul(P.spec1).add(k.lobe2.mul(vec3(1.0, 0.82, 0.64)).mul(P.spec2)).mul(k.ndl);
  const r = specFn(hairLights.rim, 30, 26);
  const rimSpec = r.lobe1.mul(vec3(1.0, 0.74, 0.5)).mul(P.rimSpec).add(r.lobe2.mul(vec3(1.0, 0.62, 0.42)).mul(P.rimSpec * 0.38));
  const c = specFn(hairLights.cool, 24, 20);
  const coolSpec = c.lobe1.mul(vec3(0.62, 0.74, 1.0)).mul(P.rimSpec * 0.34);
  // 菲涅爾暖邊（髮絲外輪廓）
  const fres = pow(oneMinus(saturate(dot(N, V))), float(P.fresPow)).mul(P.fresnel).mul(vec3(1.0, 0.84, 0.68));
  // 背光透射
  const back = pow(saturate(dot(V.negate(), hairLights.key)), float(3.2)).mul(P.trans).mul(vec3(1.0, 0.8, 0.55));
  const specAll = keySpec.add(rimSpec).add(coolSpec).add(fres).add(back);
  mat.emissiveNode = specAll.mul(ao).mul(rootAO);
  return mat;
}

// CR-0042：確認髮絲層仍綁在「目前場景內、骨架完整」的髮片上；舊版換造型後可能殘留上一隻貓的髮絲快取。
export function isHairStrandsValid(vrm) {
  const hs = vrm?.scene?.userData?.__hairStrands;
  const mesh = hs?.mesh;
  if (!mesh || !mesh.skeleton) return false;
  const scene = vrm.scene;
  const inScene = (o) => { let c = o; while (c) { if (c === scene) return true; c = c.parent; } return false; };
  if (!inScene(mesh)) return false;
  return mesh.skeleton.bones.length > 0 && mesh.skeleton.bones.every((b) => b && inScene(b));
}

// 為 VRM 內所有髮片建立一層髮絲（同一個骨架 → 合併成單一 SkinnedMesh）
export function buildHairStrands(vrm, opts = {}) {
  const stats = { sourceMeshes: 0, usedMeshes: 0, mismatchedMeshes: 0, ribbons: 0, skipped: 0, estStrands: 0, strands: 0, triangles: 0, vertices: 0, built: false };
  if (!vrm?.scene) return stats;
  if (opts.density) P.spacing = P.spacing / opts.density;
  const scene = vrm.scene;
  const inScene = (o) => { let c = o; while (c) { if (c === scene) return true; c = c.parent; } return false; };
  const oldHs = scene.userData.__hairStrands;
  if (oldHs?.mesh) { oldHs.mesh.parent?.remove(oldHs.mesh); oldHs.mesh.geometry?.dispose?.(); scene.userData.__hairStrands = null; }
  const hairMeshes = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const isHairGeom = /Hair001|Hair_00_HAIR|^Hair\d*\.baked/i.test(o.name || '') && !/HairBack/i.test(o.name || '');
    const hasHairMat = mats.some((m) => m && /HAIR_0?1|_HAIR$/i.test(m.name || '') && !/HAIR_02|HAIR_03|HairBack/i.test(m.name || ''));
    if (isHairGeom && hasHairMat) hairMeshes.push(o);
  });
  stats.sourceMeshes = hairMeshes.length;
  if (!hairMeshes.length) return stats;
  // CR-0042（v1.19.0）：只合併骨架一致（同一組骨骼物件、順序相同，且所有骨骼都還在目前場景內）的髮片。
  // 原本全部合併後綁到第一片髮片的骨架；若場景裡混到上一隻貓／已被移除的 HairJoint 骨架，
  // 調整體型尺寸或動作時，被殘留骨架權重拉住的髮絲就不會跟著頭部縮放而脫離頭部。
  const ref = hairMeshes.find((o) => o.isSkinnedMesh && o.skeleton && o.skeleton.bones.length && o.skeleton.bones.every((b) => b && inScene(b)));
  if (!ref) return stats;
  const refBones = ref.skeleton.bones;
  const usable = hairMeshes.filter((o) => {
    if (!o.isSkinnedMesh || !o.skeleton) return false;
    const bs = o.skeleton.bones;
    if (bs.length !== refBones.length) return false;
    for (let i = 0; i < bs.length; i++) if (bs[i] !== refBones[i]) return false;
    return true;
  });
  stats.usedMeshes = usable.length;
  stats.mismatchedMeshes = hairMeshes.length - usable.length;
  const out = { positions: [], normals: [], uvs: [], t4: [], a2: [], skinI: [], skinW: [], indices: [] };
  const rng = mulberry32(0xC47A11);
  for (const o of usable) {
    const g = o.geometry; const idxCount = g.index ? g.index.count : 0; if (!idxCount) continue;
    const groups = (g.groups && g.groups.length) ? g.groups.filter((x) => idxCount > 0) : [{ start: 0, count: idxCount }];
    buildStrandsForGeometry(g, groups, rng, out, stats);
  }
  if (!stats.strands) return stats;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uvs, 2));
  geo.setAttribute('aHairT4', new THREE.Float32BufferAttribute(out.t4, 4));
  geo.setAttribute('aHairA2', new THREE.Float32BufferAttribute(out.a2, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.skinW, 4));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(out.indices), 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.35, 0), 0.9);
  stats.triangles = out.indices.length / 3; stats.vertices = out.positions.length / 3;
  const mat = makeStrandMaterial(null);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.bindMode = ref.bindMode;
  mesh.bind(ref.skeleton, ref.bindMatrix.clone());
  mesh.name = 'CatMaster_HairStrands';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.__isHairStrands = true;
  mesh.renderOrder = 1;
  // 加到第一片髮片 mesh 的父層（座標系與骨架一致）
  if (ref.parent) ref.parent.add(mesh); else scene.add(mesh);
  // 記錄在 vrm 上供材質同步
  scene.userData.__hairStrands = { mesh, mat, stats };
  stats.built = true;
  return stats;
}

// 同步烘焙貼圖（貓毛花紋）到髮絲材質；並將底層髮片壓暗成「內層髮束」
export function syncHairStrandMaterial(vrm, map) {
  const hs = vrm?.scene?.userData?.__hairStrands; if (!hs) return null;
  if (map && hs.mat.map !== map) {
    hs.mat.map = map;
    hs.mat.colorNode = makeStrandColorNode(map);
    hs.mat.needsUpdate = true;
  }
  return hs;
}
