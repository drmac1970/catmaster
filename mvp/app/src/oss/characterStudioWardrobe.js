// CR-0027：基於 GitHub 開源插件 M3-org/CharacterStudio (MIT) 模組化換裝架構的 CatMaster 髮型與服飾系統
// 參考架構：M3-org/CharacterStudio (https://github.com/M3-org/CharacterStudio, MIT License)
//   - Declarative Manifest（wardrobe-manifest.json）：以標準 JSON 宣告式註冊 3D 髮型／服裝／布料主題資產
//   - Cross-VRM Modular Trait Mounting：將驗證為 CC0 可商用的 VRoid 3D 髮型與 SpringBone 跨素體精準掛載（自動對齊頭骨高度差）
//   - Auto-Wardrobe Matcher：依貓咪花紋、毛長蓬鬆度、氣質、體型、年齡與性別，自動搭配截然不同的 3D 髮型長短與高訂服裝

import * as THREE from 'three';

export const HAIR_STYLES = {
  // 女生 4 大實模 CC0 3D 髮型（長短與輪廓一眼分明）
  twintails: {
    id: 'twintails',
    gender: 'female',
    label: '甜美雙馬尾',
    desc: 'VRoid CC0 蓬鬆雙馬尾＋內建花紋貓耳',
    vrm: './assets/models/cat_base_female.vrm',
    hasBuiltinCatEars: true,
    sculptProfile: 'none',
  },
  long_flowing: {
    id: 'long_flowing',
    gender: 'female',
    label: '飄逸及腰長髮',
    desc: 'VRoid CC0 Sendagaya Shino 及腰長直髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_female_long.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'none',
  },
  short_bob: {
    id: 'short_bob',
    gender: 'female',
    label: '俏麗俐落短髮',
    desc: 'VRoid CC0 Vita 俏麗短波波頭＋立體 3D 貓耳',
    vrm: './assets/models/cat_female_bob.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'none',
  },
  side_noble: {
    id: 'side_noble',
    gender: 'female',
    label: '優雅名媛側長髮',
    desc: 'VRoid CC0 Victoria Rubin 不對稱氣質中長髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_female_side.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'none',
  },
  // 男生 4 大實模 CC0 3D 髮型（短／狼尾／中長／紳士旁分）
  neat_short: {
    id: 'neat_short',
    gender: 'male',
    label: '清爽貼順短髮',
    desc: 'VRoid CC0 HairSample_Male 俐落短髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_male_casual.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'neat_short',
  },
  noble_long: {
    id: 'noble_long',
    gender: 'male',
    label: '貴族中長層次髮',
    desc: 'VRoid CC0 Sakurada Fumiriya 優雅層次中長髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_male_noble.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'noble_long',
  },
  fluffy_wolf: {
    id: 'fluffy_wolf',
    gender: 'male',
    label: '蓬鬆狼尾層次髮',
    desc: 'VRoid CC0 蓬鬆外翹後頸狼尾層次髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_male_noble.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'fluffy_wolf',
  },
  gentleman_parted: {
    id: 'gentleman_parted',
    gender: 'male',
    label: '成熟紳士旁分髮',
    desc: 'VRoid CC0 側分蓬鬆紳士短中髮＋立體 3D 貓耳',
    vrm: './assets/models/cat_male_casual.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'gentleman_parted',
  },  // CR-0031：中性性別（D13 男／女／中性三種）— 沿用既有 CC0 安全素體與 3D 髮型捐贈，不新增任何外部資產
  neutral_bob: {
    id: 'neutral_bob',
    gender: 'neutral',
    label: '中性柔霧短髮',
    desc: 'VRoid CC0 Vita 俏麗短波波頭（柔和中性剪裁）＋立體 3D 貓耳',
    vrm: './assets/models/cat_female_bob.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'none',
  },
  neutral_wolf: {
    id: 'neutral_wolf',
    gender: 'neutral',
    label: '中性狼尾層次髮',
    desc: 'VRoid CC0 Sakurada Fumiriya 蓬鬆狼尾層次（中性俐落剪裁）＋立體 3D 貓耳',
    vrm: './assets/models/cat_male_noble.vrm',
    hasBuiltinCatEars: false,
    sculptProfile: 'fluffy_wolf',
  },
};

export const WARDROBE_OUTFIT_STYLES = {
  dress: {
    key: 'dress',
    gender: 'female',
    label: '歐風千金洋裝',
    desc: '膨袖蕾絲領洋裝＋金邊裙擺（CC0 HairSample_Female）',
    vrm: './assets/models/cat_base_female.vrm',
    bakerKind: 'dress',
  },
  blazer: {
    key: 'blazer',
    gender: 'female',
    label: '學院西裝百褶裙',
    desc: '立體翻領西裝外套＋領結＋百褶裙（CC0 Base_Female）',
    vrm: './assets/models/cat_blazer_female.vrm',
    bakerKind: 'blazer',
  },
  shino_uniform: {
    key: 'shino_uniform',
    gender: 'female',
    label: '典雅領飾學院套裝',
    desc: '立體 3D 領飾配件＋修身外套＋百褶裙（CC0 Sendagaya Shino）',
    vrm: './assets/models/cat_female_long.vrm',
    bakerKind: 'blazer',
  },
  male_blazer: {
    key: 'male_blazer',
    gender: 'male',
    label: '學院紳士西裝',
    desc: '立體翻領男生西裝外套＋條紋領帶＋長褲（CC0 Base_Male）',
    vrm: './assets/models/cat_male_blazer.vrm',
    bakerKind: 'male_blazer',
  },
  male_casual: {
    key: 'male_casual',
    gender: 'male',
    label: '英倫暖男連帽開襟',
    desc: '立體連帽針織休閒外套＋層次內搭＋長褲（CC0 HairSample_Male）',
    vrm: './assets/models/cat_male_casual.vrm',
    bakerKind: 'male_casual',
  },
  male_noble: {
    key: 'male_noble',
    gender: 'male',
    label: '貴族領飾紳士禮服',
    desc: '立體 3D 領巾配件＋長身剪裁紳士外套＋西裝褲（CC0 Sakurada Fumiriya）',
    vrm: './assets/models/cat_male_noble.vrm',
    bakerKind: 'male_blazer',
  },  // CR-0031：中性風剪裁（沿用既有 CC0 西裝／開襟素體與既有 PBR 布料烘焙，零新資產）
  neutral_blazer: {
    key: 'neutral_blazer',
    gender: 'neutral',
    label: '中性學院西裝',
    desc: '俐落中性學院西裝外套＋領帶＋修身長褲（CC0 Base_Male）',
    vrm: './assets/models/cat_male_blazer.vrm',
    bakerKind: 'male_blazer',
  },
  neutral_coat: {
    key: 'neutral_coat',
    gender: 'neutral',
    label: '中性都市連帽',
    desc: '寬鬆中性連帽開襟針織＋層次內搭＋長褲（CC0 HairSample_Male）',
    vrm: './assets/models/cat_male_casual.vrm',
    bakerKind: 'male_casual',
  },
};

export const OUTFIT_THEMES = {
  noble_academy: {
    id: 'noble_academy',
    label: '貴族學院酒紅金邊',
    fabricStyle: 'academy',
    desc: '勃艮第酒紅／深炭黑毛呢＋象牙白襯衫＋細金滾邊徽章',
    palette: {
      main: '#2a1d2e', shade: '#160e1a', trim: '#ecc672', ribbon: '#a82442',
      collar: '#fffbf4', plaidA: '#4d2036', plaidB: '#ecc672', shoes: '#1e1620',
    },
  },
  british_autumn: {
    id: 'british_autumn',
    label: '英倫焦糖格紋暖秋',
    fabricStyle: 'tartan_knit',
    desc: '焦糖駝色／暖燕麥奶油＋蘇格蘭格紋與粗針織毛呢肌理',
    palette: {
      main: '#8c522b', shade: '#542e15', trim: '#f4d38c', ribbon: '#b8442a',
      collar: '#fff7e8', plaidA: '#a86232', plaidB: '#f2ca78', shoes: '#462614',
    },
  },
  parisian_cream: {
    id: 'parisian_cream',
    label: '法式奶油珍珠藍銀',
    fabricStyle: 'satin_lace',
    desc: '珍珠象牙白×霧灰藍絲緞＋精緻荷葉蕾絲滾邊與銀藍緞帶',
    palette: {
      main: '#5e7a9c', shade: '#384e6b', trim: '#e8eef8', ribbon: '#8fa8d6',
      collar: '#ffffff', plaidA: '#7a95b8', plaidB: '#eef4fc', shoes: '#3b485c',
    },
  },
  urban_street: {
    id: 'urban_street',
    label: '東京潮酷拼色機能',
    fabricStyle: 'street_block',
    desc: '曜石黑×燕麥白×亮瞳幾何撞色拼接＋街頭胸章與機能飾條',
    palette: {
      main: '#202530', shade: '#11141c', trim: '#38d9a9', ribbon: '#f05454',
      collar: '#f4f1ea', plaidA: '#303848', plaidB: '#38d9a9', shoes: '#1a1e26',
    },
  },
  heritage_tweed: {
    id: 'heritage_tweed',
    label: '復古人字呢紳士茶室',
    fabricStyle: 'tweed',
    desc: '細膩人字呢毛料、鼠尾草綠／深核桃棕＋復古黃銅鈕扣細節',
    palette: {
      main: '#3f5948', shade: '#25382c', trim: '#d8b46c', ribbon: '#7e3a2e',
      collar: '#f9f4e8', plaidA: '#526e5c', plaidB: '#d8b46c', shoes: '#36251c',
    },
  },
  sailor_pastel: {
    id: 'sailor_pastel',
    label: '萌趣水手領清新學院',
    fabricStyle: 'sailor',
    desc: '海軍藍×雪白雙線水手領＋清新粉藍／奶油黃學院童裝感',
    palette: {
      main: '#264e86', shade: '#163058', trim: '#ffffff', ribbon: '#e85d75',
      collar: '#ffffff', plaidA: '#396cb0', plaidB: '#ffe680', shoes: '#2a3548',
    },
  },
};

let cachedManifest = null;

// 載入 CharacterStudio 風格的宣告式 wardrobe-manifest.json（未來擴充新 CC0 髮型或服裝僅需新增 JSON 條目）
export async function loadWardrobeManifest() {
  if (cachedManifest) return cachedManifest;
  try {
    const res = await fetch('./assets/wardrobe-manifest.json');
    if (res.ok) {
      const data = await res.json();
      if (data?.hairTraits) {
        for (const h of data.hairTraits) {
          if (h?.id) HAIR_STYLES[h.id] = { ...(HAIR_STYLES[h.id] || {}), ...h };
        }
      }
      if (data?.outfitTraits) {
        for (const o of data.outfitTraits) {
          if (o?.id) WARDROBE_OUTFIT_STYLES[o.id] = { ...(WARDROBE_OUTFIT_STYLES[o.id] || {}), key: o.id, ...o };
        }
      }
      if (data?.themeTraits) {
        for (const t of data.themeTraits) {
          if (t?.id) OUTFIT_THEMES[t.id] = { ...(OUTFIT_THEMES[t.id] || {}), ...t };
        }
      }
      cachedManifest = data;
      return data;
    }
  } catch {
    // 離線或測試環境直接使用內建 manifest 定義
  }
  cachedManifest = {
    plugin: { name: 'CatMaster CharacterStudio Modular Wardrobe', basedOn: 'M3-org/CharacterStudio (MIT)', version: '1.5.0' },
    hairTraits: Object.values(HAIR_STYLES),
    outfitTraits: Object.values(WARDROBE_OUTFIT_STYLES),
    themeTraits: Object.values(OUTFIT_THEMES),
  };
  return cachedManifest;
}

// CR-0031（D13）：男／女／中性三種性別，非法值一律回退 female（相容舊資料）
export function normalizeGender(gender = 'female') {
  return gender === 'male' || gender === 'neutral' ? gender : 'female';
}

export function getHairStylesForGender(gender = 'female') {
  const g = normalizeGender(gender);
  return Object.values(HAIR_STYLES).filter((h) => h.gender === g);
}

export function getOutfitStylesForGender(gender = 'female') {
  const g = normalizeGender(gender);
  return Object.values(WARDROBE_OUTFIT_STYLES).filter((o) => o.gender === g);
}

export function defaultHairForGender(gender = 'female') {
  const g = normalizeGender(gender);
  return g === 'male' ? 'neat_short' : g === 'neutral' ? 'neutral_bob' : 'long_flowing';
}

export function normalizeHairStyle(hairStyle, gender = 'female') {
  const g = normalizeGender(gender);
  if (hairStyle && HAIR_STYLES[hairStyle]?.gender === g) return hairStyle;
  return defaultHairForGender(g);
}

export function normalizeOutfitTheme(theme) {
  return OUTFIT_THEMES[theme] ? theme : 'noble_academy';
}

export function normalizeWardrobeOutfit(outfitStyle, gender = 'female') {
  const g = normalizeGender(gender);
  if (outfitStyle && WARDROBE_OUTFIT_STYLES[outfitStyle]?.gender === g) return outfitStyle;
  return g === 'male' ? 'male_blazer' : g === 'neutral' ? 'neutral_blazer' : 'dress';
}

// 100% 通用自動搭配引擎：依貓咪花紋、毛長蓬鬆度、氣質、體型、年齡與性別，自動選出專屬髮型＋3D服裝版型＋高訂布料主題
export function autoPickWardrobeFromCat(pal = {}, gender = null) {
  const g = normalizeGender(gender || pal.gender);
  const pattern = pal.patternType || 'tabby';
  const dna = pal.catDna || {};
  const fluff = dna.furFluff || 'plush';
  const temp = dna.temperament || 'gentle';
  const age = dna.ageStage || 'young';
  const build = dna.bodyBuild || 'standard';

  let hairStyle;
  let outfitStyle;
  let outfitTheme;

  // 1) 高訂布料主題自動適配（6 大主題各對應鮮明貓咪氣質與花紋）
  if (age === 'kitten') {
    outfitTheme = 'sailor_pastel';
  } else if (age === 'senior') {
    outfitTheme = 'heritage_tweed';
  } else if (pattern === 'point' || pattern === 'white') {
    outfitTheme = 'parisian_cream';
  } else if (pattern === 'spotted' || pattern === 'bicolor' || pattern === 'calico') {
    outfitTheme = 'urban_street';
  } else if (pattern === 'tortoiseshell') {
    outfitTheme = 'heritage_tweed';
  } else if (pattern === 'tabby' || build === 'plump' || build === 'chubby') {
    outfitTheme = 'british_autumn';
  } else if (pattern === 'tuxedo' || pattern === 'black' || pattern === 'blue_gray') {
    outfitTheme = temp === 'playful' ? 'urban_street' : 'noble_academy';
  } else {
    outfitTheme = temp === 'clingy' ? 'parisian_cream' : temp === 'playful' ? 'urban_street' : 'noble_academy';
  }

  // CR-0031：中性風（D13）— 不以花紋／性別刻板印象分流，依年齡、毛質與氣質挑柔和輪廓的中性剪裁
  if (g === 'neutral') {
    if (age === 'kitten' || temp === 'playful' || (fluff === 'sleek' && age !== 'middle' && age !== 'senior')) hairStyle = 'neutral_bob';
    else if (temp === 'cool' || age === 'middle' || age === 'senior' || fluff === 'fluffy' || pattern === 'tabby') hairStyle = 'neutral_wolf';
    else hairStyle = temp === 'clingy' ? 'neutral_wolf' : 'neutral_bob';
    if (outfitTheme === 'noble_academy' || outfitTheme === 'parisian_cream' || age === 'middle' || age === 'senior') outfitStyle = 'neutral_blazer';
    else if (outfitTheme === 'heritage_tweed' || outfitTheme === 'british_autumn' || temp === 'gentle' || pattern === 'tortoiseshell') outfitStyle = 'neutral_blazer';
    else outfitStyle = 'neutral_coat';
    return { hairStyle: normalizeHairStyle(hairStyle, g), outfitStyle: normalizeWardrobeOutfit(outfitStyle, g), outfitTheme: normalizeOutfitTheme(outfitTheme) };
  }

  // 2) 3D 髮型長短與輪廓自動適配（男女各 4 款真實 CC0 髮型）
  if (g === 'female') {
    if (age === 'kitten') {
      hairStyle = 'twintails';
    } else if (age === 'middle' || age === 'senior' || pattern === 'tortoiseshell') {
      hairStyle = 'side_noble';
    } else if (fluff === 'sleek' || pattern === 'spotted' || pattern === 'tuxedo' || temp === 'playful') {
      hairStyle = 'short_bob';
    } else if (fluff === 'fluffy' || pattern === 'point' || pattern === 'white' || temp === 'gentle') {
      hairStyle = 'long_flowing';
    } else {
      hairStyle = temp === 'clingy' ? 'twintails' : 'side_noble';
    }

    // 3D 女裝剪裁版型（3 款實模）
    if (age === 'kitten' || outfitTheme === 'parisian_cream' || outfitTheme === 'sailor_pastel') {
      outfitStyle = 'dress';
    } else if (outfitTheme === 'heritage_tweed' || pattern === 'tortoiseshell' || age === 'middle' || age === 'senior') {
      outfitStyle = 'shino_uniform';
    } else if (outfitTheme === 'noble_academy' || outfitTheme === 'urban_street') {
      outfitStyle = 'blazer';
    } else {
      outfitStyle = 'dress';
    }
  } else {
    if (age === 'senior') {
      hairStyle = 'gentleman_parted';
    } else if (pattern === 'tabby' && (fluff === 'fluffy' || fluff === 'plush' || build === 'plump' || build === 'chubby')) {
      hairStyle = 'fluffy_wolf';
    } else if (age === 'middle' && fluff === 'sleek') {
      hairStyle = 'gentleman_parted';
    } else if (fluff === 'sleek' || pattern === 'spotted' || pattern === 'bicolor' || temp === 'playful') {
      hairStyle = 'neat_short';
    } else if (pattern === 'blue_gray' || pattern === 'point' || pattern === 'white' || temp === 'cool') {
      hairStyle = 'noble_long';
    } else {
      hairStyle = fluff === 'fluffy' ? 'fluffy_wolf' : 'gentleman_parted';
    }

    // 3D 男裝剪裁版型（3 款實模：連帽開襟／學院西裝／貴族領飾禮服）
    if (outfitTheme === 'british_autumn' || outfitTheme === 'urban_street' || age === 'kitten') {
      outfitStyle = 'male_casual';
    } else if (outfitTheme === 'noble_academy' || outfitTheme === 'parisian_cream' || pattern === 'blue_gray' || pattern === 'point') {
      outfitStyle = 'male_noble';
    } else {
      outfitStyle = 'male_blazer';
    }
  }

  return {
    hairStyle: normalizeHairStyle(hairStyle, g),
    outfitStyle: normalizeWardrobeOutfit(outfitStyle, g),
    outfitTheme: normalizeOutfitTheme(outfitTheme),
  };
}

// 合併高訂服裝主題色票＋貓咪個人瞳色／毛色細節，傳給 textureBaker 烘焙
export function resolveThemePalette(pal = {}) {
  const themeId = normalizeOutfitTheme(pal.outfitTheme);
  const theme = OUTFIT_THEMES[themeId] || OUTFIT_THEMES.noble_academy;
  const base = theme.palette;
  // 東京潮酷風把亮色幾何飾條巧妙呼應貓咪真實寶石瞳色（更有個人辨識度！）
  const streetAccent = pal.eyeColor && /^#[0-9a-f]{6}$/i.test(pal.eyeColor) ? pal.eyeColor : base.trim;
  return {
    ...base,
    trim: themeId === 'urban_street' ? streetAccent : base.trim,
    plaidB: themeId === 'urban_street' ? streetAccent : base.plaidB,
    fabricStyle: theme.fabricStyle,
    themeId,
    themeLabel: theme.label,
  };
}

// =========================================================================
// CharacterStudio 風格：跨 VRM 模組化 3D 髮型掛載引擎（含自動頭骨高度差校準＋SpringBone 轉移）
// =========================================================================
export function stripExistingHair(targetVrm) {
  const head = targetVrm.humanoid?.getRawBoneNode?.('head');
  const removedBones = new Set();

  // 1) 移除既有 Hair 網格（保留 Body.baked 內的 HairBack 頭皮底層以防露白，只換立體 Hair001 髮束）
  const toRemoveMeshes = [];
  targetVrm.scene.traverse((o) => {
    if (o.isMesh && /^Hair/i.test(o.name || '')) {
      toRemoveMeshes.push(o);
    }
  });
  for (const m of toRemoveMeshes) {
    m.parent?.remove(m);
    if (m.geometry) m.geometry.dispose?.();
  }

  // 2) 移除 head 底下的既有 HairJoint* 子骨（保留雙眼骨）
  if (head) {
    for (const ch of head.children.slice()) {
      if (/hair/i.test(ch.name || '') && !/eye/i.test(ch.name || '')) {
        ch.traverse((b) => removedBones.add(b));
        head.remove(ch);
      }
    }
  }

  // 3) 從 SpringBoneManager 清理被移除的頭髮物理關節
  if (targetVrm.springBoneManager && removedBones.size > 0) {
    for (const j of [...targetVrm.springBoneManager.joints]) {
      if (removedBones.has(j.bone)) {
        try { targetVrm.springBoneManager.deleteJoint?.(j); } catch {}
      }
    }
  }
}

export function mountModularHair(targetVrm, donorVrm, hairTrait = null) {
  const targetHead = targetVrm.humanoid?.getRawBoneNode?.('head');
  const donorHead = donorVrm.humanoid?.getRawBoneNode?.('head');
  if (!targetHead || !donorHead) return null;

  // 先清除目標素體原本的獨立 Hair001 髮束（保留 Body.baked）
  stripExistingHair(targetVrm);

  targetVrm.scene.updateMatrixWorld(true);
  donorVrm.scene.updateMatrixWorld(true);
  const targetHeadWorld = new THREE.Vector3();
  const donorHeadWorld = new THREE.Vector3();
  targetHead.getWorldPosition(targetHeadWorld);
  donorHead.getWorldPosition(donorHeadWorld);
  const hairOffsetY = targetHeadWorld.y - donorHeadWorld.y;

  const targetBonesByName = new Map();
  targetVrm.scene.traverse((o) => { if (o.isBone || o.name) targetBonesByName.set(o.name, o); });

  // 將 donorHead 底下的 HairJoint* 髮絲骨架移掛到 targetHead 底下（避開雙眼與 EyeSet）
  const movedHairBones = [];
  for (const ch of donorHead.children.slice()) {
    if ((/hair/i.test(ch.name || '') || ch.isBone) && !/eye/i.test(ch.name || '')) {
      targetHead.add(ch);
      ch.traverse((b) => {
        movedHairBones.push(b);
        targetBonesByName.set(b.name, b);
      });
    }
  }

  // 取得 donor 的 head inverseBindMatrix，讓任何非頭骨／未知骨也能無縫對齊 targetHead
  const mountedMeshes = [];
  const hairObjects = [];
  donorVrm.scene.traverse((o) => {
    if (o.isMesh && /^Hair/i.test(o.name || '')) hairObjects.push(o);
  });

  for (const mesh of hairObjects) {
    mesh.userData.__cmHairOffsetY = hairOffsetY;
    if (mesh.isSkinnedMesh && mesh.skeleton) {
      const origBones = mesh.skeleton.bones;
      const origInverses = mesh.skeleton.boneInverses;
      // 關鍵數學保證：不破壞原頂點與 origInverses；直接由 targetHead * donorHead^{-1} 自動將髮束 0mm 精準對齊到目標頭骨！
      const headIdx = origBones.findIndex((b) => b === donorHead || /J_Bip_C_Head/i.test(b.name || ''));
      const donorHeadInv = headIdx >= 0 ? origInverses[headIdx] : null;
      const newBones = [];
      const newInverses = [];
      for (let i = 0; i < origBones.length; i++) {
        const b = origBones[i];
        const isHairJoint = /HairJoint/i.test(b.name || '');
        const isHead = b === donorHead || /J_Bip_C_Head/i.test(b.name || '');
        if (isHairJoint && targetBonesByName.has(b.name)) {
          newBones.push(targetBonesByName.get(b.name));
          newInverses.push(origInverses[i].clone());
        } else if (isHead) {
          newBones.push(targetHead);
          newInverses.push(origInverses[i].clone());
        } else {
          // 其餘未使用的身體骨統一指向 targetHead 並配對 donorHeadInv，徹底杜絕跨身高錯位或飛散！
          newBones.push(targetHead);
          newInverses.push((donorHeadInv || origInverses[i]).clone());
        }
      }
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

  // 轉移 SpringBone 頭髮物理關節
  if (donorVrm.springBoneManager && targetVrm.springBoneManager) {
    const movedSet = new Set(movedHairBones);
    for (const joint of donorVrm.springBoneManager.joints) {
      if (movedSet.has(joint.bone)) {
        try { targetVrm.springBoneManager.addJoint(joint); } catch {}
      }
    }
    targetVrm.springBoneManager.setInitState?.();
  }

  targetVrm.scene.userData.__cmHairTrait = hairTrait || null;
  targetVrm.scene.updateMatrixWorld(true);
  return { mountedMeshes, movedHairBones, hairOffsetY };
}
