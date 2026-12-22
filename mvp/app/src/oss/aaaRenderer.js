// CatMaster CR-0030 (v1.7.0)：WebGPU＋TSL 新世代 3A 動漫渲染管線（three 0.188／three-vrm 3.7／Electron 45）
// 與舊版相同 API：createAAARenderPipeline / getAnimeHairMatcap / getAnimeClothMatcap / enhanceMaterialsForAAA
// 管線：WebGPURenderer → RenderPipeline：PassNode(MSAA4) → TSL Bloom → TSL SMAA → ACESFilmic → TSL 螢幕空間調色（對比／飽和／冷暗部暖高光／暗角）
// 材質：膚質／髮絲／布料 PBR 細節貼圖（法線＋ORM）＋自訂 TSL 次表面暖光、髮絲各向異性絲束高光；服裝改用 MeshPhysicalNodeMaterial（織紋法線／粗糙度／AO／Sheen／Clearcoat）
import * as THREE from 'three';
import {
  pass, normalView, positionViewDirection, dot, saturate, pow, oneMinus, vec3, vec4, vec2, float, uniform,
  normalize, texture, uv, screenUV, smoothstep, luminance, saturation, renderOutput, clamp,
} from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getPBR, getClothPBR, FABRIC_STYLES } from './pbrTextures.js';
import { buildHairStrands, syncHairStrandMaterial, hairLights, getStrandParams } from './hairStrands.js';

const _keyLightWorld = new THREE.Vector3(1.38, 2.72, 2.55).normalize();
export const uKeyDirView = uniform(new THREE.Vector3(0.42, 0.62, 0.66));
const _rimWorld = new THREE.Vector3(2.05, 2.25, -2.50).normalize();
const _coolWorld = new THREE.Vector3(-2.50, 1.60, -2.05).normalize();
let _hairStrandsApplied = false;
let _hairStrandStats = null;

// ---------- 可即時調整的 Look 參數（?exp=0.95&key=1.18… 可覆寫；selftest 亦可 aaa.setLook()） ----------
const LOOK_DEFAULTS = {
  exp: 1.00,          // ACES 曝光
  env: 0.30,          // HDRI IBL 強度
  hemi: 0.30, key: 1.10, fill: 0.23, rim: 1.12, cool: 0.64,
  bloomS: 0.050, bloomR: 0.30, bloomT: 0.90,
  grade: 1,           // 1 = 啟用 TSL 顯示空間調色
  contrast: 1.075, sat: 1.09, vig: 0.16, shadowCool: 0.014, warmHi: 0.012,
  // CR-0032：3A 電影感後製 — 近景淺景深（依鏡頭距離自動啟用；SharpenNode 在 SwiftShader 會炸 GPU 程序，已移除，改以材質微對比＋ACES 銳度呈現）
  dof: 1, dofScale: 2.2, dofFocal: 0.42, sharp: 0.0,
};
const LOOK = { ...LOOK_DEFAULTS };
const __q0 = new URLSearchParams(location.search);
for (const k of Object.keys(LOOK_DEFAULTS)) {
  if (__q0.has(k)) { const v = parseFloat(__q0.get(k)); if (Number.isFinite(v)) LOOK[k] = v; }
}
const LOOK_KEYS = Object.keys(LOOK_DEFAULTS);

// 材質微調參數（夜景／近景可獨立覆寫）
const MAT = {
  skinNormal: 0.15, hairNormal: 0.085, skinWrap: 0.058, skinSpec: 0.034, skinRim: '#ffe9d8', skinRimPow: 5.0,
  hairSpecWide: 0.15, hairSpecNarrow: 0.19, hairRimPow: 4.0, hairRimColor: null, hairRimTux: '#bfcae2',
  eyeSpec: 0.95, clothNormal: 0.34, clothSpec: 0.05,
  clothEnv: 0.85, clothSheen: 0.55, clothSheenRough: 0.55, clothSheenColor: '#d4c9c2',
  satinSheen: 0.30, satinSheenRough: 0.34, satinSheenColor: '#e6def2', satinEnv: 1.0,
  shoesEnv: 0.95, shoesRough: 0.34, shoesClearcoat: 0.36, shoesClearcoatRough: 0.24, shoesNormal: 0.22,
};
for (const k of Object.keys(MAT)) {
  if (!__q0.has(k)) continue;
  const raw = __q0.get(k);
  if (typeof MAT[k] === 'number') { const v = parseFloat(raw); if (Number.isFinite(v)) MAT[k] = v; }
  else if (raw) MAT[k] = raw;
}

let _sharedHairMatcap = null;
let _sharedClothMatcap = null;

export function getAnimeHairMatcap() {
  if (_sharedHairMatcap) return _sharedHairMatcap;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#08080c';
  ctx.fillRect(0, 0, S, S);
  const gHalo = ctx.createRadialGradient(S * 0.50, S * 0.28, S * 0.04, S * 0.50, S * 0.34, S * 0.44);
  gHalo.addColorStop(0.0, 'rgba(255, 248, 236, 0.72)');
  gHalo.addColorStop(0.32, 'rgba(255, 236, 212, 0.30)');
  gHalo.addColorStop(0.68, 'rgba(200, 214, 240, 0.08)');
  gHalo.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gHalo;
  ctx.fillRect(0, 0, S, S);
  const gRim = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.32, S * 0.5, S * 0.5, S * 0.50);
  gRim.addColorStop(0.0, 'rgba(0,0,0,0)');
  gRim.addColorStop(0.74, 'rgba(0,0,0,0)');
  gRim.addColorStop(0.92, 'rgba(255, 240, 224, 0.24)');
  gRim.addColorStop(1.0, 'rgba(255, 250, 245, 0.42)');
  ctx.fillStyle = gRim;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _sharedHairMatcap = tex;
  return tex;
}

export function getAnimeClothMatcap() {
  if (_sharedClothMatcap) return _sharedClothMatcap;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#050508';
  ctx.fillRect(0, 0, S, S);
  const gSheen = ctx.createRadialGradient(S * 0.42, S * 0.34, S * 0.06, S * 0.48, S * 0.45, S * 0.48);
  gSheen.addColorStop(0.0, 'rgba(255, 250, 242, 0.40)');
  gSheen.addColorStop(0.45, 'rgba(232, 238, 252, 0.13)');
  gSheen.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gSheen;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _sharedClothMatcap = tex;
  return tex;
}

export async function createAAARenderPipeline(renderer, scene, camera, { isDesktopTransparent = false, hdriUrl = './assets/hdri/studio_small_08_2k.hdr' } = {}) {
  const __q = new URLSearchParams(location.search);
  const USE_HDRI = __q.get('hdri') !== '0';
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK.exp;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // WebGPU backend maps PCFSoft -> PCF

  // HDRI IBL（PMREM）：Poly Haven CC0「Studio Small 08」1K；失敗回退 RoomEnvironment（完全離線可用）
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envSrc = 'RoomEnvironment';
  let envRoom = null;
  try {
    if (!USE_HDRI) throw new Error('hdri=0');
    const hdr = await new HDRLoader().loadAsync(hdriUrl);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    envRT = pmrem.fromEquirectangular(hdr);
    hdr.dispose?.();
    envSrc = 'PolyHaven StudioSmall08 HDRI (CC0)';
  } catch (e) {
    envRoom = new RoomEnvironment();
    envRT = pmrem.fromScene(envRoom, 0.04);
  }
  scene.environment = envRT.texture;
  const ENV_FALLBACK = !envSrc.startsWith('PolyHaven');
  if ('environmentIntensity' in scene) scene.environmentIntensity = ENV_FALLBACK ? Math.max(0.34, LOOK.env) : LOOK.env;
  envRoom?.dispose();
  pmrem.dispose();

  // 雙色溫棚拍光影：暖主光（2048 軟陰影）＋冷補光＋暖金輪廓光＋冷藍逆光＋半球環境光
  const lightRig = new THREE.Group();
  lightRig.name = 'CatMaster_AAA_LightRig';
  const hemiLight = new THREE.HemisphereLight(0xfff1e6, 0xa8bcf0, LOOK.hemi);
  lightRig.add(hemiLight);
  const keyLight = new THREE.DirectionalLight(0xfff0dd, LOOK.key);
  keyLight.position.set(1.38, 2.72, 2.55);
  _keyLightWorld.copy(keyLight.position).normalize();
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.4;
  keyLight.shadow.camera.far = 9.0;
  keyLight.shadow.camera.left = -1.35;
  keyLight.shadow.camera.right = 1.35;
  keyLight.shadow.camera.top = 2.45;
  keyLight.shadow.camera.bottom = -0.25;
  keyLight.shadow.bias = -0.00045;
  keyLight.shadow.normalBias = 0.020;
  keyLight.shadow.radius = 3.0;
  lightRig.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xc7d8ff, LOOK.fill);
  fillLight.position.set(-2.05, 1.55, 1.55);
  lightRig.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xffc28a, LOOK.rim);
  rimLight.position.set(2.05, 2.25, -2.50);
  lightRig.add(rimLight);
  const rimCoolLight = new THREE.DirectionalLight(0x86a8ff, LOOK.cool);
  rimCoolLight.position.set(-2.50, 1.60, -2.05);
  lightRig.add(rimCoolLight);
  scene.add(lightRig);

  const shadowGroup = new THREE.Group();
  shadowGroup.name = 'CatMaster_AAA_GroundShadow';
  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 4.2),
    new THREE.ShadowMaterial({ opacity: 0.15, depthWrite: false })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.001;
  shadowFloor.receiveShadow = true;
  shadowGroup.add(shadowFloor);

  const contactTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 10, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(28, 32, 52, 0.32)');
    g.addColorStop(0.48, 'rgba(34, 40, 64, 0.15)');
    g.addColorStop(1.0, 'rgba(34, 40, 64, 0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const contactDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.62),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })
  );
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.0025;
  shadowGroup.add(contactDisc);
  scene.add(shadowGroup);

  // TSL 顯示空間調色（在 renderOutput 之後）：S 曲線對比／飽和／冷暗部暖高光／暗角
  const uContrast = uniform(LOOK.contrast);
  const uSat = uniform(LOOK.sat);
  const uVig = uniform(LOOK.vig);
  const uShadowCool = uniform(LOOK.shadowCool);
  const uWarmHi = uniform(LOOK.warmHi);
  const uFocus = uniform(1.12);
  const uBokeh = uniform(0);
  const uDofFocal = uniform(LOOK.dofFocal);
  const _focusPoint = new THREE.Vector3(0, 1.42, 0.10);
  const _camFwd = new THREE.Vector3();
  const _focusDelta = new THREE.Vector3();

  function gradeRGB(rgb) {
    const lum = luminance(rgb);
    let x = rgb.sub(0.5).mul(uContrast).add(0.5);
    const sh = oneMinus(smoothstep(0.0, 0.42, lum));
    const hi = smoothstep(0.55, 1.0, lum);
    x = x.add(vec3(uShadowCool.mul(-0.35), 0.0, uShadowCool).mul(sh));
    x = x.add(vec3(uWarmHi, uWarmHi.mul(0.25), uWarmHi.mul(-0.5)).mul(hi));
    x = saturation(x, uSat);
    const d = vec2(0.5, 0.5).sub(screenUV).mul(vec2(1.12, 1.0));
    const v = smoothstep(0.38, 0.98, d.length());
    x = x.mul(oneMinus(v.mul(uVig)));
    return clamp(x, 0.0, 1.0);
  }

  // TSL RenderPipeline 後製：MSAA pass → HDR Bloom → SMAA → ACES/輸出 → 調色
  let pipeline = null;
  let scenePass = null;
  let bloomPass = null;
  let dofPass = null;
  let postActive = false;
  let allowPost = !isDesktopTransparent;
  let curW = Math.max(2, renderer.domElement.clientWidth || 680);
  let curH = Math.max(2, renderer.domElement.clientHeight || 900);
  let pipelineBuilds = 0;

  function buildPipeline() {
    pipeline = new THREE.RenderPipeline(renderer);
    pipelineBuilds++;
    const samples = parseInt(__q.get('msaa') ?? '4', 10);
    const pipe = __q.get('pipe') || 'full';
    scenePass = pass(scene, camera, { samples });
    const sceneColor = scenePass.getTextureNode('output');
    bloomPass = bloom(sceneColor, LOOK.bloomS, LOOK.bloomR, LOOK.bloomT);
    let composed = sceneColor.add(bloomPass);
    dofPass = null;
    if (pipe === 'scene') composed = sceneColor;
    else if (pipe === 'bloom') composed = sceneColor.add(bloomPass);
    else if (pipe === 'nograde') composed = sceneColor.add(bloomPass);
    // CR-0032：近景淺景深（DepthOfFieldNode，依鏡頭距離由 uniform 自動淡入；透明桌寵與 pipe=scene 不走此路）
    if (LOOK.dof > 0 && __q.get('dof') !== '0' && pipe !== 'scene') {
      dofPass = dof(composed, scenePass.getViewZNode(), uFocus, uDofFocal, uBokeh);
      composed = dofPass;
    }
    const aa = smaa(composed);
    if (LOOK.grade && pipe !== 'nograde' && pipe !== 'scene') {
      // 先做 ACES tone mapping + sRGB OETF，再在顯示空間調色（關閉 pipeline 自動輸出轉換以免重複）
      const disp = renderOutput(aa, THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace, true);
      pipeline.outputNode = vec4(gradeRGB(disp.rgb), disp.a);
      pipeline.outputColorTransform = false;
    } else {
      pipeline.outputNode = aa;
      pipeline.outputColorTransform = true;
    }
    pipeline.needsUpdate = true;
  }
  function destroyPipeline() {
    if (!pipeline) return;
    try { pipeline.dispose(); } catch { /* already disposed */ }
    pipeline = null; scenePass = null; bloomPass = null; dofPass = null;
  }

  function setSize(w, h) {
    curW = Math.max(2, Math.round(w));
    curH = Math.max(2, Math.round(h));
    renderer.setSize(curW, curH, false);
  }
  function setTransparentMode(isTransparent) {
    allowPost = !isTransparent;
    // 透明桌寵模式：隱藏棚拍地面陰影與接觸陰影盤，避免桌面上出現深色橢圓底暈（角色本體 alpha 不受影響）
    shadowGroup.visible = !isTransparent;
  }

  // selftest 即時調光／調色（正式執行期不呼叫；參數全為 uniform 或燈光屬性，重建 pipeline 僅在 bloom / grade 改變時）
  function setLook(partial = {}) {
    let needRebuild = false;
    for (const k of LOOK_KEYS) {
      if (!(k in partial)) continue;
      const v = typeof partial[k] === 'boolean' ? (partial[k] ? 1 : 0) : Number(partial[k]);
      if (!Number.isFinite(v)) continue;
      if ((k === 'bloomS' || k === 'bloomR' || k === 'bloomT' || k === 'grade') && LOOK[k] !== v) needRebuild = true;
      LOOK[k] = v;
    }
    renderer.toneMappingExposure = LOOK.exp;
    if ('environmentIntensity' in scene) scene.environmentIntensity = ENV_FALLBACK ? Math.max(0.34, LOOK.env) : LOOK.env;
    hemiLight.intensity = LOOK.hemi; keyLight.intensity = LOOK.key; fillLight.intensity = LOOK.fill;
    rimLight.intensity = LOOK.rim; rimCoolLight.intensity = LOOK.cool;
    uContrast.value = LOOK.contrast; uSat.value = LOOK.sat; uVig.value = LOOK.vig;
    uShadowCool.value = LOOK.shadowCool; uWarmHi.value = LOOK.warmHi;
    uDofFocal.value = LOOK.dofFocal;
    if (needRebuild) destroyPipeline();
    return { ...LOOK };
  }

  let frameCount = 0;
  let totalFrameMs = 0;
  let lastFrameMs = 0;

  const _tmpM = new THREE.Matrix4();
  const _lastCamView = new THREE.Matrix4();
  const _lastProj = new THREE.Matrix4();
  let _camInit = false;
  function render() {
    const t0 = performance.now();
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    _tmpM.copy(camera.matrixWorldInverse);
    uKeyDirView.value.copy(_keyLightWorld).transformDirection(_tmpM);
    // CR-0033：髮絲 TSL 著色的主光／輪廓光／冷逆光方向（view space）
    hairLights.key.value.copy(uKeyDirView.value);
    hairLights.rim.value.copy(_rimWorld).transformDirection(_tmpM);
    hairLights.cool.value.copy(_coolWorld).transformDirection(_tmpM);
    // three r188 RenderPipeline 會快取建立時的相機狀態；鏡頭／投影矩陣一變就必須 dispose 重建，否則沿用舊視野
    if (!_camInit || !_lastCamView.equals(camera.matrixWorldInverse) || !_lastProj.equals(camera.projectionMatrix)) {
      _camInit = true;
      _lastCamView.copy(camera.matrixWorldInverse);
      _lastProj.copy(camera.projectionMatrix);
      destroyPipeline();
    }
    const usePipeline = allowPost && (scene.background != null);
    if (usePipeline) {
      if (!pipeline) buildPipeline();
      // CR-0032：對焦距離＝對焦點在鏡頭前方向上的投影；鏡頭近於 2.45 才啟用淺景深（全身棚拍維持全清晰）
      camera.getWorldDirection(_camFwd);
      _focusDelta.copy(_focusPoint).sub(camera.position);
      uFocus.value = Math.max(0.35, _focusDelta.dot(_camFwd));
      uBokeh.value = LOOK.dof > 0 && _focusDelta.length() < 2.45 ? LOOK.dofScale : 0.0;
      postActive = true;
      pipeline.render();
    } else {
      postActive = false;
      renderer.render(scene, camera);
    }
    lastFrameMs = performance.now() - t0;
    frameCount++;
    totalFrameMs += lastFrameMs;
  }

  function setContactScale(s) { contactDisc.scale.setScalar(s); }
  function setFocusPoint(x, y, z) {
    if (typeof x === 'number') _focusPoint.set(x, y, z); else if (x?.isVector3) _focusPoint.copy(x);
  }

  function getStats() {
    const avgMs = frameCount > 0 ? totalFrameMs / frameCount : 0;
    const pbr = getPBR();
    return {
      backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : (renderer.backend?.isWebGLBackend ? 'WebGL2-fallback' : 'unknown'),
      toneMapping: 'ACESFilmic',
      exposure: renderer.toneMappingExposure,
      ibl: envSrc + '+PMREM',
      shadowMap: 'PCF 2048x2048',
      postProcessingActive: postActive,
      passes: postActive
        ? (LOOK.grade && __q.get('pipe') !== 'nograde'
          ? ['PassNode(MSAA4)', 'TSL BloomNode', ...(dofPass ? ['TSL DepthOfFieldNode(近景景深)'] : []), 'TSL SMAANode', 'ACESFilmic', 'TSL GradeNode(contrast/sat/split-tone/vignette)']
          : ['PassNode(MSAA4)', 'TSL BloomNode', ...(dofPass ? ['TSL DepthOfFieldNode(近景景深)'] : []), 'TSL SMAANode', 'ACESFilmic'])
        : ['Direct(WebGPURenderer: ACESFilmic + IBL + PCF)'],
      grade: { enabled: !!LOOK.grade, contrast: LOOK.contrast, sat: LOOK.sat, vig: LOOK.vig, shadowCool: LOOK.shadowCool, warmHi: LOOK.warmHi },
      look: { ...LOOK, env: scene.environmentIntensity },
      material: { ...MAT },
      pbr: {
        ready: pbr.ready, source: pbr.source, loaded: pbr.loaded, total: pbr.total,
        clothStyles: Object.keys(pbr.cloth), weave: pbr.params.weave, errors: pbr.errors,
      },
      pipelineBuilds,
      hairStrands: _hairStrandStats ? { ..._hairStrandStats, params: getStrandParams(), baseDim: 0.62 } : { built: false },
      frames: frameCount,
      avgFrameMs: Number(avgMs.toFixed(2)),
      estFps: avgMs > 0 ? Number((1000 / avgMs).toFixed(1)) : 0,
      lastFrameMs: Number(lastFrameMs.toFixed(2)),
    };
  }

  function dispose() {
    destroyPipeline();
    envRT.dispose();
    contactTex.dispose();
  }

  function debugInfo() {
    const rt = scenePass?.renderTarget;
    return { passW: scenePass?._width, passH: scenePass?._height, rtW: rt?.width, rtH: rt?.height, camFov: camera.fov, camAspect: camera.aspect, buf: [renderer.domElement.width, renderer.domElement.height] };
  }

  return { lightRig, keyLight, fillLight, rimLight, rimCoolLight, hemiLight, shadowGroup, contactDisc, setSize, setTransparentMode, setContactScale, setFocusPoint, setLook, render, getStats, dispose, debugInfo };
}

// =========================================================================
// 材質：混合式 NPR＋PBR
// =========================================================================
const _pbrMeta = new WeakMap(); // PBR 材質 → { src: 原始 MToon 材質, style, map }

function fabricLook(style, isSatinRole) {
  if (isSatinRole && style !== 'satin_lace') {
    return { sheen: MAT.satinSheen, sheenRough: MAT.satinSheenRough, sheenColor: MAT.satinSheenColor, env: MAT.satinEnv, satin: true };
  }
  switch (style) {
    case 'satin_lace': return { sheen: MAT.satinSheen, sheenRough: MAT.satinSheenRough, sheenColor: MAT.satinSheenColor, env: MAT.satinEnv, satin: true };
    case 'tartan_knit': return { sheen: 0.66, sheenRough: 0.62, sheenColor: '#d8cfc4', env: 0.78, satin: false };
    case 'tweed': return { sheen: 0.72, sheenRough: 0.60, sheenColor: '#d6cec2', env: 0.74, satin: false };
    case 'street_block': return { sheen: 0.30, sheenRough: 0.50, sheenColor: '#b8c2d6', env: 0.86, satin: false };
    case 'sailor': return { sheen: 0.42, sheenRough: 0.55, sheenColor: '#eef0f6', env: 0.86, satin: false };
    default: return { sheen: MAT.clothSheen, sheenRough: MAT.clothSheenRough, sheenColor: MAT.clothSheenColor, env: MAT.clothEnv, satin: false };
  }
}

// 將 PBR 屬性配置到既有 MeshPhysicalNodeMaterial（首次建立與即時換主題共用）
function configureClothPBR(pbr, src, name, pal) {
  const style = FABRIC_STYLES.includes(pal?.outfit?.fabricStyle) ? pal.outfit.fabricStyle : 'academy';
  const set = getClothPBR(style);
  const isShoes = /Shoes/i.test(name);
  const isSatinRole = /Tie|AccessoryNeck/i.test(name);
  const look = fabricLook(style, isSatinRole);

  pbr.map = src.map || null;
  if (src.color) pbr.color.copy(src.color);
  pbr.side = src.side;
  pbr.transparent = !!src.transparent;
  pbr.alphaTest = src.alphaTest || 0;
  pbr.depthWrite = src.depthWrite !== false;
  pbr.opacity = src.opacity ?? 1;

  if (isShoes) {
    // 精品皮革短靴／樂福鞋：低粗糙度＋清漆層＋皮面細紋
    pbr.normalMap = set?.normal || null;
    pbr.normalScale = new THREE.Vector2(MAT.shoesNormal, MAT.shoesNormal);
    pbr.roughnessMap = null; pbr.aoMap = null;
    pbr.roughness = MAT.shoesRough;
    pbr.metalness = 0.0;
    pbr.clearcoat = MAT.shoesClearcoat;
    pbr.clearcoatRoughness = MAT.shoesClearcoatRough;
    pbr.sheen = 0.0;
    pbr.envMapIntensity = MAT.shoesEnv;
    return;
  }

  // 布料：織紋法線＋ORM（R=AO、G=Roughness）＋Sheen 絨面散射
  pbr.normalMap = set?.normal || null;
  pbr.normalScale = new THREE.Vector2(MAT.clothNormal, MAT.clothNormal);
  pbr.roughnessMap = set?.orm || null;
  pbr.roughness = 1.0;
  pbr.metalness = 0.0;
  pbr.metalnessMap = null;
  pbr.aoMap = set?.orm || null;
  pbr.aoMapIntensity = 0.9;
  if (look.satin) {
    // 絲緞領結／緞面主題：ORG 的 G 通道（約 0.34）直接用，Sheen 改為低粗糙度絲光
    pbr.roughness = 0.92;
    pbr.sheen = look.sheen;
    pbr.sheenRoughness = look.sheenRough;
    pbr.sheenColor = new THREE.Color(look.sheenColor);
    pbr.clearcoat = 0.12;
    pbr.clearcoatRoughness = 0.25;
  } else {
    pbr.sheen = look.sheen;
    pbr.sheenRoughness = look.sheenRough;
    pbr.sheenColor = new THREE.Color(look.sheenColor);
    pbr.clearcoat = 0.0;
  }
  pbr.envMapIntensity = look.env;
  pbr.specularIntensity = 0.9;
}

function makeClothPBR(src, name, pal) {
  const pbr = new THREE.MeshPhysicalNodeMaterial({ name: name + '_PBR' });
  pbr.normalScale = new THREE.Vector2(1, 1);
  pbr.sheenColor = new THREE.Color('#ffffff');
  configureClothPBR(pbr, src, name, pal);
  _pbrMeta.set(pbr, { src, style: pal?.outfit?.fabricStyle || 'academy', map: src.map, name });
  return pbr;
}

export function enhanceMaterialsForAAA(vrm, pal = null, fabricNormalMap = null) {
  if (!vrm?.scene) return;
  const hairMatcap = getAnimeHairMatcap();
  const clothMatcap = getAnimeClothMatcap();
  const pbrTex = getPBR();
  const pbrReady = pbrTex.ready === true;
  const q = new URLSearchParams(location.search);
  // ?pbr=0：完整回退舊式 MToon 服裝；?pbr=1 可強制開啟（若貼圖載入失敗則維持 MToon）
  const USE_PBR = q.get('pbr') !== '0' && pbrReady;
  // CR-0033：真髮絲幾何層（?strands=0 可回退原髮片）；每具 VRM 只建一次
  const USE_STRANDS = q.get('strands') !== '0';
  if (USE_STRANDS && !vrm.scene.userData.__hairStrands) {
    try { _hairStrandStats = buildHairStrands(vrm); _hairStrandsApplied = true; } catch (e) { console.warn('[hairStrands] build failed', e); }
  }
  const hasStrands = USE_STRANDS && !!vrm.scene.userData.__hairStrands?.mesh;
  const seen = new Set();
  const outlineSeen = new Set();
  const outlineInfo = { count: 0, adjusted: 0, samples: [] };

  // ---- TSL 光學項（view space；主光方向由 uKeyDirView 每幀更新）----
  const NdotV = saturate(dot(normalView, positionViewDirection));
  const fresnel = pow(oneMinus(NdotV), float(3.6));
  const _H = normalize(uKeyDirView.add(positionViewDirection));
  const ndh = saturate(dot(normalView, _H));

  // 皮膚：暖色次表面散射繞射（SSS wrap）＋細緻皮脂鏡面
  const skinSss = vec3(0.10, 0.043, 0.030).mul(fresnel); // 乘上 MAT.skinWrap 比例
  const skinSssNode = skinSss.mul(float(MAT.skinWrap / 0.11));
  const skinSpecNode = vec3(1.0, 0.88, 0.82).mul(pow(ndh, float(48)).mul(MAT.skinSpec));
  // 髮絲：寬柔緞光＋窄絲束高光（由髮絲 ORM 的粗糙度紋理驅動各向異性明暗）
  let hairGloss = null;
  if (pbrReady && pbrTex.hair) {
    const hs = texture(pbrTex.hair.orm, uv().mul(vec2(pbrTex.params.hairRepeatX, pbrTex.params.hairRepeatY)));
    hairGloss = oneMinus(smoothstep(0.33, 0.50, hs.g)); // 1 = 絲束稜線（低粗糙度）
  }
  const hairWide = pow(ndh, float(26)).mul(MAT.hairSpecWide);
  const hairNarrow = pow(ndh, float(78)).mul(MAT.hairSpecNarrow);
  const hairSpecNode = vec3(1.0, 0.84, 0.62).mul(hairGloss ? hairWide.add(hairNarrow.mul(hairGloss.add(0.22))) : hairWide);
  // 眼睛：角膜高光（收斂亮度避免打爆）
  const eyeSpecNode = vec3(0.90, 0.96, 1.0).mul(pow(ndh, float(180)).mul(MAT.eyeSpec));
  const clothSpecNode = vec3(0.72, 0.78, 1.0).mul(pow(ndh, float(18)).mul(MAT.clothSpec));

  vrm.scene.traverse((o) => {
    if (!o.isMesh) return;
    const isEyeOverlay = /EyeHighlight|EyeExtra|ReadingGlasses/i.test(o.name || '');
    o.castShadow = !isEyeOverlay;
    o.receiveShadow = !isEyeOverlay;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let mi = 0; mi < mats.length; mi++) {
      const m = mats[mi];
      if (!m) continue;
      // 已替換的服裝 PBR 材質：同步原始 MToon 材質最新烘焙貼圖／主題（支援同一隻貓即時換色、換布料）
      const meta = _pbrMeta.get(m);
      if (meta) {
        const src = meta.src;
        const style = pal?.outfit?.fabricStyle || 'academy';
        if (meta.map !== src.map || meta.style !== style) {
          configureClothPBR(m, src, meta.name, pal);
          meta.map = src.map; meta.style = style;
          m.needsUpdate = true;
        }
        continue;
      }
      if (!m.isMToonNodeMaterial && !m.isMToonMaterial && !('shadeColorFactor' in m)) continue;
      if (seen.has(m)) continue;
      seen.add(m);
      const n = m.name || '';

      // 1) 服裝 → MeshPhysicalNodeMaterial（正式 PBR，預設啟用）
      if (USE_PBR && m.isMToonNodeMaterial && !/Outline/i.test(n) && /Tops|Bottoms|Tie|AccessoryNeck|Shoes|CLOTH/i.test(n)) {
        const pbr = makeClothPBR(m, n, pal);
        if (Array.isArray(o.material)) o.material = o.material.map((x) => (x === m ? pbr : x));
        else o.material = pbr;
        continue;
      }

      // 1b) CR-0032：VRM 內建輪廓線（BackSide Outline 材質）3A 精調 — VRoid 原始換算後寬度僅約 0.00075m，幾乎看不見；
      // 統一放大 2 倍並依部位染成深色系（膚＝暖棕、髮＝深紫棕、服裝＝布料深蔭），補上賽璐璐動漫的立體剪影。
      if (m.isOutline) {
        if (outlineSeen.has(m)) continue;
        outlineSeen.add(m);
        const n = m.name || '';
        const isFaceO = /Face_00_SKIN/i.test(n), isBodyO = /Body_00_SKIN/i.test(n);
        const isHairO = /HairBack|HAIR/i.test(n);
        const isShoeO = /Shoes/i.test(n);
        const origW = Number(m.outlineWidthFactor) || 0;
        // 各部位輪廓線粗細：臉部維持纖細（避免下顎像畫了粗框）、身體與服裝略加粗形成 3A 賽璐璐剪影
        // CR-0033 大綱精簡：3A 動漫角色以光影與材質立體感為主，臉部幾乎不描黑框；身體／衣物僅留極細的暖色剪影
        const mul = isFaceO ? 0.18 : isBodyO ? 0.85 : isHairO ? 0.62 : isShoeO ? 1.05 : 0.82;
        const maxW = isFaceO ? 0.00042 : 0.0015;
        if (origW > 0 && typeof m.outlineWidthFactor === 'number') {
          m.outlineWidthFactor = Math.min(maxW, Math.max(origW * mul, isFaceO ? 0.0009 : 0.0010));
          outlineInfo.adjusted++;
        }
        let oc = '#2b2028';
        if (isFaceO) oc = '#b8705f';
        else if (isBodyO) oc = '#a56454';
        else if (isHairO) oc = pal?.patternType === 'tuxedo' ? '#161a2c' : '#3a241c';
        else if (isShoeO) oc = '#14121a';
        else if (/Tops|Bottoms|Tie|AccessoryNeck|CLOTH/i.test(n)) oc = pal?.outfit?.shade || '#1c2030';
        if (m.outlineColorFactor) {
          m.outlineColorFactor.set(oc);
          // 深色輪廓帶一點環境光混合，避免死黑
          if ('outlineLightingMixFactor' in m) m.outlineLightingMixFactor = 0.28;
        }
        outlineInfo.count++;
        if (outlineInfo.samples.length < 8) outlineInfo.samples.push({ name: n.split('_').pop(), mode: String(m.outlineWidthMode), origW: +origW.toFixed(5), newW: +(m.outlineWidthFactor || 0).toFixed(5), color: oc });
        m.needsUpdate = true;
        continue;
      }

      // 2) 膚質微表面法線（MToonNodeMaterial 原生 normalMap 節點）
      const isFaceSkin = /Face_00_SKIN/i.test(n);
      const isBodySkin = /Body_00_SKIN/i.test(n);
      if ((isFaceSkin || isBodySkin) && pbrReady && pbrTex.skin && 'normalMap' in m) {
        m.normalMap = pbrTex.skin.normal;
        if (m.normalScale) m.normalScale.set(MAT.skinNormal, MAT.skinNormal);
      }

      if (isFaceSkin) {
        m.emissiveNode = skinSssNode.add(skinSpecNode);
        if (m.shadeColorFactor) m.shadeColorFactor.set('#e4a698');
        if (typeof m.shadingToonyFactor === 'number') m.shadingToonyFactor = 0.64;
        if (typeof m.shadingShiftFactor === 'number') m.shadingShiftFactor = -0.008;
        if (m.parametricRimColorFactor) m.parametricRimColorFactor.set(MAT.skinRim);
        if (typeof m.parametricRimFresnelPowerFactor === 'number') m.parametricRimFresnelPowerFactor = MAT.skinRimPow;
        if (typeof m.parametricRimLiftFactor === 'number') m.parametricRimLiftFactor = 0.022;
        if (typeof m.rimLightingMixFactor === 'number') m.rimLightingMixFactor = 0.78;
      } else if (isBodySkin) {
        m.emissiveNode = skinSssNode.add(skinSpecNode);
        if (m.shadeColorFactor) m.shadeColorFactor.set('#dfa394');
        if (typeof m.shadingToonyFactor === 'number') m.shadingToonyFactor = 0.68;
        if (typeof m.shadingShiftFactor === 'number') m.shadingShiftFactor = 0.0;
        if (m.parametricRimColorFactor) m.parametricRimColorFactor.set('#ffe4d2');
        if (typeof m.parametricRimFresnelPowerFactor === 'number') m.parametricRimFresnelPowerFactor = 4.9;
        if (typeof m.parametricRimLiftFactor === 'number') m.parametricRimLiftFactor = 0.02;
        if (typeof m.rimLightingMixFactor === 'number') m.rimLightingMixFactor = 0.72;
      } else if (/HAIR/i.test(n) && !/HAIR_02/i.test(n)) {
        if (hasStrands) {
          // CR-0033：真髮絲層覆蓋在上；底層髮片壓暗成「內層髮束」，避免平面貼圖高光透出
          syncHairStrandMaterial(vrm, m.map);
          if (m.color) m.color.setScalar(0.62);
          m.emissiveNode = hairSpecNode.mul(0.07);
          if (typeof m.shadingShiftFactor === 'number') m.shadingShiftFactor = 0.06;
          if ('matcapTexture' in m) m.matcapTexture = null;
          m.needsUpdate = true;
          continue;
        }
        m.emissiveNode = hairSpecNode;
        if (pbrReady && pbrTex.hair && 'normalMap' in m) {
          m.normalMap = pbrTex.hair.normal;
          if (m.normalScale) m.normalScale.set(MAT.hairNormal, MAT.hairNormal);
        }
        // 髮絲陰影：暖棕玫瑰色調（虎斑／三花）或冷紫藍（黑白燕尾服），加深層次避免灰白
        if (m.shadeColorFactor) m.shadeColorFactor.set(pal?.patternType === 'tuxedo' ? '#6f6c86' : '#bd8a76');
        if (typeof m.shadingToonyFactor === 'number') m.shadingToonyFactor = 0.56;
        if (typeof m.shadingShiftFactor === 'number') m.shadingShiftFactor = -0.02;
        if ('matcapTexture' in m) {
          m.matcapTexture = hairMatcap;
          if (m.matcapFactor) m.matcapFactor.set(pal?.patternType === 'tuxedo' ? '#34374c' : '#2e251f');
        }
        if (m.parametricRimColorFactor) {
          m.parametricRimColorFactor.set(pal?.patternType === 'tuxedo' ? MAT.hairRimTux : '#ffe2c4');
        }
        if (typeof m.parametricRimFresnelPowerFactor === 'number') m.parametricRimFresnelPowerFactor = MAT.hairRimPow;
        // 深色（賓士）髮絲降低輪廓光抬升，避免整片後髮被冷藍光洗成淺灰藍
        if (typeof m.parametricRimLiftFactor === 'number') m.parametricRimLiftFactor = pal?.patternType === 'tuxedo' ? 0.02 : 0.042;
        if (typeof m.rimLightingMixFactor === 'number') m.rimLightingMixFactor = 0.8;
      } else if (/Tops|Bottoms|Tie|AccessoryNeck|Shoes|CLOTH/i.test(n)) {
        // 回退路徑（PBR 停用或貼圖不可用）：沿用 MToon 3A 精調
        if (q.get('spec') !== '0') m.emissiveNode = clothSpecNode;
        if (typeof m.shadingToonyFactor === 'number') m.shadingToonyFactor = 0.58;
        if (typeof m.shadingShiftFactor === 'number') m.shadingShiftFactor = -0.04;
        if ('matcapTexture' in m) {
          m.matcapTexture = clothMatcap;
          if (m.matcapFactor) m.matcapFactor.set(pal?.outfit?.fabricStyle === 'satin_lace' ? '#3e3c48' : '#1e1d24');
        }
        if (fabricNormalMap && /Tops|Bottoms/i.test(n) && 'normalMap' in m) {
          m.normalMap = fabricNormalMap;
          if (m.normalScale) m.normalScale.set(0.4, 0.4);
        }
        if (m.parametricRimColorFactor) m.parametricRimColorFactor.set('#d4ddf0');
        if (typeof m.parametricRimFresnelPowerFactor === 'number') m.parametricRimFresnelPowerFactor = 5.4;
        if (typeof m.parametricRimLiftFactor === 'number') m.parametricRimLiftFactor = 0.025;
      } else if (/EyeIris/i.test(n)) {
        if (q.get('spec') !== '0') m.emissiveNode = eyeSpecNode;
        if (typeof m.shadingToonyFactor === 'number') m.shadingToonyFactor = 0.45;
      }
      m.needsUpdate = true;
    }
  });
  vrm.scene.userData.__aaaOutline = outlineInfo;
}
