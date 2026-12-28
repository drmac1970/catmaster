// CatMaster v1.21.5（CR-0048 自動更新：啟動時自動檢查＋下載新版本，下次啟動套用，可在進階設定關閉；功能同 CR-0047／CR-0046）：V2 種子——「V2 藍圖」分頁＋只在想要更多時出現的情境提示（調 3 項外觀／換 3 個動作／再變身一隻／聊到「更像我的貓」）＋貓人分享卡（PNG，底部帶來源連結）；不追蹤、不回傳、不彈窗
//      （CR-0043）預設畫面只留貓人——名牌 #badge 只在打開選單時顯示；對話列 #chatbar 只在主動開啟對話時顯示，新增 ✕ 收合鈕與 Esc 收合，且不再跨啟動自動打開；其餘沿用 CR-0042 與既有功能
//      （CR-0038／CR-0039）預設語音 BlueMagpie-TTS；按住 3D 貓人拖曳可把整個透明視窗搬到螢幕新位置並記住（放開後的點擊護欄不影響敲頭 3 下開選單）
//      （CR-0036／CR-0037）學會敲頭 3 下開選單後只留貓人（名牌／底部對話列／提示膠囊收起）；Fast Launch 啟動器＋首次啟動進度卡
//      （沿用 CR-0030）WebGPU＋TSL 新世代渲染管線（three 0.188／three-vrm 3.7／Electron 45）
//      ＋ PBR 細節貼圖集（膚質／髮絲／六種布料組織：法線＋ORM）＋服裝 MeshPhysicalNodeMaterial（Sheen/Clearcoat）
//      ＋ TSL 次表面暖光／髮絲各向異性高光／顯示空間調色；維持 VRoid CC0 分件素體、AIRI、wLipSync、Kokoro AI 語音與貓尾貓耳
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, MToonMaterialLoaderPlugin } from '@pixiv/three-vrm';
import { MToonNodeMaterial } from '@pixiv/three-vrm/nodes';
import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';
import { createBlinkController, createIdleEyeSaccades, createEmoteController } from './oss/airiBehavior.js';
import { VrmaMotionPlayer, loadVrmaLibrary, MOTIONS } from './oss/vrmaPlayer.js';
import { createAAARenderPipeline } from './oss/aaaRenderer.js';
import { initPBRTextures, getPBR } from './oss/pbrTextures.js';
import {
  CAT_PRESETS,
  PATTERN_META,
  OUTFIT_STYLES,
  inferPaletteKey,
  mountCatHairOntoBlazer,
  HAIR_STYLES,
  OUTFIT_THEMES,
  WARDROBE_OUTFIT_STYLES,
  loadWardrobeManifest,
  getHairStylesForGender,
  defaultHairForGender,
  normalizeHairStyle,
  normalizeOutfitTheme,
  autoPickWardrobeFromCat,
  mountModularHair,
  prepareModularAppearance,
  applyCatAppearance,
  attachCatTail,
  attachCatEars,
  attachReadingGlasses,
  normalizeBodyBuild,
  normalizeAgeStage,
  DNA_META,
  analyzeCatPhoto,
  extractCatPaletteFromImage,
  buildDnaBadges,
  applyDnaOverrides,
  defaultOutfitForGender,
  normalizeOutfitForGender,
  analyzeCatPhotos,
  computeIdentityMatch,
  decodeCoatMap,
  rankIdentityMatches,
} from './oss/catAppearance.js';
import { createVoiceInput } from './oss/voiceInput.js';
import { createKnockDetector, clampCatScale, formatCatScale, autoNickname, CAT_SCALE_DEFAULT, CAT_SCALE_MAX } from './oss/menuUi.js';
import { SpeechPlayer } from './lipsync/speech.js';
import { PIPELINE, STATUS_LABEL } from './pipeline.js';
import { LlmChat, PRESETS, SOUL_DEFAULT, SOUL_PRESETS, soulPresetOf, traitsSummary } from './llm/client.js';
import { composeShareCard } from './sharecard.js';
import './style.css';

const $ = (id) => document.getElementById(id);
// CR-0036：啟動分段計時（只記 performance.now 差值，零負擔；可用 window.__catmasterBootTiming() 讀取）
const BOOT_T0 = performance.now();
const BOOT_MARKS = {};
function bootMark(k) { BOOT_MARKS[k] = Math.round(performance.now() - BOOT_T0); }
window.__catmasterBootTiming = () => ({ ...BOOT_MARKS });

// CR-0036：VRM／VRMA／衣櫃清單／收藏櫃清單在渲染管線與 PBR 貼圖載入的同時就先預載（原本全部串行等在前面）
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser, { mtoonMaterialPlugin: new MToonMaterialLoaderPlugin(parser, { materialType: MToonNodeMaterial }) }));
loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
const libApi = window.catmaster?.library;
const LIB_LIST_P = libApi?.list ? libApi.list().catch(() => null) : Promise.resolve(null);
const VRM_PREFETCH = new Map();
// CR-0042（v1.19.0）：預取改為「一次性」——gltf／vrm 實例載入後會被旋轉、拆件、掛髮、換材質與 deepDispose；
// 同一實例若被下一隻貓重用，會帶著上一隻的骨架與髮絲快取（__hairStrands）以及已釋放的資源，導致換造型後髮絲脫離頭部。
// 只有 prefetchVrm() 會把 Promise 放進預取表；loadVrmGltf() 取用一次即刪除，未預取時每次重新 loader.loadAsync（絕不重用已取用的實例）。
function prefetchVrm(url) {
  if (!url) return;
  let p = VRM_PREFETCH.get(url);
  if (!p) { p = loader.loadAsync(url); VRM_PREFETCH.set(url, p); }
  p.catch(() => { if (VRM_PREFETCH.get(url) === p) VRM_PREFETCH.delete(url); });
}
function loadVrmGltf(url) {
  const p = VRM_PREFETCH.get(url);
  if (p) { VRM_PREFETCH.delete(url); return p; }
  return loader.loadAsync(url);
}
const VRMA_LIB_P = loadVrmaLibrary(loader, './assets/vrma/').catch((e) => { console.warn('[vrma] 預載失敗，載入動作時重試：', e?.message || e); return null; });
const MANIFEST_P = loadWardrobeManifest().catch(() => null);
(async () => {
  try {
    await MANIFEST_P;
    const pre = await LIB_LIST_P;
    const cats = pre?.ok ? (pre.cats || []) : (libApi ? [] : Object.values(CAT_PRESETS).map((p) => ({ id: 'web_' + p.key, paletteKey: p.key })));
    const target = cats.find((c) => c.id === (pre?.currentId ?? null)) || cats.find((c) => c.paletteKey === 'orange') || cats[0];
    const pal = (target && (target.palette || CAT_PRESETS[target.paletteKey || inferPaletteKey(target)])) || (!target && !libApi ? CAT_PRESETS.orange : null);
    if (!pal) return;
    const g = resolveGender(pal, null);
    const bodyUrl = WARDROBE_OUTFIT_STYLES[resolveOutfitStyle(pal, null, g)]?.vrm;
    const hairUrl = HAIR_STYLES[resolveHairStyle(pal, null, g)]?.vrm;
    prefetchVrm(bodyUrl);
    if (hairUrl && hairUrl !== bodyUrl) prefetchVrm(hairUrl);
  } catch { /* 預載失敗不影響正式載入流程 */ }
})();

const BASE_HEIGHT = 1.56;
const MODULAR_VRM_URL = './assets/models/cat_base_female.vrm';
const BLAZER_VRM_URL = './assets/models/cat_blazer_female.vrm';
const MALE_BLAZER_VRM_URL = './assets/models/cat_male_blazer.vrm';
const MALE_CASUAL_VRM_URL = './assets/models/cat_male_casual.vrm';
const isDesktop = new URLSearchParams(location.search).get('mode') === 'desktop' || !!window.catmaster?.isDesktop;
document.body.classList.toggle('desktop', isDesktop);
if (isDesktop && window.catmaster?.quit) {
  const qb = $('quitBtn'); qb.hidden = false;
  // CR-0040：同一顆按鈕只送一次結束指令（連點不會重入）；3 秒內若視窗仍在才恢復可按
  qb.onclick = () => {
    if (qb.dataset.quitting) return;
    qb.dataset.quitting = '1'; qb.disabled = true;
    window.catmaster.quit();
    setTimeout(() => { delete qb.dataset.quitting; qb.disabled = false; }, 3000);
  };
}

const SELFTEST = new URLSearchParams(location.search).get('selftest') === '1';
const DEFAULTS = {
  heightCm: 160, body: 0.4, gender: 'female', pattern: 'tabby', catScale: CAT_SCALE_DEFAULT,
  colors: { base: '#f7a54a', second: '#fff1db', accent: '#c96d1e' },
  eye: '#eda11f', outfit: '#3c537a', bg: 'desktop', clickThrough: true, chatOpen: false,
};
const KEY = 'catmaster-mvp-state-v1';
const state = (() => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } })();
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

// CR-0036：學過「敲頭頂 3 下開選單」之後，平時只留貓人：名牌、提示膠囊與底部對話列都收起來。
// CR-0043：名牌一律只在打開選單時出現；對話列只在主動開啟對話時出現，且絕不在下次啟動自動打開。
const KNOCK_LEARNED_KEY = 'catmaster-knock-learned';
const MENU_SEEN_KEY = 'catmaster-menu-seen';
const readFlag = (k) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
let knockLearned = readFlag(KNOCK_LEARNED_KEY);
// 既有使用者（舊版已開過選單）直接視為已學會，升級後第一眼就是乾淨的預設畫面
if (!knockLearned && readFlag(MENU_SEEN_KEY)) {
  knockLearned = true;
  try { localStorage.setItem(KNOCK_LEARNED_KEY, '1'); } catch {}
}
// CR-0043：對話框不跨次啟動保留——上次沒關的對話列在啟動時一律收合（修掉「一開機就看到輸入框與名牌」）
if (state.chatOpen) { state.chatOpen = false; save(); }
function setKnockLearned(v) {
  knockLearned = !!v;
  document.body.classList.toggle('knock-learned', knockLearned);
  try {
    if (knockLearned) localStorage.setItem(KNOCK_LEARNED_KEY, '1');
    else { localStorage.removeItem(KNOCK_LEARNED_KEY); localStorage.removeItem(MENU_SEEN_KEY); } // 重看引導＝重新走一次新手流程
  } catch {}
}
document.body.classList.toggle('knock-learned', knockLearned);

// CR-0037：啟動進度卡（index.html 靜態 markup 在模組載入前就先顯示；這裡接手更新真實進度，ready 後淡出）
const bootUi = (() => {
  const root = document.getElementById('bootSplash'); if (!root) return null;
  const bar = document.getElementById('bootBar'), pctEl = document.getElementById('bootPct'), stageEl = document.getElementById('bootStage');
  const titleEl = document.getElementById('bootTitle'), subEl = document.getElementById('bootSub');
  let done = false, lastPct = 0;
  const firstTime = !knockLearned && !readFlag(MENU_SEEN_KEY);
  if (firstTime) {
    titleEl.textContent = '第一次啟動：正在建立 3D 模型…';
    subEl.textContent = '需要稍等片刻；建立完成後會記住，之後啟動會快很多。';
  } else {
    titleEl.textContent = '正在載入貓人…';
    subEl.textContent = '3D 模型與外觀即將完成。';
  }
  return {
    firstTime,
    set(p, label) {
      if (done) return; p = Math.max(lastPct, Math.min(100, Math.round(p))); lastPct = p;
      bar.style.width = p + '%'; pctEl.textContent = p + '%'; if (label) stageEl.textContent = label;
    },
    done() {
      if (done) return; done = true;
      bar.style.width = '100%'; pctEl.textContent = '100%'; stageEl.textContent = '完成';
      root.classList.add('done');
      setTimeout(() => { root.hidden = true; }, 420);
    },
    fail(msg) {
      done = true; root.classList.add('error'); titleEl.textContent = '啟動失敗'; subEl.textContent = String(msg || '請看終端機訊息，重新啟動一次。'); stageEl.textContent = '發生錯誤'; bar.style.width = '100%';
    },
  };
})();
function bootStage(p, label) { try { bootUi?.set(p, label); } catch {} }
bootStage(4, '正在載入程式碼…');

// 多貓收藏櫃、語音偏好、閒置主動互動共用狀態
let voicePrefs = { name: 'auto', rate: 190, muted: false };
let curCat = null;
const LIB = { cats: [], currentId: null, switching: false, switches: [], lastSwitch: null, editing: null };
const IDLE = { enabled: true, minS: 45, maxS: 90, next: 0, count: 0, log: [] };
let lastActivity = performance.now();
function scheduleIdle() { IDLE.next = performance.now() + (IDLE.minS + Math.random() * (IDLE.maxS - IDLE.minS)) * 1000; }
function markActivity() { lastActivity = performance.now(); scheduleIdle(); }
scheduleIdle();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Three.js 場景與燈光 ----------
const canvas = $('view');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setClearColor(0x000000, 0);
await renderer.init();
bootMark('rendererInit');
bootStage(18, '正在初始化 3D 引擎…');
// CR-0036：PBR 細節貼圖集與 HDRI／渲染管線並行預載（原本等管線完成才開始，白白多等一段序列時間）
const pbrTexturesReady = initPBRTextures(renderer).then((v) => { bootMark('pbrReady'); bootStage(38, '正在準備材質貼圖…'); return v; }).catch((e) => { console.warn('[PBR] init failed, fallback to MToon:', e?.message || e); return null; });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.08, 30);
camera.position.set(0, 0.98, 4.0);
camera.lookAt(0, 0.88, 0);

// CR-0030：WebGPU＋TSL 3A 渲染管線（HDRI IBL＋雙色溫四點棚燈＋RenderPipeline：MSAA→Bloom→SMAA→ACES→TSL 調色）
const aaa = await createAAARenderPipeline(renderer, scene, camera, { isDesktopTransparent: isDesktop });
bootMark('renderPipeline');
bootStage(52, '正在建立打光與渲染管線…');

const holder = new THREE.Group();
holder.rotation.y = 0;
scene.add(holder);

// 目前上桌角色狀態
let avatar = null; // { kind: 'vrm', isModular: boolean, vrm, motion, appearance, tail, paletteKey }
let cameraLocked = false; // selftest 截圖用

// CR-0040（v1.17.0）：尺寸修正——鏡頭固定以「最大尺寸 160%」的範圍取景，實際大小只由 holder.scale 決定。
// 舊版 applyScale 會同時把鏡頭拉遠／拉近（frameCamera 用 heightScale），兩者互相抵銷，拖動尺寸滑桿畫面完全不變。
const VIEW_SCALE_ENV = CAT_SCALE_MAX;
function proportionScale() { return (state.heightCm / 100) / BASE_HEIGHT; }
function catScaleNow() { return clampCatScale(state.catScale ?? CAT_SCALE_DEFAULT); }
function heightScale() { return catScaleNow() * proportionScale(); }
function applyScale(reframe = false) {
  holder.scale.setScalar(heightScale());
  if (reframe) frameCamera();
  aaa.setContactScale((0.88 + 0.38 * state.body) * catScaleNow());
}

function frameCamera() {
  if (cameraLocked) return;
  const H = BASE_HEIGHT * proportionScale() * VIEW_SCALE_ENV;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needV = H * 1.38, needW = H * 0.92;
  const cw = canvas.clientWidth || 0, chh = canvas.clientHeight || 0;
  const aspect = Math.max(0.2, camera.aspect);
  // CR-0040：抽屜打開時，貓人只佔左側可見區域（右邊被抽屜蓋住）。鏡頭固定以「160% 仍完整放進左側區域」取景，
  // 拖尺寸滑桿時 holder.scale 仍會 1:1 變化，預覽不會被抽屜遮住或切到左邊界。
  const panelEl = isDesktop && document.body.classList.contains('panel-open') ? document.getElementById('panel') : null;
  const pr = panelEl?.getBoundingClientRect?.();
  const pw = pr && pr.width > 0 ? Math.max(0, Math.min(cw, cw - pr.left)) : 0;
  let dx = 0, dW = needW / (2 * t * aspect);
  if (pw > 0 && cw > 0 && chh > 0) {
    const pad = 8, gap = 6;
    const availW = Math.max(120, cw - pw - gap - pad);
    const cx = pad + availW / 2;
    dx = Math.round(cw / 2 - cx);
    dW = (needW * cw) / (2 * t * aspect * availW);
  }
  const d = Math.max(needV / (2 * t), dW);
  if (pw > 0 && cw > 0 && chh > 0) camera.setViewOffset(cw, chh, dx, 0, cw, chh);
  else if (camera.view) camera.clearViewOffset();
  camera.position.set(0, H * 0.62, d);
  camera.lookAt(0, H * 0.57, 0);
  camera.updateProjectionMatrix();
}

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  const h = document.body.classList.contains('bg-desktop') && !isDesktop ? r.height - 46 : r.height;
  if (r.width < 2 || h < 2) return;
  aaa.setSize(r.width, h);
  camera.aspect = r.width / h;
  frameCamera();
}
new ResizeObserver(resize).observe(canvas.parentElement);
new ResizeObserver(resize).observe(canvas);

// ---------- 成熟開源行為控制器（AIRI + wLipSync + VRMA） ----------
// CR-0036：loader 已移到模組最上方，讓 VRM／VRMA 可在管線初始化期間先行預載

const blinkCtrl = createBlinkController();
const saccadeCtrl = createIdleEyeSaccades();
const emoteCtrl = createEmoteController();
const player = new SpeechPlayer();
const VRM_VOWELS = ['aa', 'ih', 'ou', 'ee', 'oh'];

let speaking = false;
let motionBase = 'idle';
let autoLoopPaused = false; // selftest 精準步進用
const pointer = new THREE.Vector2(0, 0);
const lookAtWorld = new THREE.Vector3(0, 1.4, 2.0);
const headWorldPos = new THREE.Vector3();

addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  pointer.set(
    THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1),
    THREE.MathUtils.clamp(-((e.clientY - r.top) / r.height) * 2 + 1, -1, 1)
  );
});

// ---------- 動作按鈕與 VRMA 載入 ----------
$('motionBtns').innerHTML = MOTIONS.map((m) => '<button data-motion="' + m.id + '" disabled>' + m.label + '</button>').join('');
$('motionBtns').onclick = (e) => {
  const id = e.target?.dataset?.motion;
  const mp = avatar?.motion;
  if (!id || !mp) return;
  const m = MOTIONS.find((x) => x.id === id);
  if (m?.loop) { motionBase = id; mp.base = id; mp.play(id); }
  else mp.play(id);
  noteV2Motion(id); // CR-0044：玩到第 3 個動作才出現一次 V2 動作工坊提示
};

function motionStatus(note) {
  const mp = avatar?.motion;
  const el = $('motionInfo');
  document.querySelectorAll('#motionBtns button').forEach((b) => (b.disabled = !mp || !mp.actions[b.dataset.motion]));
  if (!el) return;
  if (!mp) { el.textContent = note || '動作：載入 VRM 後自動啟用 8 個標準 VRMA 動作。'; return; }
  el.textContent = '動作：' + mp.ids.length + ' 個標準 VRMA（@pixiv/three-vrm-animation）・載入 ' + mp.libMs.toFixed(0) + ' ms・綁定 ' + mp.bakeMs.toFixed(0) + ' ms';
}

async function attachMotion(vrm) {
  try {
    if (!vrm.humanoid?.getNormalizedBoneNode('hips')) throw new Error('沒有人形骨');
    const pre = await VRMA_LIB_P;
    const { lib, loadMs } = pre || await loadVrmaLibrary(loader, './assets/vrma/');
    if (avatar?.vrm !== vrm) return;
    const mp = new VrmaMotionPlayer(vrm, lib);
    mp.libMs = loadMs;
    avatar.motion = mp;
    motionBase = 'idle';
    motionStatus();
  } catch (err) {
    console.warn('[vrma] 動作載入失敗：', err.message);
    motionStatus('動作：此模型無法套用 VRMA（' + err.message + '）。');
  }
}

window.__catmasterMotion = {
  get player() { return avatar?.motion || null; },
  get base() { return motionBase; },
  play: (id) => avatar?.motion?.play(id),
  setBase: (id) => { motionBase = id; if (avatar?.motion) { avatar.motion.base = id; avatar.motion.play(id); } },
};

// ---------- 載入分件素體 VRM 或外部 VRM ----------
function disposeCurrentAvatar() {
  if (!avatar) return;
  avatar.motion?.dispose?.();
  avatar.tail?.dispose?.();
  avatar.ears?.dispose?.();
  avatar.glasses?.dispose?.();
  avatar.appearance?.dispose?.();
  holder.remove(avatar.vrm.scene);
  VRMUtils.deepDispose(avatar.vrm.scene);
  avatar = null;
}

let curPalette = CAT_PRESETS.orange;
let curOutfitStyle = 'dress';
let curHairStyle = 'twintails';
let curOutfitTheme = 'noble_academy';
loadWardrobeManifest().catch(() => {});
let curGender = 'female';

// CR-0031（D13）：男／女／中性三種性別（沿用既有 CC0 素體與髮型，不新增外部資產）
const normGender = (g, fb = 'female') => (g === 'male' || g === 'female' || g === 'neutral' ? g : fb);
function resolveGender(paletteOrKey, genderOverride = null) {
  if (genderOverride === 'male' || genderOverride === 'female' || genderOverride === 'neutral') return genderOverride;
  const pal = typeof paletteOrKey === 'string' ? CAT_PRESETS[paletteOrKey] : paletteOrKey;
  if (pal?.gender === 'male' || pal?.gender === 'female' || pal?.gender === 'neutral') return pal.gender;
  if (pal?.outfitStyle === 'male_blazer' || pal?.outfitStyle === 'male_casual' || pal?.outfitStyle === 'male_noble') return 'male';
  if (pal?.outfitStyle === 'neutral_blazer' || pal?.outfitStyle === 'neutral_coat') return 'neutral';
  return 'female';
}

function resolveOutfitStyle(paletteOrKey, outfitOverride, gender) {
  const g = resolveGender(paletteOrKey, gender);
  if (outfitOverride && OUTFIT_STYLES[outfitOverride]) return normalizeOutfitForGender(outfitOverride, g);
  const pal = typeof paletteOrKey === 'string' ? CAT_PRESETS[paletteOrKey] : paletteOrKey;
  if (pal?.outfitStyle && OUTFIT_STYLES[pal.outfitStyle]?.gender === g) return pal.outfitStyle;
  return autoPickWardrobeFromCat(pal || {}, g).outfitStyle;
}

function resolveHairStyle(paletteOrKey, hairOverride, gender) {
  const g = resolveGender(paletteOrKey, gender);
  if (hairOverride && HAIR_STYLES[hairOverride]?.gender === g) return hairOverride;
  const pal = typeof paletteOrKey === 'string' ? CAT_PRESETS[paletteOrKey] : paletteOrKey;
  if (pal?.hairStyle && HAIR_STYLES[pal.hairStyle]?.gender === g) return pal.hairStyle;
  return autoPickWardrobeFromCat(pal || {}, g).hairStyle;
}

function resolveOutfitTheme(paletteOrKey, themeOverride, gender) {
  if (themeOverride && OUTFIT_THEMES[themeOverride]) return themeOverride;
  const pal = typeof paletteOrKey === 'string' ? CAT_PRESETS[paletteOrKey] : paletteOrKey;
  if (pal?.outfitTheme && OUTFIT_THEMES[pal.outfitTheme]) return pal.outfitTheme;
  const g = resolveGender(paletteOrKey, gender);
  return autoPickWardrobeFromCat(pal || {}, g).outfitTheme;
}

function syncHairSelectOptions(gender = 'female', selectedHair = null) {
  const g = normGender(gender);
  const list = getHairStylesForGender(g);
  const genHair = $('genHair');
  if (genHair) {
    const cur = genHair.value || 'auto';
    genHair.innerHTML = '<option value="auto">自動（依貓毛長與氣質）</option>' +
      list.map((h) => '<option value="' + h.id + '">' + esc(h.label) + '</option>').join('');
    genHair.value = list.some((h) => h.id === cur) ? cur : 'auto';
  }
  const dnaHair = $('dnaHair');
  if (dnaHair) {
    dnaHair.innerHTML = list.map((h) => '<option value="' + h.id + '">' + esc(h.label) + '</option>').join('');
    dnaHair.value = selectedHair && list.some((h) => h.id === selectedHair) ? selectedHair : (list[0]?.id || defaultHairForGender(g));
  }
}

function updateOutfitButtons(style, gender = 'female') {
  const g = normGender(gender);
  const rowF = $('outfitRowFemale');
  const rowM = $('outfitRowMale');
  const rowN = $('outfitRowNeutral');
  if (rowF) rowF.hidden = g !== 'female';
  if (rowM) rowM.hidden = g !== 'male';
  if (rowN) rowN.hidden = g !== 'neutral';
  document.querySelectorAll('[data-gender-btn]').forEach((b) => {
    b.classList.toggle('on', b.dataset.genderBtn === g);
  });
  document.querySelectorAll('[data-outfit-btn]').forEach((b) => {
    b.classList.toggle('on', b.dataset.outfitBtn === style);
  });
  state.gender = g;
  const gEl = document.querySelector('input[name=gender][value=' + g + ']');
  if (gEl) gEl.checked = true;
}

async function loadModularAvatar(paletteOrKey = 'orange', label = null, outfitOverride = null, genderOverride = null, hairOverride = null, themeOverride = null) {
  await loadWardrobeManifest();
  if (!BOOT_MARKS.manifest) { bootMark('manifest'); bootStage(62, '正在讀取衣櫃與造型資料…'); }
  const wantGender = resolveGender(paletteOrKey, genderOverride);
  const wantOutfit = resolveOutfitStyle(paletteOrKey, outfitOverride, wantGender);
  const wantHair = resolveHairStyle(paletteOrKey, hairOverride, wantGender);
  const wantTheme = resolveOutfitTheme(paletteOrKey, themeOverride, wantGender);
  const hairTrait = HAIR_STYLES[wantHair] || HAIR_STYLES[defaultHairForGender(wantGender)];
  const outfitTrait = WARDROBE_OUTFIT_STYLES[wantOutfit] || WARDROBE_OUTFIT_STYLES[defaultOutfitForGender(wantGender)];

  const palArg = typeof paletteOrKey === 'string'
    ? { ...(CAT_PRESETS[paletteOrKey] || CAT_PRESETS.orange), gender: wantGender, outfitStyle: wantOutfit, hairStyle: wantHair, outfitTheme: wantTheme }
    : { ...paletteOrKey, gender: wantGender, outfitStyle: wantOutfit, hairStyle: wantHair, outfitTheme: wantTheme };

  // 若已載入相同性別、服飾版型與 3D 髮型素體，毫秒級熱切換花紋、高訂布料主題、體型與年齡！
  if (avatar?.isModular && avatar?.vrm && avatar?.appearance && avatar.outfitStyle === wantOutfit && avatar.gender === wantGender && avatar.hairStyle === wantHair) {
    const info = applyCatAppearance(avatar.vrm, avatar.appearance, palArg, avatar.tail, avatar.ears, avatar.glasses, avatar.motion);
    info.gender = wantGender;
    info.outfitStyle = wantOutfit;
    info.hairStyle = wantHair;
    info.outfitTheme = wantTheme;
    avatar.paletteKey = info.key;
    curPalette = info;
    curOutfitStyle = wantOutfit;
    curHairStyle = wantHair;
    curOutfitTheme = wantTheme;
    curGender = wantGender;
    updateOutfitButtons(wantOutfit, wantGender);
    syncHairSelectOptions(wantGender, wantHair);
    $('badge').textContent = label || (info.label + '・' + (hairTrait?.label || '') + '・' + (OUTFIT_THEMES[wantTheme]?.label || outfitTrait?.label || ''));
    syncColorInputsFromPalette(info);
    return avatar.vrm;
  }

  // CharacterStudio 模組化載入：由 wardrobe-manifest.json 決定服裝素體 VRM 與 3D 髮型捐贈 VRM
  const bodyUrl = outfitTrait.vrm;
  const hairUrl = hairTrait.vrm;
  let gltf, vrm;

  const tVrm = performance.now();
  if (hairUrl === bodyUrl) {
    gltf = await loadVrmGltf(bodyUrl);
    vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('分件素體 VRM 讀取失敗：' + bodyUrl);
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.userData.__cmHairTrait = hairTrait;
  } else {
    const [baseGltf, hairDonorGltf] = await Promise.all([
      loadVrmGltf(bodyUrl),
      loadVrmGltf(hairUrl),
    ]);
    gltf = baseGltf;
    vrm = gltf.userData.vrm;
    const donorVrm = hairDonorGltf.userData.vrm;
    if (!vrm || !donorVrm) throw new Error('模組化髮型／服裝 VRM 讀取失敗');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    VRMUtils.rotateVRM0(donorVrm);
    mountModularHair(vrm, donorVrm, hairTrait);
    VRMUtils.deepDispose(donorVrm.scene);
  }
  if (!BOOT_MARKS.vrmParsed) { bootMark('vrmParsed'); BOOT_MARKS.vrmMs = Math.round(performance.now() - tVrm); bootStage(78, '正在讀取 3D 貓人模型…'); }

  vrm.scene.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

  disposeCurrentAvatar();

  vrm.scene.updateMatrixWorld(true);
  vrm.scene.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.boundingBox = null; } });
  const box = new THREE.Box3();
  vrm.scene.traverse((o) => {
    if (o.isMesh && (/Body|Face/i.test(o.name || '')) && !/Hair/i.test(o.name || '')) {
      box.expandByObject(o, true);
    }
  });
  if (box.isEmpty()) box.setFromObject(vrm.scene, true);
  const h = Math.max(0.5, box.max.y - box.min.y);
  vrm.scene.scale.setScalar(BASE_HEIGHT / h);
  vrm.scene.position.y = -box.min.y * (BASE_HEIGHT / h);

  const appearance = prepareModularAppearance(vrm, wantOutfit, !!hairTrait.hasBuiltinCatEars);
  const tail = attachCatTail(vrm);
  const ears = hairTrait.hasBuiltinCatEars ? null : attachCatEars(vrm);
  const glasses = attachReadingGlasses(vrm);
  const tBake = performance.now();
  const info = applyCatAppearance(vrm, appearance, palArg, tail, ears, glasses, null);
  if (!BOOT_MARKS.appearanceBaked) { bootMark('appearanceBaked'); BOOT_MARKS.bakeMs = Math.round(performance.now() - tBake); bootStage(90, '正在套用毛色與外觀…'); }
  info.gender = wantGender;
  info.outfitStyle = wantOutfit;
  info.hairStyle = wantHair;
  info.outfitTheme = wantTheme;

  holder.add(vrm.scene);
  avatar = { kind: 'vrm', isModular: true, gender: wantGender, outfitStyle: wantOutfit, hairStyle: wantHair, vrm, motion: null, appearance, tail, ears, glasses, paletteKey: info.key };
  curPalette = info;
  curOutfitStyle = wantOutfit;
  curHairStyle = wantHair;
  curOutfitTheme = wantTheme;
  curGender = wantGender;
  updateOutfitButtons(wantOutfit, wantGender);
  syncHairSelectOptions(wantGender, wantHair);
  applyScale();
  const tMotion = performance.now();
  await attachMotion(vrm);
  if (!BOOT_MARKS.motionAttached) { bootMark('motionAttached'); BOOT_MARKS.motionMs = Math.round(performance.now() - tMotion); bootStage(96, '正在套用動作與表情…'); }
  // CR-0036：原在这里再跑一次完整 applyCatAppearance（全部 2K 貼圖重烘焙＋材質重建）只是為了把體態姿勢輪廓交給動作播放器；
  // 改為只呼叫 setPostureProfile，冷啟動省下第二次全量烘焙。
  avatar.motion?.setPostureProfile?.(appearance.lastMorphInfo);
  emoteCtrl.setTemperament?.(info.catDna?.temperament || 'gentle');
  emoteCtrl.setEmotion(vrm, 'neutral');
  $('badge').textContent = label || (info.label + '・' + (hairTrait?.label || '') + '・' + (OUTFIT_THEMES[wantTheme]?.label || outfitTrait?.label || ''));
  $('backToCat').hidden = true;
  syncColorInputsFromPalette(info);
  return vrm;
}

async function loadExternalVrm(url, label) {
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('檔案裡沒有 VRM 資料');
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons?.(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

  disposeCurrentAvatar();

  vrm.scene.updateMatrixWorld(true);
  vrm.scene.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.boundingBox = null; } });
  const box = new THREE.Box3().setFromObject(vrm.scene, true);
  const h = Math.max(0.5, box.max.y - box.min.y);
  vrm.scene.scale.setScalar(BASE_HEIGHT / h);
  vrm.scene.position.y = -box.min.y * (BASE_HEIGHT / h);

  holder.add(vrm.scene);
  avatar = { kind: 'vrm', isModular: false, vrm, motion: null, appearance: null, tail: null, paletteKey: null };
  applyScale();
  await attachMotion(vrm);
  emoteCtrl.setEmotion(vrm, 'neutral');
  $('badge').textContent = label || '外部 VRM 模型';
  $('backToCat').hidden = false;
  return vrm;
}

function syncColorInputsFromPalette(paletteOrKey) {
  const pal = typeof paletteOrKey === 'string' ? CAT_PRESETS[paletteOrKey] : paletteOrKey;
  if (!pal) return;
  if (pal.hair) { state.colors.base = pal.hair; $('cBase').value = pal.hair; }
  if (pal.tailTip) { state.colors.second = pal.tailTip; $('cSecond').value = pal.tailTip; }
  if (pal.hairShade) { state.colors.accent = pal.hairShade; $('cAccent').value = pal.hairShade; }
  if (pal.iris) { state.eye = pal.iris; $('cEye').value = pal.iris; }
  if (pal.tops) { state.outfit = pal.tops; $('cOutfit').value = pal.tops; }
}

function applyManualColorTweaks() {
  if (!avatar?.isModular || !avatar?.appearance) return;
  const hairCol = new THREE.Color(state.colors.base);
  const hairShade = hairCol.clone().multiplyScalar(0.68);
  const outfitCol = new THREE.Color(state.outfit);
  const outfitShade = outfitCol.clone().multiplyScalar(0.62);
  applyCatAppearance(avatar.vrm, avatar.appearance, {
    key: 'custom',
    label: (curCat?.nickname || '自訂貓咪') + '（即時調色）',
    hair: state.colors.base,
    hairShade: '#' + hairShade.getHexString(),
    iris: state.eye,
    tops: state.outfit,
    topsShade: '#' + outfitShade.getHexString(),
    shoes: '#38302c',
    tail: state.colors.base,
    tailTip: state.colors.second,
  }, avatar.tail);
}

// ---------- 情緒控制與動作聯動 ----------
const EMO_MOTIONS = { happy: 'happy', surprised: 'wave', relaxed: 'nod' };
function setEmotion(name, { motion = true, durationMs = 4500 } = {}) {
  const valid = ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'neutral'].includes(name) ? name : 'neutral';
  if (avatar?.vrm) emoteCtrl.setEmotion(avatar.vrm, valid, { durationMs });
  if (motion && EMO_MOTIONS[valid] && avatar?.motion) avatar.motion.play(EMO_MOTIONS[valid]);
}

// ---------- 摸頭／戳身體分區互動 ----------
const raycaster = new THREE.Raycaster();
const PET_HEAD = ['呼嚕呼嚕～被摸頭好舒服喵', '再摸一下嘛～最喜歡你了', '喵嗚～頭頂癢癢的，好開心'];
const PET_BODY = ['喵！突然戳我，嚇一跳啦', '嘿嘿，要陪我玩嗎？', '喵？找我有什麼事呀～'];
const petV1 = new THREE.Vector3(), petV2 = new THREE.Vector3();
window.__catmasterPet = { log: [] };

function petThreshold() {
  const hum = avatar?.vrm?.humanoid;
  const head = hum?.getRawBoneNode?.('head'), neck = hum?.getRawBoneNode?.('neck');
  if (head) {
    head.getWorldPosition(petV1);
    if (neck) { neck.getWorldPosition(petV2); return (petV1.y + petV2.y) / 2; }
    return petV1.y - 0.04 * heightScale();
  }
  return BASE_HEIGHT * heightScale() * 0.80;
}

function petReact(zone, y, th) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const line = zone === 'head' ? pick(PET_HEAD) : pick(PET_BODY);
  if (zone === 'head') { setEmotion('happy', { motion: false }); avatar?.motion?.play('nod'); }
  else { setEmotion('surprised', { motion: false }); avatar?.motion?.play('wave'); }
  window.__catmasterPet.log.push({
    t: Math.round(performance.now()), zone, y: +y.toFixed(3), threshold: +th.toFixed(3),
    line, emotion: emoteCtrl.activeEmotion, motion: avatar?.motion?.current || null,
  });
  speak(line, { cls: 'pet', kind: 'pet' });
}

// CR-0034：敲頭 3 下呼叫選單（2.4 秒滑動視窗）；前兩下顯示頭頂進度點，第三下打開主選單。
const knock = createKnockDetector();
const knockV = new THREE.Vector3();
let knockHideT = 0;
window.__catmasterKnock = { last: null, count: 0, opened: 0 };
function positionKnockHud() {
  const hud = $('knockHud'); if (!hud || hud.hidden) return;
  const head = avatar?.vrm?.humanoid?.getRawBoneNode?.('head') || avatar?.vrm?.humanoid?.getNormalizedBoneNode?.('head');
  if (!head) return;
  head.getWorldPosition(knockV);
  knockV.y += 0.17 * heightScale();
  knockV.project(camera);
  const r = canvas.getBoundingClientRect();
  const x = Math.min(r.width - 110, Math.max(110, (knockV.x * 0.5 + 0.5) * r.width));
  const y = Math.min(r.height - 40, Math.max(70, (-knockV.y * 0.5 + 0.5) * r.height));
  hud.style.left = Math.round(x) + 'px';
  hud.style.top = Math.round(y) + 'px';
}
function hideKnockHud() { const hud = $('knockHud'); if (hud) hud.hidden = true; clearTimeout(knockHideT); }
function showKnockHud(count, need) {
  const hud = $('knockHud'); if (!hud) return;
  hud.querySelectorAll('.kh-dots i').forEach((d, i) => d.classList.toggle('on', i < count));
  $('knockText').textContent = need <= 1 ? '再敲 1 下就打開選單' : '再敲 ' + need + ' 下打開選單';
  hud.hidden = false;
  positionKnockHud();
  clearTimeout(knockHideT);
  knockHideT = setTimeout(hideKnockHud, 2100);
}
function finishKnock() {
  hideKnockHud();
  knock.reset();
  window.__catmasterKnock.opened++;
  setKnockLearned(true); // CR-0036：已學會敲頭開選單 → 之後預設狀態隱藏名牌與底部對話列
  openDrawer('home');
}

canvas.addEventListener('click', (e) => {
  if (!avatar?.vrm) return;
  if (performance.now() - dragClickGuardAt < 350) return; // CR-0039：剛拖曳放開的那一下不算敲頭／點擊
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hits = raycaster.intersectObject(holder, true);
  if (!hits.length) return;
  markActivity();
  const y = hits[0].point.y, th = petThreshold();
  const zone = y >= th ? 'head' : 'body';
  if (zone === 'head') {
    const k = knock.tap();
    window.__catmasterKnock.last = { t: Math.round(performance.now()), ...k };
    window.__catmasterKnock.count = k.count;
    if (k.opened) { finishKnock(); petReact('head', y, th); return; }
    showKnockHud(k.count, k.need);
  }
  petReact(zone, y, th);
});

// CR-0039（v1.16.0）：按住 3D 貓人拖曳、放開 → 搬到螢幕新位置（拖的是整個透明視窗，座標由主行程依游標位移換算後記住）
let catDrag = null, dragClickGuardAt = 0;
function pointerHitsCat(e) {
  if (!avatar?.vrm) return false;
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  return raycaster.intersectObject(holder, true).length > 0;
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !window.catmaster?.dragWindow || !pointerHitsCat(e)) return;
  catDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
addEventListener('pointermove', (e) => {
  if (!catDrag || e.pointerId !== catDrag.id) return;
  if (!catDrag.moved) {
    if (Math.hypot(e.clientX - catDrag.x, e.clientY - catDrag.y) < 5) return; // 5px 內算點擊（敲頭），不算拖曳
    catDrag.moved = true;
    document.body.classList.add('cat-dragging');
    setIgnore(false);
    window.catmaster.dragWindow.start();
  }
  window.catmaster.dragWindow.move();
});
function endCatDrag(e) {
  if (!catDrag || (e && e.pointerId !== undefined && e.pointerId !== catDrag.id)) return;
  const moved = catDrag.moved; catDrag = null;
  document.body.classList.remove('cat-dragging');
  if (moved) {
    window.catmaster.dragWindow.end();
    dragClickGuardAt = performance.now();
    markActivity();
  }
}
addEventListener('pointerup', endCatDrag);
addEventListener('pointercancel', endCatDrag);
canvas.addEventListener('lostpointercapture', endCatDrag);
addEventListener('blur', () => endCatDrag(null));

// ---------- 單幀更新迴圈（120Hz 穩定，絕不累加轉圈） ----------
function stepFrame(dt) {
  if (!avatar?.vrm) return;
  const vrm = avatar.vrm;
  const isSpeakingNow = player.speaking || speaking;

  // 1. VRMA 動作更新＋安全視線疊加（先還原再 mixer 再疊加）
  const mp = avatar.motion;
  if (mp) {
    if ($('autoTalk')?.checked && motionBase === 'idle') {
      mp.setBase(isSpeakingNow ? 'talk' : 'idle');
    }
    mp.setLook(pointer.x * 0.28, -pointer.y * 0.16);
    mp.update(dt);
  }

  // 2. AIRI 自動眨眼與情緒控制
  emoteCtrl.apply(vrm, isSpeakingNow);
  blinkCtrl.update(vrm, dt, { suppress: emoteCtrl.suppressesBlink });

  // 3. wLipSync 實時母音嘴型（或靜音音節回退）
  const w = player.getWeights(dt);
  if (vrm.expressionManager) {
    for (const v of VRM_VOWELS) {
      if (vrm.expressionManager.getExpression(v)) {
        vrm.expressionManager.setValue(v, w[v]);
      }
    }
  }

  // 4. AIRI 眼球追視＋微跳視（使用 VRM 原生 vrm.lookAt）
  const head = vrm.humanoid?.getNormalizedBoneNode('head');
  if (head) {
    head.getWorldPosition(headWorldPos);
    lookAtWorld.set(
      headWorldPos.x + pointer.x * 1.15,
      headWorldPos.y + 0.04 + pointer.y * 0.55,
      headWorldPos.z + 1.8
    );
    saccadeCtrl.update(vrm, lookAtWorld, dt, curPalette?.catDna?.temperament || 'gentle');
  }

  // 5. 獨立彈簧貓尾柔和擺動＋男生素體獨立 3D 貓耳微抖（含氣質連動）
  if (avatar.tail) {
    const walking = mp?.current === 'walk';
    const happy = emoteCtrl.activeEmotion === 'happy' || mp?.current === 'happy';
    avatar.tail.update(dt, {
      speaking: isSpeakingNow,
      emotion: emoteCtrl.activeEmotion,
      motion: mp?.current || 'idle',
      energy: walking ? 1.5 : 1.0,
      happy,
    });
  }
  if (avatar.ears) {
    avatar.ears.update(dt, emoteCtrl.activeEmotion);
  }

  // 6. VRM 原生更新（含 46 節 SpringBone 頭髮與裙擺物理）
  vrm.update(dt);
}

// CR-0044（v1.21.0）：分享卡擷取——在同一個 frame 剛 render 完時同步讀 canvas（WebGPU canvas 換頁後才讀不到）
let shareCaptureCb = null;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  if (autoLoopPaused) return;
  const dt = Math.min(0.05, clock.getDelta());
  stepFrame(dt);
  positionBubble();
  positionKnockHud();
  aaa.render();
  if (shareCaptureCb) {
    const cb = shareCaptureCb; shareCaptureCb = null;
    let snap = null;
    try { snap = canvas.toDataURL('image/png'); } catch (e) { console.warn('[share] 擷取畫面失敗：', e?.message || e); }
    try { cb(snap); } catch (e) { console.warn('[share] 擷取回呼失敗：', e?.message || e); }
  }
});

// ---------- 對話泡泡定位 ----------
const bubV = new THREE.Vector3();
function positionBubble() {
  const b = $('bubble');
  if (!b || b.hidden || !avatar?.vrm) return;
  const head = avatar.vrm.humanoid?.getRawBoneNode?.('head') || avatar.vrm.humanoid?.getNormalizedBoneNode?.('head');
  if (!head) return;
  head.getWorldPosition(bubV);
  bubV.y += 0.28 * heightScale();
  bubV.project(camera);
  const r = canvas.getBoundingClientRect();
  const x = THREE.MathUtils.clamp((bubV.x * 0.5 + 0.5) * r.width, 90, Math.max(90, r.width - 90));
  const y = THREE.MathUtils.clamp((-bubV.y * 0.5 + 0.5) * r.height, 48, Math.max(48, r.height - 80));
  b.style.left = Math.round(x) + 'px';
  b.style.top = Math.round(y) + 'px';
}

// ---------- 語音播放與 wLipSync 對嘴 ----------
let bubbleTimer = 0, speakSeq = 0;
function log(cls, text) {
  const d = document.createElement('div');
  d.className = cls;
  d.textContent = (cls === 'me' ? '你：' : cls === 'sys' ? '系統：' : '貓人：') + text;
  $('log').appendChild(d);
  $('log').scrollTop = 1e6;
}

function lipStatus(info, note) {
  const el = $('lipInfo'); if (!el) return;
  if (note) { el.textContent = note; return; }
  el.textContent = '對嘴：wLipSync WASM（' + (info.voice || '音訊檔') + '・長度 ' + info.durationSec + 's・解碼 ' + info.decodeMs + 'ms）';
}

async function playVoice(arrayBuffer, voice, text, { silent = false } = {}) {
  const b = $('bubble');
  if (text) { clearTimeout(bubbleTimer); b.textContent = text; b.hidden = false; }
  const info = await player.playSpeech(arrayBuffer, {
    voice,
    silent,
    onstart: (i) => { speaking = true; lipStatus(i); window.__catmasterLip.last = i; },
    onend: () => { speaking = false; if (text) bubbleTimer = setTimeout(() => (b.hidden = true), 1800); },
  });
  return info;
}

function speak(text, opts = {}) {
  const b = $('bubble');
  clearTimeout(bubbleTimer);
  b.className = opts.cls || '';
  b.textContent = text;
  b.hidden = false;
  log('bot', text);

  const done = () => { speaking = false; bubbleTimer = setTimeout(() => (b.hidden = true), 1800); };
  const seq = ++speakSeq;
  player.stop();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  // CR-0031：主人正在語音輸入時不打擾（barge-in），只顯示文字泡泡
  if (window.__catmasterVoice?.state === 'recording') { speaking = false; return; }

  if ($('tts')?.checked && !voicePrefs.muted && window.catmaster?.tts) {
    window.catmaster.tts(text, { voice: voicePrefs.name, rate: voicePrefs.rate, gender: curCat?.gender || curGender || state.gender || 'female', ageStage: curPalette?.catDna?.ageStage || 'young' }).then((r) => {
      if (seq !== speakSeq) return;
      if (!r?.ok) throw new Error(r?.error || 'TTS 失敗');
      return playVoice(r.wav.buffer.slice(r.wav.byteOffset, r.wav.byteOffset + r.wav.byteLength), r.voiceLabel || r.voice, text);
    }).catch((err) => {
      if (seq !== speakSeq) return;
      console.warn('[lipsync] 系統 TTS 失敗，改用音節回退：', err.message);
      lipStatus(null, '對嘴：系統 TTS 失敗，改用音節回退（' + err.message + '）');
      speakFallback(text, done);
    });
    return;
  }
  speakFallback(text, done);
}

function speakFallback(text, done) {
  const estMs = Math.max(900, 350 + String(text || '').length * 145);
  player.startTextFallback(text, estMs);
  if ($('tts')?.checked && !voicePrefs.muted && 'speechSynthesis' in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW'; u.pitch = 1.3; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find((x) => /zh[-_]TW/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^zh/i.test(x.lang));
    if (v) u.voice = v;
    u.onstart = () => (speaking = true);
    u.onend = () => { player.stop(); done(); };
    u.onerror = () => { player.stop(); done(); };
    speaking = true;
    speechSynthesis.speak(u);
  } else {
    speaking = true;
    setTimeout(() => { player.stop(); done(); }, estMs);
  }
}

function stopSpeaking() {
  ++speakSeq;
  try { player.stop(); } catch {}
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch {}
  speaking = false;
}
$('voiceFile').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  ++speakSeq; if ('speechSynthesis' in window) speechSynthesis.cancel();
  try { await playVoice(await f.arrayBuffer(), f.name, null); }
  catch (err) { lipStatus(null, '對嘴：無法播放這個檔案（' + err.message + '）'); }
};

window.__catmasterLip = {
  get viseme() { return player.dominantViseme(); },
  get mode() { return player.mode; },
  get weights() { return { ...player.weights }; },
  get peaks() { return { ...player.peaks }; },
  last: null,
  playVoice,
};

// ---------- AI 對話（完整保留本機免費 MLX AI 引擎＋獨立對話記憶） ----------
const chat = new LlmChat(window.catmaster?.llm ? { chat: (req) => window.catmaster.llm.chat(req) } : null);
let aiCfg = null, charProfile = null;
window.__catmasterChat = { last: null, turns: 0, history: () => chat.history.slice(), get busy() { return chat.busy; } };

function setChatStatus(msg, kind, withBtn) {
  const el = $('chatStatus'); if (!el) return;
  el.hidden = !msg; el.className = kind || ''; el.textContent = '';
  if (!msg) return;
  if (kind === 'busy' && withBtn === 'cancel') {
    const sp = document.createElement('span'); sp.className = 'dots'; sp.textContent = msg; el.appendChild(sp);
    const b = document.createElement('button'); b.id = 'chatStatusCancel'; b.textContent = '取消'; b.onclick = () => cancelChat(); el.appendChild(b); return;
  }
  el.textContent = msg;
  if (withBtn) {
    if (withBtn === 'engine' && window.catmaster?.localLlm) { const e = document.createElement('button'); e.textContent = '啟動本機免費 AI'; e.onclick = () => engineStart(); el.appendChild(e); }
    const b = document.createElement('button'); b.textContent = '打開 AI 設定'; b.onclick = () => openDrawer('ai'); el.appendChild(b);
  }
}

function friendlyError(r) {
  if (r.code === 'offline') return '連不上 AI：' + r.error + '。' + (aiCfg?.preset === 'mlx' ? '可以在「進階設定 → AI 對話與語音」按「啟動本機免費 AI」一鍵開啟。' : '請在「AI 設定」確認端點或先啟動本機 LLM。');
  if (r.code === 'unavailable') return 'AI 對話只在桌面版可用。';
  if (r.code === 'busy') return r.error;
  return 'AI 回覆失敗：' + r.error;
}

function chatCfg() {
  const c = { ...(aiCfg || {}) };
  if (curCat?.nickname) c.charName = curCat.nickname;
  if (curCat?.persona) c.persona = curCat.persona;
  if (curCat?.soul) c.soul = curCat.soul; // CR-0047：每隻貓可各自設定靈魂（留空沿用全局預設主子模式）
  // CR-0031：把這隻貓的長期記憶（主人稱呼／喜好／事件）帶進 system prompt
  if (MEM.facts.length) c.memory = MEM.facts.map((f) => '- ' + (MEM.kinds[f.kind] || '記憶') + '：' + f.text).join('\n').slice(0, 1300);
  return c;
}
function setThinking(v) { $('chatSend').hidden = v; $('chatCancel').hidden = !v; if (v) setChatStatus('貓咪思考中', 'busy', 'cancel'); }
function cancelChat() { if (chat.cancel()) window.__catmasterChat.cancelled = (window.__catmasterChat.cancelled || 0) + 1; }
function persistChat() { if (curCat?.id && window.catmaster?.library) window.catmaster.library.saveChat(curCat.id, chat.history).catch(() => {}); }

function renderHistory(pending) {
  const list = $('chList'); if (!list) return;
  const items = chat.history.map((m) => {
    const mm = m.role === 'assistant' ? String(m.content).match(/^\[(\w+)\]\s*([\s\S]*)$/) : null;
    return { role: m.role, text: mm ? mm[2] : m.content, emo: mm ? mm[1] : null };
  });
  if (pending) items.push({ role: 'user', text: pending, pending: true });
  const EMO_ZH = { happy: '開心', surprised: '驚訝', relaxed: '放鬆', sad: '難過', angry: '生氣', neutral: '平靜' };
  list.innerHTML = items.length
    ? items.map((it) => '<div class="m ' + it.role + '">' + esc(it.text) + (it.emo ? '<span class="e">' + (EMO_ZH[it.emo] || it.emo) + '</span>' : '') + '</div>').join('')
    : '<div class="empty">還沒有對話，跟' + esc(curCat?.nickname || '貓咪') + '說說話吧！</div>';
  list.scrollTop = 1e6;
  $('chHistName').textContent = curCat?.nickname || charProfile?.nickname || '貓咪';
  $('chHistCount').textContent = Math.floor(chat.history.length / 2) + '／10 輪';
}

async function sendChat(text) {
  const t = String(text || '').trim(); if (!t) return;
  markActivity();
  log('me', t);
  noteV2Chat(t); // CR-0044：聊到「更像我家貓／三視圖／生成專屬貓人」等意圖才出現一次 V2 提示
  // CR-0031：先以本機規則抽取長期記憶並寫入本機收藏櫃，再帶入這次回覆的 system prompt（主人稱呼／喜好／不喜歡／事件）
  await learnFromUserMessage(t);
  if (!window.catmaster?.llm) {
    setEmotion('happy');
    speak('哼，奴才，本喵聽見你說「' + t.slice(0, 20) + '」了。裝上桌面版 AI，本喵才肯好好跟你聊。');
    return;
  }
  setThinking(true);
  renderHistory(t);
  const r = await chat.send(t, chatCfg());
  setThinking(false);
  if (r.ok) {
    setChatStatus('');
    window.__catmasterChat.last = r;
    window.__catmasterChat.turns++;
    setEmotion(r.emotion || 'neutral');
    speak(r.reply || r.text);
    renderHistory();
    persistChat();
  } else if (r.cancelled) {
    setChatStatus('已取消這次回覆。', 'warn');
    renderHistory();
  } else {
    setChatStatus(friendlyError(r), 'err', r.code === 'offline' && aiCfg?.preset === 'mlx' ? 'engine' : true);
    renderHistory();
  }
}

$('chatSend').onclick = () => { const t = $('chatInput').value; $('chatInput').value = ''; sendChat(t); };
$('chatCancel').onclick = cancelChat;
$('chatInput').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('chatSend').click(); } };
$('chatHistBtn').onclick = () => { $('chatHist').hidden = !$('chatHist').hidden; renderHistory(); };
$('chClose').onclick = () => ($('chatHist').hidden = true);
// CR-0043：對話列新增「收合」按鈕（✕）——不用時把輸入框收起來，畫面只剩貓人
$('chatClose').onclick = () => setChatOpen(false);
$('chClear').onclick = () => { chat.reset(); persistChat(); renderHistory(); };
$('send').onclick = () => { const t = $('say').value; $('say').value = ''; sendChat(t); };
$('say').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('send').click(); } };

// ---------- CR-0031：本機長期結構化記憶（規則抽取＋可選 LLM 整理；每隻貓獨立） ----------
const MEM = {
  facts: [], catId: null, kinds: { owner: '主人稱呼', preference: '主人喜歡', dislike: '主人不喜歡', catName: '貓咪名字', persona: '個性設定', event: '重要事件', fact: '其他事實' },
  lastExtracted: [],
};
const memApi = window.catmaster?.library?.memory;

/** 純函式：從主人說的一句話抽取可長期記住的事實（通用中文句型，不用 LLM、零成本、即時） */
function extractMemoryRules(raw, source = 'chat') {
  const text = String(raw || '').trim();
  if (!text) return [];
  const out = []; const seen = new Set();
  const add = (kind, fact, src = source) => {
    const f = String(fact || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const key = f.replace(/[，。,.!?！？、\s]/g, '').toLowerCase();
    if (!f || seen.has(key)) return; seen.add(key); out.push({ kind, text: f, source: src });
  };
  const clean = (x) => String(x || '').replace(/^[「『（(]+|[」』）)]+$/g, '').trim();
  let m;
  // 主人希望被怎麼稱呼
  if ((m = /(?:你可以叫我|你以後叫我|你就叫我|叫我)([^\s，。,.!！?？]{1,10}?)(?:就好|吧|喔|哦|啦|呦|就行)/.exec(text))) add('owner', '主人希望被稱為「' + clean(m[1]) + '」', 'user');
  else if ((m = /我(?:的名字)?叫([^\s，。,.!！?？]{1,12})/.exec(text)) && !/^(你|牠|他|她)/.test(m[1])) add('owner', '主人的名字是「' + clean(m[1]) + '」', 'user');
  // 貓咪（桌面這隻）的名字
  if ((m = /(?:你就叫|你以後叫|你的名字(?:是|叫)|幫你取名(?:叫)?|幫你取叫)([^\s，。,.!！?？]{1,10})/.exec(text))) add('catName', '主人幫你取名為「' + clean(m[1]) + '」');
  // 不喜歡／怕（先於喜歡判斷）
  const dislikes = []; const dislikeRe = /(?:^|[，。,.!！?？；;\s])(?:我)?(?:很|超|最|特別|比較|蠻|也|真的)?(?:不喜歡|不愛|討厭|最怕|很怕|怕|不敢吃|不吃)([^，。,.!！?？；;]{1,24})/g;
  while ((m = dislikeRe.exec(text))) dislikes.push(m[1]); dislikes.forEach((x) => add('dislike', '主人不喜歡／怕' + clean(x)));
  // 喜歡／愛吃／興趣
  const likes = []; const likeRe = /我(?:很|超|最|特別|比較|蠻|也|真的|超愛|最愛)?(?:喜歡|愛吃|愛喝|愛看|愛玩|愛聽|熱愛)([^，。,.!！?？；;]{1,24})/g;
  while ((m = likeRe.exec(text))) likes.push(m[1]); likes.forEach((x) => { const v = clean(x); if (/^(你|妳|牠|這隻|貓咪|貓|說|聽你)/.test(v)) return; add('preference', '主人喜歡' + v); });
  // 生日／重要事件（含日期）
  if ((m = /我的生日(?:是|在)?([^，。,.!！?？]{2,16})/.exec(text))) add('event', '主人的生日是' + clean(m[1]), 'user');
  const evRe = /((?:今天|明天|後天|大後天|下週|下禮拜|下個月|這週|這禮拜|週[一二三四五六日天]|星期[一二三四五六日天]|[0-9零一二三四五六七八九十]+月[0-9零一二三四五六七八九十]+[日號])[^，。,.!！?？]{0,10}?(?:生日|考試|面試|開會|開刀|報告|比賽|旅行|出國|看醫生|回診|約會|紀念日|搬家|到職|畢業|聚餐|運動會))/g;
  while ((m = evRe.exec(text)) && out.length < 8) add('event', '主人提到：' + clean(m[1]), 'user');
  // 工作／身分／居住
  if ((m = /我(?:現在|目前)?在([^，。,.!？]{2,18}?)(?:工作|上班|念書|讀書|上學|實習)/.exec(text))) add('fact', '主人在' + clean(m[1]) + '工作／念書', 'user');
  if ((m = /我的職業是([^，。,.!？]{1,16})/.exec(text)) || (m = /我是(?:一位|一個|一名)?([^，。,.!？]{1,14}?(?:工程師|設計師|老師|醫生|護理師|學生|畫家|作家|廚師|攝影師|上班族|主管|經理|研究生|自由業))/.exec(text))) add('fact', '主人的職業是' + clean(m[1]), 'user');
  // 主人的寵物
  if ((m = /我(?:的)?(?:貓|寵物|小貓|貓咪|狗狗|狗)(?:叫|名字(?:是|叫))([^\s，。,.!！?？]{1,10})/.exec(text))) add('fact', '主人的寵物名字是「' + clean(m[1]) + '」', 'user');
  // 主人明確要求記住
  if ((m = /(?:記住|請記住|要記得|幫我記得)([^。!！?？]{2,50})/.exec(text)) && !/^(了|喔|哦|啦|吧)/.test(m[1])) add('fact', clean(m[1]), 'user');
  return out.slice(0, 6);
}

function renderMemory() {
  const list = $('memList'); if (!list) return;
  if ($('memCatName')) $('memCatName').textContent = curCat?.nickname || '（尚未選擇貓咪）';
  if ($('memInfo')) $('memInfo').textContent = MEM.facts.length ? '共 ' + MEM.facts.length + ' 筆（上限 80 筆；對話時自動帶入 system prompt，貓咪會自然運用）' : '還沒有記憶。聊天時提到「我叫…」「我喜歡…」「明天要…」會自動記住，也可以在下面手動新增。';
  list.innerHTML = MEM.facts.length
    ? MEM.facts.map((f) => '<div class="mem-item" data-mem-id="' + esc(f.id) + '"><span class="mem-kind">' + esc(MEM.kinds[f.kind] || '記憶') + '</span><span class="mem-text">' + esc(f.text) + '</span><button data-mem-del="' + esc(f.id) + '" title="刪除這筆記憶">✕</button></div>').join('')
    : '<div class="empty">（尚無長期記憶）</div>';
}
function setMemoryFacts(facts) { MEM.facts = Array.isArray(facts) ? facts : []; renderMemory(); }
async function loadMemory(id) {
  MEM.catId = id || null;
  if (!id || !memApi) { setMemoryFacts([]); return []; }
  const r = await memApi.get(id).catch(() => null);
  if (MEM.catId === id) setMemoryFacts(r?.ok ? r.facts : []);
  return MEM.facts;
}
async function learnFromUserMessage(text) {
  const facts = extractMemoryRules(text);
  MEM.lastExtracted = facts;
  window.__catmasterMemory.lastExtracted = facts;
  if (!facts.length || !curCat?.id || !memApi) return facts;
  const r = await memApi.add(curCat.id, facts).catch(() => null);
  if (r?.ok) { setMemoryFacts(r.facts); curCat.memoryCount = r.facts.length; if (r.addedCount > 0) window.__catmasterMemory.added += r.addedCount; }
  return facts;
}
if ($('memList')) $('memList').onclick = async (e) => {
  const b = e.target.closest('[data-mem-del]'); if (!b || !curCat?.id || !memApi) return;
  const r = await memApi.remove(curCat.id, b.dataset.memDel).catch(() => null);
  if (r?.ok) { setMemoryFacts(r.facts); curCat.memoryCount = r.facts.length; }
};
if ($('memAdd')) $('memAdd').onclick = async () => {
  const t = ($('memText')?.value || '').trim(); if (!t) return;
  if (!curCat?.id || !memApi) { if ($('memInfo')) $('memInfo').textContent = '請先選擇一隻貓咪，再新增記憶。'; return; }
  const r = await memApi.add(curCat.id, [{ kind: $('memKind')?.value || 'fact', text: t, source: 'manual' }]).catch(() => null);
  if (r?.ok) { $('memText').value = ''; setMemoryFacts(r.facts); curCat.memoryCount = r.facts.length; }
};
if ($('memClear')) $('memClear').onclick = async () => {
  if (!curCat?.id || !memApi) return;
  const r = await memApi.clear(curCat.id).catch(() => null);
  if (r?.ok) { setMemoryFacts([]); curCat.memoryCount = 0; }
};
// 可選：用目前設定的 LLM 把最近對話整理成幾條長期記憶（失敗時不影響規則記憶）
if ($('memDigest')) $('memDigest').onclick = async () => {
  const info = $('memInfo'); if (!curCat?.id || !memApi) return;
  if (!window.catmaster?.llm) { if (info) info.textContent = 'AI 整理只在桌面版可用。'; return; }
  if (!chat.history.length) { if (info) info.textContent = '這隻貓還沒有對話可以整理。'; return; }
  if (info) info.textContent = '⏳ 正在用 AI 整理最近對話…';
  const lines = chat.history.slice(-16).map((x) => (x.role === 'user' ? '主人：' : '貓咪：') + String(x.content).replace(/^\[\w+\]\s*/, '').slice(0, 200)).join('\n');
  const r = await window.catmaster.llm.chat({ messages: [
    { role: 'system', content: '你是記憶整理助手。只輸出 0–5 行，每行格式「kind|事實」，kind 只能是 owner/preference/dislike/catName/persona/event/fact。只記錄主人長期有效的事實（稱呼、喜好、不喜歡、重要事件、身分），不要記錄閒聊、不要輸出解釋。' },
    { role: 'user', content: '以下是主人與桌面貓咪的對話：\n' + lines },
  ], maxTokens: 220, temperature: 0.2 }).catch(() => null);
  if (!r?.ok) { if (info) info.textContent = '⚠ AI 整理失敗：' + (r?.error || '未知錯誤'); return; }
  const facts = String(r.content || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf('|'); if (i < 0) return null; const k = l.slice(0, i).trim(); const tx = l.slice(i + 1).trim(); return MEM.kinds[k] && tx.length >= 2 ? { kind: k, text: tx.slice(0, 120), source: 'llm' } : null; }).filter(Boolean).slice(0, 5);
  if (!facts.length) { if (info) info.textContent = 'AI 沒有找到新的長期記憶。'; return; }
  const rr = await memApi.add(curCat.id, facts).catch(() => null);
  if (rr?.ok) { setMemoryFacts(rr.facts); curCat.memoryCount = rr.facts.length; if (info) info.textContent = '✔ AI 整理完成，新增 ' + (rr.addedCount || 0) + ' 筆（共 ' + rr.facts.length + ' 筆）'; }
};
window.__catmasterMemory = { get facts() { return MEM.facts; }, lastExtracted: [], added: 0, extract: extractMemoryRules, load: loadMemory, add: learnFromUserMessage };

// ---------- CR-0031：本機語音輸入（whisper.cpp，100% 本機）＋打斷貓咪語音 ----------
const VIN = { ready: false, stt: null, voice: null, last: null, errors: [], lastStartError: null };
const voiceIn = (() => {
  const api = window.catmaster?.stt;
  if (!api) return null;
  return createVoiceInput({
    api: { status: () => api.status(), transcribe: (wav, o) => api.transcribe(wav, o), cancel: () => api.cancel() },
    onChange: (st, extra) => {
      ['mic', 'chatMic'].forEach((id) => {
        const b = $(id); if (!b) return;
        b.classList.toggle('recording', st === 'recording');
        b.classList.toggle('transcribing', st === 'transcribing');
        b.disabled = st === 'transcribing';
      });
      const hud = $('voiceHud'); if (hud) hud.hidden = st !== 'recording';
      if (st === 'recording') {
        if (!state.chatOpen) setChatOpen(true);
        setChatStatus('🎤 正在聆聽…請直接說話；停頓約 1 秒或再按一次麥克風／熱鍵即送出（會自動打斷貓咪說話）', 'busy');
        log('sys', '🎤 開始聆聽（本機 whisper.cpp，音訊不出這台電腦）');
      } else if (st === 'transcribing') {
        setChatStatus('⏳ 本機語音轉寫中…', 'busy');
      } else if (st === 'idle') {
        const lvl = $('voiceLevelFill'); if (lvl) lvl.style.width = '0%';
      }
    },
    onLevel: (level) => { const f = $('voiceLevelFill'); if (f) f.style.width = Math.max(3, Math.round(level * 100)) + '%'; },
    onResult: (r) => {
      VIN.last = r; window.__catmasterVoice.last = r;
      window.__catmasterVoice.sessions++;
      log('sys', '🎤 本機語音（' + r.engineMs + ' ms・whisper.cpp）：' + r.text);
      $('chatInput').value = ''; $('say').value = '';
      sendChat(r.text);
    },
    onError: (e) => {
      VIN.errors.push(e); window.__catmasterVoice.errors = VIN.errors;
      const msg = e?.code === 'nospeech' || e?.code === 'empty' ? '🎤 ' + e.message : '🎤 語音輸入失敗：' + e.message;
      setChatStatus(msg, 'warn');
      log('sys', msg);
    },
  });
})();
window.__catmasterVoice = {
  last: null, errors: [], sessions: 0, lastStartError: null,
  get state() { return voiceIn ? voiceIn.state : 'unavailable'; },
  get log() { return voiceIn ? voiceIn.log : null; },
  toggle: (source = 'ui') => toggleVoiceInput(source),
  start: () => toggleVoiceInput('ui'), stop: () => (voiceIn && voiceIn.state === 'recording' ? voiceIn.stop(false, 'user') : { ok: false }),
  cancel: () => (voiceIn ? voiceIn.cancel() : { ok: false }),
  status: () => ({ voice: VIN.voice, stt: VIN.stt, ready: VIN.ready }),
};

async function refreshVoiceStatus() {
  VIN.stt = await window.catmaster?.stt?.status?.().catch(() => null) || null;
  VIN.voice = await window.catmaster?.voice?.status?.().catch(() => null) || null;
  VIN.ready = Boolean(VIN.stt?.ok);
  const hint = VIN.ready
    ? '✔ 本機語音轉寫就緒：whisper.cpp（' + VIN.stt.modelName + '）・全域熱鍵 ' + (VIN.voice?.hotkey || 'CommandOrControl+Shift+Space') + (VIN.voice?.hotkeyRegistered === false ? '（註冊失敗，可能被其他程式佔用）' : '') + '。按麥克風或熱鍵開始說話；說話時會自動打斷貓咪語音。'
    : '⚠ ' + (VIN.stt?.error || '本機語音引擎尚未就緒');
  if ($('sttInfo')) $('sttInfo').textContent = hint;
  ['mic', 'chatMic'].forEach((id) => {
    const b = $(id); if (!b) return;
    b.disabled = !VIN.ready;
    b.title = VIN.ready ? '本機語音輸入（whisper.cpp）— 按一下說話，再按一下送出' : (VIN.stt?.error || '本機語音引擎尚未就緒');
  });
  return { stt: VIN.stt, voice: VIN.voice, ready: VIN.ready };
}

async function toggleVoiceInput(source = 'ui') {
  markActivity();
  if (!voiceIn || !window.catmaster?.stt) {
    const msg = '語音輸入只在桌面版可用（瀏覽器預覽沒有本機 whisper.cpp 服務）。';
    setChatStatus(msg, 'warn'); VIN.lastStartError = msg; return { ok: false, code: 'unavailable', error: msg };
  }
  if (voiceIn.state === 'recording') return voiceIn.stop(false, source === 'hotkey' ? 'hotkey' : 'user');
  if (voiceIn.state === 'transcribing') return { ok: false, code: 'busy' };
  // barge-in：先打斷貓咪正在播放的語音與尚未完成的 AI 回覆
  stopSpeaking();
  if (chat.busy) cancelChat();
  if (!VIN.ready) await refreshVoiceStatus();
  if (!VIN.ready) {
    const msg = VIN.stt?.error || '本機語音引擎尚未就緒';
    setChatStatus('🎤 ' + msg, 'err'); VIN.lastStartError = msg; return { ok: false, code: 'notinstalled', error: msg };
  }
  const mic = await window.catmaster.voice?.ensureMic?.().catch(() => null);
  if (mic && mic.ok === false) { setChatStatus('🎤 ' + (mic.error || '沒有麥克風權限'), 'err'); VIN.lastStartError = mic.error; return { ok: false, code: 'mic', error: mic.error }; }
  const r = await voiceIn.start();
  if (r && r.ok === false) { VIN.lastStartError = r.error || r.code; if (r.code === 'mic') setChatStatus('🎤 ' + (r.error || '無法開啟麥克風'), 'err'); }
  return r;
}
if ($('mic')) $('mic').onclick = () => toggleVoiceInput('ui');
if ($('chatMic')) $('chatMic').onclick = () => toggleVoiceInput('ui');

// ---------- 外觀微調與即時照片取色 ----------
$('cBase').oninput = (e) => { state.colors.base = e.target.value; save(); applyManualColorTweaks(); noteV2Tweak('base'); };
$('cSecond').oninput = (e) => { state.colors.second = e.target.value; save(); applyManualColorTweaks(); noteV2Tweak('second'); };
$('cAccent').oninput = (e) => { state.colors.accent = e.target.value; save(); applyManualColorTweaks(); noteV2Tweak('accent'); };
$('cEye').oninput = (e) => { state.eye = e.target.value; save(); applyManualColorTweaks(); noteV2Tweak('eye'); };
$('cOutfit').oninput = (e) => { state.outfit = e.target.value; save(); applyManualColorTweaks(); noteV2Tweak('outfit'); };
$('pattern').onchange = (e) => { state.pattern = e.target.value; save(); noteV2Tweak('pattern'); };
$('height').oninput = (e) => { state.heightCm = +e.target.value; $('heightVal').textContent = state.heightCm + ' cm'; applyScale(true); save(); noteV2Tweak('height'); };
$('body').oninput = (e) => { state.body = +e.target.value; $('bodyVal').textContent = ['纖細', '標準', '圓潤'][Math.min(2, Math.floor(state.body * 3))]; applyScale(); save(); noteV2Tweak('body'); };
// CR-0034：桌面貓人尺寸（50%–160%，即時縮放、記住設定；與身高比例相乘）
function applyCatScaleUi() {
  const pct = Math.round(clampCatScale(state.catScale ?? CAT_SCALE_DEFAULT) * 100);
  if ($('catScale')) $('catScale').value = String(pct);
  if ($('catScaleVal')) $('catScaleVal').textContent = pct + '%';
  document.querySelectorAll('[data-scale-preset]').forEach((b) => b.classList.toggle('on', Number(b.dataset.scalePreset) === pct));
}
function setCatScalePct(pct) {
  state.catScale = clampCatScale(Number(pct) / 100);
  save(); applyCatScaleUi(); applyScale();
}
if ($('catScale')) $('catScale').oninput = (e) => setCatScalePct(e.target.value);
document.querySelectorAll('[data-scale-preset]').forEach((b) => (b.onclick = () => setCatScalePct(b.dataset.scalePreset)));
// CR-0031：統一性別切換（收藏櫃三顆按鈕與進階頁 radio 共用；男／女／中性皆支援並寫回收藏櫃）
async function switchGender(rawG) {
  const g = normGender(rawG, null);
  if (!g) return null;
  state.gender = g; save();
  const nextHair = defaultHairForGender(g);
  const nextOutfit = defaultOutfitForGender(g);
  const pal = { ...curPalette, gender: g, outfitStyle: nextOutfit, hairStyle: nextHair };
  await loadModularAvatar(pal, null, nextOutfit, g, nextHair);
  if (curCat?.id && window.catmaster?.library?.update) {
    curCat.gender = g; curCat.palette = curPalette;
    window.catmaster.library.update(curCat.id, { gender: g, palette: curPalette }).then(() => libRefresh()).catch(() => {});
  }
  return g;
}
document.querySelectorAll('input[name=gender]').forEach((r) => (r.onchange = (e) => switchGender(e.target.value)));
document.querySelectorAll('[data-gender-btn]').forEach((b) => (b.onclick = () => switchGender(b.dataset.genderBtn)));
$('bg').onchange = (e) => { state.bg = e.target.value; applyBg(); save(); };
function applyBg() { document.body.classList.remove('bg-desktop', 'bg-checker', 'bg-plain'); document.body.classList.add('bg-' + state.bg); resize(); }

function syncInputs() {
  $('cBase').value = state.colors.base; $('cSecond').value = state.colors.second; $('cAccent').value = state.colors.accent;
  $('cEye').value = state.eye; $('cOutfit').value = state.outfit; $('pattern').value = state.pattern;
  $('height').value = state.heightCm; $('heightVal').textContent = state.heightCm + ' cm';
  $('body').value = state.body; $('bodyVal').textContent = ['纖細', '標準', '圓潤'][Math.min(2, Math.floor(state.body * 3))];
  applyCatScaleUi();
  const gEl = document.querySelector('input[name=gender][value=' + state.gender + ']');
  if (gEl) gEl.checked = true;
  $('bg').value = state.bg;
}

// 進階頁上傳貓照即時取色（<30ms）
$('photo').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = async () => {
    try {
      $('thumb').src = url; $('thumb').hidden = false;
      const gPick = $('genGender')?.value;
      const gender = normGender(gPick, normGender(state.gender));
      const nick = $('genNick')?.value?.trim() || f.name.replace(/\.[^.]+$/, '').slice(0, 12) || '新貓咪';
      const bSel = $('genBody')?.value || 'auto';
    const aSel = $('genAge')?.value || 'auto';
    const pal = extractCatPaletteFromImage(img, nick, {
      gender,
      ...(bSel !== 'auto' ? { bodyBuild: bSel } : {}),
      ...(aSel !== 'auto' ? { ageStage: aSel } : {}),
    });
      $('palette').innerHTML = [pal.primaryColor, pal.secondaryColor, pal.eyeColor, pal.outfit?.main]
        .map((c) => '<span class="sw" style="background:' + c + '" title="' + c + '"></span>').join('');
      await loadModularAvatar(pal, pal.label + '・' + (OUTFIT_STYLES[pal.outfitStyle]?.label || ''), pal.outfitStyle, gender);
      if (window.catmaster?.library?.addPhotoCat) {
        const r = await window.catmaster.library.addPhotoCat({ nickname: nick, photoPath: f.path || null, palette: pal, gender, coat: pal.coat });
        if (r?.ok) { curCat = r.cat; await libRefresh(); }
      }
      setEmotion('happy');
      speak('喵！我是' + nick + '，已經照著照片的' + pal.patternLabel + '特徵換上專屬造型囉！');
    } catch (err) {
      console.error('[photo upload]', err);
    } finally {
      e.target.value = '';
    }
  };
  img.src = url;
};

// 管線狀態表
$('pipeline').innerHTML = PIPELINE.map((p) => '<tr><td><span class="st st-' + p.status + '">' + STATUS_LABEL[p.status] + '</span></td><td><b>' + p.name + '</b><br>' + p.tool + '（' + p.license + '）' + (p.note ? '<br><span class="hint">' + p.note + '</span>' : '') + '</td></tr>').join('');

// 手動匯入外部標準分件 VRM
$('vrmFile').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    await loadExternalVrm(URL.createObjectURL(f), '外部 VRM：' + f.name);
    window.catmaster?.profile?.rememberVrmFile(f).then(async () => { await libRefresh(); });
  } catch (err) { alert('載入 VRM 失敗：' + err.message); }
};
$('backToCat').onclick = () => loadModularAvatar(curCat?.palette || inferPaletteKey(curCat), (curCat?.nickname || '橘子') + '・VRoid CC0 分件素體');

// ---------- 📷 匯入新貓咪照片（CR-0022：秒生分件素體，無需等待破網格 3D 生成） ----------
const GEN = { image: null, images: [], running: false };
function renderDnaBadgesHtml(pal) {
  const badges = pal?.dnaBadges || buildDnaBadges(pal || {});
  return badges.map((b) =>
    '<span style="display:inline-block;padding:1px 6px;margin:2px 3px 0 0;border-radius:999px;font-size:10.5px;background:rgba(255,255,255,0.11);border:1px solid rgba(255,255,255,0.18)">' +
    esc(b.icon + ' ' + b.text) + '</span>'
  ).join('');
}
function renderDnaSummaryCard(pal) {
  const tc = $('genTraitsCard');
  if (tc && pal) {
    const sw = [pal.primaryColor, pal.secondaryColor, pal.accentColor, pal.eyeColor, pal.outfit?.main]
      .filter(Boolean)
      .map((hex) => '<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:' + hex + ';border:1px solid rgba(255,255,255,.5);vertical-align:middle;margin-right:4px" title="' + hex + '"></span>')
      .join('');
    // CR-0032：真實照片毛色拓撲（6×6 色塊馬賽克）＋辨識簽章，讓使用者一眼看到「照片的哪一塊花紋被轉移」
    const grid = pal.catDna?.coatMap?.grid || pal.identity?.grid || [];
    const cm = pal.catDna?.coatMap;
    const mosaic = grid.length >= 36
      ? '<span title="照片前景毛色拓撲 24×24 → 6×6 色彩馬賽克" style="display:inline-grid;grid-template-columns:repeat(6,1fr);width:50px;height:50px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,.4);vertical-align:middle;margin-right:8px;flex:0 0 auto">' +
        grid.slice(0, 36).map((h) => '<i style="display:block;background:' + esc(h) + '"></i>').join('') + '</span>'
      : '';
    const idTxt = cm
      ? '<span style="display:inline-flex;align-items:center;vertical-align:middle;margin-right:6px">' + mosaic +
        '<span style="line-height:1.35"><b style="color:#ffe2bd">Coat Identity Map</b><br><span style="opacity:.82;font-size:10px">24×24 真實毛色拓撲・白額 ' + Math.round((cm.blazeRatio || 0) * 100) + '%・已同步投影至髮絲／貓耳／貓尾</span></span></span>'
      : '';
    tc.innerHTML = '<b>🧬 Cat DNA＋毛色辨識拓撲：</b><div style="margin:4px 0">' + idTxt + '</div>' +
      '<div style="margin:3px 0">' + (pal.identity?.source === 'real-photo' ? '<span style="display:inline-block;padding:1px 7px;margin:0 4px 2px 0;border-radius:999px;font-size:10.5px;background:rgba(255,205,130,.18);border:1px solid rgba(255,210,150,.5)">✦ 原照特徵已鎖定</span>' : '') + renderDnaBadgesHtml(pal) + '</div>' +
      sw + ' <span style="opacity:.85">' + esc(pal.eyeLabel || '') + '・髮型：' + esc(HAIR_STYLES[pal.hairStyle]?.label || '') + '・風格：' + esc(OUTFIT_THEMES[pal.outfitTheme]?.label || OUTFIT_STYLES[pal.outfitStyle]?.label || '') + '</span>';
    tc.hidden = false;
  }
  const box = $('genDnaBox');
  if (box && pal?.catDna) {
    box.hidden = false;
    syncHairSelectOptions(pal.gender || curGender, pal.hairStyle || curHairStyle);
    if ($('dnaTheme')) $('dnaTheme').value = normalizeOutfitTheme(pal.outfitTheme || curOutfitTheme);
    if ($('dnaBody')) $('dnaBody').value = normalizeBodyBuild(pal.catDna.bodyBuild, pal.catDna.chubbiness);
    if ($('dnaAge')) $('dnaAge').value = normalizeAgeStage(pal.catDna.ageStage);
    if ($('dnaSize')) $('dnaSize').value = pal.catDna.sizeClass || 'medium';
    if ($('dnaFluff')) $('dnaFluff').value = pal.catDna.furFluff || 'plush';
    if ($('dnaEar')) $('dnaEar').value = pal.catDna.earShape || 'upright';
    if ($('dnaTemp')) $('dnaTemp').value = pal.catDna.temperament || 'gentle';
  }
}
function applyLiveDnaTweaks(overrides, { persist = true } = {}) {
  if (!avatar?.isModular || !avatar?.appearance || !curPalette) return null;
  const next = applyDnaOverrides(curPalette, overrides);
  const applied = applyCatAppearance(avatar.vrm, avatar.appearance, next, avatar.tail, avatar.ears, avatar.glasses, avatar.motion);
  applied.gender = curGender;
  applied.outfitStyle = curOutfitStyle;
  curPalette = applied;
  emoteCtrl.setTemperament?.(applied.catDna?.temperament || 'gentle');
  renderDnaSummaryCard(applied);
  if (curCat) {
    curCat.palette = applied;
    const hit = LIB.cats.find((c) => c.id === curCat.id);
    if (hit) hit.palette = applied;
    renderLib();
    if (persist && libApi && curCat.id) {
      libApi.update(curCat.id, { palette: applied }).catch(() => {});
    }
  }
  return applied;
}
if ($('genGender')) $('genGender').addEventListener('change', () => {
  const g = normGender($('genGender').value);
  syncHairSelectOptions(g, null);
});
if ($('dnaHair')) $('dnaHair').onchange = async () => {
  const h = $('dnaHair').value;
  if (!curPalette || !HAIR_STYLES[h]) return;
  const next = { ...curPalette, hairStyle: h };
  await loadModularAvatar(next, null, curOutfitStyle, curGender, h, curOutfitTheme);
  if (curCat && libApi && curCat.id) { curCat.palette = curPalette; await libApi.update(curCat.id, { palette: curPalette }).catch(() => {}); renderLib(); }
};
if ($('dnaTheme')) $('dnaTheme').onchange = () => {
  applyLiveDnaTweaks({ outfitTheme: $('dnaTheme').value }, { persist: true });
};
['dnaBody', 'dnaAge', 'dnaSize', 'dnaFluff', 'dnaEar', 'dnaTemp'].forEach((id) => {
  const el = $(id);
  if (!el) return;
  el.onchange = () => applyLiveDnaTweaks({
    bodyBuild: $('dnaBody')?.value,
    ageStage: $('dnaAge')?.value,
    sizeClass: $('dnaSize')?.value,
    furFluff: $('dnaFluff')?.value,
    earShape: $('dnaEar')?.value,
    temperament: $('dnaTemp')?.value,
  });
});
if ($('dnaRedistill')) $('dnaRedistill').onclick = () => { if (GEN.images.length) spawnCatFromPhoto(GEN.images.length === 1 ? GEN.images[0] : GEN.images); };
const genApi = window.catmaster?.pipeline;

async function decodeInfoImage(info) {
  if (!info?.ok) throw new Error('照片無效');
  if (!info.preview) throw new Error('無法讀取此照片預覽（請確認檔案格式為 JPG / PNG / WEBP / HEIC）');
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('圖片解碼失敗：' + (info.name || '照片') + '（請換一張常見 JPG／PNG 照片）'));
    img.src = info.preview;
  });
  return img;
}

// CR-0031：接受單張或 1–5 張照片（陣列）；多張時以 analyzeCatPhotos 多數決投票＋色彩平均合併
// CR-0034：主選單「兩步上手」只指定性別，其餘（花色／瞳色／體型／年齡／髮型／服裝）全部自動；
// 進階流程不傳 overrides，沿用進階頁控制項。
async function spawnCatFromPhoto(imgInput, overrides = null) {
  const simple = !!overrides?.auto;
  const list = (Array.isArray(imgInput) ? imgInput : [imgInput]).filter((x) => x?.ok).slice(0, 5);
  if (!list.length) return null;
  GEN.images = list; GEN.image = list[0];
  GEN.running = true;
  GEN.lastError = '';
  try {
    const thumbs = $('genThumbs');
    if (thumbs) thumbs.innerHTML = list.map((it, i) => '<img src="' + esc(it.preview || '') + '" alt="貓照 ' + (i + 1) + '" title="' + esc(it.name || ('照片 ' + (i + 1))) + '" />').join('');
    if ($('genThumb')) { if (list.length === 1) { $('genThumb').hidden = false; $('genThumb').src = list[0].preview || ''; } else $('genThumb').hidden = true; }
    $('genName').textContent = list.length > 1 ? ('已選擇 ' + list.length + ' 張貓照（多數決投票）') : (list[0].name || '已選擇貓照');
    $('genRun').disabled = false;
    $('genStatus').textContent = list.length > 1 ? ('正在逐張蒸餾 ' + list.length + ' 張貓照並投票合併毛色、花紋、瞳色與 Cat DNA…') : '正在去除背景干擾並提取貓咪毛色、花紋、瞳色與性別造型…';
    $('genBar').style.width = '35%'; $('genPct').textContent = '35%';
    if (simple) { $('qRunBar').style.width = '18%'; $('qRunPct').textContent = '18%'; $('qRunText').textContent = '正在讀懂貓咪的毛色、花紋與眼神…'; }

    const loaded = [];
    for (const it of list) loaded.push(await decodeInfoImage(it));
    if (simple) { $('qRunBar').style.width = '34%'; $('qRunPct').textContent = '34%'; $('qRunText').textContent = '正在分析花色・瞳色・體型・年齡…'; }
    let nick = $('genNick').value.trim() || (list[0].name || '新貓咪').replace(/\.[^.]+$/, '').slice(0, 12) || '新貓咪';
    const gSel = simple ? 'auto' : ($('genGender')?.value || 'auto');
    const gender = simple ? normGender(overrides.gender, 'female') : (gSel === 'auto' ? normGender(list[0].gender, 'female') : normGender(gSel));
    const bSel = simple ? 'auto' : ($('genBody')?.value || 'auto');
    const aSel = simple ? 'auto' : ($('genAge')?.value || 'auto');
    const hSel = simple ? 'auto' : ($('genHair')?.value || 'auto');
    const tSel = simple ? 'auto' : ($('genTheme')?.value || 'auto');
    const opts = {
      gender,
      ...(bSel !== 'auto' ? { bodyBuild: bSel } : {}),
      ...(aSel !== 'auto' ? { ageStage: aSel } : {}),
      ...(hSel !== 'auto' ? { hairStyle: hSel } : {}),
      ...(tSel !== 'auto' ? { outfitTheme: tSel } : {}),
    };
    const pal = loaded.length > 1 ? analyzeCatPhotos(loaded, simple ? '' : nick, opts) : extractCatPaletteFromImage(loaded[0], simple ? '' : nick, opts);
    if (simple) {
      // 自動取一個好叫的名字（橘白→橘子、賓士→芝麻…；撞名自動加序號），不用 IMG_1234 這類檔名
      nick = autoNickname(pal, LIB.cats.map((c) => c.nickname));
      pal.nickname = nick;
      pal.label = nick + '・' + (pal.patternLabel || '貓咪');
      if (pal.identity) pal.identity.label = pal.label;
      if ($('genNick')) $('genNick').value = '';
    }

    $('genBar').style.width = '72%'; $('genPct').textContent = '72%';
    if (simple) { $('qRunBar').style.width = '62%'; $('qRunPct').textContent = '62%'; $('qRunText').textContent = '正在打造專屬造型與毛色拓撲…'; }
    const idTag = pal.catDna?.coatMap?.grid ? '・毛色拓撲 ' + Math.round((pal.catDna.coatMap.coverage || 0) * 100) + '% 鎖定' : '';
    $('genStatus').textContent = '正在把照片毛色拓撲投影至髮絲、貓耳與貓尾' + idTag + '…';
    await loadModularAvatar(pal, pal.label + '・' + (OUTFIT_STYLES[pal.outfitStyle]?.label || '分件素體'), pal.outfitStyle, gender);

    if (window.catmaster?.library?.addPhotoCat) {
      const r = await window.catmaster.library.addPhotoCat({
        nickname: nick,
        photoPath: list[0].path || null,
        photoPaths: list.map((x) => x.path).filter(Boolean),
        palette: pal,
        gender,
        coat: pal.coat,
      });
      if (r?.ok) {
        curCat = r.cat;
        await libRefresh();
        await loadMemory(curCat.id);
      }
    } else {
      // 瀏覽器預覽模式（無 Electron 收藏櫃）：仍把新貓加入本次工作階段的清單，首頁與收藏櫃看得到
      curCat = { id: 'web_photo_' + Date.now(), nickname: nick, coat: pal.patternLabel, gender, palette: pal, renderMode: 'modular', exists: true };
      LIB.cats = LIB.cats.filter((c) => c.id !== curCat.id).concat([curCat]);
      LIB.currentId = curCat.id;
      renderLib();
    }

    renderDnaSummaryCard(pal);
    window.__catmasterGen = { lastPalette: pal, lastGender: gender, lastImages: list.length, lastVote: pal.vote || null };

    $('genBar').style.width = '100%'; $('genPct').textContent = '100%';
    if (simple) { $('qRunBar').style.width = '100%'; $('qRunPct').textContent = '100%'; }
    const voteTxt = pal.vote && pal.vote.count > 1 ? '・' + pal.vote.note : '';
    $('genStatus').textContent = '✔ 已依 ' + (list.length > 1 ? list.length + ' 張照片投票' : '照片') + ' 秒生「' + nick + '」（' + (GENDER_ZH[gender] || '') + '・' + pal.patternLabel + voteTxt + '）並收入收藏櫃！';
    setEmotion('happy');
    speak('嗨！我是' + nick + '，我已經照著照片的' + pal.patternLabel + '特徵換上專屬造型來找你囉！');
    return pal;
  } catch (err) {
    console.error('[spawnCatFromPhoto]', err);
    GEN.lastError = err?.message || String(err);
    $('genBar').style.width = '0%'; $('genPct').textContent = '0%';
    $('genStatus').textContent = '⚠ 照片變身失敗：' + (err?.message || String(err));
    return null;
  } finally {
    GEN.running = false;
  }
}

if (genApi) {
  $('genStatus').textContent = 'v1.21.5 新增自動更新：啟動時自動檢查新版本，有新版本就背景下載，下次啟動自動套用；可在「進階設定 → 程式更新」關閉（預設開啟）。macOS 版由 LiteSpring 以 Developer ID 簽章並經 Apple 公證（下載後拖進「應用程式」即可開啟，不需調整安全設定）。';
  $('genPick').textContent = '選 1–5 張貓咪照片（多照投票更準）';
  $('genPick').onclick = async () => {
    if (genApi.pickImages) {
      const r = await genApi.pickImages({ mode: 'photo', max: 5 });
      if (r?.ok && r.images?.length) await spawnCatFromPhoto(r.images);
    } else {
      const img = await genApi.pickImage({ mode: 'photo' });
      if (img?.ok) await spawnCatFromPhoto(img);
    }
  };
  $('genRun').onclick = () => { if (GEN.images.length) spawnCatFromPhoto(GEN.images.length === 1 ? GEN.images[0] : GEN.images); };
  if ($('genGender')) $('genGender').onchange = () => { if (GEN.images.length) spawnCatFromPhoto(GEN.images.length === 1 ? GEN.images[0] : GEN.images); };
} else {
  $('genStatus').textContent = '瀏覽器預覽模式：主選單「上傳貓咪照片」會走本機簡化流程；進階多照生成需桌面版。';
  $('genPick').onclick = () => openDrawer('home', { pick: true });
}

// ---------- CR-0034：選單抽屜（敲頭 3 下／提示膠囊呼叫）＋四步快速上桌 ----------
let curTab = 'home';
const TAB_ALIAS = { lib: 'home', home: 'home', gen: 'home', ai: 'adv', adv: 'adv', v2: 'v2' };
const QUICK = { images: [], gender: null, step: 'idle' };
window.__catmasterQuick = QUICK;

function setTab(t) {
  curTab = TAB_ALIAS[t] || 'home';
  document.querySelectorAll('#panel [data-tab]').forEach((s) => (s.hidden = s.dataset.tab !== curTab));
  document.querySelectorAll('#tabs button').forEach((b) => {
    const on = b.dataset.t === curTab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if ($('panelBody')) $('panelBody').scrollTop = 0;
}
function openDrawer(t, { pick = false, group = null } = {}) {
  const wantPick = pick || t === 'gen';
  const mapped = TAB_ALIAS[t] || 'home';
  document.body.classList.add('panel-open');
  setTab(mapped);
  if (mapped === 'adv' && (t === 'ai' || group)) {
    const d = $(group || 'advAi'); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }
  }
  hideKnockHud();
  markMenuSeen();
  resize();
  if (mapped === 'home' && wantPick) setTimeout(() => quickPick(), 260);
  setTimeout(() => (wantPick ? $('qPick') : $('drawerClose'))?.focus?.({ preventScroll: true }), 40);
}
function closeDrawer({ focusHint = true } = {}) {
  document.body.classList.remove('panel-open');
  resize();
  if (focusHint) $('menuHint')?.focus?.({ preventScroll: true });
}
function toggleDrawer(t) {
  const mapped = TAB_ALIAS[t] || 'home';
  if (document.body.classList.contains('panel-open') && curTab === mapped) closeDrawer(); else openDrawer(t);
}
function markMenuSeen() {
  try { localStorage.setItem(MENU_SEEN_KEY, '1'); } catch {}
  if (!knockLearned) setKnockLearned(true); // 開過選單（敲頭或點提示）就算學會，收合後只留貓人
  $('menuHint')?.classList.remove('pulse');
}

// ---------- CR-0044（v1.21.0）：V2 種子——V2 藍圖頁、只在「想要更多」時出現的情境提示、貓人分享卡 ----------
// 原則：不彈窗、不追蹤、不回傳任何資料；提示由本機 localStorage 記住，可隨手 ✕ 收起不再出現。
const V2_DISCUSSION_URL = 'https://github.com/drmac1970/catmaster/discussions/1';
const V2_SEED_KEY = 'catmaster-v2-seed-v1';
const V2Seed = (() => {
  const base = { tweak: [], motion: [], forgeHint: false, doneCount: 0, chatHit: false, dismissed: {}, opened: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(V2_SEED_KEY) || '{}') || {};
    return {
      ...base, ...raw,
      tweak: Array.isArray(raw.tweak) ? raw.tweak : [], motion: Array.isArray(raw.motion) ? raw.motion : [],
      dismissed: raw.dismissed && typeof raw.dismissed === 'object' ? { ...raw.dismissed } : {},
      forgeHint: !!raw.forgeHint, chatHit: !!raw.chatHit, doneCount: Number(raw.doneCount) || 0, opened: Number(raw.opened) || 0,
    };
  } catch { return base; }
})();
function saveV2Seed() { try { localStorage.setItem(V2_SEED_KEY, JSON.stringify(V2Seed)); } catch {} }
const v2Dismissed = (kind) => !!V2Seed.dismissed[kind];
function syncV2Nudges() {
  const show = (id, on) => { const el = $(id); if (el) el.hidden = !on; };
  show('nudgeForge', V2Seed.forgeHint && !v2Dismissed('forge'));
  show('nudgeTweak', V2Seed.tweak.length >= 3 && !v2Dismissed('tweak'));
  show('nudgeMotion', V2Seed.motion.length >= 3 && !v2Dismissed('motion'));
  show('nudgeChat', V2Seed.chatHit && !!state.chatOpen && !v2Dismissed('chat'));
}
function noteV2Tweak(id) {
  if (!id || v2Dismissed('tweak') || V2Seed.tweak.includes(id)) return;
  V2Seed.tweak.push(id); saveV2Seed(); syncV2Nudges();
}
function noteV2Motion(id) {
  if (!id || v2Dismissed('motion') || V2Seed.motion.includes(id)) return;
  V2Seed.motion.push(id); saveV2Seed(); syncV2Nudges();
}
const V2_CHAT_RE = /(更像(我家|我的)?|像我家|像我的貓|三視圖|3d\s*(模型|貓人)|\bvrm\b|\bv2\b|專屬.*(貓人|3d|模型)|生成|換(個|一個)?造型|造型包|(貓人|3d|模型).*生成)/i;
function noteV2Chat(text) {
  if (v2Dismissed('chat') || V2Seed.chatHit) return;
  if (!V2_CHAT_RE.test(String(text || ''))) return;
  V2Seed.chatHit = true; saveV2Seed(); syncV2Nudges();
}
async function openExternalLink(url) {
  try {
    if (window.catmaster?.openExternal) { const r = await window.catmaster.openExternal(url); if (r?.ok) return r; }
  } catch {}
  try { window.open(url, '_blank', 'noopener'); return { ok: true, fallback: true }; } catch { return { ok: false }; }
}
function v2Open(kind) {
  if (kind) V2Seed.dismissed[kind] = true;
  V2Seed.opened++;
  saveV2Seed(); syncV2Nudges();
  openDrawer('v2');
}
document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target : null; if (!t) return;
  const openBtn = t.closest('[data-v2-open]');
  if (openBtn) { e.preventDefault(); v2Open(openBtn.dataset.v2Open || 'panel'); return; }
  const disBtn = t.closest('[data-v2-dismiss]');
  if (disBtn) { e.preventDefault(); const k = disBtn.dataset.v2Dismiss; if (k) { V2Seed.dismissed[k] = true; saveV2Seed(); syncV2Nudges(); } }
});
if ($('v2Discussion')) $('v2Discussion').onclick = () => openExternalLink(V2_DISCUSSION_URL);
syncV2Nudges();

// ---- 貓人分享卡（v1.21.0 新功能：1080×1350 PNG；即時擷取 3D 貓人→2D 卡片合成；不連網、不上傳）----
function setShareCardStatus(text, kind = '') {
  const el = $('shareCardStatus'); if (!el) return;
  el.textContent = text || '';
  el.className = 'v2-share-status' + (kind ? ' ' + kind : '');
  el.hidden = !text;
}
function shareCatInfo() {
  const c = curCat || LIB.cats.find((x) => x.id === LIB.currentId) || null;
  const pal = (c ? catPaletteOf(c) : curPalette) || {};
  return { c, name: String(c?.nickname || '').trim() || '我的貓人', pal };
}
function stageSnapshot() {
  // 在動畫迴圈 render 完的同一 frame 同步讀 canvas；若 rAF 被暫停（視窗遮住）900ms 後回 null 改用色票備援
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; if (shareCaptureCb === fin) shareCaptureCb = null; resolve(v); };
    shareCaptureCb = fin;
    setTimeout(() => fin(null), 900);
  });
}
function cropSnapshotToAvatar(dataUrl, ar, r) {
  // ar／r 必須在「擷取當下的取景」量測後傳入（擷取完會立刻還原抽屜取景，貓人在畫面上的位置就變了）
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        if (!ar || !r || r.width < 2 || r.height < 2) { resolve(null); return; }
        const sx = img.width / r.width, sy = img.height / r.height;
        const x0 = Math.max(0, (ar.x0 - r.left) * sx), y0 = Math.max(0, (ar.y0 - r.top) * sy);
        const x1 = Math.min(img.width, (ar.x1 - r.left) * sx), y1 = Math.min(img.height, (ar.y1 - r.top) * sy);
        if (x1 - x0 < 8 || y1 - y0 < 8) { resolve(null); return; }
        const out = document.createElement('canvas');
        out.width = Math.round(x1 - x0); out.height = Math.round(y1 - y0);
        out.getContext('2d').drawImage(img, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
        resolve(out);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
// 高品質擷取：抽屜打開時貓人會被縮到左側小區域（實機視窗 560×820 → 只有約 90×180 px），
// 直接裁切放大到 1080×1350 卡片會糊。所以擷取前暫時：隱藏抽屜（share-capturing）、取消抽屜取景（移除 panel-open → 貓人置中）、
// 提高 pixelRatio 到 ~2×，抓完同一任務內立刻還原（抽屜不重播進場動畫）。
async function grabShareAvatar() {
  const bodyEl = document.body;
  const hadPanel = bodyEl.classList.contains('panel-open');
  const baseRatio = Math.min(2, devicePixelRatio);
  const shadowWasVisible = !!aaa.shadowGroup?.visible;
  let ratioSet = false;
  const restore = () => {
    bodyEl.classList.remove('share-capturing');
    if (hadPanel) bodyEl.classList.add('panel-open');
    if (ratioSet) { renderer.setPixelRatio(baseRatio); ratioSet = false; }
    if (aaa.shadowGroup) aaa.shadowGroup.visible = shadowWasVisible;
    resize();
    if (hadPanel) {
      bodyEl.classList.add('share-noanim');
      requestAnimationFrame(() => requestAnimationFrame(() => bodyEl.classList.remove('share-noanim')));
    }
  };
  try {
    bodyEl.classList.add('share-capturing', 'share-noanim');
    if (hadPanel) bodyEl.classList.remove('panel-open');
    if (aaa.shadowGroup) aaa.shadowGroup.visible = false; // 桌面模式的腳底冷色接觸陰影在暖色卡片上會像髒污；卡片自己畫暖色地面陰影
    const cw = canvas.clientWidth || 560, chh = canvas.clientHeight || 820;
    const pr = Math.min(2.25, Math.max(1, 1900 / Math.max(cw, chh)));
    if (pr > baseRatio * 1.01) { renderer.setPixelRatio(pr); ratioSet = true; }
    resize();
    await new Promise((r) => requestAnimationFrame(() => r()));
    await new Promise((r) => requestAnimationFrame(() => r())); // 等 resize／鏡頭重排生效並完成一次 render
    const raw = await stageSnapshot();
    let box = null;
    if (raw) {
      const r = canvas.getBoundingClientRect(), ar = avatarScreenRect(); // 在還原抽屜前量測貓人螢幕範圍
      if (ar) box = { ar, r };
    }
    restore();
    if (!raw || !box) return null;
    return await cropSnapshotToAvatar(raw, box.ar, box.r);
  } catch (e) {
    restore();
    throw e;
  }
}
let sharing = false;
async function saveShareCard() {
  if (sharing) return;
  sharing = true;
  const btn = $('shareCardBtn'); if (btn) btn.disabled = true;
  setShareCardStatus('正在擷取貓人畫面並合成分享卡…');
  try {
    let avatar = null;
    try {
      avatar = await grabShareAvatar();
    } catch (e) { console.warn('[share] 畫面擷取失敗，改用色票備援：', e?.message || e); }
    const { c, name, pal } = shareCatInfo();
    const pMeta = PATTERN_META[pal.patternType] || PATTERN_META.solid;
    const eye = pal.eyeLabel && !String(c?.coat || '').includes('瞳') ? pal.eyeLabel : '';
    const metaLine = [GENDER_ZH[c?.gender || pal.gender], pMeta?.label, eye].filter(Boolean).join('・');
    const made = composeShareCard({ catName: name, metaLine, palette: pal, avatar });
    const fname = 'CatMaster-' + (name.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 24) || 'share') + '-分享卡.png';
    const api = window.catmaster?.saveShareCard;
    if (api) {
      const r = await api({ dataUrl: made.dataUrl, suggestedName: fname });
      if (r?.ok) { setShareCardStatus('✔ 已儲存分享卡（' + made.width + '×' + made.height + ' PNG，' + (made.usedAvatar ? '即時貓人畫面' : '色票備援圖') + '）：' + r.path, 'ok'); return; }
      if (r?.canceled) { setShareCardStatus(''); return; }
      if (r?.error) console.warn('[share] 桌面存檔失敗，改用瀏覽器下載：', r.error);
    }
    const a = document.createElement('a');
    a.href = made.dataUrl; a.download = fname; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setShareCardStatus('✔ 已下載分享卡（' + made.width + '×' + made.height + ' PNG，' + (made.usedAvatar ? '即時貓人畫面' : '色票備援圖') + '）：' + fname, 'ok');
  } catch (e) {
    setShareCardStatus('⚠ 分享卡產生失敗：' + (e?.message || e), 'err');
  } finally {
    sharing = false; if (btn) btn.disabled = false;
  }
}
if ($('shareCardBtn')) $('shareCardBtn').onclick = () => saveShareCard();
syncV2Nudges();

window.__catmasterUi = {
  openDrawer, closeDrawer, setTab, toggleChat: (v) => setChatOpen(v), isChatOpen: () => state.chatOpen, switchGender, quickPick, quickChooseGender,
  quick: () => ({ step: QUICK.step, gender: QUICK.gender, images: QUICK.images.length }),
  isPanelOpen: () => document.body.classList.contains('panel-open'), currentTab: () => curTab, knock: () => window.__catmasterKnock,
  setCatScale: (pct) => { setCatScalePct(pct); return state.catScale; }, getCatScale: () => state.catScale,
  heightScale: () => heightScale(), holderScale: () => holder.scale.x,
  beginKnock: () => { knock.reset(); window.__catmasterKnock.opened = 0; }, replayHint: () => replayMenuHint(),
  knockLearned: () => knockLearned, setKnockLearned: (v) => setKnockLearned(v),
  shareCard: () => saveShareCard(), grabShareAvatar: () => grabShareAvatar(), v2Seed: () => V2Seed, v2Sync: syncV2Nudges, openExternalLink,
  noteV2: { tweak: noteV2Tweak, motion: noteV2Motion, chat: noteV2Chat },
};
$('tabs').onclick = (e) => { const t = e.target.closest('button')?.dataset?.t; if (t) setTab(t); };
$('tabs').onkeydown = (e) => {
  // 左右方向鍵切換分頁（WAI-ARIA tabs 慣例）
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  setTab(curTab === 'home' ? 'adv' : curTab === 'adv' ? 'v2' : 'home');
  $('tabs').querySelector('button.on')?.focus();
};
$('drawerClose').onclick = () => closeDrawer();
$('menuHint').onclick = () => openDrawer('home');
$('homeAdv').onclick = () => openDrawer('adv');
$('homeChat').onclick = () => { closeDrawer({ focusHint: false }); setChatOpen(true); };
$('qPick').onclick = () => quickPick();
$('qFemale').onclick = () => quickChooseGender('female');
$('qMale').onclick = () => quickChooseGender('male');
$('qRepick').onclick = () => quickPick();
$('qAgain').onclick = () => { $('qError').hidden = true; V2Seed.forgeHint = true; saveV2Seed(); syncV2Nudges(); setQuickStep('idle'); }; // CR-0044：「再變身一隻」＝想要更多 → 下次完成時出現 V2 Forge 提示
if ($('replayHint')) $('replayHint').onclick = () => replayMenuHint();

function replayMenuHint({ ms = 6500, leavePanel = false } = {}) {
  if (!leavePanel) closeDrawer({ focusHint: false });
  setKnockLearned(false); // 重看引導時恢復新手狀態（名牌與對話列仍只在需要時才出現；提示膠囊會重新顯示）
  const pill = $('menuHint'); if (!pill) return;
  pill.classList.add('pulse');
  const b = $('bubble');
  clearTimeout(bubbleTimer); b.className = 'idle';
  b.textContent = '👆 想打開選單嗎？輕敲我的頭頂 3 下，或點畫面下方的提示就可以囉～';
  b.hidden = false;
  bubbleTimer = setTimeout(() => { b.hidden = true; b.className = ''; pill.classList.remove('pulse'); }, ms);
}
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.body.classList.contains('panel-open')) { e.preventDefault(); closeDrawer(); return; }
  // CR-0043：Esc 也能收合對話列（先關抽屜、再關對話）
  if (state.chatOpen) { e.preventDefault(); setChatOpen(false); }
});

function setQuickStep(step) {
  QUICK.step = step;
  const el = $('quickCard'); if (el) el.dataset.step = step;
}
async function quickPick() {
  if (GEN.running) return;
  $('qError').hidden = true;
  const api = window.catmaster?.pipeline;
  if (!api) { const f = $('qFile'); if (f) { f.value = ''; f.click(); } return; }
  try {
    const r = api.pickImages ? await api.pickImages({ mode: 'photo', max: 1 }) : await api.pickImage({ mode: 'photo' });
    const info = r?.ok ? (r.images?.[0] || r) : null;
    if (!info?.ok) return; // 使用者取消
    QUICK.images = [info]; QUICK.gender = null;
    $('qThumb').src = info.preview || '';
    $('qError').hidden = true;
    setQuickStep('gender');
    $('qFemale')?.focus?.({ preventScroll: true });
  } catch (err) {
    $('qError').textContent = '⚠ 無法讀取照片：' + (err?.message || err); $('qError').hidden = false;
  }
}
if ($('qFile')) $('qFile').onchange = (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  const url = URL.createObjectURL(f);
  QUICK.images = [{ ok: true, name: f.name || 'cat.jpg', preview: url, path: null }];
  QUICK.gender = null;
  $('qThumb').src = url; $('qError').hidden = true;
  setQuickStep('gender');
  $('qFemale')?.focus?.({ preventScroll: true });
};
async function quickChooseGender(gender) {
  if (GEN.running || !QUICK.images.length) return;
  const g = normGender(gender, null); if (!g) return;
  QUICK.gender = g;
  $('qError').hidden = true;
  setQuickStep('running');
  $('qRunBar').style.width = '6%'; $('qRunPct').textContent = '6%'; $('qRunText').textContent = '正在讀懂貓咪的毛色、花紋與眼神…';
  const pal = await spawnCatFromPhoto(QUICK.images[0], { gender: g, auto: true });
  if (pal) {
    $('qDoneName').textContent = '「' + (pal.nickname || '貓人') + '」已上桌！';
    $('qDoneMeta').textContent = [GENDER_ZH[g], pal.patternLabel, pal.eyeLabel].filter(Boolean).join('・');
    setQuickStep('done');
    V2Seed.doneCount++; // CR-0044：第 2 隻完成（＝按過「再變身一隻」）才出現一次 V2 Forge 提示
    if (V2Seed.doneCount >= 2) V2Seed.forgeHint = true;
    saveV2Seed(); syncV2Nudges();
  } else if (!GEN.running) {
    $('qError').textContent = '⚠ ' + (GEN.lastError || '這次變身沒有成功，請再試一次或換一張清楚看得到貓咪的照片。');
    $('qError').hidden = false;
    setQuickStep('gender');
  }
}

function setChatOpen(v, { focus = true } = {}) {
  v = !!v;
  // CR-0043：只有使用者主動開啟（主選單「跟貓咪說話」／Tray／語音熱鍵）才打開對話列；收合即恢復乾淨預設畫面
  state.chatOpen = v; save();
  document.body.classList.toggle('chat-open', state.chatOpen);
  $('chatbar').hidden = !state.chatOpen;
  if (!state.chatOpen) { $('chatHist').hidden = true; setChatStatus(''); }
  syncV2Nudges(); // CR-0044：已觸發過對話意圖提示時，打開對話才顯示、收合就藏
  if (state.chatOpen && focus) setTimeout(() => $('chatInput').focus(), 50);
}

let ignoring = false;
function setIgnore(v) { if (ignoring === v) return; ignoring = v; window.catmaster?.setIgnoreMouse?.(v); }
$('clickThrough').checked = state.clickThrough !== false;
function setClickThrough(v, from) {
  state.clickThrough = !!v;
  $('clickThrough').checked = state.clickThrough;
  save();
  if (!state.clickThrough) setIgnore(false);
  if (from !== 'tray') {
    window.catmaster?.prefs?.set({ clickThrough: state.clickThrough });
    window.catmaster?.reportUiState?.({ clickThrough: state.clickThrough });
  }
}
$('clickThrough').onchange = (e) => setClickThrough(e.target.checked, 'ui');

const avBox = new THREE.Box3(), avV = new THREE.Vector3();
let avRect = null, avRectT = 0;
function avatarScreenRect() {
  const now = performance.now();
  if (avRect && now - avRectT < 180) return avRect;
  if (!avatar?.vrm) return null;
  avBox.setFromObject(holder);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const r = canvas.getBoundingClientRect();
  for (let i = 0; i < 8; i++) {
    avV.set(i & 1 ? avBox.max.x : avBox.min.x, i & 2 ? avBox.max.y : avBox.min.y, i & 4 ? avBox.max.z : avBox.min.z).project(camera);
    const sx = (avV.x * 0.5 + 0.5) * r.width + r.left, sy = (-avV.y * 0.5 + 0.5) * r.height + r.top;
    if (sx < x0) x0 = sx; if (sy < y0) y0 = sy; if (sx > x1) x1 = sx; if (sy > y1) y1 = sy;
  }
  avRectT = now;
  avRect = { x0: x0 - 18, y0: y0 - 18, x1: x1 + 18, y1: y1 + 18 };
  return avRect;
}
if (isDesktop && window.catmaster?.setIgnoreMouse) {
  addEventListener('pointermove', (e) => {
    if (catDrag) { setIgnore(false); return; } // CR-0039：拖曳貓人途中不可切回點擊穿透，否則會掉事件
    if (!state.clickThrough) { setIgnore(false); return; }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el !== canvas && el !== document.body && el !== $('stage')) { setIgnore(false); return; }
    const box = avatarScreenRect();
    const onCat = box && e.clientX >= box.x0 && e.clientX <= box.x1 && e.clientY >= box.y0 && e.clientY <= box.y1;
    setIgnore(!onCat);
  });
}

// ---------- AI 設定頁 ----------
function fillAiForm(cfg) {
  aiCfg = cfg;
  $('aiPreset').value = cfg.preset || 'mlx';
  $('aiBase').value = cfg.baseUrl || '';
  $('aiModel').value = cfg.model || '';
  $('aiName').value = cfg.charName || '';
  $('aiPersona').value = cfg.persona || '';
  $('aiSoul').value = cfg.soul || SOUL_DEFAULT;
  $('aiSoulPreset').value = soulPresetOf(cfg.soul || SOUL_DEFAULT);
  $('aiKey').value = '';
  $('aiKey').placeholder = cfg.hasKey ? '（已儲存金鑰，留空表示不修改）' : '本機 LLM 不需要金鑰';
  $('aiClearKey').hidden = !cfg.hasKey;
  $('aiHint').textContent = PRESETS[cfg.preset]?.hint || '';
}
$('aiPreset').onchange = () => {
  const p = PRESETS[$('aiPreset').value];
  if (p) { $('aiBase').value = p.baseUrl; $('aiModel').value = p.model; $('aiHint').textContent = p.hint; }
};
// CR-0047：貓的靈魂預設選單（主子模式為預設；選「自訂」可直接改下面的文字）
(function initSoulPresets() {
  const sel = $('aiSoulPreset'); if (!sel) return;
  sel.innerHTML = SOUL_PRESETS.map((p) => '<option value="' + p.id + '">' + esc(p.label) + '</option>').join('');
  sel.onchange = () => {
    const p = SOUL_PRESETS.find((x) => x.id === sel.value);
    if (p && p.id !== 'custom') $('aiSoul').value = p.text;
    if (p && p.id === 'custom') { $('aiSoul').focus(); $('aiSoul').select?.(); }
  };
  $('aiSoul').addEventListener('input', () => { $('aiSoulPreset').value = soulPresetOf($('aiSoul').value); });
})();
$('aiSave').onclick = async () => {
  if (!window.catmaster?.llm) return;
  const patch = {
    preset: $('aiPreset').value, baseUrl: $('aiBase').value.trim(), model: $('aiModel').value.trim(),
    charName: $('aiName').value.trim(), persona: $('aiPersona').value.trim(), soul: ($('aiSoul').value.trim() || SOUL_DEFAULT),
  };
  if ($('aiKey').value.trim()) patch.apiKey = $('aiKey').value.trim();
  const r = await window.catmaster.llm.setConfig(patch);
  if (r?.ok) { fillAiForm(r.config); $('aiStatus').textContent = '✔ 已儲存設定'; }
};
$('aiClearKey').onclick = async () => {
  const r = await window.catmaster?.llm?.setConfig({ clearKey: true });
  if (r?.ok) { fillAiForm(r.config); $('aiStatus').textContent = '已清除金鑰'; }
};
$('aiTest').onclick = async () => {
  if (!window.catmaster?.llm) return;
  $('aiStatus').textContent = '測試連線中…';
  const r = await window.catmaster.llm.test();
  $('aiStatus').textContent = r.ok ? '✔ 連線成功（' + r.ms + ' ms）' : '✖ ' + r.error;
};
$('aiReset').onclick = () => { chat.reset(); persistChat(); renderHistory(); $('aiStatus').textContent = '已清空這隻貓的對話記憶'; };

// ---------- 程式更新（CR-0048，v1.21.5） ----------
// 主行程（electron/updater.cjs）負責檢查／下載／安裝；這裡只顯示狀態與三個操作：開關、立即檢查、立即重啟更新。
const UPD = { state: null, ready: false };
function updateStatusText(s) {
  if (!s) return '啟動時會自動檢查更新。';
  const ver = (v) => 'v' + String(v || '').replace(/^v/, '');
  const time = s.checkedAt ? new Date(s.checkedAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  switch (s.status) {
    case 'checking': return '正在檢查更新…';
    case 'downloading': return '發現新版本 ' + ver(s.availableVersion) + '，下載中 ' + (s.percent || 0) + '%…（可以繼續使用，不影響貓人）';
    case 'downloaded': return '新版本 ' + ver(s.downloadedVersion) + ' 已下載完成。' + (s.enabled ? '下次啟動 CatMaster 時會自動更新，也可以按「立即重新啟動並更新」。' : '自動更新目前是關閉的，可按「立即重新啟動並更新」手動安裝。');
    case 'up-to-date': return '已是最新版本（' + ver(s.currentVersion) + '）。' + (time ? '上次檢查：' + time : '');
    case 'error': return '這次沒能檢查更新：' + (s.error || '請稍後再試') + '。不影響目前使用，稍後會再自動嘗試。';
    case 'unsupported':
      if (s.reason === 'portable') return '這是 Windows 免安裝版（Portable），不會自動更新；請到 GitHub Releases 下載新版的免安裝檔。';
      if (s.reason === 'dev') return '開發模式不檢查更新。';
      if (s.reason === 'component') return '更新元件無法載入，這次不會自動更新。';
      return '這個平台不支援自動更新。';
    case 'disabled': return '自動更新已關閉。' + (time ? '上次檢查：' + time + '。' : '') + '仍可按「立即檢查更新」手動檢查。';
    default: return '啟動時會自動檢查更新。';
  }
}
function renderUpdate(s) {
  if (!s) return;
  UPD.state = s;
  const box = $('autoUpdate'), checkBtn = $('updateCheck'), instBtn = $('updateInstall'), st = $('updateStatus'), cur = $('updateCurrentVer');
  if (cur && s.currentVersion) cur.textContent = 'v' + String(s.currentVersion).replace(/^v/, '');
  if (box) box.checked = !!s.enabled;
  if (st) st.textContent = updateStatusText(s);
  const busy = s.status === 'checking' || s.status === 'downloading';
  if (checkBtn) { checkBtn.disabled = busy || !s.supported; checkBtn.textContent = s.status === 'checking' ? '檢查中…' : (s.status === 'downloading' ? '下載中…' : '立即檢查更新'); }
  if (instBtn) instBtn.hidden = s.status !== 'downloaded';
}
async function initUpdater() {
  const api = window.catmaster?.updater;
  if (!api) return;
  api.onStatus?.((s) => { renderUpdate(s); });
  const r = await api.get().catch(() => null);
  if (r?.ok && r.state) renderUpdate(r.state);
}
if ($('autoUpdate')) $('autoUpdate').onchange = async () => {
  const api = window.catmaster?.updater; if (!api) return;
  const want = $('autoUpdate').checked;
  $('autoUpdate').disabled = true;
  const r = await api.setEnabled(want).catch(() => null);
  $('autoUpdate').disabled = false;
  if (r?.ok && r.state) renderUpdate(r.state);
  else { $('autoUpdate').checked = !want; $('updateStatus').textContent = '設定儲存失敗，請再試一次。'; }
};
if ($('updateCheck')) $('updateCheck').onclick = async () => {
  const api = window.catmaster?.updater; if (!api) return;
  const r = await api.check().catch(() => null);
  if (r?.ok && r.state) renderUpdate(r.state);
};
if ($('updateInstall')) $('updateInstall').onclick = async () => {
  const api = window.catmaster?.updater; if (!api) return;
  $('updateInstall').disabled = true;
  const r = await api.install().catch(() => null);
  if (!r?.ok) { $('updateInstall').disabled = false; $('updateStatus').textContent = r?.error || '無法啟動更新，請稍後再試。'; }
};

// ---------- 多貓收藏櫃（一鍵熱切換） ----------
// CR-0036：libApi 已移到模組最上方（收藏櫃清單與 VRM 預載共用）
const GENDER_ZH = { female: '♀ 女生', male: '♂ 男生', neutral: '◈ 中性' };

const ICON = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M13.5 6.5l3 3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7"/><path d="M10.2 10.5v5M13.8 10.5v5"/></svg>',
  radio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>',
};

function catPaletteOf(c) {
  return c.palette || CAT_PRESETS[c.paletteKey || inferPaletteKey(c)] || CAT_PRESETS.orange;
}
function renderHome() {
  const el = $('homeCurrent'); if (!el) return;
  const c = curCat || LIB.cats.find((x) => x.id === LIB.currentId);
  if (!c) {
    el.innerHTML = '<div class="home-thumb swatch" style="--sw:linear-gradient(135deg,#3b3547 50%,#2a2535 50%)"></div><div class="home-info"><div class="home-name">還沒有貓咪上桌</div><div class="home-meta"><span>上傳一張照片，30 秒內變身</span></div></div>';
    return;
  }
  const pal = catPaletteOf(c);
  const pMeta = PATTERN_META[pal.patternType] || PATTERN_META.solid;
  const thumb = c.thumb
    ? '<img class="home-thumb" src="' + c.thumb + '" alt="">'
    : '<div class="home-thumb swatch" style="--sw:linear-gradient(135deg,' + esc(pal.primaryColor || pal.hair || '#f7a54a') + ' 50%,' + esc(pal.outfit?.main || pal.tops || '#3c537a') + ' 50%)"></div>';
  const eye = pal.eyeLabel && !String(c.coat || '').includes('瞳') ? pal.eyeLabel : '';
  const meta = [GENDER_ZH[c.gender || pal.gender], pMeta.label, eye].filter(Boolean).map((x) => '<span>' + esc(x) + '</span>').join('');
  el.innerHTML = thumb + '<div class="home-info"><div class="home-name"><span>' + esc(c.nickname || '貓咪') + '</span><span class="home-live">上桌中</span></div><div class="home-meta">' + meta + '</div></div>';
}

function renderLib() {
  const el = $('libList'); if (!el) return;
  if ($('libCount')) $('libCount').textContent = LIB.cats.length ? LIB.cats.length + ' 隻' : '';
  renderHome();
  if (!LIB.cats.length) {
    el.innerHTML = '<div class="empty">收藏櫃還是空的。上方上傳一張貓咪照片，就會出現在這裡。</div>';
    return;
  }
  el.innerHTML = LIB.cats.map((c) => {
    const on = c.id === (curCat?.id || LIB.currentId);
    const ed = LIB.editing === c.id;
    const pal = catPaletteOf(c);
    const pMeta = PATTERN_META[pal.patternType] || PATTERN_META.solid;
    const dots = [pal.primaryColor || pal.hair, pal.secondaryColor || pal.hairShade, pal.eyeColor || pal.iris]
      .filter(Boolean).map((hex) => '<i style="background:' + esc(hex) + '"></i>').join('');
    const swatch = '<div class="cc-thumb cc-thumb-ph" style="background:linear-gradient(135deg,' + esc(pal.primaryColor || pal.hair || '#f7a54a') + ' 50%,' + esc(pal.outfit?.main || pal.tops || '#3c537a') + ' 50%)"></div>';
    const meta = [GENDER_ZH[c.gender || pal.gender], pMeta.label].filter(Boolean).join('・');
    const side = ed ? '' :
      '<div class="cc-side">' +
        (on
          ? '<span class="cc-state" title="上桌中" aria-label="上桌中">' + ICON.radio + '</span>'
          : '') +
        '<button type="button" class="cc-ico" data-act="edit" title="編輯名字與個性" aria-label="編輯 ' + esc(c.nickname || '貓咪') + '">' + ICON.edit + '</button>' +
        '<button type="button" class="cc-ico cc-remove" data-act="remove" title="從收藏櫃移除" aria-label="移除 ' + esc(c.nickname || '貓咪') + '">' + ICON.trash + '</button>' +
      '</div>';
    const edit = ed
      ? '<div class="cc-edit"><input class="cc-in-name" value="' + esc(c.nickname || '') + '" maxlength="20" placeholder="名字（最多 20 字）" aria-label="貓咪名字" /><textarea class="cc-in-persona" rows="2" maxlength="200" placeholder="個性描述（選填，AI 對話時會參考）" aria-label="貓咪個性">' + esc(c.persona || '') + '</textarea><textarea class="cc-in-soul" rows="3" maxlength="400" placeholder="貓的靈魂（語氣）：留空＝沿用 AI 設定裡的預設「主子模式」" aria-label="貓的靈魂">' + esc(c.soul || '') + '</textarea><div class="cc-edit-btns"><button type="button" data-act="cancel">取消</button><button type="button" data-act="save" class="primary">儲存</button></div></div>'
      : '';
    return '<div class="cat-card' + (on ? ' on' : '') + (ed ? ' editing' : '') + (c.exists === false ? ' missing' : '') + '" data-id="' + esc(c.id) + '">' +
      '<div class="cc-thumbs">' + (c.thumb ? '<img class="cc-thumb" src="' + c.thumb + '" alt="">' : swatch) + (c.photoThumb ? '<img class="cc-photo" src="' + c.photoThumb + '" alt="原始貓照">' : '') + '</div>' +
      '<div class="cc-body"><div class="cc-title"><b>' + esc(c.nickname || '未命名貓咪') + '</b>' + (on ? '<span class="cc-on">上桌中</span>' : '') + '</div>' +
      '<div class="cc-meta"><span class="cc-dots">' + dots + '</span><span>' + esc(meta || '貓人') + '</span></div></div>' +
      side + edit + '</div>';
  }).join('');
  // 讓剛上桌／新加入的貓咪卡片自動出現在收藏櫃可視範圍內
  requestAnimationFrame(() => { const on = el.querySelector('.cat-card.on'); if (on && el.scrollHeight > el.clientHeight) { el.scrollTop = Math.max(0, on.offsetTop - el.offsetTop - el.clientHeight + on.offsetHeight + 6); } });
}

async function libRefresh(preloaded = null) {
  if (!libApi) {
    // 瀏覽器預覽模式也內建三隻貓熱切換
    if (!LIB.cats.length) {
      LIB.cats = Object.values(CAT_PRESETS).map((p) => ({
        id: 'web_' + p.key, nickname: p.nickname, coat: p.coat, persona: p.persona,
        renderMode: 'modular', paletteKey: p.key, exists: true,
      }));
    }
    $('libStatus').textContent = '收藏櫃共有 ' + LIB.cats.length + ' 隻貓（預覽模式，點卡片即時熱切換）。';
    renderLib();
    return LIB.cats;
  }
  const pre = preloaded ? await preloaded : null;
  const r = pre?.ok ? pre : await libApi.list();
  if (r?.ok) {
    LIB.cats = r.cats || [];
    LIB.currentId = r.currentId;
    $('libStatus').textContent = LIB.cats.length ? '點一下即可切換上桌；✎ 改名字與個性。' : '';
    renderLib();
  }
  return LIB.cats;
}

async function selectCat(id, { greet = true } = {}) {
  if (LIB.switching) return { ok: false, error: '切換中' };
  LIB.switching = true;
  const t0 = performance.now();
  try {
    let cat = null, bytes = null, history = [];
    if (libApi) {
      const r = await libApi.select(id);
      if (!r?.ok) { $('libStatus').textContent = '✖ ' + (r?.error || '切換失敗'); return r; }
      cat = r.cat; bytes = r.bytes; history = r.history || [];
    } else {
      cat = LIB.cats.find((c) => c.id === id);
      if (!cat) return { ok: false, error: '找不到貓咪' };
    }

    if (cat.renderMode === 'external' && bytes) {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
      await loadExternalVrm(url, (cat.nickname || '外部 VRM') + '（外部 VRM）');
    } else {
      const pal = cat.palette || CAT_PRESETS[cat.paletteKey || inferPaletteKey(cat)] || CAT_PRESETS.orange;
      await loadModularAvatar(pal, (cat.nickname || pal.nickname) + '・' + (cat.coat || pal.coat || 'VRoid CC0 分件素體'));
    }

    curCat = cat;
    LIB.currentId = cat.id;
    renderDnaSummaryCard(curPalette);
    chat.history = history.slice();
    await loadMemory(cat.id);
    renderHistory();
    renderLib();

    const ms = Math.round(performance.now() - t0);
    const rec = { id: cat.id, nickname: cat.nickname, renderMode: cat.renderMode, paletteKey: cat.paletteKey, ms };
    LIB.lastSwitch = rec;
    LIB.switches.push(rec);
    $('libStatus').textContent = '✔ 已切換至「' + (cat.nickname || '貓咪') + '」';
    if (greet) {
      setEmotion('happy', { motion: true });
      speak('本喵是' + (cat.nickname || '你的貓') + '。從今天起這台電腦歸我管，奴才，好好伺候著。');
    }
    return { ok: true, ...rec };
  } finally {
    LIB.switching = false;
  }
}

$('libList').onchange = async (e) => {
  const sel = e.target.closest('select.cc-dna-body, select.cc-dna-age');
  if (!sel) return;
  const id = sel.dataset.id;
  const cat = LIB.cats.find((c) => c.id === id);
  if (!cat) return;
  const isBody = sel.classList.contains('cc-dna-body');
  const patch = isBody ? { bodyBuild: sel.value } : { ageStage: sel.value };
  const basePal = cat.palette || CAT_PRESETS[cat.paletteKey || inferPaletteKey(cat)] || CAT_PRESETS.orange;
  const nextPal = applyDnaOverrides(basePal, patch);
  cat.palette = nextPal;
  if (curCat?.id === id) {
    applyLiveDnaTweaks(patch, { persist: true });
  } else if (libApi) {
    await libApi.update(id, { palette: nextPal }).catch(() => {});
    renderLib();
  } else {
    renderLib();
  }
};
$('libList').onclick = async (e) => {
  if (e.target.closest('select')) return;
  const card = e.target.closest('.cat-card'); if (!card) return;
  const id = card.dataset.id;
  const act = e.target.closest('button')?.dataset?.act;
  if (act === 'edit') { LIB.editing = id; renderLib(); return; }
  if (act === 'cancel') { LIB.editing = null; renderLib(); return; }
  if (act === 'save') {
    const nickname = card.querySelector('.cc-in-name')?.value.trim() || '';
    const persona = card.querySelector('.cc-in-persona')?.value || '';
    const soul = card.querySelector('.cc-in-soul')?.value || '';
    if (!nickname) { $('libStatus').textContent = '名字不能空白，請輸入 1–20 個字。'; card.querySelector('.cc-in-name')?.focus(); return; }
    if (libApi) {
      const r = await libApi.update(id, { nickname, persona, soul });
      if (r?.ok) { LIB.editing = null; if (curCat?.id === id) curCat = r.cat; await libRefresh(); $('libStatus').textContent = '✔ 已更新「' + r.cat.nickname + '」'; }
      else $('libStatus').textContent = '✖ 儲存失敗：' + (r?.error || '請再試一次');
    } else {
      const c = LIB.cats.find((x) => x.id === id);
      if (c) { c.nickname = nickname; c.persona = persona; c.soul = soul; }
      LIB.editing = null; renderLib(); $('libStatus').textContent = '✔ 已更新「' + nickname + '」';
    }
    return;
  }
  if (act === 'remove') {
    const c = LIB.cats.find((x) => x.id === id);
    if (!SELFTEST && !confirm('把「' + (c?.nickname || '這隻貓') + '」從收藏櫃移除？（只移出清單，不刪磁碟檔案）')) return;
    if (libApi) {
      const r = await libApi.remove(id);
      if (r?.ok) { if (curCat?.id === id) curCat = null; await libRefresh(); $('libStatus').textContent = '已從清單移除（磁碟檔案保留）'; }
      else $('libStatus').textContent = '✖ 移除失敗：' + (r?.error || '請再試一次');
    } else {
      LIB.cats = LIB.cats.filter((x) => x.id !== id);
      if (curCat?.id === id) curCat = null;
      renderLib(); $('libStatus').textContent = '已從清單移除';
    }
    return;
  }
  if (LIB.editing) return; // 編輯中點卡片其他位置不切換
  if (act === 'select' || !act) { if (id !== curCat?.id) await selectCat(id); }
};
$('libScan').onclick = async () => {
  if (!libApi) return;
  const r = await libApi.scanBuiltins();
  await libRefresh();
  if (r?.ok) $('libStatus').textContent = '掃描完成：共 ' + r.found.length + ' 隻內建貓咪，新加入 ' + r.added.length + ' 隻';
};
$('libImport').onclick = () => { openDrawer('adv', { group: 'advTools' }); $('vrmFile').click(); };
// CR-0031：換裝（服裝按鈕／__cm.setWardrobe）後把目前造型寫回收藏櫃並重繪卡片，
// 修正先前只換 3D 造型、卡片仍顯示舊服裝且重開 App 還原舊造型的問題。
async function persistCurrentWardrobe() {
  if (!curCat || !libApi || !curCat.id || !curPalette) return;
  curCat.gender = curGender;
  curCat.palette = curPalette;
  const hit = LIB.cats.find((c) => c.id === curCat.id);
  if (hit) { hit.gender = curGender; hit.palette = curPalette; }
  await libApi.update(curCat.id, { gender: curGender, palette: curPalette }).catch(() => {});
  await libRefresh();
}
document.querySelectorAll('[data-outfit-btn]').forEach((b) => {
  b.onclick = async () => {
    const st = b.dataset.outfitBtn;
    if (!st || !avatar?.isModular) return;
    const pal = { ...curPalette, outfitStyle: st };
    await loadModularAvatar(pal, null, st);
    await persistCurrentWardrobe();
  };
});
window.__catmasterLib = { get cats() { return LIB.cats; }, get current() { return curCat; }, get switches() { return LIB.switches; }, get lastSwitch() { return LIB.lastSwitch; }, refresh: libRefresh, select: selectCat };

// ---------- 內建本機免費 AI 引擎（MLX） ----------
const engApi = window.catmaster?.localLlm;
const ENG = { status: null, log: [] };
const ENG_TEXT = { stopped: '未啟動', starting: '啟動中', ready: '就緒', error: '錯誤', stopping: '停止中' };
function renderEngine(s) {
  if (!s) return;
  ENG.status = s;
  const st = s.state || 'stopped';
  const txt = '本機免費 AI：' + (ENG_TEXT[st] || st) + (s.model ? '（' + s.model.split('/').pop() + '）' : '');
  if ($('engLamp')) $('engLamp').className = 'lamp ' + st;
  if ($('engText')) $('engText').textContent = txt;
  if ($('engMeta')) $('engMeta').textContent = s.error || (st === 'ready' ? '已就緒（127.0.0.1:' + (s.port || 8080) + '）' : '零月費本機離線 AI 引擎');
  const btnTxt = st === 'ready' || st === 'starting' ? '停止引擎' : '啟動本機免費 AI';
  if ($('engBtn')) $('engBtn').textContent = btnTxt;
}
async function engineStart() { if (!engApi) return; const s = await engApi.start(); renderEngine(s); }
async function engineStop() { if (!engApi) return; const s = await engApi.stop(); renderEngine(s); }
if ($('engBtn')) $('engBtn').onclick = () => (ENG.status?.state === 'ready' || ENG.status?.state === 'starting' ? engineStop() : engineStart());
async function initEngine() {
  if (!engApi) return;
  engApi.onStatus?.((s) => renderEngine(s));
  const s = await engApi.status().catch(() => null);
  if (s) renderEngine(s);
}
window.__catmasterEngine = { get status() { return ENG.status; }, start: engineStart, stop: engineStop };

// ---------- 語音偏好與閒置互動 ----------
const VOICE = { voices: [] };
// CR-0031：保留輸入控制器定義的 state/log/toggle 等成員，只追加語音清單與偏好
try { Object.defineProperties(window.__catmasterVoice, { voices: { get() { return VOICE.voices; }, enumerable: true }, prefs: { get() { return voicePrefs; }, enumerable: true } }); } catch { window.__catmasterVoice = { get voices() { return VOICE.voices; }, get prefs() { return voicePrefs; } }; }
function renderVoiceRate() { $('voiceRateVal').textContent = voicePrefs.rate + ' 字/分' + (voicePrefs.rate === 190 ? '（預設）' : ''); }
async function savePrefs(patch) {
  try {
    const r = await window.catmaster?.prefs?.set(patch);
    if (r?.ok) { voicePrefs = r.prefs.voice; IDLE.enabled = r.prefs.idle.enabled; }
  } catch {}
}
async function initVoice() {
  const pr = window.catmaster?.prefs ? await window.catmaster.prefs.get().catch(() => null) : null;
  if (pr?.ok) {
    voicePrefs = pr.prefs.voice;
    IDLE.enabled = pr.prefs.idle.enabled !== false;
    if (typeof pr.prefs.clickThrough === 'boolean' && pr.prefs.clickThrough !== state.clickThrough) setClickThrough(pr.prefs.clickThrough, 'tray');
  }
  $('voiceRate').value = voicePrefs.rate; renderVoiceRate();
  $('voiceMute').checked = !!voicePrefs.muted;
  $('tts').checked = !voicePrefs.muted;
  $('idleOn').checked = IDLE.enabled;
  if (window.catmaster?.listVoices) {
    const r = await window.catmaster.listVoices().catch(() => null);
    VOICE.voices = r?.voices || [];
    VOICE.rec = r || {};
    // CR-0038（v1.15.0）：BlueMagpie-TTS 為預設語音（台灣口音、中英夾雜）；Kokoro 與系統語音列為備援
    const bmVoices = VOICE.voices.filter((v) => v.engine === 'bluemagpie');
    const aiVoices = VOICE.voices.filter((v) => v.engine === 'kokoro');
    const sysVoices = VOICE.voices.filter((v) => v.engine === 'system');
    const autoLabel = r?.blueMagpieReady
      ? '✨ 自動（BlueMagpie-TTS：依貓咪性別自動切換女聲／男聲）'
      : (r?.kokoroReady ? '✨ 自動（Kokoro AI 語音：依貓咪性別自動選女／男聲）' : '自動（中文 Meijia／英文 Samantha）');
    let html = '<option value="auto">' + autoLabel + '</option>';
    if (bmVoices.length) {
      html += '<optgroup label="🐦 BlueMagpie-TTS・台灣口音 AI 語音（預設・Apache-2.0）">' +
        bmVoices.map((v) => '<option value="' + esc(v.name) + '">' + esc(v.label) + '</option>').join('') + '</optgroup>';
    }
    if (aiVoices.length) {
      html += '<optgroup label="✨ Kokoro-82M AI 語音（備援・Apache-2.0）">' +
        aiVoices.map((v) => '<option value="' + esc(v.name) + '">' + esc(v.label) + '</option>').join('') + '</optgroup>';
    }
    if (sysVoices.length) {
      html += '<optgroup label="系統內建語音（自動回退）">' +
        sysVoices.map((v) => '<option value="' + esc(v.name) + '">' + esc(v.label) + '</option>').join('') + '</optgroup>';
    }
    $('voiceSel').innerHTML = html;
    const bmDef = r?.blueMagpieDefault || { female: 'bluemagpie:xiaobei', male: 'bluemagpie:yunjian' };
    const shortName = (n) => String((bmVoices.find((v) => v.name === n) || {}).label || n).replace(/^🐦\s*/, '').replace(/（.*$/, '');
    if (r?.blueMagpieReady) {
      const customCount = bmVoices.filter((v) => v.custom).length;
      $('voiceInfo').textContent = '✨ 預設語音：BlueMagpie-TTS（Apache-2.0，台灣口音、中英夾雜）已就緒 — 選「自動」時：♀ 母貓→' + shortName(bmDef.female) + '、♂ 公貓→' + shortName(bmDef.male) + '；也可在上面指定任一聲線自訂。全程本機免費不上網。' +
        (customCount ? '已載入 ' + customCount + ' 組自訂聲線。' : '');
    } else if (r?.blueMagpieDefault) {
      $('voiceInfo').textContent = 'BlueMagpie-TTS 預設語音尚未安裝（模型約 8 GB、需 macOS／Python 3.10–3.12）；請在終端機執行 mvp/app/tools/setup-bluemagpie.sh，完成後重開即為預設語音。' +
        (r?.kokoroReady ? '目前先用 Kokoro-82M AI 語音頂著。' : '目前先用系統內建語音頂著。');
    } else if (r?.kokoroReady) {
      $('voiceInfo').textContent = '✨ 本機自然 AI 語音（Kokoro-82M，Apache-2.0）已就緒：' + aiVoices.length + ' 組 AI 聲線（4 中文女聲＋4 中文男聲＋英文）＋ ' + sysVoices.length + ' 組系統語音回退，全程本機免費不上網。';
    } else {
      const zh = sysVoices.filter((v) => /^zh_/.test(v.lang)).length;
      $('voiceInfo').textContent = '目前使用系統內建語音（' + sysVoices.length + ' 組，中文 ' + zh + ' 組）；安裝 BlueMagpie-TTS 或 Kokoro-82M 後將自動升級自然 AI 語音。';
    }
  } else $('voiceInfo').textContent = '語音清單只在桌面版可用。';
  $('voiceSel').value = VOICE.voices.some((v) => v.name === voicePrefs.name) ? voicePrefs.name : 'auto';
}
$('voiceSel').onchange = () => savePrefs({ voice: { name: $('voiceSel').value } });
$('voiceRate').oninput = () => { voicePrefs.rate = +$('voiceRate').value; renderVoiceRate(); };
$('voiceRate').onchange = () => savePrefs({ voice: { rate: voicePrefs.rate } });
$('voiceMute').onchange = () => { voicePrefs.muted = $('voiceMute').checked; $('tts').checked = !voicePrefs.muted; savePrefs({ voice: { muted: voicePrefs.muted } }); };
$('voiceTest').onclick = () => speak('喂，奴才，聽清楚了，本喵是' + (curCat?.nickname || '你的貓老大') + '。聲音還行吧？');
// CR-0038：重新掃描語音清單（新安裝 BlueMagpie／Kokoro、放入自訂聲線後不必重開 App）
$('voiceRefresh').onclick = async () => {
  const b = $('voiceRefresh'); b.disabled = true; b.textContent = '掃描中…';
  try { await initVoice(); } finally { b.disabled = false; b.textContent = '↻ 重新整理語音清單'; }
  const info = $('voiceInfo');
  info.textContent = '↻ 已重新整理語音清單（' + new Date().toLocaleTimeString('zh-TW', { hour12: false }) + '）。' + (info.textContent || '');
};
$('idleOn').onchange = () => { IDLE.enabled = $('idleOn').checked; savePrefs({ idle: { enabled: IDLE.enabled } }); };

// 閒置自主互動
const IDLE_LINES = ['喂，奴才，本喵伸個懶腰，還不快奉茶', '人類，記得喝水，別讓本喵操心', '哼，本喵想曬太陽了，奴才去把窗簾拉開', '好好工作，奴才，本喵的罐頭就靠你了'];
function idleAct(forceKind) {
  const kinds = ['nod', 'wave', 'thought', 'thought'];
  const kind = forceKind || kinds[Math.floor(Math.random() * kinds.length)];
  const ev = { t: Math.round(performance.now()), kind, idleSec: Math.round((performance.now() - lastActivity) / 1000) };
  if (kind === 'nod' || kind === 'wave') avatar?.motion?.play(kind);
  else {
    const b = $('bubble');
    if (b.hidden) {
      const line = IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)];
      b.className = 'idle'; b.textContent = '💭 ' + line; b.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => { b.hidden = true; b.className = ''; }, 3500);
      ev.line = line;
      avatar?.motion?.play('nod');
    }
  }
  IDLE.count++; IDLE.log.push(ev);
  return ev;
}
setInterval(() => {
  if (!IDLE.enabled || performance.now() < IDLE.next) return;
  if (player.speaking || speaking || chat.busy || GEN.running || LIB.switching || !avatar?.vrm || !$('bubble').hidden) { scheduleIdle(); return; }
  idleAct(); scheduleIdle();
}, 3000);
window.__catmasterIdle = { get count() { return IDLE.count; }, get log() { return IDLE.log; }, get enabled() { return IDLE.enabled; }, trigger: (k) => idleAct(k) };
addEventListener('keydown', () => markActivity());

// ---------- 系統列 Tray 指令 ----------
window.catmaster?.onUiCommand?.((c) => {
  if (!c) return; markActivity();
  if (c.cmd === 'open') openDrawer(c.tab || 'home');
  else if (c.cmd === 'chat') setChatOpen(true);
  else if (c.cmd === 'alreadyRunning') {
    // CR-0040：重複啟動時只把既有貓人叫回最上層，用泡泡告訴使用者不用再開第二隻
    const b = $('bubble'); if (b) {
      b.className = 'idle'; b.textContent = '💭 我已經在桌面上囉～（只會有一隻貓）'; b.hidden = false;
      clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { b.hidden = true; b.className = ''; }, 2800);
    }
  }
  else if (c.cmd === 'updateReady') {
    // CR-0048：背景下載完新版本時，用泡泡告訴奴才（不打斷、不強制重啟）
    const b = $('bubble'); if (b) {
      b.className = 'idle'; b.textContent = '⬆️ 新版本 ' + (c.version ? 'v' + String(c.version).replace(/^v/, '') + ' ' : '') + '已經下載好了，下次啟動本喵時自動換新'; b.hidden = false;
      clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { b.hidden = true; b.className = ''; }, 5200);
    }
  }
  else if (c.cmd === 'voiceToggle') toggleVoiceInput(c.source || 'tray');
  else if (c.cmd === 'clickThrough') setClickThrough(!!c.value, 'tray');
});

// ---------- 初始化啟動 ----------
async function boot() {
  syncInputs();
  applyBg();
  // CR-0036：原本依序等 PBR → AI 引擎探測 → 語音清單（say -v ?）→ 語音引擎 → LLM 設定 → 收藏櫃 → 才開始載入 VRM；
  // 現在把互不相關的呼叫在第一時間全部並行，只保留「載入貓人前真正需要」的項目在關鍵路徑上。
  const voiceReady = initVoice().catch(() => null);       // 提供問候語音偏好；與其他工作並行
  const auxReady = Promise.allSettled([
    (async () => { await pbrTexturesReady; bootMark('pbrReadyBoot'); })(),
    initEngine().catch(() => null),
    initUpdater().catch(() => null),
    refreshVoiceStatus().catch(() => null),
    window.catmaster?.llm ? window.catmaster.llm.getConfig().then((c) => { if (c?.ok) fillAiForm(c.config); }).catch(() => null) : null,
  ]);
  auxReady.then(() => bootMark('auxReady'));

  await pbrTexturesReady;
  const cats = await libRefresh(LIB_LIST_P);
  bootMark('libRefresh');
  const target = cats.find((c) => c.id === LIB.currentId) || cats.find((c) => c.paletteKey === 'orange') || cats[0];
  await voiceReady;
  bootMark('voiceReady');
  if (target) {
    await selectCat(target.id, { greet: !SELFTEST });
  } else {
    await loadModularAvatar('orange');
  }
  bootMark('catOnStage');
  renderHistory();
  // CR-0043：啟動時不再自動打開對話列（上次留下的 chatOpen 已在初始化時收合）
  // 首次啟動（或重設提示後）稍等問候語播完，再顯示一次「敲頭 3 下開選單」的引導氣泡
  if (!SELFTEST) {
    let seen = readFlag(MENU_SEEN_KEY) || knockLearned;
    if (!seen) setTimeout(() => {
      if (!document.body.classList.contains('panel-open') && $('bubble').hidden && !player.speaking && !speaking) replayMenuHint({ leavePanel: true });
    }, 5200);
  }
  bootMark('ready');
  window.__cmReady = true;
  // CR-0037：第一次啟動完成後記住；進度卡短暫顯示 100% 再淡出
  try { localStorage.setItem('catmaster-booted', '1'); } catch {}
  bootStage(100, '完成');
  setTimeout(() => bootUi?.done(), 260);
}

// ---------- ?selftest=1 完整離屏驗收掛鉤 ----------
if (SELFTEST) {
  window.__aaa = aaa;
  window.__cm = {
    THREE, scene, camera, renderer, holder, aaa,
    getPBR: () => getPBR(),
    setLook: (p) => aaa.setLook(p),
    getLook: () => { const s = aaa.getStats(); return { look: s.look, material: s.material, grade: s.grade }; },
    get avatar() { return avatar; },
    CAT_PRESETS,
    MOTIONS,
    setPaused(v) { autoLoopPaused = !!v; },
    setBgColor(hex) { scene.background = hex ? new THREE.Color(hex) : null; aaa.setTransparentMode(!hex); aaa.render(); },
    getRenderStats() { return aaa.getStats(); },
    setCamera(pos, look, fov = 24) { cameraLocked = true; camera.fov = fov; camera.position.set(pos[0], pos[1], pos[2]); camera.lookAt(look[0], look[1], look[2]); camera.updateProjectionMatrix(); aaa.render(); },
    setCameraPreset(preset) {
      if (!avatar?.vrm) return;
      cameraLocked = true;
      const head = avatar.vrm.humanoid.getNormalizedBoneNode('head');
      const hp = new THREE.Vector3();
      head.getWorldPosition(hp);
      if (preset === 'fullFront') {
        camera.fov = 26; camera.position.set(0, 0.96, 4.15); camera.lookAt(0, 0.90, 0);
      } else if (preset === 'fullLeft45') {
        camera.fov = 26; camera.position.set(-2.55, 0.92, 2.75); camera.lookAt(0, 0.84, 0);
      } else if (preset === 'fullRight45') {
        camera.fov = 26; camera.position.set(2.55, 0.92, 2.75); camera.lookAt(0, 0.84, 0);
      } else if (preset === 'fullSideBack') {
        camera.fov = 26; camera.position.set(2.85, 0.88, -2.15); camera.lookAt(0, 0.78, -0.08);
      } else if (preset === 'fullSideWalk') {
        camera.fov = 26; camera.position.set(3.15, 0.90, 1.55); camera.lookAt(0, 0.82, -0.05);
      } else if (preset === 'upperWave') {
        camera.fov = 26; camera.position.set(0.18, 1.30, 2.55); camera.lookAt(0.0, 1.20, 0);
      } else if (preset === 'faceClose') {
        camera.fov = 20; camera.position.set(0, hp.y + 0.05, hp.z + 1.08); camera.lookAt(hp.x, hp.y + 0.045, hp.z);
      }
      camera.updateProjectionMatrix();
      aaa.render();
    },
    setPalette(key, outfitStyle = null, gender = null) {
      return loadModularAvatar(key, null, outfitStyle, gender);
    },
    setGender(gender, outfitStyle = null) {
      const g = normGender(gender);
      const st = outfitStyle || defaultOutfitForGender(g);
      return loadModularAvatar({ ...curPalette, gender: g, outfitStyle: st }, null, st, g);
    },
    setOutfit(style) {
      const g = OUTFIT_STYLES[style]?.gender || curGender;
      return loadModularAvatar({ ...curPalette, gender: g, outfitStyle: style }, null, style, g);
    },
    setHairStyle(hairStyle) {
      const g = HAIR_STYLES[hairStyle]?.gender || curGender;
      return loadModularAvatar({ ...curPalette, gender: g, hairStyle }, null, curOutfitStyle, g, hairStyle, curOutfitTheme);
    },
    setOutfitTheme(outfitTheme) {
      return applyLiveDnaTweaks({ outfitTheme }, { persist: false });
    },
    async setWardrobe({ gender = null, hairStyle = null, outfitStyle = null, outfitTheme = null, palette = null } = {}) {
      const base = palette || curPalette || CAT_PRESETS.orange;
      const g = gender || base.gender || curGender;
      const vrm = await loadModularAvatar({ ...base, gender: g }, null, outfitStyle, g, hairStyle, outfitTheme);
      await persistCurrentWardrobe();
      return vrm;
    },
    spawnCatFromPhoto,
    analyzeCatPhoto,
    analyzeCatPhotos,
    computeIdentityMatch,
    decodeCoatMap,
    rankIdentityMatches,
    getOutlineInfo: () => avatar?.vrm?.scene?.userData?.__aaaOutline || null,
    extractMemoryRules,
    memory: () => window.__catmasterMemory,
    voice: () => window.__catmasterVoice,
    toggleVoice: (source) => toggleVoiceInput(source),
    applyDna: applyLiveDnaTweaks,
    getDna: () => curPalette?.catDna || null,
    getPalette: () => curPalette || null,
    playMotion(id, advanceSec = 0.6) {
      if (!avatar?.motion) throw new Error('no motion player');
      avatar.motion.play(id, 0);
      this.stepSim(advanceSec);
      return { id, current: avatar.motion.current };
    },
    stepSim(seconds, dt = 1 / 60) {
      const steps = Math.max(1, Math.round(seconds / dt));
      for (let i = 0; i < steps; i++) stepFrame(dt);
      aaa.render();
    },
    setGaze(dir) {
      if (!avatar?.vrm) return;
      const head = avatar.vrm.humanoid.getNormalizedBoneNode('head');
      const hp = new THREE.Vector3(); head.getWorldPosition(hp);
      if (dir === 'left') saccadeCtrl.instantLookAt(avatar.vrm, { x: hp.x - 1.1, y: hp.y + 0.04, z: hp.z + 1.4 });
      else if (dir === 'right') saccadeCtrl.instantLookAt(avatar.vrm, { x: hp.x + 1.1, y: hp.y + 0.04, z: hp.z + 1.4 });
      else saccadeCtrl.instantLookAt(avatar.vrm, { x: hp.x, y: hp.y + 0.04, z: hp.z + 2.0 });
      avatar.vrm.update(0.016);
      aaa.render();
    },
    // CR-0031 QA hooks：語音打斷（barge-in）與朗讀狀態
    speakTest(text) { speak(text); },
    isSpeaking() { return Boolean(speaking || player.speaking); },
    stopSpeakingNow() { stopSpeaking(); },
    setEmotion(name) {
      emoteCtrl.setEmotion(avatar.vrm, name, { durationMs: 0 });
      blinkCtrl.forceBlink(avatar.vrm, 0);
      avatar.vrm.update(0.016);
      aaa.render();
    },
    setBlink(v) {
      blinkCtrl.forceBlink(avatar.vrm, v);
      avatar.vrm.update(0.016);
      aaa.render();
    },
    setVowelPose(expr, weight) {
      for (const v of VRM_VOWELS) avatar.vrm.expressionManager.setValue(v, 0);
      if (expr) avatar.vrm.expressionManager.setValue(expr, weight);
      avatar.vrm.update(0.016);
      aaa.render();
    },
    test120HzStability(seconds = 10) {
      // 極端游標停留 (1, 1) 於 120Hz 模擬 10 秒，確認頭頸不累加轉圈
      pointer.set(1, 1);
      const dt = 1 / 120;
      const steps = Math.round(seconds * 120);
      let maxHead = 0, maxNeck = 0;
      for (let i = 0; i < steps; i++) {
        stepFrame(dt);
        const a = avatar.motion.getHeadNeckAnglesDeg();
        if (a.headDeg > maxHead) maxHead = a.headDeg;
        if (a.neckDeg > maxNeck) maxNeck = a.neckDeg;
      }
      pointer.set(0, 0);
      return { steps, maxHeadDeg: +maxHead.toFixed(2), maxNeckDeg: +maxNeck.toFixed(2) };
    },
    async testWLipSync(audioUrl) {
      const resp = await fetch(audioUrl);
      const buf = await resp.arrayBuffer();
      await playVoice(buf, 'Meijia-test', null, { silent: true });
      const t0 = performance.now();
      await new Promise((resolve) => {
        const tick = () => {
          stepFrame(1 / 60);
          aaa.render();
          if (!player.speaking || performance.now() - t0 > 3200) {
            player.stop();
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      });
      return { peaks: { ...player.peaks }, info: player.info };
    },
    getMeta() {
      return {
        isModular: avatar?.isModular,
        paletteKey: avatar?.paletteKey,
        hasTail: Boolean(avatar?.tail),
        tailSegments: avatar?.tail?.pivots?.length || 0,
        springBoneCount: avatar?.vrm?.springBoneManager?.joints?.size || 0,
        expressionsCount: Object.keys(avatar?.vrm?.expressionManager?.expressionMap || {}).length,
        motions: avatar?.motion?.ids || [],
        catsCount: LIB.cats.length,
      };
    },
  };
}

boot().catch((err) => {
  console.error('[CatMaster] Boot error:', err);
  window.__cmError = String(err?.stack || err);
  bootUi?.fail('載入時發生錯誤：' + (err?.message || err));
});
