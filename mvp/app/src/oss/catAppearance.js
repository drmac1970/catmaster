// CR-0023：高顏值分件素體外觀系統（雙款 CC0 服飾＋真實貓照花紋 UV 烘焙＋寶石貓瞳＋花紋獨立貓尾）
// 100% 保留 v1.0.0 的流暢開源 VRM/VRMA/AIRI/wLipSync 架構，零底層網格修補。
import * as THREE from 'three';
import {
  CAT_PRESETS,
  PATTERN_META,
  DNA_META,
  OUTFIT_STYLES,
  inferPaletteKey,
  analyzeCatPhoto,
  analyzeCatPhotos,
  buildDnaBadges,
  buildSignatureSummary,
  applyDnaOverrides,
  defaultOutfitForGender,
  normalizeOutfitForGender,
  computeIdentityMatch,
  decodeCoatMap,
  rankIdentityMatches,
} from './catPhotoAnalyzer.js';
import {
  HAIR_STYLES,
  OUTFIT_THEMES,
  WARDROBE_OUTFIT_STYLES,
  loadWardrobeManifest,
  getHairStylesForGender,
  getOutfitStylesForGender,
  defaultHairForGender,
  normalizeHairStyle,
  normalizeOutfitTheme,
  normalizeWardrobeOutfit,
  autoPickWardrobeFromCat,
  resolveThemePalette,
  mountModularHair,
} from './characterStudioWardrobe.js';
import {
  BODY_PROFILES,
  AGE_PROFILES,
  normalizeBodyBuild,
  normalizeAgeStage,
  applyBodyAndAgeMorph,
  attachReadingGlasses,
} from './bodyAgeMorpher.js';
import {
  bakeJewelEyeIris,
  bakeJewelEyeHighlight,
  bakeEnhancedFace,
  bakePatternedHair,
  bakeCatInnerEar,
  bakeDressOutfit,
  bakeBlazerTops,
  bakeBlazerTie,
  bakeBlazerSkirt,
  bakeShoes,
  bakeCatTailTexture,
  bakeMaleBlazerTops,
  bakeMaleBlazerTie,
  bakeMaleTrousers,
  bakeMaleCasualTops,
  bakeCatEarOuterTexture,
  bakeFabricNormalMap,
} from './textureBaker.js';
import { enhanceMaterialsForAAA } from './aaaRenderer.js';

export { CAT_PRESETS, PATTERN_META, DNA_META, OUTFIT_STYLES, inferPaletteKey, analyzeCatPhoto, analyzeCatPhotos, buildDnaBadges, buildSignatureSummary, applyDnaOverrides, defaultOutfitForGender, normalizeOutfitForGender, computeIdentityMatch, decodeCoatMap, rankIdentityMatches };
export { BODY_PROFILES, AGE_PROFILES, normalizeBodyBuild, normalizeAgeStage, attachReadingGlasses };
export { HAIR_STYLES, OUTFIT_THEMES, WARDROBE_OUTFIT_STYLES, loadWardrobeManifest, getHairStylesForGender, getOutfitStylesForGender, defaultHairForGender, normalizeHairStyle, normalizeOutfitTheme, normalizeWardrobeOutfit, autoPickWardrobeFromCat, resolveThemePalette, mountModularHair };
export const extractCatPaletteFromImage = analyzeCatPhoto;

function setMtoonColor(mat, hexColor, hexShade, rimHex = null, rimPower = 3.5) {
  if (!mat) return;
  if (mat.color && hexColor) mat.color.set(hexColor);
  if (hexShade) {
    if (mat.shadeColorFactor) mat.shadeColorFactor.set(hexShade);
    if (mat.uniforms?.shadeColorFactor?.value) mat.uniforms.shadeColorFactor.value.set(hexShade);
  }
  if (rimHex && mat.parametricRimColorFactor) {
    mat.parametricRimColorFactor.set(rimHex);
    if (typeof mat.parametricRimFresnelPowerFactor === 'number') {
      mat.parametricRimFresnelPowerFactor = rimPower;
    }
    if (typeof mat.parametricRimLiftFactor === 'number') {
      mat.parametricRimLiftFactor = 0.08;
    }
  }
  mat.needsUpdate = true;
}

function setMatMap(mat, tex, stateList) {
  if (!mat || !tex) return;
  mat.map = tex;
  if ('shadeMultiplyTexture' in mat) mat.shadeMultiplyTexture = tex;
  if (mat.uniforms?.shadeMultiplyTexture) mat.uniforms.shadeMultiplyTexture.value = tex;
  if (mat.uniforms?.map) mat.uniforms.map.value = tex;
  mat.needsUpdate = true;
  stateList.push(tex);
}

// 將 CC0 HairSample_Female 的貓耳＋雙馬尾獨立網格與髮絲骨架無縫掛載到 Base_Female（學院西裝素體）的頭骨上
export function mountCatHairOntoBlazer(targetVrm, donorVrm) {
  const targetHead = targetVrm.humanoid?.getRawBoneNode?.('head');
  const donorHead = donorVrm.humanoid?.getRawBoneNode?.('head');
  if (!targetHead || !donorHead) return null;

  // 建立目標骨架名稱對照表
  const targetBonesByName = new Map();
  targetVrm.scene.traverse((o) => { if (o.isBone || o.name) targetBonesByName.set(o.name, o); });

  // 把 donorHead 底下所有頭髮子骨（J_Sec_Hair*）移掛到 targetHead 底下
  const movedHairBones = [];
  const donorChildren = donorHead.children.slice();
  for (const ch of donorChildren) {
    if (/hair/i.test(ch.name) || ch.isBone) {
      // 避開雙眼骨（左／右眼已存在於 targetHead）
      if (/eye/i.test(ch.name)) continue;
      targetHead.add(ch);
      ch.traverse((b) => {
        movedHairBones.push(b);
        targetBonesByName.set(b.name, b);
      });
    }
  }

  // 找出 Hair001.baked 網格並重新綁定骨骼到 targetHead + movedHairBones
  const mountedMeshes = [];
  const hairObjects = [];
  donorVrm.scene.traverse((o) => {
    if (o.isMesh && /hair/i.test(o.name)) hairObjects.push(o);
  });

  for (const mesh of hairObjects) {
    if (mesh.isSkinnedMesh && mesh.skeleton) {
      const origBones = mesh.skeleton.bones;
      const origInverses = mesh.skeleton.boneInverses;
      const newBones = origBones.map((b) => targetBonesByName.get(b.name) || targetHead);
      const newInverses = origInverses.map((inv) => inv.clone());
      targetVrm.scene.add(mesh);
      mesh.frustumCulled = false;
      mesh.bind(new THREE.Skeleton(newBones, newInverses), mesh.bindMatrix);
      mountedMeshes.push(mesh);
    } else {
      targetHead.add(mesh);
      mesh.frustumCulled = false;
      mountedMeshes.push(mesh);
    }
  }

  // 把 donor 的頭髮 SpringBone 關節接進 targetVrm.springBoneManager（保留真實雙馬尾擺動！）
  if (donorVrm.springBoneManager && targetVrm.springBoneManager) {
    const movedSet = new Set(movedHairBones);
    for (const joint of donorVrm.springBoneManager.joints) {
      if (movedSet.has(joint.bone)) {
        try { targetVrm.springBoneManager.addJoint(joint); } catch {}
      }
    }
    targetVrm.springBoneManager.setInitState?.();
  }

  return { mountedMeshes, movedHairBones };
}

// 準備分件素體材質索引並保存原始貼圖（不修改原貼圖，方便無限次熱切換與重繪）
export function prepareModularAppearance(vrm, outfitStyle = 'dress', hairHasBuiltinCatEars = false) {
  const mats = {
    hair01: [],
    hair02: [],
    hairBack: [],
    iris: [],
    highlight: [],
    face: [],
    brow: [],
    tops: [],
    tie: [],
    bottoms: [],
    shoes: [],
  };
  const origMaps = new Map();
  const seen = new Set();

  vrm.scene.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const n = m.name || '';
      if (m.map && !origMaps.has(m)) origMaps.set(m, m.map);

      if (hairHasBuiltinCatEars && /HAIR_02/i.test(n)) mats.hair02.push(m);
      else if (/HairBack/i.test(n)) mats.hairBack.push(m);
      else if (/HAIR/i.test(n)) mats.hair01.push(m);
      else if (/EyeIris/i.test(n)) mats.iris.push(m);
      else if (/EyeHighlight/i.test(n)) mats.highlight.push(m);
      else if (/Face_00_SKIN/i.test(n)) mats.face.push(m);
      else if (/FaceBrow/i.test(n)) mats.brow.push(m);
      else if (/Accessory_Tie|AccessoryNeck/i.test(n)) mats.tie.push(m);
      else if (/Bottoms/i.test(n)) mats.bottoms.push(m);
      else if (/Tops/i.test(n)) mats.tops.push(m);
      else if (/Shoes/i.test(n)) mats.shoes.push(m);
    }
  });

  // 臉部微潤色與高光星芒貼圖只需烘焙一次
  const staticTextures = [];
  for (const m of mats.face) {
    const faceTex = bakeEnhancedFace(origMaps.get(m));
    if (faceTex) setMatMap(m, faceTex, staticTextures);
    setMtoonColor(m, null, null, '#fff3e8', 4.8);
  }
  for (const m of mats.highlight) {
    const hiTex = bakeJewelEyeHighlight(origMaps.get(m));
    setMatMap(m, hiTex, staticTextures);
    setMtoonColor(m, '#ffffff', '#ffffff');
  }

  let dynamicTextures = [];
  function clearDynamic() {
    for (const t of dynamicTextures) t.dispose();
    dynamicTextures = [];
  }

  return {
    outfitStyle,
    mats,
    origMaps,
    clearDynamic,
    trackDynamic: (t) => dynamicTextures.push(t),
    dispose() {
      clearDynamic();
      for (const t of staticTextures) t.dispose();
      staticTextures.length = 0;
    },
  };
}

// CR-0025：將蒸餾出的「胖瘦體態（chubbiness）」與「大小比例（sizeScale）」安全映射到 VRM 骨架與身高
// 關鍵安全保證：首次記錄各骨骼基準縮放（__cmRestScales），重複切換絕不累加變形；X/Z 均勻橫向比例避免 VRMA 動作穿模。
export function applyBodyMorphFromDna(vrm, pal, outfitStyle = null) {
  return applyBodyAndAgeMorph(vrm, pal, outfitStyle);
}

// 套用完整貓咪外觀：真實貓毛花紋頭髮／貓耳＋寶石貓瞳＋高訂服飾＋花紋貓尾＋CR-0025 5 維 Cat DNA 體態與細節
export function applyCatAppearance(vrm, appearance, paletteOrKey, tail, ears = null, glasses = null, motion = null) {
  const basePal = typeof paletteOrKey === 'string'
    ? (CAT_PRESETS[paletteOrKey] || CAT_PRESETS.orange)
    : (paletteOrKey || CAT_PRESETS.orange);

  // 確保舊版 palette 結構也能平滑升級，並套用 CR-0027 高訂服裝主題色票
  const gender = basePal.gender === 'male' ? 'male' : basePal.gender === 'neutral' ? 'neutral' : 'female';
  const autoW = autoPickWardrobeFromCat(basePal, gender);
  const outfitTheme = basePal.outfitTheme ? normalizeOutfitTheme(basePal.outfitTheme) : autoW.outfitTheme;
  const hairStyle = basePal.hairStyle ? normalizeHairStyle(basePal.hairStyle, gender) : autoW.hairStyle;
  const resolvedOutfit = resolveThemePalette({ ...basePal, outfitTheme });
  const pal = {
    ...CAT_PRESETS[inferPaletteKey(basePal)],
    ...basePal,
    gender,
    hairStyle,
    outfitTheme,
    hairSculpt: HAIR_STYLES[hairStyle]?.sculptProfile || 'none',
    outfit: resolvedOutfit,
  };
  if (basePal.tops && !basePal.outfit?.main) pal.outfit.main = basePal.tops;
  if (basePal.topsShade && !basePal.outfit?.shade) pal.outfit.shade = basePal.topsShade;

  appearance.clearDynamic();
  const { mats, origMaps, outfitStyle } = appearance;
  const tracked = [];

  // 1) 頭髮與貓耳真實花紋烘焙
  for (const m of mats.hair01) {
    const hairTex = bakePatternedHair(origMaps.get(m), pal);
    setMatMap(m, hairTex, tracked);
    const rimCol = pal.patternType === 'tuxedo' ? '#c9d3e8' : '#ffe8c8';
    setMtoonColor(m, '#ffffff', '#c8c4d0', rimCol, 3.4);
  }
  for (const m of mats.hair02) {
    const earTex = bakeCatInnerEar(origMaps.get(m), pal);
    setMatMap(m, earTex, tracked);
    setMtoonColor(m, '#ffffff', '#e6cdd2', '#ffeef2', 4.0);
  }
  for (const m of mats.hairBack) {
    if (pal?.catDna?.coatMap?.rgba) {
      // CR-0032：照片貓人的後髮也投影真實毛色拓撲（狼尾／長髮背面不再只有單一平塗主色）
      const backTex = bakePatternedHair(origMaps.get(m), pal);
      setMatMap(m, backTex, tracked);
      setMtoonColor(m, '#ffffff', pal.patternType === 'tuxedo' ? '#6f6c86' : '#c08f7c', pal.patternType === 'tuxedo' ? '#c9d3e8' : '#ffe2c4', 3.6);
    } else {
      setMtoonColor(m, pal.primaryColor || pal.hair || '#3a2216', pal.secondaryColor || '#1e1612');
    }
  }

  // 2) 寶石感貓瞳重繪（含瞳孔神態 slit / wide / balanced）＋ 依胖瘦微調臉頰圓潤腮紅
  const eyeHex = pal.eyeColor || pal.iris || '#28c96b';
  for (const m of mats.iris) {
    const irisTex = bakeJewelEyeIris(origMaps.get(m), eyeHex, pal);
    setMatMap(m, irisTex, tracked);
    setMtoonColor(m, '#ffffff', '#dce4f0');
  }
  for (const m of mats.highlight) {
    const hiTex = bakeJewelEyeHighlight(origMaps.get(m), pal);
    setMatMap(m, hiTex, tracked);
    setMtoonColor(m, '#ffffff', '#ffffff');
  }
  for (const m of mats.face) {
    const faceTex = bakeEnhancedFace(origMaps.get(m), pal);
    if (faceTex) setMatMap(m, faceTex, tracked);
  }
  const ageStage = normalizeAgeStage(pal?.catDna?.ageStage);
  for (const m of mats.brow) {
    if (ageStage === 'senior') setMtoonColor(m, '#d2d6e0', '#9aa0ae');
    else if (ageStage === 'middle') setMtoonColor(m, '#58443a', '#3a2c26');
    else setMtoonColor(m, '#ffffff', '#d8d0cc');
  }

  // 3) 高訂服飾 UV 烘焙（6 款 CC0 素體 × 6 大高訂布料主題）
  const bakerKind = WARDROBE_OUTFIT_STYLES[outfitStyle]?.bakerKind || outfitStyle;
  if (bakerKind === 'male_blazer') {
    for (const m of mats.tops) {
      const tTex = bakeMaleBlazerTops(origMaps.get(m), pal);
      setMatMap(m, tTex, tracked);
      setMtoonColor(m, '#ffffff', '#cbd0de', '#fff8ec', 4.2);
    }
    for (const m of mats.tie) {
      const tieTex = bakeMaleBlazerTie(origMaps.get(m), pal);
      setMatMap(m, tieTex, tracked);
      setMtoonColor(m, '#ffffff', '#c8c0cc', '#ffe8b8', 3.6);
    }
    for (const m of mats.bottoms) {
      const trTex = bakeMaleTrousers(origMaps.get(m), pal);
      setMatMap(m, trTex, tracked);
      setMtoonColor(m, '#ffffff', '#c2c6d4', '#f2f4fa', 4.4);
    }
  } else if (bakerKind === 'male_casual') {
    for (const m of mats.tops) {
      const tTex = bakeMaleCasualTops(origMaps.get(m), pal);
      setMatMap(m, tTex, tracked);
      setMtoonColor(m, '#ffffff', '#cbd0de', '#fff8ec', 4.2);
    }
    for (const m of mats.bottoms) {
      const trTex = bakeMaleTrousers(origMaps.get(m), pal);
      setMatMap(m, trTex, tracked);
      setMtoonColor(m, '#ffffff', '#c2c6d4', '#f2f4fa', 4.4);
    }
  } else if (bakerKind === 'blazer') {
    for (const m of mats.tops) {
      const tTex = bakeBlazerTops(origMaps.get(m), pal);
      setMatMap(m, tTex, tracked);
      setMtoonColor(m, '#ffffff', '#cdd2e0', '#fff8ec', 4.2);
    }
    for (const m of mats.tie) {
      const tieTex = bakeBlazerTie(origMaps.get(m), pal);
      setMatMap(m, tieTex, tracked);
      setMtoonColor(m, '#ffffff', '#c8c0cc', '#ffe8b8', 3.6);
    }
    for (const m of mats.bottoms) {
      const skTex = bakeBlazerSkirt(origMaps.get(m), pal);
      setMatMap(m, skTex, tracked);
      setMtoonColor(m, '#ffffff', '#c6c9d8', '#fff5e4', 4.2);
    }
  } else {
    for (const m of mats.tops) {
      const dTex = bakeDressOutfit(origMaps.get(m), pal);
      setMatMap(m, dTex, tracked);
      setMtoonColor(m, '#ffffff', '#cfd3e0', '#fff6e8', 4.2);
    }
  }

  // 4) 精品短靴／學院樂福鞋
  for (const m of mats.shoes) {
    const shTex = bakeShoes(origMaps.get(m), pal);
    setMatMap(m, shTex, tracked);
    setMtoonColor(m, '#ffffff', '#b8b4bc', '#f0e2c8', 4.0);
  }

  for (const t of tracked) appearance.trackDynamic(t);

  // 5) CR-0026：套用 6 維 Cat DNA 真實 3D 體積體型＋年齡頭身比＋3D 老花眼鏡＋動作體態防穿模＋貓尾貓耳
  // CR-0028：3A 動漫遊戲級 MToon 材質精調（暖桃陰影＋髮絲天使光環 MatCap＋布料微凹凸法線＋軟陰影）
  const fabricNormal = bakeFabricNormalMap(pal.outfit?.fabricStyle || 'academy');
  enhanceMaterialsForAAA(vrm, pal, fabricNormal);

  pal.outfitStyle = outfitStyle;
  const morphInfo = applyBodyMorphFromDna(vrm, pal, outfitStyle);
  appearance.lastMorphInfo = morphInfo; // CR-0036：提供後續只更新姿勢輪廓（不重烘焙貼圖）使用
  if (glasses) glasses.setVisible(!!morphInfo?.glasses, pal);
  if (motion?.setPostureProfile) motion.setPostureProfile(morphInfo);
  if (tail) tail.setPattern(pal);
  if (ears) ears.setPattern(pal);

  return pal;
}

// 掛在骨盆（hips）後方的 6 節花紋獨立擺動貓尾（世界空間校正 +Z 恆指向身後，絕不穿裙或向前刺出）
export function attachCatTail(vrm) {
  const hipsRaw = vrm.humanoid?.getRawBoneNode?.('hips') || vrm.humanoid?.getNormalizedBoneNode?.('hips');
  if (!hipsRaw) return null;

  vrm.scene.updateMatrixWorld(true);
  const hipsWorld = new THREE.Vector3();
  hipsRaw.getWorldPosition(hipsWorld);
  // 角色世界空間背面 (-Z) 與上方 (+Y) 轉到 hipsRaw 局部空間
  const backWorld = hipsWorld.clone().add(new THREE.Vector3(0, 0, -1));
  const backLocal = hipsRaw.worldToLocal(backWorld).normalize();
  const upWorld = hipsWorld.clone().add(new THREE.Vector3(0, 1, 0));
  const upLocal = hipsRaw.worldToLocal(upWorld).normalize();

  const root = new THREE.Group();
  root.name = 'CatMaster_IndependentTail';
  // 放在骨盆後緣偏下、明確在裙擺後方
  const anchorOffset = backLocal.clone().multiplyScalar(0.115).add(upLocal.clone().multiplyScalar(-0.045));
  root.position.copy(anchorOffset);

  // 建立局部正交基底：+Z 嚴格指向身後、+Y 指向上方
  const rightLocal = new THREE.Vector3().crossVectors(upLocal, backLocal).normalize();
  const orthoUp = new THREE.Vector3().crossVectors(backLocal, rightLocal).normalize();
  const basis = new THREE.Matrix4().makeBasis(rightLocal, orthoUp, backLocal);
  root.quaternion.setFromRotationMatrix(basis);
  hipsRaw.add(root);

  const SEGS = 6;
  const segLen = 0.095;
  const radii = [0.025, 0.024, 0.022, 0.020, 0.018, 0.015, 0.011];
  // 優雅向後延伸並微微上揚、略向右側擺出（正面視角也能在身後看見可愛花紋貓尾！）
  const basePitch = [0.22, 0.14, -0.02, -0.18, -0.24, -0.16];
  const baseYaw = [0.18, 0.16, 0.12, 0.08, 0.05, 0.02];

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.02,
  });

  const pivots = [];
  const segMeshes = [];
  const geometries = [];
  let parent = root;
  let currentTex = null;
  let tailTemp = 'gentle';
  let tailAge = 'young';
  const baseAnchor = anchorOffset.clone();

  for (let i = 0; i < SEGS; i++) {
    const piv = new THREE.Group();
    if (i > 0) piv.position.set(0, 0, segLen); // 沿 +Z 向身後延伸
    piv.rotation.x = basePitch[i];
    piv.rotation.y = baseYaw[i];
    parent.add(piv);
    pivots.push(piv);

    const geom = new THREE.CylinderGeometry(radii[i + 1], radii[i], segLen * 1.08, 16, 1, false);
    const uv = geom.attributes.uv;
    const v0 = i / SEGS;
    const v1 = (i + 1) / SEGS;
    for (let k = 0; k < uv.count; k++) {
      const origV = uv.getY(k);
      uv.setY(k, v0 + origV * (v1 - v0));
    }
    uv.needsUpdate = true;

    // 讓 Cylinder 的 +Y（頂端）轉向 +Z（身後）
    geom.rotateX(Math.PI / 2);
    geom.translate(0, 0, segLen * 0.5);
    geometries.push(geom);

    const mesh = new THREE.Mesh(geom, tailMat);
    mesh.frustumCulled = false;
    piv.add(mesh);
    segMeshes.push(mesh);
    parent = piv;
  }

  const tipGeom = new THREE.SphereGeometry(radii[SEGS] * 1.18, 14, 12);
  const tipUv = tipGeom.attributes.uv;
  for (let k = 0; k < tipUv.count; k++) tipUv.setY(k, 0.98);
  tipUv.needsUpdate = true;
  geometries.push(tipGeom);

  const tipMesh = new THREE.Mesh(tipGeom, tailMat);
  tipMesh.position.set(0, 0, segLen);
  tipMesh.frustumCulled = false;
  pivots[SEGS - 1].add(tipMesh);

  let phase = 0;
  return {
    root,
    pivots,
    setPattern(pal) {
      if (currentTex) currentTex.dispose();
      currentTex = bakeCatTailTexture(pal);
      tailMat.map = currentTex;
      tailMat.color.set('#ffffff');
      const dna = pal?.catDna || {};
      const fluff = typeof dna.fluffiness === 'number' ? dna.fluffiness : 0.5;
      const chub = typeof dna.chubbiness === 'number' ? dna.chubbiness : 0;
      tailTemp = dna.temperament || 'gentle';
      tailAge = normalizeAgeStage(dna.ageStage);
      const build = normalizeBodyBuild(dna.bodyBuild, dna.chubbiness);
      const backPush = build === 'plump' ? 0.052 : build === 'chubby' ? 0.026 : 0;
      root.position.copy(baseAnchor).addScaledVector(backLocal, backPush);
      // 長毛蓬鬆貓尾粗度達 1.46x、短毛瘦貓尾修長 0.84x（視覺差異極明顯！）
      const thickScale = Math.max(0.82, Math.min(1.48, 0.84 + fluff * 0.56 + chub * 0.10));
      for (const m of segMeshes) m.scale.set(thickScale, thickScale, 1.0);
      tipMesh.scale.setScalar(thickScale);
      tailMat.roughness = fluff > 0.65 ? 0.88 : fluff < 0.38 ? 0.54 : 0.72;
      tailMat.needsUpdate = true;
    },
    setColor(baseHex, tipHex) {
      this.setPattern({ patternType: 'solid', primaryColor: baseHex, accentColor: tipHex });
    },
    update(dt, { speaking = false, emotion = 'neutral', motion = 'idle', energy = 1.0, happy = false } = {}) {
      const isHappy = happy || emotion === 'happy' || motion === 'happy';
      const ageMul = tailAge === 'senior' ? 0.76 : tailAge === 'kitten' ? 1.18 : 1.0;
      const tempSpeed = (tailTemp === 'playful' ? 1.32 : tailTemp === 'clingy' ? 1.18 : tailTemp === 'cool' ? 0.68 : 0.95) * ageMul;
      const tempAmp = tailTemp === 'playful' ? 1.25 : tailTemp === 'clingy' ? 1.15 : tailTemp === 'cool' ? 0.68 : 0.95;
      const tempLift = tailTemp === 'clingy' ? -0.10 : tailTemp === 'cool' ? 0.08 : 0;
      const speed = (isHappy || motion === 'walk' ? 3.8 : speaking ? 2.8 : 1.75) * tempSpeed * Math.max(0.7, energy);
      const amp = (isHappy ? 0.22 : motion === 'walk' ? 0.17 : speaking ? 0.14 : 0.10) * tempAmp;
      phase += Math.min(0.05, dt) * speed;
      for (let i = 0; i < SEGS; i++) {
        const lag = i * 0.55;
        const gain = 0.45 + (i / SEGS) * 0.95;
        pivots[i].rotation.y = baseYaw[i] + Math.sin(phase - lag) * amp * gain;
        pivots[i].rotation.x = basePitch[i] + tempLift + Math.cos(phase * 0.7 - lag) * (amp * 0.32) * gain;
      }
    },
    dispose() {
      root.parent?.remove(root);
      if (currentTex) currentTex.dispose();
      for (const g of geometries) g.dispose();
      tailMat.dispose();
    },
  };
}


// 男生素體專用：掛在頭骨（head）上的立體動漫獨立 3D 貓耳（含外耳真實貓毛花紋＋內耳柔粉絨毛＋自然微抖）
export function attachCatEars(vrm) {
  const headRaw = vrm.humanoid?.getRawBoneNode?.('head') || vrm.humanoid?.getNormalizedBoneNode?.('head');
  if (!headRaw) return null;

  vrm.scene.updateMatrixWorld(true);
  const headWorld = new THREE.Vector3();
  headRaw.getWorldPosition(headWorld);
  const upLocal = headRaw.worldToLocal(headWorld.clone().add(new THREE.Vector3(0, 1, 0))).normalize();
  const fwdLocal = headRaw.worldToLocal(headWorld.clone().add(new THREE.Vector3(0, 0, 1))).normalize();
  const rightLocal = new THREE.Vector3().crossVectors(upLocal, fwdLocal).normalize();
  const orthoUp = new THREE.Vector3().crossVectors(fwdLocal, rightLocal).normalize();

  const root = new THREE.Group();
  root.name = 'CatMaster_IndependentEars';
  const basis = new THREE.Matrix4().makeBasis(rightLocal, orthoUp, fwdLocal);
  root.quaternion.setFromRotationMatrix(basis);
  headRaw.add(root);

  // 圓潤微尖的動漫貓耳外殼幾何（略微扁平、尖端微向後傾）
  const outerGeom = new THREE.ConeGeometry(0.044, 0.098, 20, 4, false);
  outerGeom.scale(0.95, 1.0, 0.52);
  outerGeom.translate(0, 0.046, 0);
  // 調整 UV v 軸：0=耳根 -> 1=耳尖
  const uv = outerGeom.attributes.uv;
  const pos = outerGeom.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, Math.max(0, Math.min(1, pos.getY(i) / 0.098)));
  }
  uv.needsUpdate = true;

  // 內耳柔粉／奶油凹面片
  const innerGeom = new THREE.ConeGeometry(0.027, 0.072, 16, 1, false);
  innerGeom.scale(0.88, 1.0, 0.25);
  innerGeom.translate(0, 0.036, 0.0145);

  // CR-0025：左右雙耳獨立材質，支援真實左右不對稱毛色／斑塊、摺耳造型（folded）與蓬鬆度調整
  const leftOuterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.02 });
  const rightOuterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.02 });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xf4b6c0, roughness: 0.80, metalness: 0.0 });

  const makeEar = (side, mat) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.074, 0.172, 0.012);
    piv.rotation.set(0.14, side * -0.18, side * -0.34);
    const outM = new THREE.Mesh(outerGeom, mat);
    const inM = new THREE.Mesh(innerGeom, innerMat);
    outM.frustumCulled = false;
    inM.frustumCulled = false;
    piv.add(outM, inM);
    root.add(piv);
    return piv;
  };

  const leftEar = makeEar(-1, leftOuterMat);
  const rightEar = makeEar(1, rightOuterMat);
  let leftTex = null, rightTex = null;
  let phase = 0;
  let earBaseZ = 0.34;
  let earTemp = 'gentle';

  return {
    root,
    setPattern(pal) {
      if (leftTex) leftTex.dispose();
      if (rightTex) rightTex.dispose();
      leftTex = bakeCatEarOuterTexture(pal, 'left');
      rightTex = bakeCatEarOuterTexture(pal, 'right');
      leftOuterMat.map = leftTex;
      rightOuterMat.map = rightTex;
      leftOuterMat.needsUpdate = true;
      rightOuterMat.needsUpdate = true;

      const dna = pal?.catDna || {};
      const folded = dna.earShape === 'folded';
      const fluff = typeof dna.fluffiness === 'number' ? dna.fluffiness : 0.5;
      earTemp = dna.temperament || 'gentle';

      // 摺耳貓（Scottish Fold）耳型：更圓潤低垂貼合頭側並微微前傾，立耳貓則高挺俏皮
      if (folded) {
        earBaseZ = 0.86;
        leftEar.position.set(-0.086, 0.158, 0.020);
        rightEar.position.set(0.086, 0.158, 0.020);
        leftEar.rotation.set(0.46, 0.24, earBaseZ);
        rightEar.rotation.set(0.46, -0.24, -earBaseZ);
        const fScale = 0.96 + fluff * 0.18;
        leftEar.scale.set(1.12 * fScale, 0.72 * fScale, 1.18);
        rightEar.scale.set(1.12 * fScale, 0.72 * fScale, 1.18);
      } else {
        earBaseZ = 0.34;
        leftEar.position.set(-0.074, 0.172, 0.012);
        rightEar.position.set(0.074, 0.172, 0.012);
        leftEar.rotation.set(0.14, 0.18, earBaseZ);
        rightEar.rotation.set(0.14, -0.18, -earBaseZ);
        const fScale = 0.92 + fluff * 0.22;
        leftEar.scale.set(fScale, 0.95 + fluff * 0.12, 1.0);
        rightEar.scale.set(fScale, 0.95 + fluff * 0.12, 1.0);
      }

      const innerCol = pal.patternType === 'white' ? '#f7b8c8'
        : pal.patternType === 'point' ? '#c9a69a'
        : pal.patternType === 'black' || pal.patternType === 'tuxedo' ? '#e8b4c0'
        : '#f2b8b6';
      innerMat.color.set(innerCol);
      innerMat.needsUpdate = true;
    },
    update(dt, emotion = 'neutral') {
      const rate = earTemp === 'playful' ? 2.2 : earTemp === 'cool' ? 0.9 : 1.5;
      phase += dt * (emotion === 'happy' ? 3.2 : rate);
      const amp = (emotion === 'happy' ? 0.08 : 0.028) * (earTemp === 'cool' ? 0.65 : 1.0);
      const twitch = Math.pow(Math.max(0, Math.sin(phase * 0.7)), 14) * (earTemp === 'playful' ? 0.18 : 0.12);
      leftEar.rotation.z = earBaseZ + Math.sin(phase) * amp + twitch;
      rightEar.rotation.z = -earBaseZ - Math.sin(phase + 0.5) * amp;
    },
    dispose() {
      root.parent?.remove(root);
      outerGeom.dispose();
      innerGeom.dispose();
      if (leftTex) leftTex.dispose();
      if (rightTex) rightTex.dispose();
      leftOuterMat.dispose();
      rightOuterMat.dispose();
      innerMat.dispose();
    },
  };
}
