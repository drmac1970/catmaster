// CatMaster CR-0028 (v1.6.0)：全身勻稱 3D 骨骼段徑向體積形變引擎（4 大體型 × 4 大年齡風格）＋ 3D 復古金絲老花眼鏡
// 核心設計原則：
// 1. 保留原始 position 基準緩衝（依 BufferAttribute 去重），每次切換皆從基準重算，絕不累加變形！
// 2. 以 skeleton.boneInverses 反推真實骨骼段中心軸（雙臂肩→肘→腕、雙腿髖→膝→踝、脖頸與頭臉），讓胖瘦體型從圓臉雙下巴、肩臂到大小腿「全身勻稱長肉」，徹底告別「只有肚子大、手腳臉仍瘦」的失衡感！
// 3. 皮膚與外層衣物套用同一平滑 C∞ 連續 3D 體積位移場，外層衣物加 +3.8% 安全餘量，頭髮同步外擴包裹圓臉，100% 零穿模。
// 4. 完全保留 @pixiv/three-vrm 原生 54~56 個臉部表情 Morph Targets 與動漫臉部客製法線。
import * as THREE from 'three';

export const BODY_PROFILES = {
  slender: {
    id: 'slender',
    label: '纖瘦骨感',
    shortLabel: '纖瘦',
    chubbiness: -0.78,
    torsoX: -0.14,
    torsoZ: -0.12,
    bellyFwd: -0.012,
    hipX: -0.12,
    hipZ: -0.10,
    armRadial: -0.16,
    legRadial: -0.16,
    neckRadial: -0.10,
    cheekOutX: -0.08,
    cheekFwd: -0.003,
    jawRound: -0.004,
    doubleChin: 0.0,
    armAbduct: 0.0,
  },
  standard: {
    id: 'standard',
    label: '標準勻稱',
    shortLabel: '標準',
    chubbiness: 0.0,
    torsoX: 0.0,
    torsoZ: 0.0,
    bellyFwd: 0.0,
    hipX: 0.0,
    hipZ: 0.0,
    armRadial: 0.0,
    legRadial: 0.0,
    neckRadial: 0.0,
    cheekOutX: 0.0,
    cheekFwd: 0.0,
    jawRound: 0.0,
    doubleChin: 0.0,
    armAbduct: 0.0,
  },
  chubby: {
    id: 'chubby',
    label: '圓潤肥胖',
    shortLabel: '圓潤肥胖',
    chubbiness: 0.58,
    torsoX: 0.22,
    torsoZ: 0.22,
    bellyFwd: 0.038,
    hipX: 0.20,
    hipZ: 0.20,
    armRadial: 0.30,
    legRadial: 0.32,
    neckRadial: 0.24,
    cheekOutX: 0.21,
    cheekFwd: 0.012,
    jawRound: 0.013,
    doubleChin: 0.011,
    armAbduct: 0.10,
  },
  plump: {
    id: 'plump',
    label: '臃腫大胖貓',
    shortLabel: '臃腫大胖',
    chubbiness: 0.96,
    torsoX: 0.33,
    torsoZ: 0.32,
    bellyFwd: 0.058,
    hipX: 0.28,
    hipZ: 0.28,
    armRadial: 0.46,
    legRadial: 0.48,
    neckRadial: 0.36,
    cheekOutX: 0.33,
    cheekFwd: 0.018,
    jawRound: 0.020,
    doubleChin: 0.017,
    armAbduct: 0.16,
  },
};

export const AGE_PROFILES = {
  kitten: {
    id: 'kitten',
    label: '幼童小奶貓',
    shortLabel: '幼童',
    heightMul: 0.76,
    headScale: 1.24,
    legScaleY: 0.92,
    torsoScaleY: 0.94,
    eyeScale: 1.09,
    babyCheekX: 0.15,
    babyJawRound: 0.011,
    matureTorsoX: 0.0,
    matureBellyFwd: 0.0,
    spinePitch: 0.0,
    chestPitch: 0.0,
    motionTimeScale: 1.08,
    voiceSpeed: 1.08,
    glasses: false,
  },
  young: {
    id: 'young',
    label: '青春少年',
    shortLabel: '青年',
    heightMul: 1.00,
    headScale: 1.00,
    legScaleY: 1.00,
    torsoScaleY: 1.00,
    eyeScale: 1.00,
    babyCheekX: 0.0,
    babyJawRound: 0.0,
    matureTorsoX: 0.0,
    matureBellyFwd: 0.0,
    spinePitch: 0.0,
    chestPitch: 0.0,
    motionTimeScale: 1.00,
    voiceSpeed: 1.00,
    glasses: false,
  },
  middle: {
    id: 'middle',
    label: '成熟中年',
    shortLabel: '中年',
    heightMul: 1.02,
    headScale: 0.95,
    legScaleY: 1.00,
    torsoScaleY: 1.02,
    eyeScale: 0.97,
    babyCheekX: 0.0,
    babyJawRound: 0.0,
    matureTorsoX: 0.065,
    matureBellyFwd: 0.012,
    spinePitch: 0.012,
    chestPitch: 0.008,
    motionTimeScale: 0.96,
    voiceSpeed: 0.96,
    glasses: false,
  },
  senior: {
    id: 'senior',
    label: '慈祥老年',
    shortLabel: '老年',
    heightMul: 0.94,
    headScale: 0.97,
    legScaleY: 0.97,
    torsoScaleY: 0.97,
    eyeScale: 0.96,
    babyCheekX: 0.0,
    babyJawRound: 0.0,
    matureTorsoX: 0.03,
    matureBellyFwd: 0.008,
    spinePitch: 0.068,
    chestPitch: 0.045,
    motionTimeScale: 0.85,
    voiceSpeed: 0.88,
    glasses: true,
  },
};

export function normalizeBodyBuild(rawBuild, chubbiness) {
  if (rawBuild === 'plump') return 'plump';
  if (rawBuild === 'chubby' || rawBuild === 'stocky') return 'chubby';
  if (rawBuild === 'slender') return 'slender';
  if (rawBuild === 'standard') return 'standard';
  if (typeof chubbiness === 'number') {
    if (chubbiness >= 0.72) return 'plump';
    if (chubbiness >= 0.28) return 'chubby';
    if (chubbiness <= -0.22) return 'slender';
  }
  return 'standard';
}

export function normalizeAgeStage(rawAge) {
  if (rawAge === 'kitten' || rawAge === 'young' || rawAge === 'middle' || rawAge === 'senior') return rawAge;
  return 'young';
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function gauss(d, sigma) {
  const r = d / (sigma || 1e-4);
  return Math.exp(-(r * r));
}

// 計算空間點 P 到線段 A→B 的最近點與垂足徑向向量（零記憶體配置，適合頂點迴圈）
function projectToSegment(px, py, pz, a, b, out) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  const rx = px - cx;
  const ry = py - cy;
  const rz = pz - cz;
  out.t = t;
  out.cx = cx; out.cy = cy; out.cz = cz;
  out.rx = rx; out.ry = ry; out.rz = rz;
  out.distSq = rx * rx + ry * ry + rz * rz;
}

function isProceduralNode(obj) {
  let cur = obj;
  while (cur) {
    if (
      cur.name === 'CatMaster_IndependentTail' ||
      cur.name === 'CatMaster_IndependentEars' ||
      cur.name === 'CatMaster_ReadingGlasses'
    ) return true;
    cur = cur.parent;
  }
  return false;
}

function classifyMaterial(matName = '') {
  if (/Face_00_SKIN/i.test(matName)) return 2; // 臉部皮膚
  if (/EyeIris|EyeWhite|EyeHighlight|EyeExtra|FaceEyeline|FaceEyelash|FaceBrow|FaceMouth/i.test(matName)) return 3; // 五官
  if (/HAIR/i.test(matName)) return 4; // 頭髮
  if (/Tops|Bottoms|Tie|Shoes|CLOTH/i.test(matName)) return 1; // 外層服飾
  if (/Body_00_SKIN/i.test(matName)) return 0; // 身體皮膚
  return 1;
}

// 首次初始化：透過 skeleton.boneInverses 反推精準的綁定姿勢骨骼座標與完整四肢骨段
function ensureMorphCache(vrm) {
  if (vrm.scene.userData.__cmVolMorphCache) return vrm.scene.userData.__cmVolMorphCache;

  const boneBindPos = new Map();
  const invMat = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();

  vrm.scene.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton || isProceduralNode(o)) return;
    const bones = o.skeleton.bones;
    const inverses = o.skeleton.boneInverses;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      if (!b || boneBindPos.has(b)) continue;
      invMat.copy(inverses[i]).invert();
      tmpV.setFromMatrixPosition(invMat);
      boneBindPos.set(b, tmpV.clone());
    }
  });

  const getBindPos = (humanoidName) => {
    const raw = vrm.humanoid?.getRawBoneNode?.(humanoidName);
    if (raw && boneBindPos.has(raw)) return boneBindPos.get(raw);
    const norm = vrm.humanoid?.getNormalizedBoneNode?.(humanoidName);
    if (norm && boneBindPos.has(norm)) return boneBindPos.get(norm);
    return null;
  };

  // 去重快取所有原生幾何 BufferAttribute 與每個頂點的材質分類
  const attrMap = new Map();
  let faceMinY = 99, faceMaxY = -99, faceMinZ = 99, faceMaxZ = -99;

  vrm.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || isProceduralNode(o)) return;
    const posAttr = o.geometry.attributes.position;
    let entry = attrMap.get(posAttr);
    if (!entry) {
      entry = {
        posAttr,
        origPos: new Float32Array(posAttr.array),
        hairOffsetY: o.userData?.__cmHairOffsetY || 0,
        vClass: new Uint8Array(posAttr.count),
        vClassSet: new Uint8Array(posAttr.count),
        geoms: new Set(),
      };
      attrMap.set(posAttr, entry);
    }
    entry.geoms.add(o.geometry);

    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = o.geometry.groups?.length
      ? o.geometry.groups
      : [{ start: 0, count: o.geometry.index ? o.geometry.index.count : posAttr.count, materialIndex: 0 }];
    const idx = o.geometry.index;

    for (const grp of groups) {
      const m = mats[grp.materialIndex] || mats[0];
      const cls = classifyMaterial(m?.name || '');
      const end = grp.start + grp.count;
      for (let k = grp.start; k < end; k++) {
        const vi = idx ? idx.getX(k) : k;
        if (vi < 0 || vi >= posAttr.count) continue;
        if (!entry.vClassSet[vi]) {
          entry.vClass[vi] = cls;
          entry.vClassSet[vi] = 1;
        } else if (cls === 3 || (cls === 2 && entry.vClass[vi] !== 3)) {
          entry.vClass[vi] = cls;
        } else if (cls === 0 && entry.vClass[vi] === 1) {
          entry.vClass[vi] = 0;
        }
        if (cls === 2) {
          const vy = entry.origPos[vi * 3 + 1];
          const vz = entry.origPos[vi * 3 + 2];
          if (vy < faceMinY) faceMinY = vy;
          if (vy > faceMaxY) faceMaxY = vy;
          if (vz < faceMinZ) faceMinZ = vz;
          if (vz > faceMaxZ) faceMaxZ = vz;
        }
      }
    }
  });

  const hipsP = getBindPos('hips') || new THREE.Vector3(0, 0.95, 0);
  const chestP = getBindPos('chest') || getBindPos('spine') || new THREE.Vector3(0, 1.24, 0);
  const neckP = getBindPos('neck') || new THREE.Vector3(0, 1.44, 0);
  const headP = getBindPos('head') || new THREE.Vector3(0, 1.50, 0);
  const lEyeP = getBindPos('leftEye');

  // 精準左右上肢與下肢綁定骨段（支援 T-pose 與 A-pose！）
  const lSh = getBindPos('leftShoulder') || new THREE.Vector3(0.06, 1.36, 0);
  const rSh = getBindPos('rightShoulder') || new THREE.Vector3(-lSh.x, lSh.y, lSh.z);
  const lUA = getBindPos('leftUpperArm') || new THREE.Vector3(0.13, 1.34, 0);
  const rUA = getBindPos('rightUpperArm') || new THREE.Vector3(-lUA.x, lUA.y, lUA.z);
  const lLA = getBindPos('leftLowerArm') || new THREE.Vector3(lUA.x + Math.sign(lUA.x || 1) * 0.22, lUA.y - 0.02, lUA.z);
  const rLA = getBindPos('rightLowerArm') || new THREE.Vector3(-lLA.x, lLA.y, lLA.z);
  const lHd = getBindPos('leftHand') || new THREE.Vector3(lLA.x + Math.sign(lUA.x || 1) * 0.22, lLA.y - 0.02, lLA.z);
  const rHd = getBindPos('rightHand') || new THREE.Vector3(-lHd.x, lHd.y, lHd.z);

  const lUL = getBindPos('leftUpperLeg') || new THREE.Vector3(0.085, 0.88, 0);
  const rUL = getBindPos('rightUpperLeg') || new THREE.Vector3(-lUL.x, lUL.y, lUL.z);
  const lLL = getBindPos('leftLowerLeg') || new THREE.Vector3(lUL.x, 0.48, lUL.z);
  const rLL = getBindPos('rightLowerLeg') || new THREE.Vector3(-lLL.x, lLL.y, lLL.z);
  const lFt = getBindPos('leftFoot') || new THREE.Vector3(lLL.x, 0.09, lLL.z);
  const rFt = getBindPos('rightFoot') || new THREE.Vector3(-lFt.x, lFt.y, lFt.z);

  if (faceMinY > faceMaxY) {
    faceMinY = headP.y - 0.04;
    faceMaxY = headP.y + 0.19;
    faceMinZ = headP.z - 0.11;
    faceMaxZ = headP.z + 0.04;
  }

  // 自動偵測綁定空間前方符號（VRM 0.0 為 -Z，VRM 1.0 為 +Z）
  let fwdSign = -1;
  if (lEyeP) {
    fwdSign = lEyeP.z < headP.z ? -1 : 1;
  } else {
    fwdSign = Math.abs(faceMinZ - headP.z) > Math.abs(faceMaxZ - headP.z) ? -1 : 1;
  }

  const faceH = Math.max(0.16, faceMaxY - faceMinY);
  const landmarks = {
    fwdSign,
    hipsY: hipsP.y,
    hipsZ: hipsP.z,
    chestY: chestP.y,
    waistY: hipsP.y + (chestP.y - hipsP.y) * 0.48,
    bellyY: hipsP.y + (chestP.y - hipsP.y) * 0.30,
    neckY: neckP.y,
    neckZ: neckP.z,
    headY: headP.y,
    headZ: headP.z,
    faceMinY,
    faceMaxY,
    faceH,
    cheekY: faceMinY + faceH * 0.31,
    jawY: faceMinY + faceH * 0.16,
    chinY: faceMinY + faceH * 0.055,
    eyeY: lEyeP ? lEyeP.y : (faceMinY + faceH * 0.44),
    eyeX: lEyeP ? Math.abs(lEyeP.x) : 0.032,
    eyeZ: lEyeP ? lEyeP.z : (headP.z + fwdSign * 0.03),
    shoulderX: Math.max(0.095, Math.min(Math.abs(lUA.x), Math.abs(rUA.x))),
    upperLegY: Math.max(lUL.y, rUL.y),
    footY: Math.min(lFt.y, rFt.y),
    // 完整左右四肢骨骼段
    armSegs: [
      { sh: lSh, ua: lUA, la: lLA, hd: lHd, sign: Math.sign(lUA.x || 1) },
      { sh: rSh, ua: rUA, la: rLA, hd: rHd, sign: Math.sign(rUA.x || -1) },
    ],
    legSegs: [
      { ul: lUL, ll: lLL, ft: lFt, sign: Math.sign(lUL.x || 1) },
      { ul: rUL, ll: rLL, ft: rFt, sign: Math.sign(rUL.x || -1) },
    ],
  };

  const restScales = new Map();
  const scaleBones = [
    'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
    'leftUpperArm', 'rightUpperArm', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg',
  ];
  for (const name of scaleBones) {
    const b = vrm.humanoid?.getRawBoneNode?.(name) || vrm.humanoid?.getNormalizedBoneNode?.(name);
    if (b) restScales.set(name, b.scale.clone());
  }

  const cache = {
    entries: [...attrMap.values()],
    landmarks,
    restScales,
    baseSceneScale: vrm.scene.scale.x || 1,
    baseSceneY: vrm.scene.position.y || 0,
  };
  vrm.scene.userData.__cmVolMorphCache = cache;
  return cache;
}

// 執行全身勻稱 3D 骨骼段徑向體積形變 ＋ 年齡頭身比骨架調整 ＋ 地板貼齊
export function applyBodyAndAgeMorph(vrm, pal) {
  if (!vrm?.scene || !vrm?.humanoid) {
    return { armAbduct: 0, spinePitch: 0, chestPitch: 0, motionTimeScale: 1.0, ageStage: 'young', bodyBuild: 'standard' };
  }
  const cache = ensureMorphCache(vrm);
  const dna = pal?.catDna || {};
  const gender = pal?.gender === 'male' ? 'male' : pal?.gender === 'neutral' ? 'neutral' : 'female';
  const bodyBuild = normalizeBodyBuild(dna.bodyBuild, dna.chubbiness);
  const ageStage = normalizeAgeStage(dna.ageStage);
  const bodyP = BODY_PROFILES[bodyBuild] || BODY_PROFILES.standard;
  const ageP = AGE_PROFILES[ageStage] || AGE_PROFILES.young;

  const matureMul = gender === 'male' ? 1.0 : gender === 'neutral' ? 0.82 : 0.65;
  const torsoX = bodyP.torsoX + ageP.matureTorsoX * matureMul;
  const torsoZ = bodyP.torsoZ + ageP.matureTorsoX * 0.72 * matureMul;
  // 控制肚腩上限並與胸腰臀平滑過渡，絕不再出現「單點氣球肚」
  const bellyFwd = Math.min(0.072, bodyP.bellyFwd + ageP.matureBellyFwd * matureMul);
  const hipX = bodyP.hipX + (ageStage === 'middle' && gender === 'female' ? 0.05 : 0);
  const hipZ = bodyP.hipZ + (ageStage === 'middle' && gender === 'female' ? 0.04 : 0);
  const armRadial = bodyP.armRadial + (ageStage === 'middle' ? 0.04 * matureMul : 0);
  const legRadial = bodyP.legRadial + (ageStage === 'middle' ? 0.04 * matureMul : 0);
  const neckRadial = bodyP.neckRadial;
  const cheekOutX = bodyP.cheekOutX + ageP.babyCheekX;
  const cheekFwd = bodyP.cheekFwd + (ageStage === 'kitten' ? 0.008 : 0);
  const jawRound = bodyP.jawRound + ageP.babyJawRound;
  const doubleChin = bodyP.doubleChin;
  const eyeScale = ageP.eyeScale;

  const hairSculpt = pal?.hairSculpt || vrm.scene.userData.__cmHairTrait?.sculptProfile || 'none';
  const isIdentityMesh =
    hairSculpt === 'none' &&
    Math.abs(torsoX) < 1e-4 && Math.abs(torsoZ) < 1e-4 && Math.abs(bellyFwd) < 1e-4 &&
    Math.abs(hipX) < 1e-4 && Math.abs(armRadial) < 1e-4 && Math.abs(legRadial) < 1e-4 &&
    Math.abs(neckRadial) < 1e-4 && Math.abs(cheekOutX) < 1e-4 && Math.abs(jawRound) < 1e-4 &&
    Math.abs(eyeScale - 1) < 1e-4;

  const L = cache.landmarks;
  const fwd = L.fwdSign;
  const projA = { t: 0, cx: 0, cy: 0, cz: 0, rx: 0, ry: 0, rz: 0, distSq: 0 };
  const projB = { t: 0, cx: 0, cy: 0, cz: 0, rx: 0, ry: 0, rz: 0, distSq: 0 };
  const projC = { t: 0, cx: 0, cy: 0, cz: 0, rx: 0, ry: 0, rz: 0, distSq: 0 };

  // 1) 網格頂點全身勻稱體積形變（每次從 origPos 重算，零累加！）
  for (const entry of cache.entries) {
    const { posAttr, origPos, vClass, hairOffsetY = 0 } = entry;
    const dst = posAttr.array;

    if (isIdentityMesh) {
      dst.set(origPos);
      posAttr.needsUpdate = true;
      continue;
    }

    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const x = origPos[o];
      const y = origPos[o + 1];
      const z = origPos[o + 2];
      const cls = vClass[i];

      let dx = 0, dy = 0, dz = 0;

      if (cls === 3) {
        // 五官（眼球／眉毛／嘴巴）：維持清晰不拉寬，幼童放大萌瞳；胖臉時微幅前移與臉頰協調
        if (Math.abs(eyeScale - 1) > 1e-4 && y > L.eyeY - 0.042 && y < L.eyeY + 0.042) {
          const cx = x >= 0 ? L.eyeX : -L.eyeX;
          dx += (x - cx) * (eyeScale - 1);
          dy += (y - L.eyeY) * (eyeScale - 1);
        }
        if (cheekFwd > 0.005 && y < L.eyeY - 0.015) {
          dz += fwd * cheekFwd * 0.24;
        }
      } else if (cls === 2 || cls === 4) {
        // 臉部皮膚(2)與頭髮(4)：真正肉嘟嘟圓臉、鼓腮幫子、圓潤下頜、柔和雙下巴，頭髮外擴 +18% 完美包裹零穿模！
        const yAdj = cls === 4 ? (y + hairOffsetY) : y;
        if (yAdj >= L.neckY - 0.06) {
          const gCheek = gauss(yAdj - L.cheekY, L.faceH * 0.26);
          const gJaw = gauss(yAdj - L.jawY, L.faceH * 0.18);
          const gChin = gauss(yAdj - L.chinY, L.faceH * 0.12);
          const gTemple = gauss(yAdj - (L.eyeY + 0.01), L.faceH * 0.22);
          const absX = Math.abs(x);
          const signX = x >= 0 ? 1 : -1;
          const hairClear = cls === 4 ? 1.18 : 1.0;

          // 嚴格保護眼眶與下眼瞼（y >= eyeY - 0.020 完全零壓迫，確保胖貓大眼依舊清澈明亮不瞇眼！）
          const eyeClear = 1 - smoothstep(L.eyeY - 0.044, L.eyeY - 0.018, yAdj);
          const latCheek = smoothstep(0.018, 0.048, absX);
          const frontFace = smoothstep(-0.028, 0.032, (z - L.headZ) * fwd);

          // 下半臉與兩頰柔和圓潤加寬（眼眶區平滑淡出，呈現可愛福態圓臉而非扁平拉寬）
          dx += x * cheekOutX * (0.78 * gCheek * eyeClear + 0.72 * gJaw + 0.10 * gTemple) * hairClear;

          // 飽滿蘋果肌與腮幫子向前膨脹
          dz += fwd * cheekFwd * (0.82 * gCheek + 0.54 * gJaw) * latCheek * eyeClear * frontFace * hairClear;

          // 圓潤下頜線＋軟化尖下巴（略微向下圓弧延展，維持自然圓臉長寬比）
          if (Math.abs(jawRound) > 1e-4) {
            const jawLat = smoothstep(0.008, 0.044, absX);
            dx += signX * jawRound * 0.54 * gJaw * jawLat * hairClear;
            const chinCenter = gauss(x, 0.034);
            dy -= jawRound * 0.14 * gJaw * jawLat * (cheekOutX > 0 ? 1 : 0);
            dy += jawRound * 0.12 * gChin * chinCenter;
            dz += fwd * jawRound * 0.36 * gJaw * frontFace * eyeClear * hairClear;
          }

          // 柔和雙下巴與下巴肉感（含下頜底部豐腴弧線）
          if (doubleChin > 0.001 && cls === 2) {
            const chinBand = gauss(yAdj - (L.chinY - 0.010), 0.034) * gauss(x, 0.068) * frontFace;
            dz += fwd * doubleChin * chinBand;
            dy -= doubleChin * 0.48 * chinBand;
          }

          // 臉部下緣與脖頸銜接同步加粗，杜絕大圓臉配細脖子
          if (Math.abs(neckRadial) > 1e-4 && cls === 2 && yAdj < L.chinY + 0.025) {
            const gNeck = gauss(yAdj - L.neckY, 0.055);
            const nzRel = z - L.neckZ;
            dx += x * neckRadial * 0.72 * gNeck;
            dz += nzRel * neckRadial * 0.68 * gNeck;
          }

          // 頭髮在鬢角／側髮與圓臉銜接處額外向外平滑包裹，絕不插進圓臉頰
          if (cls === 4 && cheekOutX > 0.05 && yAdj < L.eyeY + 0.05) {
            dx += signX * (0.0085 * cheekOutX) * (gCheek + gJaw + 0.35 * gTemple);
          }
        }

        // CR-0027：男生 4 款髮型輪廓微雕（從 origPos 重算，零累加、零穿模）
        if (cls === 4 && hairSculpt !== 'none') {
          const zBack = (z - L.headZ) * (-fwd);
          const yFromHead = yAdj - L.headY;
          if (hairSculpt === 'neat_short') {
            const lowerW = 1 - smoothstep(-0.02, 0.14, yFromHead);
            dx -= x * 0.065 * lowerW;
            if (zBack > 0.01) {
              dy += 0.016 * lowerW * smoothstep(0.01, 0.07, zBack);
              dz += fwd * 0.010 * lowerW * smoothstep(0.01, 0.07, zBack);
            }
          } else if (hairSculpt === 'fluffy_wolf') {
            const crownW = smoothstep(0.04, 0.18, yFromHead);
            dx += x * 0.11 * (0.4 + 0.6 * crownW);
            dy += 0.018 * crownW;
            const napeW = (1 - smoothstep(-0.06, 0.09, yFromHead)) * smoothstep(0.005, 0.06, zBack);
            dy -= 0.088 * napeW;
            dx += x * 0.22 * napeW;
            dz -= fwd * 0.036 * napeW;
          } else if (hairSculpt === 'noble_long') {
            const backLongW = (1 - smoothstep(-0.04, 0.10, yFromHead)) * smoothstep(-0.01, 0.05, zBack);
            dy -= 0.155 * backLongW;
            dz -= fwd * (0.038 + Math.max(0, torsoZ) * 0.08) * backLongW;
            const sideLongW = (1 - smoothstep(-0.04, 0.08, yFromHead)) * smoothstep(0.045, 0.095, Math.abs(x)) * (1 - smoothstep(0.02, 0.06, zBack));
            dy -= 0.075 * sideLongW;
            dx += (x >= 0 ? 1 : -1) * 0.012 * sideLongW;
          } else if (hairSculpt === 'gentleman_parted') {
            const frontCrown = smoothstep(0.03, 0.16, yFromHead) * smoothstep(-0.05, 0.04, -zBack);
            const leftSide = smoothstep(-0.03, 0.05, -x);
            dy += 0.024 * frontCrown * leftSide;
            dx += 0.014 * frontCrown * leftSide;
            const rightSleek = smoothstep(0.01, 0.08, x) * (1 - smoothstep(0.06, 0.16, yFromHead));
            dx -= x * 0.08 * rightSleek;
          }
        }
        // 長髮垂到肩膀以下時順應胖背微擴
        if (cls === 4 && yAdj < L.neckY && torsoZ > 0.05) {
          const gBack = gauss(yAdj - L.chestY, 0.28);
          dz -= fwd * torsoZ * 0.14 * gBack;
        }
      } else {
        // 身體皮膚(0)與服飾(1)：統一連續 3D 骨骼段體積形變場，服飾外層加 +3.8% 安全餘量零穿模
        const clothBoost = cls === 1 ? (torsoX >= 0 ? 1.038 : 0.98) : 1.0;
        const absX = Math.abs(x);

        // 0) 脖頸與領口勻稱增粗（讓大圓臉自然銜接厚實肩頸）
        if (Math.abs(neckRadial) > 1e-4 && absX < 0.11 && y > L.chestY + 0.06 && y < L.headY + 0.04) {
          const gNeck = gauss(y - L.neckY, 0.065);
          const nzRel = z - L.neckZ;
          dx += x * neckRadial * 0.85 * gNeck * clothBoost;
          dz += nzRel * neckRadial * 0.82 * gNeck * clothBoost;
        }

        // A) 軀幹＋平滑圓潤肚腩＋寬厚臀腰（自然上下漸變銜接胸口與厚實大腿，不再突兀氣球肚！）
        const armExclude = 1 - smoothstep(L.shoulderX + 0.005, L.shoulderX + 0.105, absX);
        if (armExclude > 0.001 && y > L.upperLegY - 0.18 && y < L.neckY + 0.03) {
          const gTorso = gauss(y - L.waistY, 0.30) * (1 - smoothstep(L.neckY - 0.03, L.neckY + 0.02, y));
          const gHip = gauss(y - (L.hipsY - 0.02), 0.19);
          const gBelly = gauss(y - (L.bellyY + 0.015), 0.28) * (1 - smoothstep(L.neckY - 0.04, L.neckY, y));
          const zRel = z - L.hipsZ;

          // 軀幹與衣擺平順收斂（避免寬鬆連帽衫下擺像燈罩般外張）
          const hemTaper = 0.80 + 0.20 * smoothstep(L.hipsY - 0.12, L.hipsY + 0.06, y);
          const effX = (torsoX * gTorso + hipX * gHip * 0.34) * hemTaper;
          const effZ = (torsoZ * gTorso + hipZ * gHip * 0.34) * hemTaper;
          dx += x * effX * armExclude * clothBoost;
          dz += zRel * effZ * armExclude * clothBoost;

          // 平滑圓潤的腹胸弧度
          const frontFactor = smoothstep(-0.035, 0.055, zRel * fwd);
          const bellyX = gauss(x, 0.195);
          dz += fwd * bellyFwd * gBelly * bellyX * frontFactor * armExclude * clothBoost;

          // 厚實圓背與圓臀呼應
          if (bellyFwd > 0.01) {
            const backFactor = smoothstep(-0.035, 0.055, -zRel * fwd);
            dz -= fwd * (bellyFwd * 0.44) * gBelly * bellyX * backFactor * armExclude * clothBoost;
          }

          if (cls === 1 && torsoX > 0.05) {
            const extra = 0.0034 * gTorso * armExclude;
            const rXZ = Math.hypot(x, zRel) + 1e-5;
            dx += (x / rXZ) * extra;
            dz += (zRel / rXZ) * extra;
          }
        }

        // B) 雙臂與肩膀：沿真實骨骼段（肩→上臂→前臂→手腕）做垂直徑向勻稱膨脹（完整支援 T-pose 與 A-pose！）
        if (Math.abs(armRadial) > 1e-4 && absX > L.shoulderX - 0.035 && y > L.hipsY - 0.18 && y < L.neckY + 0.08) {
          const arm = (x * L.armSegs[0].sign >= 0) ? L.armSegs[0] : L.armSegs[1];
          projectToSegment(x, y, z, arm.sh, arm.ua, projA); // 肩部段
          projectToSegment(x, y, z, arm.ua, arm.la, projB); // 上臂段
          projectToSegment(x, y, z, arm.la, arm.hd, projC); // 前臂段

          let best = projB;
          let segWeight = 1.0; // 上臂最飽滿
          if (projA.distSq < best.distSq) {
            best = projA;
            segWeight = 0.55 + 0.45 * projA.t; // 圓厚肩膀平順過渡到上臂
          }
          if (projC.distSq < best.distSq) {
            best = projC;
            // 前臂前半肉感飽滿，手腕處（t > 0.72）柔和收斂保持手掌自然俐落
            segWeight = 0.88 * (1 - 0.62 * smoothstep(0.68, 1.0, projC.t));
          }

          const d = Math.sqrt(best.distSq);
          if (d < 0.155) {
            // 與軀幹平順融合，避免腋下硬折
            const shoulderMask = smoothstep(L.shoulderX - 0.03, L.shoulderX + 0.045, absX);
            const radialEnv = 1 - smoothstep(0.105, 0.155, d);
            const w = armRadial * segWeight * shoulderMask * radialEnv * clothBoost;
            dx += best.rx * w;
            dy += best.ry * w;
            dz += best.rz * w;
            if (cls === 1 && armRadial > 0.05 && d > 1e-4) {
              const pad = 0.0028 * segWeight * shoulderMask * radialEnv;
              dx += (best.rx / d) * pad;
              dy += (best.ry / d) * pad;
              dz += (best.rz / d) * pad;
            }
          }
        }

        // C) 雙腿（大腿與小腿）：沿真實骨骼段（髖→膝→踝）做垂直徑向勻稱膨脹，徹底告別鉛筆腿！
        if (Math.abs(legRadial) > 1e-4 && y > L.footY + 0.01 && y < L.hipsY + 0.08 && absX < 0.36) {
          const leg = (x * L.legSegs[0].sign >= 0) ? L.legSegs[0] : L.legSegs[1];
          projectToSegment(x, y, z, leg.ul, leg.ll, projA); // 大腿骨段
          projectToSegment(x, y, z, leg.ll, leg.ft, projB); // 小腿骨段

          const isThigh = projA.distSq <= projB.distSq;
          const best = isThigh ? projA : projB;
          const d = Math.sqrt(best.distSq);

          if (d < 0.22) {
            // 大腿飽滿（1.05x）、小腿圓潤（0.86x），僅在腳踝與鞋面附近（最後 16%）自然收斂
            const ankleTaper = isThigh ? 1.04 : (0.86 * (1 - 0.72 * smoothstep(0.76, 1.0, projB.t)));
            const hipBlend = 1 - smoothstep(L.hipsY - 0.03, L.hipsY + 0.08, y);
            const radialEnv = 1 - smoothstep(0.16, 0.22, d);
            const legMask = ankleTaper * hipBlend * radialEnv;

            if (legMask > 0.001) {
              // 大腿內側自動微幅收斂避免走路時左右大腿相交穿模；外側與前後飽滿圓厚！
              const isInner = (best.rx * leg.sign < 0) && (absX < Math.abs(best.cx));
              const innerDamp = (legRadial > 0 && isInner) ? 0.44 : 1.12;
              dx += best.rx * legRadial * innerDamp * legMask * clothBoost;
              dy += best.ry * legRadial * 0.50 * legMask * clothBoost;
              dz += best.rz * legRadial * 1.08 * legMask * clothBoost;

              if (cls === 1 && legRadial > 0.05 && d > 1e-4) {
                const pad = 0.0030 * legMask;
                dx += (best.rx / d) * pad * (isInner ? 0.5 : 1.0);
                dz += (best.rz / d) * pad;
              }
            }
          }
        }
      }

      dst[o] = x + dx;
      dst[o + 1] = y + dy;
      dst[o + 2] = z + dz;
    }

    posAttr.needsUpdate = true;
  }

  // 2) 年齡頭身比＋體格大小骨架映射（先還原基準再套用，絕不累加）
  const getBone = (name) => vrm.humanoid.getRawBoneNode?.(name) || vrm.humanoid.getNormalizedBoneNode?.(name);
  const setRel = (name, sx, sy, sz) => {
    const b = getBone(name);
    const r = cache.restScales.get(name);
    if (b && r) b.scale.set(r.x * sx, r.y * sy, r.z * sz);
  };

  for (const [name, r] of cache.restScales.entries()) {
    const b = getBone(name);
    if (b) b.scale.copy(r);
  }

  setRel('spine', 1, ageP.torsoScaleY, 1);
  setRel('head', ageP.headScale, ageP.headScale, ageP.headScale);
  setRel('leftUpperLeg', 1, ageP.legScaleY, 1);
  setRel('rightUpperLeg', 1, ageP.legScaleY, 1);
  setRel('leftLowerLeg', 1, ageP.legScaleY, 1);
  setRel('rightLowerLeg', 1, ageP.legScaleY, 1);

  const sizeScale = Math.max(0.88, Math.min(1.12, typeof dna.sizeScale === 'number' ? dna.sizeScale : 1.0));
  const finalScale = cache.baseSceneScale * sizeScale * ageP.heightMul;
  vrm.scene.scale.setScalar(finalScale);

  // 3) 精準貼地校正
  vrm.scene.position.y = 0;
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  vrm.scene.traverse((o) => {
    if (o.isMesh && (/Body|Face/i.test(o.name || '')) && !/Hair/i.test(o.name || '')) {
      box.expandByObject(o, true);
    }
  });
  if (box.isEmpty()) box.setFromObject(vrm.scene, true);
  if (Number.isFinite(box.min.y)) {
    vrm.scene.position.y = -box.min.y;
  } else {
    vrm.scene.position.y = cache.baseSceneY * sizeScale * ageP.heightMul;
  }
  vrm.scene.updateMatrixWorld(true);

  return {
    armAbduct: bodyP.armAbduct,
    spinePitch: ageP.spinePitch,
    chestPitch: ageP.chestPitch,
    motionTimeScale: ageP.motionTimeScale,
    ageStage,
    bodyBuild,
    glasses: ageP.glasses,
  };
}

// =========================================================================
// 老年專屬 3D 復古金絲圓框老花眼鏡（搭配 3A HDRI IBL 金屬反光）
// =========================================================================
export function attachReadingGlasses(vrm) {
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
  root.name = 'CatMaster_ReadingGlasses';
  const basis = new THREE.Matrix4().makeBasis(rightLocal, orthoUp, fwdLocal);
  root.quaternion.setFromRotationMatrix(basis);
  headRaw.add(root);

  root.updateMatrixWorld(true);
  const lEye = vrm.humanoid?.getRawBoneNode?.('leftEye');
  const rEye = vrm.humanoid?.getRawBoneNode?.('rightEye');
  let eyeSep = 0.034;
  let eyeY = 0.062;
  let eyeZ = 0.105;
  if (lEye && rEye) {
    const lp = new THREE.Vector3(), rp = new THREE.Vector3();
    lEye.getWorldPosition(lp);
    rEye.getWorldPosition(rp);
    root.worldToLocal(lp);
    root.worldToLocal(rp);
    eyeSep = Math.max(0.030, Math.min(0.042, Math.abs(lp.x - rp.x) * 0.53));
    eyeY = (lp.y + rp.y) * 0.5 - 0.003;
    let maxFaceZ = Math.max(lp.z, rp.z) + 0.072;
    const tv = new THREE.Vector3();
    vrm.scene.traverse((o) => {
      if (!o.isMesh || !/Face/i.test(o.name || '') || !o.geometry?.attributes?.position) return;
      const pa = o.geometry.attributes.position;
      for (let i = 0; i < pa.count; i += 3) {
        tv.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
        root.worldToLocal(tv);
        if (Math.abs(tv.y - eyeY) < 0.028 && Math.abs(tv.x) < 0.065 && tv.z > maxFaceZ) {
          maxFaceZ = tv.z;
        }
      }
    });
    eyeZ = maxFaceZ + 0.018;
  }

  const glassesPivot = new THREE.Group();
  glassesPivot.position.set(0, eyeY, eyeZ);
  root.add(glassesPivot);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2ca68,
    emissive: 0x3a2806,
    emissiveIntensity: 0.24,
    metalness: 0.86,
    roughness: 0.18,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fcff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  });

  const geometries = [];
  const rimRadius = Math.max(0.020, eyeSep * 0.65);
  const rimGeom = new THREE.TorusGeometry(rimRadius, 0.0018, 12, 32);
  const lensGeom = new THREE.CircleGeometry(rimRadius - 0.0012, 28);
  geometries.push(rimGeom, lensGeom);

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(rimGeom, goldMat);
    rim.position.set(side * eyeSep, 0, 0);
    rim.frustumCulled = false;
    glassesPivot.add(rim);

    const lens = new THREE.Mesh(lensGeom, lensMat);
    lens.position.set(side * eyeSep, 0, 0.0005);
    lens.frustumCulled = false;
    glassesPivot.add(lens);

    const templeGeom = new THREE.CylinderGeometry(0.0012, 0.0010, 0.095, 8);
    templeGeom.rotateX(Math.PI / 2);
    geometries.push(templeGeom);
    const temple = new THREE.Mesh(templeGeom, goldMat);
    temple.position.set(side * (eyeSep + rimRadius - 0.001), 0.003, -0.048);
    temple.rotation.y = side * -0.08;
    temple.frustumCulled = false;
    glassesPivot.add(temple);
  }

  const bridgeSpan = Math.max(0.008, (eyeSep - rimRadius) * 2 + 0.003);
  const bridgeGeom = new THREE.TorusGeometry(bridgeSpan * 0.56, 0.0015, 8, 16, Math.PI);
  geometries.push(bridgeGeom);
  const bridge = new THREE.Mesh(bridgeGeom, goldMat);
  bridge.position.set(0, 0.002, 0.001);
  bridge.frustumCulled = false;
  glassesPivot.add(bridge);

  root.visible = false;

  return {
    root,
    setVisible(visible, pal = null) {
      root.visible = !!visible;
      if (visible && pal) {
        const build = normalizeBodyBuild(pal?.catDna?.bodyBuild, pal?.catDna?.chubbiness);
        const zBoost = build === 'plump' ? 0.011 : build === 'chubby' ? 0.006 : 0;
        const xScale = build === 'plump' ? 1.14 : build === 'chubby' ? 1.07 : 1.0;
        glassesPivot.position.set(0, eyeY, eyeZ + zBoost);
        glassesPivot.scale.set(xScale, 1.0, 1.0);
      }
    },
    dispose() {
      root.parent?.remove(root);
      for (const g of geometries) g.dispose();
      goldMat.dispose();
      lensMat.dispose();
    },
  };
}
