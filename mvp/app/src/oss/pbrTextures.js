// CatMaster CR-0030：PBR 細節貼圖集載入器（原創程序生成貼圖，CC0-1.0）
// 貼圖由 mvp/tools/gen_pbr_textures.mjs 產生：每組＝法線圖（tangent-space）＋ORM（R=AO, G=Roughness, B=Metalness）。
// 全部是可無縫平鋪的細節圖層，以 UV repeat 疊在 VRM 素體 UV 圖集上；不動 2K 主色圖集，切換貓咪仍即時。
import * as THREE from 'three';

export const FABRIC_STYLES = ['academy', 'satin_lace', 'tartan_knit', 'street_block', 'tweed', 'sailor'];
export const STYLE_SCALE = { academy: 1.0, satin_lace: 1.0, tartan_knit: 0.6, street_block: 1.0, tweed: 1.0, sailor: 0.6 };

const PBR = {
  ready: false,
  enabled: true,
  source: null,
  maxAnisotropy: 1,
  skin: null,
  hair: null,
  cloth: {},
  loaded: 0,
  total: 0,
  bytes: 0,
  errors: [],
  params: {
    styleRepeat: {},   // 實際各布料 repeat（weave × STYLE_SCALE）
    weave: 8.0,        // 布料組織基準 repeat（UV 圖集上的平鋪次數；各布料再乘 styleScale）
    skinRepeat: 5.0,   // 膚質微表面 repeat
    hairRepeatX: 1.0,  // 髮絲縱向 repeat（沿髮流）
    hairRepeatY: 1.0,
    skinNormal: 0.18,  // 法線強度
    hairNormal: 0.14,
    clothNormal: 0.34,
    shoesNormal: 0.22,
  },
};

function applyParams() {
  const q = new URLSearchParams(location.search);
  const num = (k, d) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? v : d; };
  PBR.params.weave = num('weave', 8.0);
  PBR.params.skinRepeat = num('skinrep', 5.0);
  PBR.params.hairRepeatX = num('hairrep', 1.0);
  PBR.params.skinNormal = num('skinnrm', 0.18);
  PBR.params.hairNormal = num('hairnrm', 0.14);
  PBR.params.clothNormal = num('clothnrm', 0.34);
  if (q.get('pbrtex') === '0') PBR.enabled = false;
  if (q.get('pbr') === '0') PBR.enabled = false; // ?pbr=0：完整回退 MToon 著色（僅保留新後端）
}

function loadTex(loader, url, repeat, aniso) {
  return new Promise((resolve, reject) => {
    loader.load(url, (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = aniso;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.channel = 0; // 布料 ORM 的 AO 與粗糙度都走 uv（VRM 素體只有一組 UV）
      // 這批貼圖由所有角色共用、生命週期等於整個 App；VRMUtils.deepDispose 會逐一 dispose 材質上的貼圖，
      // 因此把共用貼圖的 dispose 設為 no-op，避免切換貓咪時把其他角色要用的貼圖釋放掉。
      t.dispose = () => {};
      t.needsUpdate = true;
      resolve(t);
    }, undefined, (e) => reject(e?.message ? new Error(e.message) : new Error('load failed: ' + url)));
  });
}

export async function initPBRTextures(renderer, { baseUrl = './assets/pbr/' } = {}) {
  applyParams();
  if (!PBR.enabled) { PBR.ready = false; PBR.source = 'disabled'; return PBR; }
  const loader = new THREE.TextureLoader();
  let aniso = 8;
  try { aniso = Math.min(8, renderer?.getMaxAnisotropy?.() || 8); } catch { /* WebGPU backend may not expose it */ }
  PBR.maxAnisotropy = aniso;
  const sets = ['skin', 'hair', ...FABRIC_STYLES.map((s) => `cloth_${s}`)];
  PBR.total = sets.length * 2;
  const jobs = [];
  const want = async (setName, repeat) => {
    const [normal, orm] = await Promise.all([
      loadTex(loader, `${baseUrl}${setName}_normal.png`, repeat, aniso),
      loadTex(loader, `${baseUrl}${setName}_orm.png`, repeat, aniso),
    ]);
    PBR.loaded += 2;
    return { normal, orm };
  };
  const guard = (name, p) => p.catch((e) => { PBR.errors.push(`${name}: ${e.message}`); return null; });
  jobs.push(guard('skin', want('skin', [PBR.params.skinRepeat, PBR.params.skinRepeat]).then((r) => { PBR.skin = r; })));
  jobs.push(guard('hair', want('hair', [PBR.params.hairRepeatX, PBR.params.hairRepeatY]).then((r) => { PBR.hair = r; })));
  // 各布料組織的線距不同，乘上風格倍率讓六種布料在同一 weave 下都呈現合理織物密度
  for (const s of FABRIC_STYLES) {
    const rep = PBR.params.weave * STYLE_SCALE[s];
    jobs.push(guard(`cloth_${s}`, want(`cloth_${s}`, [rep, rep]).then((r) => { PBR.cloth[s] = r; PBR.params.styleRepeat[s] = rep; })));
  }
  await Promise.all(jobs);
  PBR.ready = !!(PBR.skin && PBR.hair && Object.keys(PBR.cloth).length === FABRIC_STYLES.length);
  PBR.source = PBR.ready ? 'procedural-cc0-2k' : (PBR.loaded > 0 ? 'partial' : 'unavailable');
  return PBR;
}

export function getPBR() { return PBR; }

// 取指定布料主題的貼圖組；主題未命中時退回 academy
export function getClothPBR(fabricStyle) {
  if (!PBR.ready) return null;
  return PBR.cloth[fabricStyle] || PBR.cloth.academy || null;
}
