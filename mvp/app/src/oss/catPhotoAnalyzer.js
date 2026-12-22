import {
  HAIR_STYLES,
  OUTFIT_THEMES,
  WARDROBE_OUTFIT_STYLES,
  autoPickWardrobeFromCat,
  resolveThemePalette,
  normalizeHairStyle,
  normalizeOutfitTheme,
  normalizeWardrobeOutfit,
} from './characterStudioWardrobe.js';

// CatMaster CR-0025：貓咪深層特徵指紋（Cat DNA）蒸餾引擎
// 100% 通用自動演算法（零特例寫死、零付費 API、純前端 <80ms 即時完成）：
// 1) 多群邊界背景建模＋毛絨紋理能量＋邊界漫水去背，有效濾除木牆／地毯／沙發等近色背景干擾
// 2) 蒸餾 5 大客觀特徵維度：
//    - 胖瘦體態（bodyBuild: chubby / stocky / standard / slender；chubbiness: -1.0 ~ +1.0）
//    - 大小比例（sizeClass: petite / medium / large；sizeScale: 0.88 ~ 1.12）
//    - 毛質蓬鬆與耳型氣質（furFluff: sleek / plush / fluffy；earShape: upright / folded；temperament: clingy / playful / gentle / cool）
//    - 真實斑點與左右不對稱空間圖譜（patches, leftEarColor/rightEarColor, leftHairColor/rightHairColor, chestBibColor, pawSockColor, asymmetry）
//    - 瞳色與眼神神態（eyeColor, eyeLabel, eyeSize, pupilMood: slit / balanced / wide）

export const PATTERN_META = {
  tortoiseshell: { label: '玳瑁斑駁', icon: '🤎', desc: '深棕黑底交織焦糖金橘玳瑁斑駁' },
  tuxedo:        { label: '賓士黑白撞色', icon: '🖤', desc: '烏黑絲滑毛色配雪白胸襟與雪白挑染' },
  tabby:         { label: '虎斑條紋', icon: '🧡', desc: '清晰波浪虎斑條紋配亮澤挑染與環紋尾' },
  spotted:       { label: '斑點／乳牛斑', icon: '🐄', desc: '鮮明有機斑點與不規則色塊分布' },
  calico:        { label: '三花撞色', icon: '🤍', desc: '雪白底色配暖橘與烏黑有機斑塊' },
  point:         { label: '重點色（暹羅／布偶）', icon: '🩵', desc: '淺奶油象牙底配深可可耳尖／瀏海尾／尾尖與藍寶石瞳' },
  blue_gray:     { label: '藍貓／銀灰英短', icon: '🩶', desc: '絲絨銀灰藍毛色配俐落冷光與琥珀／翠綠瞳' },
  white:         { label: '純白仙氣貓', icon: '🤍', desc: '珠光雪白毛色配柔粉內耳與清澈寶石瞳' },
  black:         { label: '曜石黑貓', icon: '🖤', desc: '烏黑亮澤毛色配冷藍高光與璀璨翡翠／金琥珀瞳' },
  bicolor:       { label: '雙色撞色', icon: '🐾', desc: '鮮明主色與雪白撞色挑染、胸襟與尾尖' },
  solid:         { label: '自然純色', icon: '✨', desc: '均勻柔和單色毛皮配絲緞光澤' },
};

export const DNA_META = {
  bodyBuild: {
    slender:  { label: '纖瘦骨感', chubbiness: -0.78 },
    standard: { label: '標準勻稱', chubbiness: 0.0 },
    chubby:   { label: '圓潤肥胖', chubbiness: 0.58 },
    plump:    { label: '臃腫大胖貓', chubbiness: 0.96 },
    stocky:   { label: '圓潤肥胖', chubbiness: 0.58 },
  },
  ageStage: {
    kitten: { label: '幼童小奶貓', shortLabel: '幼童' },
    young:  { label: '青春少年',   shortLabel: '青年' },
    middle: { label: '成熟中年',   shortLabel: '中年' },
    senior: { label: '慈祥老年',   shortLabel: '老年' },
  },
  sizeClass: {
    petite: { label: '嬌小奶貓', sizeScale: 0.91 },
    medium: { label: '中型標準', sizeScale: 1.00 },
    large:  { label: '大型巨貓', sizeScale: 1.08 },
  },
  furFluff: {
    sleek:  { label: '貼順短毛', fluffiness: 0.22 },
    plush:  { label: '絨厚中毛', fluffiness: 0.56 },
    fluffy: { label: '蓬鬆長毛', fluffiness: 0.88 },
  },
  temperament: {
    clingy:  { label: '黏人撒嬌', desc: '甜笑暖眼、尾巴高舉輕快搖擺、超愛貼貼' },
    playful: { label: '活潑好奇', desc: '靈動眨眼、視線好奇掃視、精力滿滿' },
    gentle:  { label: '溫柔淡定', desc: '柔和微笑、沉靜陪伴、氣質溫潤' },
    cool:    { label: '高冷傲嬌', desc: '微瞇酷眼、沉穩霸氣站姿、尾巴慢擺' },
  },
  earShape: {
    upright: { label: '立耳' },
    folded:  { label: '摺耳' },
  },
  pupilMood: {
    wide:     { label: '圓亮撒嬌瞳' },
    balanced: { label: '寶石杏仁瞳' },
    slit:     { label: '銳利豎瞳' },
  },
};

export const OUTFIT_STYLES = WARDROBE_OUTFIT_STYLES;

export function defaultOutfitForGender(gender = 'female') {
  // CR-0031：D13 男／女／中性三種預設服裝
  return gender === 'male' ? 'male_blazer' : gender === 'neutral' ? 'neutral_blazer' : 'dress';
}

export function normalizeOutfitForGender(outfitStyle, gender = 'female') {
  return normalizeWardrobeOutfit(outfitStyle, gender);
}

export const CAT_PRESETS = {
  cocoa: {
    key: 'cocoa',
    nickname: '可可',
    gender: 'female',
    coat: '玳瑁長毛・綠眼',
    persona: '優雅又愛撒嬌，偶爾傲嬌、嘴硬心軟',
    patternType: 'tortoiseshell',
    patternLabel: PATTERN_META.tortoiseshell.label,
    primaryColor: '#2f1d14',
    secondaryColor: '#d9883b',
    accentColor: '#f6d8a8',
    whiteRatio: 0.08,
    hasWhiteChest: true,
    hasWhitePaws: false,
    eyeColor: '#28c96b',
    eyeLabel: '翠綠瞳',
    hairStyle: 'side_noble',
    outfitStyle: 'shino_uniform',
    outfitTheme: 'heritage_tweed',
    outfit: {
      main: '#3f5948', shade: '#431a2c', trim: '#f2cf88', ribbon: '#d94d6e',
      collar: '#fff9f2', plaidA: '#8a3d5a', plaidB: '#f2cf88', shoes: '#3e2018',
    },
    catDna: {
      bodyBuild: 'standard', chubbiness: 0.0, ageStage: 'young',
      sizeClass: 'medium', sizeScale: 1.00,
      furFluff: 'fluffy', fluffiness: 0.84,
      temperament: 'clingy',
      earShape: 'upright',
      pupilMood: 'balanced', eyeSize: 1.04,
      leftEarColor: '#2b1a12', rightEarColor: '#9c5928',
      leftHairColor: '#2f1d14', rightHairColor: '#b56e32',
      chestBibColor: '#f6e4c8', pawSockColor: '#4c3222',
      asymmetry: 0.36, spotDensity: 0.42, avgSpotRadius: 0.11, stripeStrength: 0.25,
      patches: [
        { x: 0.28, y: 0.26, r: 0.12, color: '#d9883b', contrast: 0.62, shape: 'oval' },
        { x: 0.72, y: 0.32, r: 0.14, color: '#e6a85c', contrast: 0.68, shape: 'round' },
        { x: 0.50, y: 0.68, r: 0.13, color: '#f6d8a8', contrast: 0.70, shape: 'oval' },
      ],
    },
    hair: '#2f1d14', hairShade: '#d9883b', iris: '#28c96b',
    tops: '#6d3048', topsShade: '#431a2c', shoes: '#3e2018',
    tail: '#2f1d14', tailTip: '#d9883b',
    label: '可可・玳瑁貓人',
  },
  binbin: {
    key: 'binbin',
    nickname: '賓賓',
    gender: 'female',
    coat: '賓士（黑白）短毛・綠眼',
    persona: '紳士派、好奇心旺盛，喜歡陪主人工作',
    patternType: 'tuxedo',
    patternLabel: PATTERN_META.tuxedo.label,
    primaryColor: '#1d2230',
    secondaryColor: '#f7f8fc',
    accentColor: '#ffffff',
    whiteRatio: 0.42,
    hasWhiteChest: true,
    hasWhitePaws: true,
    eyeColor: '#24cc6c',
    eyeLabel: '翡翠綠瞳',
    hairStyle: 'short_bob',
    outfitStyle: 'blazer',
    outfitTheme: 'noble_academy',
    outfit: {
      main: '#2a1d2e', shade: '#10182b', trim: '#e6c57a', ribbon: '#c73a55',
      collar: '#ffffff', plaidA: '#2c4169', plaidB: '#d8b76c', shoes: '#1b202d',
    },
    catDna: {
      bodyBuild: 'slender', chubbiness: -0.45,
      sizeClass: 'medium', sizeScale: 0.99,
      furFluff: 'sleek', fluffiness: 0.24,
      temperament: 'playful',
      earShape: 'upright',
      pupilMood: 'wide', eyeSize: 1.05,
      leftEarColor: '#1b202e', rightEarColor: '#1e2433',
      leftHairColor: '#1d2230', rightHairColor: '#242a3a',
      chestBibColor: '#ffffff', pawSockColor: '#f8f9fc',
      asymmetry: 0.14, spotDensity: 0.28, avgSpotRadius: 0.14, stripeStrength: 0.15,
      patches: [
        { x: 0.50, y: 0.72, r: 0.18, color: '#ffffff', contrast: 0.92, shape: 'oval' },
        { x: 0.34, y: 0.48, r: 0.09, color: '#f2f4fa', contrast: 0.85, shape: 'round' },
      ],
    },
    hair: '#1d2230', hairShade: '#f7f8fc', iris: '#24cc6c',
    tops: '#1f2b46', topsShade: '#10182b', shoes: '#1b202d',
    tail: '#1d2230', tailTip: '#ffffff',
    label: '賓賓・賓士貓人',
  },
  orange: {
    key: 'orange',
    nickname: '橘子',
    gender: 'female',
    coat: '橘白虎斑長毛・琥珀瞳',
    persona: '愛曬太陽、貪吃又超黏人，個性溫暖',
    patternType: 'tabby',
    patternLabel: PATTERN_META.tabby.label,
    primaryColor: '#e99442',
    secondaryColor: '#a6511c',
    accentColor: '#fff5e6',
    whiteRatio: 0.34,
    hasWhiteChest: true,
    hasWhitePaws: true,
    eyeColor: '#f09e18',
    eyeLabel: '金琥珀瞳',
    hairStyle: 'twintails',
    outfitStyle: 'dress',
    outfitTheme: 'british_autumn',
    outfit: {
      main: '#8c522b', shade: '#172e42', trim: '#f6d186', ribbon: '#e05d44',
      collar: '#fffaf2', plaidA: '#3b6a8c', plaidB: '#f2b75c', shoes: '#5a321b',
    },
    catDna: {
      bodyBuild: 'chubby', chubbiness: 0.58, ageStage: 'young',
      sizeClass: 'medium', sizeScale: 1.02,
      furFluff: 'fluffy', fluffiness: 0.78,
      temperament: 'clingy',
      earShape: 'upright',
      pupilMood: 'wide', eyeSize: 1.04,
      leftEarColor: '#e99442', rightEarColor: '#dc8234',
      leftHairColor: '#e99442', rightHairColor: '#f2b068',
      chestBibColor: '#fff8ec', pawSockColor: '#fff6e8',
      asymmetry: 0.18, spotDensity: 0.32, avgSpotRadius: 0.10, stripeStrength: 0.62,
      patches: [
        { x: 0.50, y: 0.72, r: 0.16, color: '#fff8ec', contrast: 0.56, shape: 'oval' },
        { x: 0.32, y: 0.30, r: 0.10, color: '#b85b20', contrast: 0.48, shape: 'stripe' },
        { x: 0.68, y: 0.34, r: 0.10, color: '#b85b20', contrast: 0.48, shape: 'stripe' },
      ],
    },
    hair: '#e99442', hairShade: '#a6511c', iris: '#f09e18',
    tops: '#2a4d69', topsShade: '#172e42', shoes: '#5a321b',
    tail: '#e99442', tailTip: '#fff5e6',
    label: '橘子・橘白貓人',
  },
};

export function inferPaletteKey(cat) {
  if (!cat) return 'orange';
  if (cat.paletteKey && CAT_PRESETS[cat.paletteKey]) return cat.paletteKey;
  const hay = [cat.id, cat.runName, cat.nickname, cat.coat].filter(Boolean).join(' ').toLowerCase();
  if (/cocoa|可可|photo1|tortie|tortoiseshell|玳瑁/.test(hay)) return 'cocoa';
  if (/binbin|賓賓|photo2|tuxedo|賓士/.test(hay)) return 'binbin';
  if (/orange|橘子|photo4|ginger|橘/.test(hay)) return 'orange';
  return 'orange';
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex) {
  const m = String(hex || '#888888').replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.padEnd(6, '8');
  return [parseInt(v.slice(0, 2), 16) || 0, parseInt(v.slice(2, 4), 16) || 0, parseInt(v.slice(4, 6), 16) || 0];
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  // 感知加權歐氏距離（近似 CIELAB）
  const rmean = (r1 + r2) * 0.5;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
}

function buildOutfitForPattern(patternType, gender = 'female') {
  const male = gender === 'male';
  const maleMap = {
    tortoiseshell: { outfitStyle: 'male_blazer', outfit: { main: '#3a2232', shade: '#22121d', trim: '#e8c47a', ribbon: '#b5463c', collar: '#fffaf2', plaidA: '#553249', plaidB: '#e8c47a', shoes: '#361d14' } },
    tuxedo:        { outfitStyle: 'male_blazer', outfit: { main: '#1c263e', shade: '#0f1626', trim: '#e5c67a', ribbon: '#b8324b', collar: '#ffffff', plaidA: '#2a3a5e', plaidB: '#d9ba6e', shoes: '#181c26' } },
    tabby:         { outfitStyle: 'male_blazer', outfit: { main: '#2a3e63', shade: '#18243d', trim: '#ecc872', ribbon: '#c74627', collar: '#fffaf2', plaidA: '#3d5a8a', plaidB: '#e0a94f', shoes: '#4d2b18' } },
    spotted:       { outfitStyle: 'male_casual', outfit: { main: '#263854', shade: '#152033', trim: '#f0cf82', ribbon: '#d14b4b', collar: '#ffffff', plaidA: '#3a5378', plaidB: '#f0cf82', shoes: '#222632' } },
    calico:        { outfitStyle: 'male_casual', outfit: { main: '#2f4b43', shade: '#1b2e29', trim: '#f2ce7c', ribbon: '#d65d3a', collar: '#fffaf2', plaidA: '#43695e', plaidB: '#f2ce7c', shoes: '#4a2a19' } },
    point:         { outfitStyle: 'male_blazer', outfit: { main: '#273a5e', shade: '#16233b', trim: '#d9e3f5', ribbon: '#4c7cc2', collar: '#ffffff', plaidA: '#3a5485', plaidB: '#c5d6f2', shoes: '#382c26' } },
    blue_gray:     { outfitStyle: 'male_blazer', outfit: { main: '#2e3852', shade: '#1b2133', trim: '#d8dee8', ribbon: '#5d7ab0', collar: '#f8fafc', plaidA: '#425073', plaidB: '#c9d4e8', shoes: '#242733' } },
    white:         { outfitStyle: 'male_casual', outfit: { main: '#38527d', shade: '#223352', trim: '#f4d98e', ribbon: '#e07a96', collar: '#ffffff', plaidA: '#5072ab', plaidB: '#f4d98e', shoes: '#4a3d38' } },
    black:         { outfitStyle: 'male_blazer', outfit: { main: '#261e3d', shade: '#140f24', trim: '#f0cc75', ribbon: '#a62848', collar: '#faf8ff', plaidA: '#3c2e5e', plaidB: '#e8c46d', shoes: '#17151f' } },
    bicolor:       { outfitStyle: 'male_casual', outfit: { main: '#2d4666', shade: '#1a2b42', trim: '#f0cf80', ribbon: '#d45242', collar: '#ffffff', plaidA: '#40628c', plaidB: '#f0cf80', shoes: '#40291c' } },
    solid:         { outfitStyle: 'male_blazer', outfit: { main: '#2a3e63', shade: '#18243d', trim: '#ecc872', ribbon: '#c74627', collar: '#fffaf2', plaidA: '#3d5a8a', plaidB: '#e0a94f', shoes: '#4d2b18' } },
  };
  const femaleMap = {
    tortoiseshell: { outfitStyle: 'dress',  outfit: { main: '#6d3048', shade: '#431a2c', trim: '#f2cf88', ribbon: '#d94d6e', collar: '#fff9f2', plaidA: '#8a3d5a', plaidB: '#f2cf88', shoes: '#3e2018' } },
    tuxedo:        { outfitStyle: 'blazer', outfit: { main: '#1f2b46', shade: '#10182b', trim: '#e6c57a', ribbon: '#c73a55', collar: '#ffffff', plaidA: '#2c4169', plaidB: '#d8b76c', shoes: '#1b202d' } },
    tabby:         { outfitStyle: 'dress',  outfit: { main: '#2a4d69', shade: '#172e42', trim: '#f6d186', ribbon: '#e05d44', collar: '#fffaf2', plaidA: '#3b6a8c', plaidB: '#f2b75c', shoes: '#5a321b' } },
    spotted:       { outfitStyle: 'blazer', outfit: { main: '#2b405e', shade: '#18263b', trim: '#f4d282', ribbon: '#d9534f', collar: '#ffffff', plaidA: '#3f5d87', plaidB: '#f4d282', shoes: '#262b38' } },
    calico:        { outfitStyle: 'dress',  outfit: { main: '#385c4f', shade: '#203830', trim: '#f5d484', ribbon: '#e86842', collar: '#fffaf0', plaidA: '#4e7d6c', plaidB: '#f2c36b', shoes: '#522f1c' } },
    point:         { outfitStyle: 'blazer', outfit: { main: '#2d3f66', shade: '#1a2540', trim: '#d8e4f5', ribbon: '#5889cc', collar: '#ffffff', plaidA: '#435d91', plaidB: '#c8daf5', shoes: '#3d302a' } },
    blue_gray:     { outfitStyle: 'blazer', outfit: { main: '#3a425e', shade: '#21273b', trim: '#e2e6f0', ribbon: '#7c96cc', collar: '#f8fafc', plaidA: '#505b80', plaidB: '#cfd8eb', shoes: '#292c3a' } },
    white:         { outfitStyle: 'dress',  outfit: { main: '#5373a6', shade: '#334b73', trim: '#f7e09b', ribbon: '#f08aa8', collar: '#ffffff', plaidA: '#6f90c4', plaidB: '#f7e09b', shoes: '#594842' } },
    black:         { outfitStyle: 'blazer', outfit: { main: '#3b204d', shade: '#221030', trim: '#f2ce74', ribbon: '#c73256', collar: '#faf6ff', plaidA: '#55306e', plaidB: '#e8c166', shoes: '#1b1724' } },
    bicolor:       { outfitStyle: 'dress',  outfit: { main: '#355070', shade: '#1e3147', trim: '#f5d384', ribbon: '#e05b4c', collar: '#ffffff', plaidA: '#4a6e96', plaidB: '#f2c872', shoes: '#472d1f' } },
    solid:         { outfitStyle: 'dress',  outfit: { main: '#2a4d69', shade: '#172e42', trim: '#f6d186', ribbon: '#e05d44', collar: '#fffaf2', plaidA: '#3b6a8c', plaidB: '#f2b75c', shoes: '#5a321b' } },
  };
  const m = male ? maleMap : femaleMap;
  return m[patternType] || m.solid;
}

// 輕量 K-means 分群（用於背景建模與前景主色提取，無外部依賴）
function kmeansRgb(samples, k = 4, iters = 8) {
  if (!samples.length) return [];
  const kk = Math.min(k, samples.length);
  const centers = [];
  for (let i = 0; i < kk; i++) {
    const idx = Math.floor((i * samples.length) / kk);
    centers.push([samples[idx][0], samples[idx][1], samples[idx][2]]);
  }
  const counts = new Int32Array(kk);
  const sums = Array.from({ length: kk }, () => [0, 0, 0]);
  for (let it = 0; it < iters; it++) {
    counts.fill(0);
    for (let c = 0; c < kk; c++) { sums[c][0] = 0; sums[c][1] = 0; sums[c][2] = 0; }
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let best = 0, bestD = 1e9;
      for (let c = 0; c < kk; c++) {
        const d = colorDist(s[0], s[1], s[2], centers[c][0], centers[c][1], centers[c][2]);
        if (d < bestD) { bestD = d; best = c; }
      }
      counts[best]++;
      sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2];
    }
    for (let c = 0; c < kk; c++) {
      if (counts[c] > 0) {
        centers[c][0] = sums[c][0] / counts[c];
        centers[c][1] = sums[c][1] / counts[c];
        centers[c][2] = sums[c][2] / counts[c];
      }
    }
  }
  return centers.map((rgb, i) => ({ rgb, count: counts[i], hex: rgbToHex(rgb[0], rgb[1], rgb[2]) }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);
}


// =========================================================================
// CR-0032：通用「GrabCut-lite」貓咪前景精修（9 種子多次初始化＋Lab 色彩模型＋ICM 平滑＋孔洞填補）
// 目的：原 160px 粗略去背在青藍牆面／花紋地磚／木箱背景上會殘留背景色，污染毛色拓撲。
// 本精修 100% 通用（零單張照片規則）：以紋理能量挑前景種子、邊界環挑背景種子、Lab 最近叢集分類，
// 並以「紋理×面積×緊實度」選出最像貓的前景連通區。耗時約 60–120ms（160px）。
// =========================================================================
function _rgbToLabArray(data, N) {
  const out = new Float32Array(N * 3);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < N; i++) {
    let r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
    g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
    b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;
    const X = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
    const Y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
    const Z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z);
    out[i * 3] = 116 * fy - 16; out[i * 3 + 1] = 500 * (fx - fy); out[i * 3 + 2] = 200 * (fy - fz);
  }
  return out;
}

function _kmeansLab(samples, k, iters = 8) {
  const n = samples.length;
  if (!n) return [];
  const kk = Math.min(k, n);
  const C = [];
  for (let i = 0; i < kk; i++) { const s = samples[Math.floor((i * (n - 1)) / kk)]; C.push([s[0], s[1], s[2]]); }
  const lab = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      const s = samples[i]; let best = 0, bd = 1e18;
      for (let c = 0; c < kk; c++) {
        const dl = s[0] - C[c][0], da = s[1] - C[c][1], db = s[2] - C[c][2];
        const d = dl * dl + da * da + db * db;
        if (d < bd) { bd = d; best = c; }
      }
      lab[i] = best;
    }
    const cnt = new Int32Array(kk), sum = new Float64Array(kk * 3);
    for (let i = 0; i < n; i++) {
      const c = lab[i], s = samples[i];
      cnt[c]++; sum[c * 3] += s[0]; sum[c * 3 + 1] += s[1]; sum[c * 3 + 2] += s[2];
    }
    for (let c = 0; c < kk; c++) if (cnt[c] > 0) {
      C[c][0] = sum[c * 3] / cnt[c]; C[c][1] = sum[c * 3 + 1] / cnt[c]; C[c][2] = sum[c * 3 + 2] / cnt[c];
    }
  }
  return C;
}

function _nearestLabDist(L, a, b, C) {
  let best = 1e18;
  for (let c = 0; c < C.length; c++) {
    const dl = L - C[c][0], da = a - C[c][1], db = b - C[c][2];
    const d = dl * dl + da * da + db * db;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function _percentile(vals, p) {
  if (!vals.length) return 0;
  const s = Float32Array.from(vals); s.sort();
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
}

const _GC_SEEDS = [[0.5, 0.5], [0.34, 0.34], [0.5, 0.34], [0.66, 0.34], [0.34, 0.5], [0.66, 0.5], [0.34, 0.64], [0.5, 0.64], [0.66, 0.64]];

// 背景色模型擴張：以四邊邊框環＋原 trueBg 為種子，把與背景色接近且偏平滑的相鄰像素逐步納入背景
// （可吸收花紋磁磚／木箱／背景紙等原粗遮罩漏判的背景，不會越過高紋理的貓毛）
function _growBgMask(lab, tex, trueBg, W, H, T = 15.0, Ttex = 20.0, passes = 10, K = 7) {
  const N = W * H, bg = new Uint8Array(N);
  let cnt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, nx = x / (W - 1), ny = y / (H - 1);
    const ring = nx < 0.035 || nx > 0.965 || ny < 0.045 || ny > 0.955;
    if (trueBg[i] || ring) { bg[i] = 1; cnt++; }
  }
  const bgSamples = [];
  const stride = (arr, cap) => { if (arr.length <= cap) return arr; const st = Math.ceil(arr.length / cap); const o = []; for (let i = 0; i < arr.length; i += st) o.push(arr[i]); return o; };
  for (let pass = 0; pass < passes; pass++) {
    bgSamples.length = 0;
    const stepS = Math.max(1, Math.ceil(cnt / 1600));
    let seen = 0;
    for (let i = 0; i < N; i++) {
      if (!bg[i]) continue;
      if (seen++ % stepS === 0) bgSamples.push([lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]);
    }
    const C = _kmeansLab(stride(bgSamples, 1400), K, 7);
    if (!C.length) break;
    const add = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (bg[i] || tex[i] >= Ttex) continue;
      if (!(bg[i - 1] || bg[i + 1] || bg[i - W] || bg[i + W])) continue;
      if (_nearestLabDist(lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2], C) < T) add.push(i);
    }
    if (!add.length) break;
    for (let k = 0; k < add.length; k++) { bg[add[k]] = 1; cnt++; }
  }
  return { bg, cnt };
}

function _runGrabcutCat(lab, tex, oldFg, bg2, W, H, sx, sy, K = 6, priorAmp = 9.0, beta = 3.0, iters = 2, margin = 13.0) {
  const N = W * H;
  // 背景色彩模型：固定取自擴張後的背景（不讓空間先驗把地磚／木箱教成前景）
  let bgCnt = 0; for (let i = 0; i < N; i++) bgCnt += bg2[i];
  const bgStep = Math.max(1, Math.ceil(bgCnt / 1400));
  const bgS = [];
  let seen = 0;
  for (let i = 0; i < N; i++) if (bg2[i] && (seen++ % bgStep === 0)) bgS.push([lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]);
  let Cb = _kmeansLab(bgS, K, 8);
  if (!Cb.length) return null;
  // 前景種子：種子橢圓內、原前景遮罩內、且顏色與背景模型有足夠差距（排除落在磁磚上的種子）
  const ellM = [], fgS = [];
  let ellAll = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, nx = x / (W - 1), ny = y / (H - 1);
    if (((nx - sx) / 0.13) ** 2 + ((ny - sy) / 0.14) ** 2 < 1) ellAll.push(i);
  }
  let src = ellAll.filter((i) => oldFg[i] && _nearestLabDist(lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2], Cb) >= margin);
  if (src.length < 20) src = ellAll.filter((i) => oldFg[i]);
  if (src.length < 8) src = ellAll;
  const tFg = _percentile(src.map((i) => tex[i]), 0.45);
  let fgIdx = src.filter((i) => tex[i] >= tFg);
  if (fgIdx.length < 12) fgIdx = src;
  for (const i of fgIdx) fgS.push([lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]);
  const sub = (arr, cap) => { if (arr.length <= cap) return arr; const st = Math.ceil(arr.length / cap); const o = []; for (let i = 0; i < arr.length; i += st) o.push(arr[i]); return o; };
  let Cf = _kmeansLab(sub(fgS, 1200), K, 8);
  if (!Cf.length) return null;
  const prior = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = x / (W - 1), ny = y / (H - 1);
    const r = Math.sqrt(((nx - sx) / 0.40) ** 2 + ((ny - sy) / 0.42) ** 2);
    prior[y * W + x] = priorAmp * (1.0 - r);
  }
  const fg = new Uint8Array(N), score = new Float32Array(N), tmp = new Uint8Array(N);
  const db = new Float32Array(N), df = new Float32Array(N);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < N; i++) {
      const la = lab[i * 3], lb = lab[i * 3 + 1], lc = lab[i * 3 + 2];
      db[i] = _nearestLabDist(la, lb, lc, Cb); df[i] = _nearestLabDist(la, lb, lc, Cf);
      score[i] = db[i] - df[i] + prior[i];
      fg[i] = score[i] > 0 ? 1 : 0;
    }
    for (let pass = 0; pass < 3; pass++) {
      tmp.set(fg);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const nb = tmp[i - 1] + tmp[i + 1] + tmp[i - W] + tmp[i + W];
        fg[i] = score[i] + beta * (2 * nb - 4) > 0 ? 1 : 0;
      }
    }
    // 以「不含空間先驗」的信心重新訓練色彩模型
    const cf = [], cb = [];
    for (let i = 0; i < N; i++) {
      const col = [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
      if (fg[i] && score[i] - prior[i] > 6.0) cf.push(col);
      else if (!fg[i] && (df[i] - db[i]) - prior[i] > 6.0) cb.push(col);
    }
    if (cf.length > 40) Cf = _kmeansLab(sub(cf, 1400), K, 8);
    if (cb.length > 40) Cb = _kmeansLab(sub(cb, 1400), K, 8);
  }
  // 尾段清理：以最終色彩模型做一次無空間先驗判定，清掉靠空間先驗殘留的背景色
  for (let i = 0; i < N; i++) {
    if (!fg[i]) continue;
    const la = lab[i * 3], lb = lab[i * 3 + 1], lc = lab[i * 3 + 2];
    const db2 = _nearestLabDist(la, lb, lc, Cb), df2 = _nearestLabDist(la, lb, lc, Cf);
    if (df2 - db2 >= 6.0) fg[i] = 0;
  }
  // 保留最靠近種子且最大的前景連通區
  const vis = new Uint8Array(N), comp = new Int32Array(N);
  let best = null; let bs = -1;
  for (let s0 = 0; s0 < N; s0++) {
    if (!fg[s0] || vis[s0]) continue;
    let qh = 0, qt = 0; comp[qt++] = s0; vis[s0] = 1; let sumX = 0, sumY = 0;
    while (qh < qt) {
      const p = comp[qh++], px = p % W, py = (p / W) | 0; sumX += px; sumY += py;
      if (px > 0 && fg[p - 1] && !vis[p - 1]) { vis[p - 1] = 1; comp[qt++] = p - 1; }
      if (px < W - 1 && fg[p + 1] && !vis[p + 1]) { vis[p + 1] = 1; comp[qt++] = p + 1; }
      if (py > 0 && fg[p - W] && !vis[p - W]) { vis[p - W] = 1; comp[qt++] = p - W; }
      if (py < H - 1 && fg[p + W] && !vis[p + W]) { vis[p + W] = 1; comp[qt++] = p + W; }
    }
    const ct = qt, ccx = sumX / ct / W, ccy = sumY / ct / H;
    const dist = Math.hypot((ccx - sx) / 0.40, (ccy - sy) / 0.42);
    const sc = ct * Math.max(0.15, 1.3 - dist);
    if (sc > bs) { bs = sc; best = comp.slice(0, ct); }
  }
  const out = new Uint8Array(N);
  if (best) for (let k = 0; k < best.length; k++) out[best[k]] = 1;
  return best ? out : null;
}

function _fillHolesMask(fg, W, H) {
  const N = W * H, vis = new Uint8Array(N), q = new Int32Array(N), comp = new Int32Array(N);
  for (let s0 = 0; s0 < N; s0++) {
    if (fg[s0] || vis[s0]) continue;
    let qh = 0, qt = 0, border = false; comp[qt++] = s0; vis[s0] = 1;
    while (qh < qt) {
      const p = comp[qh++], px = p % W, py = (p / W) | 0;
      if (px === 0 || py === 0 || px === W - 1 || py === H - 1) border = true;
      if (px > 0 && !fg[p - 1] && !vis[p - 1]) { vis[p - 1] = 1; comp[qt++] = p - 1; }
      if (px < W - 1 && !fg[p + 1] && !vis[p + 1]) { vis[p + 1] = 1; comp[qt++] = p + 1; }
      if (py > 0 && !fg[p - W] && !vis[p - W]) { vis[p - W] = 1; comp[qt++] = p - W; }
      if (py < H - 1 && !fg[p + W] && !vis[p + W]) { vis[p + W] = 1; comp[qt++] = p + W; }
    }
    if (!border && qt < 0.012 * N) for (let k = 0; k < qt; k++) fg[comp[k]] = 1;
  }
  return fg;
}

function _smoothMask(fg, W, H) {
  const N = W * H, tmp = Uint8Array.from(fg);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const nb = tmp[i - 1] + tmp[i + 1] + tmp[i - W] + tmp[i + W];
    fg[i] = tmp[i] + (nb >= 3 ? 1 : 0) >= 1 ? 1 : 0;
  }
  return fg;
}

function refineCoatMask(data, W, H, texEnergy, trueBg, oldFg) {
  const N = W * H;
  const lab = _rgbToLabArray(data, N);
  const grown = _growBgMask(lab, texEnergy, trueBg, W, H, 15.0, 20.0, 10, 7);
  const bg2 = (grown.cnt > N * 0.58 && grown.cnt < N * 0.90) ? grown.bg : null;
  const bgUse = bg2 || trueBg;
  const stat = (fg) => {
    let cnt = 0, sumT = 0, per = 0; const tv = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!fg[i]) continue;
      cnt++; sumT += texEnergy[i]; tv.push(texEnergy[i]);
      const left = x > 0 ? fg[i - 1] : 1, right = x < W - 1 ? fg[i + 1] : 1, up = y > 0 ? fg[i - W] : 1, down = y < H - 1 ? fg[i + W] : 1;
      if (!(left && right && up && down)) per++;
    }
    if (!cnt) return null;
    const area = cnt / N, mt = sumT / cnt, medt = _percentile(tv, 0.5);
    const comp = (4 * Math.PI * area * N) / Math.max(1, per * per);
    return { area, mt, medt, comp, per };
  };
  // 9 個種子全部做完整 4 輪精修，以「前景平均紋理（毛皮高頻）× 面積適中 × 緊實度」選出最像貓的解
  let final = null, fscore = -1e9;
  for (let si = 0; si < _GC_SEEDS.length; si++) {
    const [sx, sy] = _GC_SEEDS[si];
    let fg = _runGrabcutCat(lab, texEnergy, oldFg, bgUse, W, H, sx, sy, 6, 9.0, 3.0, 4, 13.0);
    if (!fg) continue;
    fg = _smoothMask(_fillHolesMask(fg, W, H), W, H);
    const st = stat(fg); if (!st || st.area < 0.045 || st.area > 0.85) continue;
    const sc = st.mt + Math.min(st.comp, 0.45) * 10 - Math.abs(st.area - 0.42) * 10;
    if (sc > fscore) { fscore = sc; final = fg; }
  }
  if (!final) return oldFg;
  let cnt = 0; for (let i = 0; i < N; i++) cnt += final[i];
  if (cnt < N * 0.05 || cnt > N * 0.85) return oldFg;
  return final;
}

// 產生顯示用的 5 維特徵徽章清單與摘要文字
export function buildDnaBadges(pal) {
  const dna = pal.catDna || {};
  const bLbl = DNA_META.bodyBuild[dna.bodyBuild]?.label || '標準勻稱';
  const aLbl = DNA_META.ageStage[dna.ageStage]?.label || '青春少年';
  const sLbl = DNA_META.sizeClass[dna.sizeClass]?.label || '中型標準';
  const fLbl = DNA_META.furFluff[dna.furFluff]?.label || '絨厚中毛';
  const tLbl = DNA_META.temperament[dna.temperament]?.label || '溫柔淡定';
  const eLbl = DNA_META.earShape[dna.earShape]?.label || '立耳';
  const pLbl = PATTERN_META[pal.patternType]?.label || pal.patternLabel || '自然純色';
  const badges = [
    { key: 'body', icon: '🐾', text: bLbl },
    { key: 'age',  icon: '🎂', text: aLbl },
    { key: 'size', icon: '📏', text: sLbl },
    { key: 'fur',  icon: '🧶', text: fLbl },
    { key: 'ear',  icon: '🐱', text: eLbl },
    { key: 'temp', icon: '💛', text: tLbl },
    { key: 'pat',  icon: '🎨', text: pLbl + (dna.patches?.length ? '（' + dna.patches.length + '處真斑）' : '') },
  ];
  if (pal.hasWhiteChest) badges.push({ key: 'chest', icon: '🤍', text: '白胸圍兜' });
  if (pal.hasWhitePaws) badges.push({ key: 'paws', icon: '🧦', text: '白手套／爪' });
  if ((dna.asymmetry || 0) >= 0.22) badges.push({ key: 'asym', icon: '✨', text: '左右不對稱花紋' });
  return badges;
}

export function buildSignatureSummary(pal) {
  const dna = pal.catDna || {};
  const meta = PATTERN_META[pal.patternType] || PATTERN_META.solid;
  const gZh = pal.gender === 'male' ? '♂ 男生' : pal.gender === 'neutral' ? '◈ 中性' : '♀ 女生';
  const bLbl = DNA_META.bodyBuild[dna.bodyBuild]?.label || '標準勻稱';
  const aLbl = DNA_META.ageStage[dna.ageStage]?.label || '青春少年';
  const sLbl = DNA_META.sizeClass[dna.sizeClass]?.label || '中型標準';
  const fLbl = DNA_META.furFluff[dna.furFluff]?.label || '絨厚中毛';
  const tLbl = DNA_META.temperament[dna.temperament]?.label || '溫柔淡定';
  const earStr = dna.earShape === 'folded' ? '・摺耳' : '';
  const marks = [
    pal.hasWhiteChest ? '白胸' : '',
    pal.hasWhitePaws ? '白爪' : '',
    (dna.asymmetry || 0) >= 0.22 ? '不對稱色塊' : '',
  ].filter(Boolean).join('/');
  return [
    meta.label,
    bLbl,
    aLbl,
    sLbl,
    fLbl + earStr,
    tLbl,
    pal.eyeLabel || '寶石瞳',
    marks || null,
    gZh,
  ].filter(Boolean).join('・');
}

// 讓 UI 微調或外部 VLM 結果安全套用到現有 palette
export function applyDnaOverrides(pal, overrides = {}) {
  const next = {
    ...pal,
    catDna: { ...(pal.catDna || {}) },
  };
  const d = next.catDna;
  if (overrides.bodyBuild && DNA_META.bodyBuild[overrides.bodyBuild]) {
    const normB = overrides.bodyBuild === 'stocky' ? 'chubby' : overrides.bodyBuild;
    d.bodyBuild = normB;
    d.chubbiness = typeof overrides.chubbiness === 'number' ? clamp(overrides.chubbiness, -1, 1) : DNA_META.bodyBuild[normB].chubbiness;
  }
  if (overrides.ageStage && DNA_META.ageStage[overrides.ageStage]) {
    d.ageStage = overrides.ageStage;
  } else if (typeof overrides.chubbiness === 'number') {
    d.chubbiness = clamp(overrides.chubbiness, -1, 1);
  }
  if (overrides.sizeClass && DNA_META.sizeClass[overrides.sizeClass]) {
    d.sizeClass = overrides.sizeClass;
    d.sizeScale = typeof overrides.sizeScale === 'number' ? clamp(overrides.sizeScale, 0.88, 1.12) : DNA_META.sizeClass[overrides.sizeClass].sizeScale;
  } else if (typeof overrides.sizeScale === 'number') {
    d.sizeScale = clamp(overrides.sizeScale, 0.88, 1.12);
  }
  if (overrides.furFluff && DNA_META.furFluff[overrides.furFluff]) {
    d.furFluff = overrides.furFluff;
    d.fluffiness = typeof overrides.fluffiness === 'number' ? clamp(overrides.fluffiness, 0, 1) : DNA_META.furFluff[overrides.furFluff].fluffiness;
  }
  if (overrides.temperament && DNA_META.temperament[overrides.temperament]) {
    d.temperament = overrides.temperament;
  }
  if (overrides.earShape && DNA_META.earShape[overrides.earShape]) {
    d.earShape = overrides.earShape;
  }
  if (overrides.pupilMood && DNA_META.pupilMood[overrides.pupilMood]) {
    d.pupilMood = overrides.pupilMood;
  }
  if (overrides.gender === 'male' || overrides.gender === 'female' || overrides.gender === 'neutral') {
    next.gender = overrides.gender;
    next.outfitStyle = normalizeOutfitForGender(next.outfitStyle, next.gender);
  }
  // CR-0030 修正：即時切換高訂布料主題（UI 「高訂服裝主題」下拉／setOutfitTheme）先前只帶入 overrides.outfitTheme 卻未寫回，
  // 導致主題切換無效、PBR 布料貼圖永遠停留在舊主題；補上寫回後由 applyCatAppearance 重新解析主題色票與 fabricStyle。
  if (overrides.outfitTheme && OUTFIT_THEMES[overrides.outfitTheme]) {
    next.outfitTheme = overrides.outfitTheme;
  }
  next.dnaBadges = buildDnaBadges(next);
  next.signatureSummary = buildSignatureSummary(next);
  return next;
}

// =========================================================================
// 核心：真實貓照深層空間像素蒸餾引擎（CR-0025）
// =========================================================================
export function analyzeCatPhoto(img, nickname = '新貓咪', opts = {}) {
  const gender = opts.gender === 'male' ? 'male' : opts.gender === 'neutral' ? 'neutral' : 'female';
  const natW = img.naturalWidth || img.width || 160;
  const natH = img.naturalHeight || img.height || 160;
  const aspect = natW / Math.max(1, natH);

  // 維持真實長寬比縮放至長邊 160px，避免胖瘦與輪廓比例失真
  const MAX_SIDE = 160;
  const W = aspect >= 1 ? MAX_SIDE : Math.max(64, Math.round(MAX_SIDE * aspect));
  const H = aspect >= 1 ? Math.max(64, Math.round(MAX_SIDE / aspect)) : MAX_SIDE;

  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;

  const lum = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    lum[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  }

  // Step 1: 計算每像素局部梯度與方向性（用來區分「毛絨高頻紋理」vs「平滑木牆／牆面／地板」）
  const gradMag = new Float32Array(N);
  const gxArr = new Float32Array(N);
  const gyArr = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = -lum[i - W - 1] + lum[i - W + 1] - 2 * lum[i - 1] + 2 * lum[i + 1] - lum[i + W - 1] + lum[i + W + 1];
      const gy = -lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1] + lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1];
      gxArr[i] = gx;
      gyArr[i] = gy;
      gradMag[i] = Math.hypot(gx, gy) * 0.25;
    }
  }

  // 局部 5x5 平均紋理能量（毛皮與臉部五官紋理明顯高於平滑背景）
  const texEnergy = new Float32Array(N);
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      let s = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const row = (y + dy) * W + x;
        for (let dx = -2; dx <= 2; dx++) s += gradMag[row + dx];
      }
      texEnergy[y * W + x] = s / 25;
    }
  }

  // Step 2: 四邊界背景色多群建模（特別針對上、左、右牆面與底部地板／毛毯）
  const borderSamples = [];
  const bwX = Math.max(4, Math.round(W * 0.06));
  const bwY = Math.max(4, Math.round(H * 0.07));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x < bwX || x >= W - bwX || y < bwY || y >= H - Math.max(3, Math.round(H * 0.04))) {
        if ((x + y) % 2 === 0) {
          const o = (y * W + x) * 4;
          borderSamples.push([data[o], data[o + 1], data[o + 2]]);
        }
      }
    }
  }
  const bgClusters = kmeansRgb(borderSamples, 4, 8);

  // Step 3: 通用多群背景剔除＋邊界連通去背＋前景孔洞填補（100% 通用，抗木牆／花紋地磚／綠葉／毛毯背景）
  const isBg = new Uint8Array(N);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;

  const minBgDist = (idx) => {
    const o = idx * 4;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    let best = 1e9;
    for (let c = 0; c < bgClusters.length; c++) {
      const cr = bgClusters[c].rgb;
      const d = colorDist(r, g, b, cr[0], cr[1], cr[2]);
      if (d < best) best = d;
    }
    return best;
  };

  // (a) 標記明顯屬於背景色群或非貓毛色（綠葉／青藍牆面）的像素，保護中央核心區域
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      const { h, s, v } = rgbToHsv(r, g, b);
      const nx = x / W, ny = y / H;
      const centerR = Math.hypot((nx - 0.5) * 2, (ny - 0.48) * 2);
      const bgD = minBgDist(idx);

      // 非貓毛背景色：鮮綠植物葉片、青藍背景牆（避開眼部區域的小範圍綠／藍瞳）
      const isFoliageOrTeal = (h >= 78 && h <= 205 && s > 0.28 && v > 0.22 && centerR > 0.36);
      // 邊界色群匹配：外圍直接剔除，內區需更嚴格色差＋低毛絨紋理才剔除
      const isBorderColor =
        (centerR > 0.85 && bgD < 52) ||
        (centerR > 0.52 && bgD < 40 && texEnergy[idx] < 24) ||
        (centerR > 0.34 && bgD < 28 && texEnergy[idx] < 13);

      if (isFoliageOrTeal || isBorderColor) {
        isBg[idx] = 1;
      }
    }
  }

  // (b) 僅保留「連通至影像四邊」的背景，自動填補貓咪身體內部的孔洞（確保 solidity 精準反映外輪廓胖瘦！）
  const trueBg = new Uint8Array(N);
  for (let x = 0; x < W; x++) {
    for (const y of [0, H - 1]) {
      const idx = y * W + x;
      if (isBg[idx] && !trueBg[idx]) { trueBg[idx] = 1; queue[qt++] = idx; }
    }
  }
  for (let y = 1; y < H - 1; y++) {
    for (const x of [0, W - 1]) {
      const idx = y * W + x;
      if (isBg[idx] && !trueBg[idx]) { trueBg[idx] = 1; queue[qt++] = idx; }
    }
  }
  while (qh < qt) {
    const p = queue[qh++];
    const px = p % W, py = (p / W) | 0;
    if (px > 0 && isBg[p - 1] && !trueBg[p - 1]) { trueBg[p - 1] = 1; queue[qt++] = p - 1; }
    if (px < W - 1 && isBg[p + 1] && !trueBg[p + 1]) { trueBg[p + 1] = 1; queue[qt++] = p + 1; }
    if (py > 0 && isBg[p - W] && !trueBg[p - W]) { trueBg[p - W] = 1; queue[qt++] = p - W; }
    if (py < H - 1 && isBg[p + W] && !trueBg[p + W]) { trueBg[p + W] = 1; queue[qt++] = p + W; }
  }

  // (c) 保留最大且最居中的前景連通區塊
  const fgMask = new Uint8Array(N);
  const visited = new Uint8Array(N);
  let bestComp = null;
  let bestScore = -1;
  const compBuf = new Int32Array(N);

  for (let i = 0; i < N; i++) {
    if (trueBg[i] || visited[i]) continue;
    let ch = 0, ct = 0;
    visited[i] = 1; compBuf[ct++] = i;
    let sumX = 0, sumY = 0;
    while (ch < ct) {
      const p = compBuf[ch++];
      const px = p % W, py = (p / W) | 0;
      sumX += px; sumY += py;
      if (px > 0 && !trueBg[p - 1] && !visited[p - 1]) { visited[p - 1] = 1; compBuf[ct++] = p - 1; }
      if (px < W - 1 && !trueBg[p + 1] && !visited[p + 1]) { visited[p + 1] = 1; compBuf[ct++] = p + 1; }
      if (py > 0 && !trueBg[p - W] && !visited[p - W]) { visited[p - W] = 1; compBuf[ct++] = p - W; }
      if (py < H - 1 && !trueBg[p + W] && !visited[p + W]) { visited[p + W] = 1; compBuf[ct++] = p + W; }
    }
    const cx = sumX / ct / W, cy = sumY / ct / H;
    const centerWeight = Math.max(0.20, 1.25 - Math.hypot(cx - 0.5, cy - 0.50));
    const score = ct * centerWeight;
    if (score > bestScore) {
      bestScore = score;
      bestComp = compBuf.slice(0, ct);
    }
  }

  let fgArea = 0;
  if (bestComp && bestComp.length > N * 0.08 && bestComp.length < N * 0.96) {
    for (let i = 0; i < bestComp.length; i++) fgMask[bestComp[i]] = 1;
    fgArea = bestComp.length;
  } else {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x / W - 0.5) / 0.38, dy = (y / H - 0.50) / 0.40;
        if (dx * dx + dy * dy <= 1.0) { fgMask[y * W + x] = 1; fgArea++; }
      }
    }
  }

  // CR-0032：GrabCut-lite 前景精修（移除青牆／地磚／木箱等背景殘留）→ 僅供「毛色拓撲」使用，
  // 不更動 v1.8 既有的 fgMask／體態／花紋／瞳色指標，避免既有調校退化。
  let coatMask = fgMask;
  try {
    const refined = refineCoatMask(data, W, H, texEnergy, trueBg, fgMask);
    let refinedArea = 0;
    for (let i = 0; i < N; i++) refinedArea += refined[i];
    if (refined !== fgMask && refinedArea > N * 0.05 && refinedArea < N * 0.85) coatMask = refined;
  } catch (e) { /* 精修失敗時沿用原遮罩 */ }
  // CR-0032：色彩／花紋／斑塊／左右分區色等「毛色相關」統計改用去背精修後的 coatMask，
  // 避免背景（磁磚、木箱、布景）污染主色、副色與花紋判定；體態／毛質／耳型仍用原 fgMask（維持 v1.8 行為）。
  let cMinX = W, cMaxX = -1, cMinY = H, cMaxY = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (coatMask[y * W + x]) {
    if (x < cMinX) cMinX = x; if (x > cMaxX) cMaxX = x; if (y < cMinY) cMinY = y; if (y > cMaxY) cMaxY = y;
  }
  if (cMaxX < cMinX) { cMinX = minX; cMaxX = maxX; cMinY = minY; cMaxY = maxY; }
  const cBboxW = Math.max(10, cMaxX - cMinX + 1), cBboxH = Math.max(10, cMaxY - cMinY + 1);
  const colorMask = coatMask;

  // 計算前景邊界框、周長與水平寬度分佈
  let minX = W, maxX = 0, minY = H, maxY = 0, fgPerim = 0;
  const rowLeft = new Int32Array(H).fill(W);
  const rowRight = new Int32Array(H).fill(-1);
  const colTop = new Int32Array(W).fill(H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x < rowLeft[y]) rowLeft[y] = x;
      if (x > rowRight[y]) rowRight[y] = x;
      if (y < colTop[x]) colTop[x] = y;
      if (x === 0 || x === W - 1 || y === 0 || y === H - 1 ||
          !fgMask[i - 1] || !fgMask[i + 1] || !fgMask[i - W] || !fgMask[i + W]) {
        fgPerim++;
      }
    }
  }

  const bboxW = Math.max(10, maxX - minX + 1);
  const bboxH = Math.max(10, maxY - minY + 1);
  const bboxArea = bboxW * bboxH;

  // =========================================================================
  // 維度 1：胖瘦與體態（bodyBuild + chubbiness: -1.0 ~ +1.0）
  // =========================================================================
  const solidity = fgArea / bboxArea; // 胖貓飽滿度高 (0.68~0.88)，瘦貓空隙多 (0.38~0.58)
  let midWidthSum = 0, midRows = 0;
  const midY0 = Math.round(minY + bboxH * 0.25);
  const midY1 = Math.round(minY + bboxH * 0.72);
  for (let y = midY0; y <= midY1; y++) {
    if (rowRight[y] >= rowLeft[y]) {
      midWidthSum += (rowRight[y] - rowLeft[y] + 1);
      midRows++;
    }
  }
  const avgMidWidthRatio = midRows ? (midWidthSum / midRows) / bboxW : 0.65;
  const compactness = clamp((4 * Math.PI * fgArea) / Math.max(1, fgPerim * fgPerim), 0.1, 1.0);
  const girthAspect = clamp(bboxW / bboxH, 0.55, 2.1);

  // 頭部／臉頰區（前景上 16%~46%）橫向圓潤寬度比（圓臉胖貓臉頰寬飽滿，瘦貓臉窄尖）
  let headWidthSum = 0, headRows = 0;
  const headY0 = Math.round(minY + bboxH * 0.16);
  const headY1 = Math.round(minY + bboxH * 0.46);
  for (let y = headY0; y <= headY1; y++) {
    if (rowRight[y] >= rowLeft[y]) {
      headWidthSum += (rowRight[y] - rowLeft[y] + 1);
      headRows++;
    }
  }
  const headWidthRatio = headRows ? (headWidthSum / headRows) / bboxW : avgMidWidthRatio;

  // CR-0026：綜合客觀圓胖度指標（納入體態飽滿度、中段寬度、頭臉圓潤度與輪廓緊實度）
  const rawChub =
    (solidity - 0.56) * 2.85 +
    (avgMidWidthRatio - 0.64) * 1.85 +
    (headWidthRatio - 0.62) * 1.15 +
    (compactness - 0.40) * 1.10 +
    (girthAspect > 1.18 ? (girthAspect - 1.18) * 0.45 : (girthAspect - 1.0) * 0.25);
  const chubbiness = clamp(rawChub, -0.96, 0.98);

  let bodyBuild = 'standard';
  if (chubbiness >= 0.72) bodyBuild = 'plump';
  else if (chubbiness >= 0.32) bodyBuild = 'chubby';
  else if (chubbiness <= -0.22) bodyBuild = 'slender';

  // =========================================================================
  // 維度 2：大小比例（sizeClass + sizeScale: 0.88 ~ 1.12）
  // =========================================================================
  const frameOccupancy = fgArea / N; // 畫面佔比
  const sizeScore = (frameOccupancy - 0.36) * 0.22 + chubbiness * 0.065;
  const sizeScale = clamp(1.0 + sizeScore, 0.89, 1.11);
  let sizeClass = 'medium';
  if (sizeScale <= 0.955) sizeClass = 'petite';
  else if (sizeScale >= 1.045) sizeClass = 'large';

  // =========================================================================
  // 維度 3a：毛質蓬鬆度（furFluff + fluffiness）與耳型（earShape）
  // =========================================================================
  let texSum = 0, texCnt = 0, dirAnisoSum = 0;
  for (let y = minY + 2; y <= maxY - 2; y++) {
    for (let x = minX + 2; x <= maxX - 2; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      texSum += texEnergy[i];
      const agx = Math.abs(gxArr[i]), agy = Math.abs(gyArr[i]);
      dirAnisoSum += Math.abs(agx - agy) / (agx + agy + 12);
      texCnt++;
    }
  }
  const avgTex = texCnt ? texSum / texCnt : 12;
  const stripeStrength = clamp((texCnt ? dirAnisoSum / texCnt : 0.25) * 1.45, 0, 1);
  const perimRatio = fgPerim / Math.max(1, 2 * Math.sqrt(Math.PI * fgArea)); // 蓬鬆長毛邊界鋸齒感更高
  const fluffiness = clamp((avgTex - 8) / 22 * 0.55 + (perimRatio - 1.12) * 0.55, 0.12, 0.96);
  let furFluff = 'plush';
  if (fluffiness < 0.38) furFluff = 'sleek';
  else if (fluffiness >= 0.68) furFluff = 'fluffy';

  // 耳型幾何分析：檢查前景上緣輪廓（top contour）在左／中／右是否出現典型立耳「雙峰一谷」
  // 若上緣呈平滑圓頂（摺耳貓／飛機耳），中峰與左右峰幾乎齊平甚至更高
  const headX0 = Math.round(minX + bboxW * 0.14);
  const headX1 = Math.round(minX + bboxW * 0.86);
  const thirdW = Math.max(4, Math.floor((headX1 - headX0) / 3));
  let leftTop = H, midTop = H, rightTop = H;
  for (let x = headX0; x < headX0 + thirdW; x++) leftTop = Math.min(leftTop, colTop[x]);
  for (let x = headX0 + thirdW; x < headX0 + thirdW * 2; x++) midTop = Math.min(midTop, colTop[x]);
  for (let x = headX0 + thirdW * 2; x <= headX1; x++) rightTop = Math.min(rightTop, colTop[x]);
  // 雙立耳特徵：左峰與右峰皆顯著高於中間頭頂（即 y 值更小）
  // 檢查頭頂輪廓中段 60% 是否有明顯雙峰一谷（立耳）；平滑圓頂（摺耳）則左右峰幾乎不突出於中段
  const leftPeakDepth = (midTop - leftTop) / bboxH;
  const rightPeakDepth = (midTop - rightTop) / bboxH;
  const hasTwinEarPeaks = (leftPeakDepth > 0.045 && rightPeakDepth > 0.045);
  const earShape = (!hasTwinEarPeaks && midTop <= Math.min(leftTop, rightTop) + bboxH * 0.045)
    ? 'folded'
    : 'upright';

  // =========================================================================
  // 維度 4：真實毛色分群、左右不對稱分區色、真實斑點空間圖譜（patches）
  // =========================================================================
  const fgSamples = [];
  let fgCount = 0;
  let nWhite = 0, nBlack = 0, nOrange = 0, nBrown = 0, nGray = 0, nCream = 0;
  let chestN = 0, chestWhite = 0, chestR = 0, chestG = 0, chestB = 0;
  let pawN = 0, pawWhite = 0, pawR = 0, pawG = 0, pawB = 0;

  const zoneAcc = {
    leftEar:  { r: 0, g: 0, b: 0, n: 0 },
    rightEar: { r: 0, g: 0, b: 0, n: 0 },
    leftHair: { r: 0, g: 0, b: 0, n: 0 },
    rightHair:{ r: 0, g: 0, b: 0, n: 0 },
    leftHalf: { r: 0, g: 0, b: 0, n: 0 },
    rightHalf:{ r: 0, g: 0, b: 0, n: 0 },
  };
  const addAcc = (acc, r, g, b) => { acc.r += r; acc.g += g; acc.b += b; acc.n++; };
  const accHex = (acc, fb) => acc.n > 6 ? rgbToHex(acc.r / acc.n, acc.g / acc.n, acc.b / acc.n) : fb;

  for (let y = minY; y <= maxY; y++) {
    const ny = (y - minY) / bboxH;
    for (let x = minX; x <= maxX; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      const nx = (x - minX) / bboxW;
      const o = i * 4;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      const { h, s, v } = rgbToHsv(r, g, b);
      fgCount++;
      // 中央核心區域採樣權重加倍，避免邊緣背景殘色拉灰主毛色
      const inCore = nx >= 0.18 && nx <= 0.82 && ny >= 0.14 && ny <= 0.84;
      if (inCore ? (fgCount % 2 === 0) : (fgCount % 5 === 0)) fgSamples.push([r, g, b]);

      // 語意毛色分類
      if (v > 0.78 && s < 0.20) nWhite++;
      else if (v < 0.24) nBlack++;
      else if (s < 0.17 && v >= 0.24 && v <= 0.78) nGray++;
      else if (h >= 12 && h <= 48 && s >= 0.22 && v > 0.44) nOrange++;
      else if (h >= 24 && h <= 56 && s >= 0.12 && s < 0.36 && v > 0.72) nCream++;
      else if (h >= 8 && h <= 50 && v >= 0.20 && v <= 0.65) nBrown++;

      // 分區採樣（耳朵、左右頭毛、胸圍兜、爪子）
      if (ny < 0.30) {
        if (nx < 0.45) addAcc(zoneAcc.leftEar, r, g, b);
        else if (nx > 0.55) addAcc(zoneAcc.rightEar, r, g, b);
      }
      if (ny < 0.52) {
        if (nx < 0.48) addAcc(zoneAcc.leftHair, r, g, b);
        else addAcc(zoneAcc.rightHair, r, g, b);
      }
      if (nx < 0.5) addAcc(zoneAcc.leftHalf, r, g, b);
      else addAcc(zoneAcc.rightHalf, r, g, b);

      // 胸口／下巴圍兜區
      if (ny >= 0.48 && ny <= 0.84 && nx >= 0.28 && nx <= 0.72) {
        chestN++;
        chestR += r; chestG += g; chestB += b;
        if (v > 0.70 && s < 0.26) chestWhite++;
      }
      // 前爪／腳襪區
      if (ny >= 0.76) {
        pawN++;
        pawR += r; pawG += g; pawB += b;
        if (v > 0.70 && s < 0.28) pawWhite++;
      }
    }
  }

  const fgClusters = kmeansRgb(fgSamples, 5, 10);
  const tot = Math.max(1, fgCount);
  const whiteRatio = nWhite / tot;
  const blackRatio = nBlack / tot;
  const orangeRatio = nOrange / tot;
  const brownRatio = nBrown / tot;
  const grayRatio = nGray / tot;
  const creamRatio = nCream / tot;
  const warmRatio = orangeRatio + brownRatio;
  const hasWhiteChest = chestN > 16 && (chestWhite / chestN) > 0.16;
  const hasWhitePaws = pawN > 16 && (pawWhite / pawN) > 0.20;

  // 提取 12x12 空間網格斑塊（真實斑點與塊斑圖譜）
  const GRID = 12;
  const cellR = new Float32Array(GRID * GRID);
  const cellG = new Float32Array(GRID * GRID);
  const cellB = new Float32Array(GRID * GRID);
  const cellN = new Int32Array(GRID * GRID);
  for (let y = minY; y <= maxY; y++) {
    const gy = Math.min(GRID - 1, Math.floor(((y - minY) / bboxH) * GRID));
    for (let x = minX; x <= maxX; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      const gx = Math.min(GRID - 1, Math.floor(((x - minX) / bboxW) * GRID));
      const gi = gy * GRID + gx;
      const o = i * 4;
      cellR[gi] += data[o]; cellG[gi] += data[o + 1]; cellB[gi] += data[o + 2]; cellN[gi]++;
    }
  }

  const domRgb = fgClusters[0]?.rgb || [180, 130, 90];
  const rawPatches = [];
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const gi = gy * GRID + gx;
      if (cellN[gi] < 6) continue;
      const r = cellR[gi] / cellN[gi], g = cellG[gi] / cellN[gi], b = cellB[gi] / cellN[gi];
      const dist = colorDist(r, g, b, domRgb[0], domRgb[1], domRgb[2]);
      if (dist > 42) {
        rawPatches.push({
          gx, gy,
          x: +((gx + 0.5) / GRID).toFixed(3),
          y: +((gy + 0.5) / GRID).toFixed(3),
          r: +clamp(0.055 + (dist / 260) * 0.09, 0.055, 0.16).toFixed(3),
          color: rgbToHex(r, g, b),
          contrast: +clamp(dist / 220, 0.2, 1.0).toFixed(2),
          shape: stripeStrength > 0.52 ? 'stripe' : ((gx + gy) % 2 === 0 ? 'oval' : 'round'),
        });
      }
    }
  }
  // 依對比度排序並保留最多 14 個最具代表性的真實空間斑塊
  rawPatches.sort((a, b) => b.contrast - a.contrast);
  const patches = rawPatches.slice(0, 14).map(({ gx, gy, ...rest }) => rest);
  const spotDensity = clamp(rawPatches.length / (GRID * GRID * 0.55), 0, 1);
  const avgSpotRadius = patches.length
    ? +(patches.reduce((s, p) => s + p.r, 0) / patches.length).toFixed(3)
    : 0.08;

  // 左右不對稱程度（0~1）
  const asymmetry = (zoneAcc.leftHalf.n > 10 && zoneAcc.rightHalf.n > 10)
    ? +clamp(colorDist(
        zoneAcc.leftHalf.r / zoneAcc.leftHalf.n, zoneAcc.leftHalf.g / zoneAcc.leftHalf.n, zoneAcc.leftHalf.b / zoneAcc.leftHalf.n,
        zoneAcc.rightHalf.r / zoneAcc.rightHalf.n, zoneAcc.rightHalf.g / zoneAcc.rightHalf.n, zoneAcc.rightHalf.b / zoneAcc.rightHalf.n
      ) / 140, 0, 1).toFixed(2)
    : 0.12;

  // =========================================================================
  // 維度 5：精準瞳色與眼神神態（eyeColor, pupilMood）
  // =========================================================================
  // 在臉部上半部區域搜尋「深黑瞳孔鄰近的虹膜像素」，精準區分橄欖黃綠／翠綠／金琥珀／藍寶石／赤銅
  let eyeGreenN = 0, eyeOliveN = 0, eyeBlueN = 0, eyeAmberN = 0;
  let eyeGreenRgb = [0, 0, 0], eyeOliveRgb = [0, 0, 0], eyeBlueRgb = [0, 0, 0], eyeAmberRgb = [0, 0, 0];
  let darkPupilPixels = 0, eyeRingPixels = 0;

  const ey0 = Math.round(minY + bboxH * 0.14);
  const ey1 = Math.round(minY + bboxH * 0.56);
  const ex0 = Math.round(minX + bboxW * 0.18);
  const ex1 = Math.round(minX + bboxW * 0.82);

  for (let y = ey0; y <= ey1; y++) {
    for (let x = ex0; x <= ex1; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      const o = i * 4;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      const { h, s, v } = rgbToHsv(r, g, b);
      // 檢查周圍 3px 內是否有深黑瞳孔核心
      let nearDark = false;
      for (let dy = -2; dy <= 2 && !nearDark; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ni = (y + dy) * W + (x + dx);
          if (ni >= 0 && ni < N && lum[ni] < 38) { nearDark = true; break; }
        }
      }
      if (v < 0.15) { darkPupilPixels++; continue; }
      if (!nearDark) continue;
      eyeRingPixels++;

      if (h >= 182 && h <= 245 && s > 0.22 && v > 0.28) {
        eyeBlueN++; eyeBlueRgb[0] += r; eyeBlueRgb[1] += g; eyeBlueRgb[2] += b;
      } else if (h >= 82 && h <= 165 && s > 0.22 && v > 0.24) {
        eyeGreenN++; eyeGreenRgb[0] += r; eyeGreenRgb[1] += g; eyeGreenRgb[2] += b;
      } else if (h >= 46 && h < 82 && s > 0.22 && v > 0.26 && v < 0.82) {
        // 橄欖黃綠／榛果綠瞳（常見於橘貓、摺耳貓、美短）
        eyeOliveN++; eyeOliveRgb[0] += r; eyeOliveRgb[1] += g; eyeOliveRgb[2] += b;
      } else if (h >= 24 && h < 46 && s > 0.48 && v > 0.40) {
        eyeAmberN++; eyeAmberRgb[0] += r; eyeAmberRgb[1] += g; eyeAmberRgb[2] += b;
      }
    }
  }

  // 判定 10 大花紋類型（包含斑點／乳牛斑）
  let patternType = 'solid';
  if (whiteRatio > 0.62 && blackRatio < 0.07 && warmRatio < 0.08 && grayRatio < 0.12) patternType = 'white';
  else if (blackRatio > 0.52 && whiteRatio < 0.12 && warmRatio < 0.12) patternType = 'black';
  else if (whiteRatio > 0.22 && (blackRatio + warmRatio) > 0.12 && spotDensity >= 0.28 && patches.length >= 6 && asymmetry >= 0.20) patternType = 'spotted';
  else if (whiteRatio > 0.14 && blackRatio > 0.12 && orangeRatio > 0.08) patternType = 'calico';
  else if (blackRatio > 0.18 && whiteRatio > 0.12 && orangeRatio < 0.08) patternType = 'tuxedo';
  else if (blackRatio > 0.14 && (orangeRatio > 0.07 || brownRatio > 0.12) && whiteRatio < 0.18) patternType = 'tortoiseshell';
  else if ((creamRatio + whiteRatio) > 0.38 && (brownRatio + blackRatio) > 0.08 && (brownRatio + blackRatio) < 0.36 && orangeRatio < 0.08 && eyeBlueN >= 3) patternType = 'point';
  else if (grayRatio > 0.44 && orangeRatio < 0.08 && whiteRatio < 0.22 && blackRatio < 0.14) patternType = 'blue_gray';
  else if (orangeRatio > 0.16 || (warmRatio > 0.24 && stripeStrength > 0.28)) patternType = 'tabby';
  else if (whiteRatio > 0.18 && (warmRatio > 0.12 || grayRatio > 0.12 || blackRatio > 0.12)) patternType = 'bicolor';
  else if (warmRatio > 0.20) patternType = 'tabby';

  // 從前景 K-means 群選出最真實的主色、副色、點綴色（依花紋語意對齊深淺群，確保還原真實毛色！）
  let primaryColor = fgClusters[0]?.hex || '#c47b42';
  let secondaryColor = fgClusters[1]?.hex || '#6e4528';
  let accentColor = fgClusters[2]?.hex || '#fff3e2';
  if (patternType === 'tuxedo' || patternType === 'tortoiseshell' || patternType === 'black') {
    const darkest = [...fgClusters].sort((a, b) => (a.rgb[0] + a.rgb[1] + a.rgb[2]) - (b.rgb[0] + b.rgb[1] + b.rgb[2]))[0];
    if (darkest && (darkest.rgb[0] + darkest.rgb[1] + darkest.rgb[2]) / 3 < 95) primaryColor = darkest.hex;
  } else if (patternType === 'tabby' && orangeRatio > 0.20) {
    // 選出前景最溫暖飽滿的橘金毛色群，避免背光／木牆陰影把橘貓拉灰
    const warmest = [...fgClusters].sort((a, b) => (b.rgb[0] - b.rgb[2]) - (a.rgb[0] - a.rgb[2]))[0];
    if (warmest && (warmest.rgb[0] - warmest.rgb[2]) > 35) {
      primaryColor = rgbToHex(clamp(warmest.rgb[0] * 1.08, 0, 255), clamp(warmest.rgb[1] * 1.02, 0, 255), clamp(warmest.rgb[2] * 0.88, 0, 255));
    }
  }

  // 確保 secondaryColor 與 primaryColor 有清晰色差
  const [pr, pg, pb] = hexToRgb(primaryColor);
  let bestSec = null, bestSecDist = 0;
  for (let i = 1; i < fgClusters.length; i++) {
    const c = fgClusters[i];
    const d = colorDist(pr, pg, pb, c.rgb[0], c.rgb[1], c.rgb[2]);
    if (d > bestSecDist) { bestSecDist = d; bestSec = c; }
  }
  if (bestSec && bestSecDist > 36) secondaryColor = bestSec.hex;
  else {
    // 若影像色調過於接近，自動以暖暗條紋色拉開對比
    secondaryColor = rgbToHex(pr * 0.64, pg * 0.58, pb * 0.52);
  }

  // 找最亮的奶油／雪白群作為點綴色
  let brightest = fgClusters[0];
  for (const c of fgClusters) {
    if ((c.rgb[0] + c.rgb[1] + c.rgb[2]) > (brightest.rgb[0] + brightest.rgb[1] + brightest.rgb[2])) brightest = c;
  }
  if (brightest && (brightest.rgb[0] + brightest.rgb[1] + brightest.rgb[2]) / 3 > 165) {
    accentColor = brightest.hex;
  } else if (hasWhiteChest || hasWhitePaws) {
    accentColor = '#fff6ea';
  }

  // =========================================================================
  // CR-0032：精修遮罩（coatMask）毛色統計 → 深色被毛（賓士／玳瑁／純黑）校正
  // 粗略遮罩易把淺色磁磚／木箱併入前景，讓深色貓被誤判成虎斑暖棕；改以精修遮罩重新統計，
  // 僅在「精修後深色被毛占比顯著」時覆寫花紋與主／副／點綴色（其餘貓照維持 v1.8 結果）。
  // =========================================================================
  const cSamples = [];
  let cN = 0, cWhite = 0, cBlack = 0, cOrange = 0, cBrown = 0, cGray = 0, cCream = 0, cDarkSum = 0;
  const cZone = {
    leftEar: { r: 0, g: 0, b: 0, n: 0 }, rightEar: { r: 0, g: 0, b: 0, n: 0 },
    leftHair: { r: 0, g: 0, b: 0, n: 0 }, rightHair: { r: 0, g: 0, b: 0, n: 0 },
  };
  for (let y = cMinY; y <= cMaxY; y++) {
    const ny = (y - cMinY) / cBboxH;
    for (let x = cMinX; x <= cMaxX; x++) {
      const i = y * W + x;
      if (!colorMask[i]) continue;
      const nx = (x - cMinX) / cBboxW;
      const o = i * 4, r = data[o], g = data[o + 1], b = data[o + 2];
      const { h, s, v } = rgbToHsv(r, g, b);
      cN++;
      const lumV = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lumV < 70) cDarkSum++;
      if (cN % 2 === 0) cSamples.push([r, g, b]);
      if ((v > 0.78 && s < 0.20) || (lumV > 128 && s < 0.34)) cWhite++;   // 亮白／受光白毛（含背光微暖白）
      else if (v < 0.24) cBlack++;
      else if (s < 0.17 && v >= 0.24 && v <= 0.78) cGray++;
      else if (h >= 12 && h <= 48 && s >= 0.22 && v > 0.44) cOrange++;
      else if (h >= 24 && h <= 56 && s >= 0.12 && s < 0.36 && v > 0.72) cCream++;
      else if (h >= 8 && h <= 50 && v >= 0.20 && v <= 0.65) cBrown++;
      if (ny < 0.30) { if (nx < 0.45) addAcc(cZone.leftEar, r, g, b); else if (nx > 0.55) addAcc(cZone.rightEar, r, g, b); }
      if (ny < 0.52) { if (nx < 0.48) addAcc(cZone.leftHair, r, g, b); else addAcc(cZone.rightHair, r, g, b); }
    }
  }
  const cClusters = cSamples.length ? kmeansRgb(cSamples, 5, 10) : [];
  const cWhiteR = cN ? cWhite / cN : 0, cBlackR = cN ? cBlack / cN : 0, cOrangeR = cN ? cOrange / cN : 0;
  const cBrownR = cN ? cBrown / cN : 0, cGrayR = cN ? cGray / cN : 0, cCreamR = cN ? cCream / cN : 0;
  const cWarmR = cOrangeR + cBrownR, cDarkR = cBlackR + cBrownR * 0.55;
  const cLum = (c) => (c.rgb[0] + c.rgb[1] + c.rgb[2]) / 3;
  const cMinCount = Math.max(8, (cN / 2) * 0.03);
  const cDarkest = [...cClusters].filter((c) => cLum(c) < 95 && c.count >= cMinCount).sort((a, b) => cLum(a) - cLum(b))[0];
  const cBrightest = [...cClusters].sort((a, b) => cLum(b) - cLum(a))[0];
  let coatCorrection = 'none';
  const coatOverride = { pattern: null, primary: null, secondary: null, accent: null };
  if (cN > 80 && cDarkR > 0.34 && cDarkest) {
    if (cBlackR > 0.42 && cWhiteR < 0.10 && cWarmR < 0.16) {
      coatCorrection = 'black'; coatOverride.pattern = 'black';
      coatOverride.primary = cDarkest.hex;
      coatOverride.secondary = (cClusters.filter((c) => cLum(c) > 55).sort((a, b) => b.count - a.count)[0] || cDarkest).hex;
      coatOverride.accent = cBrightest ? cBrightest.hex : null;
    } else if (cWhiteR > 0.12 && cBlackR > 0.16 && cBlackR >= cWhiteR * 0.70) {
      // 黑白賓士／乳牛：黑毛為主體＋白胸白腹白襪
      coatCorrection = 'tuxedo'; coatOverride.pattern = 'tuxedo';
      coatOverride.primary = cDarkest.hex;
      const light = (cBrightest && cLum(cBrightest) > 105) ? cBrightest.hex : '#ece5db';
      coatOverride.secondary = light; coatOverride.accent = light;
    } else if (cWarmR > 0.16) {
      // 玳瑁／深棕虎斑：深色底＋暖棕橘斑塊
      coatCorrection = 'tortoiseshell'; coatOverride.pattern = 'tortoiseshell';
      coatOverride.primary = cDarkest.hex;
      coatOverride.secondary = (cBrightest && cLum(cBrightest) > 100) ? cBrightest.hex : secondaryColor;
      coatOverride.accent = (cBrightest && cLum(cBrightest) > 120) ? cBrightest.hex : accentColor;
    }
  }

  // =========================================================================
  // CR-0032：照片真實毛色拓撲圖（Coat Identity Map）＋可辨識度簽章
  // 將去背後的前景 bbox 等比例重採樣成 24×24 RGBA 拓撲（透明＝非前景），同步產生 6×6 色塊網格供
  // 3D 髮絲／貓耳／貓尾同步投影與「辨識度比對」使用；100% 通用規則，無任何單張照片特例。
  // =========================================================================
  const MAP_W = 24, MAP_H = 24, GRID_N = 6;
  // 以精修後的 coatMask 自己的邊界框正規化（更緊貼貓咪輪廓，排除背景；cMinX… 已於上方計算）
  const mapSum = new Float32Array(MAP_W * MAP_H * 4); // r,g,b,weight
  for (let y = cMinY; y <= cMaxY; y++) {
    for (let x = cMinX; x <= cMaxX; x++) {
      const i = y * W + x;
      if (!coatMask[i]) continue;
      const mx = Math.min(MAP_W - 1, Math.floor(((x - cMinX + 0.5) / cBboxW) * MAP_W));
      const my = Math.min(MAP_H - 1, Math.floor(((y - cMinY + 0.5) / cBboxH) * MAP_H));
      const o = i * 4;
      const k = (my * MAP_W + mx) * 4;
      mapSum[k] += data[o]; mapSum[k + 1] += data[o + 1]; mapSum[k + 2] += data[o + 2]; mapSum[k + 3] += 1;
    }
  }
  const boostCoatRgb = (r, g, b) => {
    // 攝影光線校正：保留真實色相，略提飽和與中間調，避免背光照片在 3D 裡灰掉
    const { h, s, v } = rgbToHsv(r, g, b);
    const s2 = clamp(s * 1.16 + (v > 0.25 ? 0.03 : 0), 0, 0.96);
    const v2 = clamp(v < 0.42 ? v * 1.10 + 0.025 : v, 0.045, 0.985);
    const c = v2 * s2, hp = (h / 60) % 6, xx = c * (1 - Math.abs((hp % 2) - 1)), mm = v2 - c;
    let rr = 0, gg = 0, bb = 0;
    if (hp < 1) { rr = c; gg = xx; } else if (hp < 2) { rr = xx; gg = c; }
    else if (hp < 3) { gg = c; bb = xx; } else if (hp < 4) { gg = xx; bb = c; }
    else if (hp < 5) { rr = xx; bb = c; } else { rr = c; bb = xx; }
    return [Math.round((rr + mm) * 255), Math.round((gg + mm) * 255), Math.round((bb + mm) * 255)];
  };
  const rawMap = new Uint8ClampedArray(MAP_W * MAP_H * 4);
  let mapCovered = 0;
  for (let k = 0; k < MAP_W * MAP_H; k++) {
    const n = mapSum[k * 4 + 3];
    if (n < 1) continue;
    const col = boostCoatRgb(mapSum[k * 4] / n, mapSum[k * 4 + 1] / n, mapSum[k * 4 + 2] / n);
    rawMap[k * 4] = col[0]; rawMap[k * 4 + 1] = col[1]; rawMap[k * 4 + 2] = col[2]; rawMap[k * 4 + 3] = 255;
    mapCovered++;
  }
  // 6×6 色塊網格（空洞以最近前景格遞迴填滿，確保比對與 UI 預覽穩定）
  const gridW = new Float32Array(GRID_N * GRID_N), gridC = new Float32Array(GRID_N * GRID_N * 3);
  for (let gy = 0; gy < GRID_N; gy++) {
    for (let gx = 0; gx < GRID_N; gx++) {
      let rr = 0, gg = 0, bb = 0, n = 0;
      for (let yy = Math.floor(gy * MAP_H / GRID_N); yy < Math.floor((gy + 1) * MAP_H / GRID_N); yy++) {
        for (let xx = Math.floor(gx * MAP_W / GRID_N); xx < Math.floor((gx + 1) * MAP_W / GRID_N); xx++) {
          const k = (yy * MAP_W + xx) * 4;
          if (rawMap[k + 3] < 128) continue;
          rr += rawMap[k]; gg += rawMap[k + 1]; bb += rawMap[k + 2]; n++;
        }
      }
      const gi = gy * GRID_N + gx;
      if (n > 0) { gridC[gi * 3] = rr / n; gridC[gi * 3 + 1] = gg / n; gridC[gi * 3 + 2] = bb / n; gridW[gi] = 1; }
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    const nw = gridW.slice(), nc = gridC.slice();
    let changed = false;
    for (let gy = 0; gy < GRID_N; gy++) for (let gx = 0; gx < GRID_N; gx++) {
      const gi = gy * GRID_N + gx;
      if (nw[gi]) continue;
      let rr = 0, gg = 0, bb = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx2 = gx + dx, ny2 = gy + dy;
        if (nx2 < 0 || ny2 < 0 || nx2 >= GRID_N || ny2 >= GRID_N) continue;
        const ni = ny2 * GRID_N + nx2;
        if (!gridW[ni]) continue;
        rr += gridC[ni * 3]; gg += gridC[ni * 3 + 1]; bb += gridC[ni * 3 + 2]; n++;
      }
      if (n > 0) { nc[gi * 3] = rr / n; nc[gi * 3 + 1] = gg / n; nc[gi * 3 + 2] = bb / n; nw[gi] = 1; changed = true; }
    }
    gridW.set(nw); gridC.set(nc);
    if (!changed) break;
  }
  const gridHex = [];
  for (let gi = 0; gi < GRID_N * GRID_N; gi++) {
    if (!gridW[gi]) { gridHex.push(primaryColor || '#b7a08c'); continue; }
    gridHex.push(rgbToHex(Math.round(gridC[gi * 3]), Math.round(gridC[gi * 3 + 1]), Math.round(gridC[gi * 3 + 2])));
  }
  // 白額心／白圍兜／臉部白斑比例（通用色彩統計，供 UI 與身分摘要用）
  const mapWhiteAt = (x, y) => {
    const xx = clamp(Math.floor(x * MAP_W), 0, MAP_W - 1), yy = clamp(Math.floor(y * MAP_H), 0, MAP_H - 1);
    const k = (yy * MAP_W + xx) * 4;
    if (rawMap[k + 3] < 128) return false;
    const { s, v } = rgbToHsv(rawMap[k], rawMap[k + 1], rawMap[k + 2]);
    return v > 0.68 && s < 0.28;
  };
  let blazeN = 0, blazeW = 0, faceWhiteN = 0, faceWhiteW = 0;
  for (let yy = 0; yy < Math.round(MAP_H * 0.48); yy++) {
    for (let xx = 0; xx < MAP_W; xx++) {
      const k = (yy * MAP_W + xx) * 4;
      if (rawMap[k + 3] < 128) continue;
      faceWhiteW++;
      if (mapWhiteAt((xx + 0.5) / MAP_W, (yy + 0.5) / MAP_H)) faceWhiteN++;
      if (xx >= Math.floor(MAP_W * 0.32) && xx <= Math.ceil(MAP_W * 0.68)) {
        blazeW++;
        if (mapWhiteAt((xx + 0.5) / MAP_W, (yy + 0.5) / MAP_H)) blazeN++;
      }
    }
  }
  let rgbaBin = '';
  for (let i = 0; i < rawMap.length; i++) rgbaBin += String.fromCharCode(rawMap[i]);
  const coatMap = {
    version: 1,
    w: MAP_W, h: MAP_H,
    rgba: (typeof btoa === 'function' ? btoa(rgbaBin) : ''),
    gridW: GRID_N, grid: gridHex,
    coverage: +(mapCovered / (MAP_W * MAP_H)).toFixed(2),
    blazeRatio: +(blazeW ? blazeN / blazeW : 0).toFixed(2),
    faceWhiteRatio: +(faceWhiteW ? faceWhiteN / faceWhiteW : 0).toFixed(2),
    aspect: +(cBboxW / Math.max(1, cBboxH)).toFixed(2),
  };

  // 瞳色與瞳孔神態判定
  let eyeColor = '#28c96b', eyeLabel = '翠綠瞳';
  if (patternType === 'point' || (eyeBlueN >= 5 && eyeBlueN > eyeGreenN && eyeBlueN > eyeOliveN)) {
    eyeColor = eyeBlueN >= 5 ? rgbToHex(eyeBlueRgb[0] / eyeBlueN, eyeBlueRgb[1] / eyeBlueN, eyeBlueRgb[2] / eyeBlueN) : '#2ea8f2';
    eyeLabel = '藍寶石瞳';
  } else if (eyeOliveN >= 5 && eyeOliveN >= eyeGreenN * 0.75) {
    // 提亮微飽和讓 3D 寶石瞳更通透，同時忠實保留橄欖黃綠本色
    const r = eyeOliveRgb[0] / eyeOliveN, g = eyeOliveRgb[1] / eyeOliveN, b = eyeOliveRgb[2] / eyeOliveN;
    eyeColor = rgbToHex(clamp(r * 1.18, 120, 210), clamp(g * 1.22, 130, 215), clamp(b * 0.92, 55, 125));
    eyeLabel = '橄欖黃綠瞳';
  } else if (eyeGreenN >= 6 && eyeGreenN > eyeAmberN) {
    eyeColor = '#24cc6c';
    eyeLabel = '翠綠瞳';
  } else if (eyeAmberN >= 5 || patternType === 'tabby' || patternType === 'blue_gray' || patternType === 'black') {
    eyeColor = '#f09e18';
    eyeLabel = '金琥珀瞳';
  } else if (patternType === 'white') {
    eyeColor = '#3bb5f5';
    eyeLabel = '水藍瞳';
  }

  const pupilRatio = darkPupilPixels / Math.max(1, darkPupilPixels + eyeRingPixels);
  let pupilMood = 'balanced';
  if (pupilRatio > 0.44) pupilMood = 'wide';
  else if (pupilRatio < 0.24 || (eyeOliveN >= 5 && chubbiness > 0.2)) pupilMood = 'slit';

  // 維度 3b：黏人度與氣質（temperament）
  let temperament = 'gentle';
  if (pupilMood === 'slit' && (earShape === 'folded' || blackRatio > 0.25 || chubbiness > 0.35)) {
    temperament = 'cool';
  } else if (pupilMood === 'wide' && (bodyBuild === 'slender' || sizeClass === 'petite')) {
    temperament = 'playful';
  } else if (warmRatio > 0.25 || hasWhiteChest || fluffiness > 0.62) {
    temperament = 'clingy';
  }

  let leftEarColor = accHex(zoneAcc.leftEar, primaryColor);
  let rightEarColor = accHex(zoneAcc.rightEar, primaryColor);
  let leftHairColor = accHex(zoneAcc.leftHair, primaryColor);
  let rightHairColor = accHex(zoneAcc.rightHair, secondaryColor);
  if (coatCorrection !== 'none') {
    if (coatOverride.pattern) patternType = coatOverride.pattern;
    if (coatOverride.primary) primaryColor = coatOverride.primary;
    if (coatOverride.secondary) secondaryColor = coatOverride.secondary;
    if (coatOverride.accent) accentColor = coatOverride.accent;
    leftEarColor = accHex(cZone.leftEar, primaryColor);
    rightEarColor = accHex(cZone.rightEar, primaryColor);
    leftHairColor = accHex(cZone.leftHair, primaryColor);
    rightHairColor = accHex(cZone.rightHair, secondaryColor);
  }
  const chestBibColor = chestN > 10 ? rgbToHex(chestR / chestN, chestG / chestN, chestB / chestN) : (hasWhiteChest ? '#fff8ee' : accentColor);
  const pawSockColor = pawN > 10 ? rgbToHex(pawR / pawN, pawG / pawN, pawB / pawN) : (hasWhitePaws ? '#fff8ee' : accentColor);

  // CR-0026：維度 6 — 年齡風格自動蒸餾（100% 通用視覺指標：幼童／青年／中年／老年）
  let muzzleN = 0, muzzleSilverN = 0, satSum = 0;
  for (let y = Math.round(minY + bboxH * 0.24); y <= Math.round(minY + bboxH * 0.56); y++) {
    for (let x = Math.round(minX + bboxW * 0.24); x <= Math.round(minX + bboxW * 0.76); x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      const o = i * 4;
      const { s, v } = rgbToHsv(data[o], data[o + 1], data[o + 2]);
      muzzleN++;
      satSum += s;
      if (s < 0.16 && v > 0.62) muzzleSilverN++;
    }
  }
  const muzzleSilverRatio = muzzleN > 20 ? muzzleSilverN / muzzleN : 0;
  const avgHeadSat = muzzleN > 20 ? satSum / muzzleN : 0.35;

  let ageStage = 'young';
  if (opts.ageStage && DNA_META.ageStage[opts.ageStage]) {
    ageStage = opts.ageStage;
  } else if (whiteRatio < 0.52 && muzzleSilverRatio > 0.38 && avgHeadSat < 0.22) {
    ageStage = 'senior';
  } else if ((sizeClass === 'petite' && headWidthRatio >= avgMidWidthRatio * 0.96 && chubbiness < 0.22) || (frameOccupancy < 0.24 && pupilMood === 'wide' && chubbiness < 0.15)) {
    ageStage = 'kitten';
  } else if (bodyBuild === 'plump' || (bodyBuild === 'chubby' && (sizeClass === 'large' || frameOccupancy >= 0.40))) {
    ageStage = 'middle';
  }
  if (opts.bodyBuild && DNA_META.bodyBuild[opts.bodyBuild]) {
    bodyBuild = opts.bodyBuild === 'stocky' ? 'chubby' : opts.bodyBuild;
  }

  const catDna = {
    bodyBuild,
    chubbiness: +chubbiness.toFixed(2),
    ageStage,
    sizeClass,
    sizeScale: +sizeScale.toFixed(3),
    furFluff,
    fluffiness: +fluffiness.toFixed(2),
    temperament,
    earShape,
    pupilMood,
    eyeSize: +(sizeClass === 'petite' ? 1.07 : bodyBuild === 'chubby' ? 1.02 : 1.0).toFixed(2),
    leftEarColor,
    rightEarColor,
    leftHairColor,
    rightHairColor,
    chestBibColor,
    pawSockColor,
    asymmetry,
    spotDensity: +spotDensity.toFixed(2),
    avgSpotRadius,
    stripeStrength: +stripeStrength.toFixed(2),
    patches,
    coatMap,
    metrics: {
      solidity: +solidity.toFixed(2),
      compactness: +compactness.toFixed(2),
      frameOccupancy: +frameOccupancy.toFixed(2),
      avgTex: +avgTex.toFixed(1),
    },
  };

  const autoW = autoPickWardrobeFromCat({ patternType, gender, catDna, eyeColor }, gender);
  const hairStyle = opts.hairStyle ? normalizeHairStyle(opts.hairStyle, gender) : autoW.hairStyle;
  const outfitStyle = opts.outfitStyle ? normalizeOutfitForGender(opts.outfitStyle, gender) : autoW.outfitStyle;
  const outfitTheme = opts.outfitTheme ? normalizeOutfitTheme(opts.outfitTheme) : autoW.outfitTheme;
  const outfit = resolveThemePalette({ outfitTheme, eyeColor, primaryColor, secondaryColor });
  const meta = PATTERN_META[patternType] || PATTERN_META.solid;

  const result = {
    key: 'photo_' + Date.now(),
    nickname,
    gender,
    coat: meta.label + '・' + eyeLabel,
    patternType,
    patternLabel: meta.label,
    primaryColor,
    secondaryColor,
    accentColor,
    whiteRatio: +whiteRatio.toFixed(2),
    hasWhiteChest,
    hasWhitePaws,
    eyeColor,
    eyeLabel,
    hairStyle,
    outfitStyle,
    outfitTheme,
    outfit,
    catDna,
    hair: primaryColor,
    hairShade: secondaryColor,
    iris: eyeColor,
    tops: outfit.main,
    topsShade: outfit.shade,
    shoes: outfit.shoes,
    tail: primaryColor,
    tailTip: hasWhitePaws || hasWhiteChest ? '#fff7eb' : accentColor,
    label: nickname + '・' + meta.label,
    identity: {
      version: 1,
      source: 'real-photo',
      coatMap: true,
      grid: gridHex,
      blazeRatio: coatMap.blazeRatio,
      faceWhiteRatio: coatMap.faceWhiteRatio,
      eyeColor,
      eyeLabel,
      coatCorrection, clusters: cClusters.map((c) => ({ hex: c.hex, n: c.count })), spotDensity: +spotDensity.toFixed(2), patchN: patches.length, stripes: +stripeStrength.toFixed(2), ratios: { white: +cWhiteR.toFixed(3), black: +cBlackR.toFixed(3), orange: +cOrangeR.toFixed(3), brown: +cBrownR.toFixed(3), gray: +cGrayR.toFixed(3), cream: +cCreamR.toFixed(3), asymmetry },
    },
  };
  result.dnaBadges = buildDnaBadges(result);
  result.signatureSummary = buildSignatureSummary(result);
  return result;
}


// ---------------------------------------------------------------------------
// CR-0031（v1.8.0）：多張貓照投票分析（1–5 張）
// 每張照片各自完整蒸餾一次（沿用 analyzeCatPhoto 的通用規則），再以「多數決表決 + 色彩平均」合併：
//   - 花紋 / 瞳色 / 體態 / 年齡 / 體格 / 毛質 / 耳型 / 氣質：多數決（平手取第一張，並回報同意比例）
//   - 主色 / 副色 / 斑紋 / 瞳色：sRGB 平均（降低單張光線偏色）
//   - 其餘衍生造型（髮型、服裝、主題）以合併後的花紋與 DNA 重新自動挑選，保證風格一致
// 回傳值與 analyzeCatPhoto 相同介面，另加 vote{count, agree, perImage, note}。
// ---------------------------------------------------------------------------
export function analyzeCatPhotos(imgs, nickname = '新貓咪', opts = {}) {
  const list = (Array.isArray(imgs) ? imgs : [imgs]).filter(Boolean).slice(0, 5);
  if (!list.length) return null;
  const single = (r, n) => {
    r.vote = { count: 1, sources: n, agree: { pattern: { value: r.patternType, count: 1, ratio: 1 }, eye: { value: r.eyeLabel, count: 1, ratio: 1 }, body: { value: r.catDna?.bodyBuild || null, count: 1, ratio: 1 }, age: { value: r.catDna?.ageStage || null, count: 1, ratio: 1 } }, perImage: [], note: '單張照片分析' };
    return r;
  };
  if (list.length === 1) return single(analyzeCatPhoto(list[0], nickname, opts), 1);

  const results = list.map((img) => analyzeCatPhoto(img, nickname, opts));
  const vote = (getter) => {
    const tally = new Map();
    for (const r of results) { const v = getter(r); if (v == null) continue; tally.set(v, (tally.get(v) || 0) + 1); }
    let best = null, bestN = -1;
    for (const [k, n] of tally) if (n > bestN) { best = k; bestN = n; } // 平手取先出現者（依選圖順序）
    return { value: best, count: Math.max(0, bestN), total: results.length };
  };
  const avg = (getter) => { const a = results.map(getter).filter((v) => typeof v === 'number' && Number.isFinite(v)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; };
  const hexToRgbArr = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const avgHex = (getter) => {
    const cs = results.map((r) => hexToRgbArr(getter(r))).filter(Boolean);
    if (!cs.length) return null;
    const sum = cs.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
    return rgbToHex(Math.round(sum[0] / cs.length), Math.round(sum[1] / cs.length), Math.round(sum[2] / cs.length));
  };
  const avgObj = (getter) => {
    const vals = results.map(getter).filter((v) => v && typeof v === 'object');
    if (!vals.length) return null;
    const keys = Object.keys(vals[0]).filter((k) => typeof vals[0][k] === 'number' || /Color$/.test(k));
    const out = {};
    for (const k of keys) {
      if (/Color$/.test(k)) { const h = avgHex((r) => getter(r)?.[k]); if (h) out[k] = h; }
      else { const a = vals.map((v) => v[k]).filter((x) => typeof x === 'number'); out[k] = +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(k === 'sizeScale' ? 3 : 2); }
    }
    return out;
  };

  // 1) 多數決欄位
  const vPattern = vote((r) => r.patternType);
  const vEyeLabel = vote((r) => r.eyeLabel);
  const vBody = vote((r) => r.catDna?.bodyBuild);
  const vAge = vote((r) => r.catDna?.ageStage);
  const vSize = vote((r) => r.catDna?.sizeClass);
  const vFluff = vote((r) => r.catDna?.furFluff);
  const vEar = vote((r) => r.catDna?.earShape);
  const vTemp = vote((r) => r.catDna?.temperament);
  const vPupil = vote((r) => r.catDna?.pupilMood);
  const vTheme = vote((r) => r.outfitTheme);

  // 2) 以「與表決結果最一致」的那張當基準（保留其空間斑塊圖譜與結構化 metrics），平手取第一張
  const score = (r) => [r.patternType === vPattern.value, r.eyeLabel === vEyeLabel.value, r.catDna?.bodyBuild === vBody.value, r.catDna?.ageStage === vAge.value, r.catDna?.furFluff === vFluff.value, r.catDna?.earShape === vEar.value, r.catDna?.temperament === vTemp.value].filter(Boolean).length;
  let baseIdx = 0; let bestScore = -1;
  results.forEach((r, i) => { const sc = score(r); if (sc > bestScore) { bestScore = sc; baseIdx = i; } });
  const base = JSON.parse(JSON.stringify(results[baseIdx]));
  const gender = opts.gender === 'male' ? 'male' : opts.gender === 'neutral' ? 'neutral' : 'female';

  // 3) 覆寫表決後的分類與平均後的颜色
  const patternType = vPattern.value || base.patternType;
  const meta = PATTERN_META[patternType] || PATTERN_META[base.patternType] || PATTERN_META.solid;
  const eyeLabel = vEyeLabel.value || base.eyeLabel;
  base.gender = gender;
  base.patternType = patternType;
  base.patternLabel = meta.label;
  base.eyeLabel = eyeLabel;
  base.primaryColor = avgHex((r) => r.primaryColor) || base.primaryColor;
  base.secondaryColor = avgHex((r) => r.secondaryColor) || base.secondaryColor;
  base.accentColor = avgHex((r) => r.accentColor) || base.accentColor;
  base.eyeColor = avgHex((r) => r.eyeColor) || base.eyeColor;
  const catDna = base.catDna || {};
  catDna.bodyBuild = vBody.value || catDna.bodyBuild;
  catDna.ageStage = vAge.value || catDna.ageStage;
  catDna.sizeClass = vSize.value || catDna.sizeClass;
  catDna.furFluff = vFluff.value || catDna.furFluff;
  catDna.earShape = vEar.value || catDna.earShape;
  catDna.temperament = vTemp.value || catDna.temperament;
  catDna.pupilMood = vPupil.value || catDna.pupilMood;
  catDna.chubbiness = +avg((r) => r.catDna?.chubbiness).toFixed(2);
  catDna.fluffiness = +avg((r) => r.catDna?.fluffiness).toFixed(2);
  catDna.sizeScale = +avg((r) => r.catDna?.sizeScale || 1).toFixed(3);
  catDna.eyeSize = +avg((r) => r.catDna?.eyeSize || 1).toFixed(2);
  catDna.asymmetry = +avg((r) => r.catDna?.asymmetry).toFixed(3);
  catDna.spotDensity = +avg((r) => r.catDna?.spotDensity).toFixed(2);
  catDna.stripeStrength = +avg((r) => r.catDna?.stripeStrength).toFixed(2);
  for (const k of ['leftEarColor', 'rightEarColor', 'leftHairColor', 'rightHairColor', 'chestBibColor', 'pawSockColor']) {
    const h = avgHex((r) => r.catDna?.[k]); if (h) catDna[k] = h;
  }
  if (catDna.metrics) {
    for (const k of Object.keys(catDna.metrics)) {
      if (results.some((r) => typeof r.catDna?.metrics?.[k] === 'number')) catDna.metrics[k] = +avg((r) => r.catDna?.metrics?.[k]).toFixed(2);
    }
  }
  base.catDna = catDna;

  // 4) 依合併後的花紋、DNA 與眼色重新挑選互相搭配的髮型／服裝／主題
  const autoW = autoPickWardrobeFromCat({ patternType, gender, catDna, eyeColor: base.eyeColor }, gender);
  const hairStyle = opts.hairStyle ? normalizeHairStyle(opts.hairStyle, gender) : autoW.hairStyle;
  const outfitStyle = opts.outfitStyle ? normalizeOutfitForGender(opts.outfitStyle, gender) : autoW.outfitStyle;
  const outfitTheme = opts.outfitTheme ? normalizeOutfitTheme(opts.outfitTheme) : (vTheme.value && vTheme.count >= Math.ceil(results.length / 2) ? normalizeOutfitTheme(vTheme.value) : autoW.outfitTheme);
  const outfit = resolveThemePalette({ outfitTheme, eyeColor: base.eyeColor, primaryColor: base.primaryColor, secondaryColor: base.secondaryColor });
  base.hairStyle = hairStyle; base.outfitStyle = outfitStyle; base.outfitTheme = outfitTheme; base.outfit = outfit;
  base.hair = base.primaryColor; base.hairShade = base.secondaryColor; base.iris = base.eyeColor;
  base.tops = outfit.main; base.topsShade = outfit.shade; base.shoes = outfit.shoes;
  base.tail = base.primaryColor; base.tailTip = base.hasWhitePaws || base.hasWhiteChest ? '#fff7eb' : base.accentColor;
  base.coat = meta.label + '・' + eyeLabel;
  base.label = nickname + '・' + meta.label;
  const ratio = (v) => +(v.count / Math.max(1, v.total)).toFixed(2);
  base.vote = {
    count: results.length,
    sources: results.length,
    baseIndex: baseIdx,
    agree: {
      pattern: { value: vPattern.value, count: vPattern.count, ratio: ratio(vPattern) },
      eye: { value: vEyeLabel.value, count: vEyeLabel.count, ratio: ratio(vEyeLabel) },
      body: { value: vBody.value, count: vBody.count, ratio: ratio(vBody) },
      age: { value: vAge.value, count: vAge.count, ratio: ratio(vAge) },
      fluff: { value: vFluff.value, count: vFluff.count, ratio: ratio(vFluff) },
      ear: { value: vEar.value, count: vEar.count, ratio: ratio(vEar) },
      temperament: { value: vTemp.value, count: vTemp.count, ratio: ratio(vTemp) },
    },
    perImage: results.map((r, i) => ({
      index: i, pattern: r.patternType, patternLabel: r.patternLabel, primaryColor: r.primaryColor, eyeColor: r.eyeColor, eyeLabel: r.eyeLabel,
      bodyBuild: r.catDna?.bodyBuild, ageStage: r.catDna?.ageStage, furFluff: r.catDna?.furFluff, temperament: r.catDna?.temperament,
    })),
    note: '已合併 ' + results.length + ' 張照片投票（花紋一致度 ' + Math.round(ratio(vPattern) * 100) + '%・瞳色一致度 ' + Math.round(ratio(vEyeLabel) * 100) + '%）',
  };
  return base;
}

// =========================================================================
// CR-0032：照片毛色拓撲解碼與「貓人辨識度」通用評分（0–100）
// 用於：(1) 3D 紋理同步投影（髮絲／貓耳／貓尾）；(2) 生成後與原照蒸餾特徵的客觀比對與誘餌測試。
// 評分維度：6×6 空間毛色拓撲 40%、主／副／點綴毛色 22%、瞳色 12%、花紋分類 8%、白毛分布 8%、左右不對稱 5%、耳／髮分區色 5%。
// =========================================================================
export function decodeCoatMap(pal) {
  const cm = pal?.catDna?.coatMap || pal?.coatMap;
  if (!cm || !cm.rgba) return null;
  try {
    const bin = atob(cm.rgba);
    const rgba = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i++) rgba[i] = bin.charCodeAt(i);
    return { w: cm.w || 24, h: cm.h || 24, rgba, grid: cm.grid || [], gridW: cm.gridW || 6, blazeRatio: cm.blazeRatio || 0, faceWhiteRatio: cm.faceWhiteRatio || 0 };
  } catch {
    return null;
  }
}

function _labFromHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.0;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function _labSim(hexA, hexB, sigma = 30) {
  const a = _labFromHex(hexA), b = _labFromHex(hexB);
  if (!a || !b) return null;
  const dE = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return { sim: Math.exp(-dE / sigma), dE: +dE.toFixed(1) };
}

export function computeIdentityMatch(palA, palB) {
  if (!palA || !palB) return { score: 0, breakdown: {}, note: 'missing palette' };
  const dnaA = palA.catDna || {}, dnaB = palB.catDna || {};
  const gridA = dnaA.coatMap?.grid || palA.identity?.grid || [];
  const gridB = dnaB.coatMap?.grid || palB.identity?.grid || [];
  const parts = [];
  let totalW = 0;

  // 1) 6×6 空間毛色拓撲（最有辨識力）
  if (gridA.length >= 36 && gridB.length >= 36) {
    let sum = 0, n = 0, wSum = 0;
    for (let i = 0; i < 36; i++) {
      const r = _labSim(gridA[i], gridB[i], 26);
      if (!r) continue;
      // 中央與上半（頭臉）權重略高
      const gx = i % 6, gy = Math.floor(i / 6);
      const w = 1 + (gy < 3 ? 0.35 : 0) + (Math.abs(gx - 2.5) < 1.5 ? 0.2 : 0);
      sum += r.sim * w; wSum += w; n++;
    }
    if (n) { parts.push({ key: 'coatMapLayout', label: '毛色拓撲布局', w: 0.40, value: sum / wSum }); totalW += 0.40; }
  }
  // 若無拓撲（例如手動 preset），把該權重分攤給色彩
  const layoutRatio = parts.length ? 1 : 0.64;

  // 2) 毛色／瞳色
  for (const [key, label, hexKey, w] of [
    ['primary', '主毛色', 'primaryColor', 0.12],
    ['secondary', '副毛色', 'secondaryColor', 0.08],
    ['accent', '點綴毛色', 'accentColor', 0.05],
    ['eye', '虹膜色', 'eyeColor', 0.12],
  ]) {
    const r = _labSim(palA[hexKey], palB[hexKey], 30);
    if (r) { parts.push({ key, label, w: w * layoutRatio, value: r.sim }); totalW += w * layoutRatio; }
  }
  // 3) 花紋分類
  parts.push({ key: 'pattern', label: '花紋分類', w: 0.08, value: palA.patternType === palB.patternType ? 1 : 0.25 });
  totalW += 0.08;
  // 4) 白毛分布（胸口、白爪、整體白比例、白額心）
  const wA = palA.whiteRatio ?? 0, wB = palB.whiteRatio ?? 0;
  const whiteSim = clamp(1 - Math.abs(wA - wB) * 1.8, 0, 1) * 0.45
    + (palA.hasWhiteChest === palB.hasWhiteChest ? 0.2 : 0)
    + (palA.hasWhitePaws === palB.hasWhitePaws ? 0.15 : 0)
    + clamp(1 - Math.abs((dnaA.coatMap?.blazeRatio || 0) - (dnaB.coatMap?.blazeRatio || 0)) * 2.2, 0, 1) * 0.2;
  parts.push({ key: 'white', label: '白毛分布', w: 0.08, value: whiteSim });
  totalW += 0.08;
  // 5) 左右不對稱
  const asymSim = clamp(1 - Math.abs((dnaA.asymmetry ?? 0.15) - (dnaB.asymmetry ?? 0.15)) * 2.2, 0, 1);
  parts.push({ key: 'asymmetry', label: '左右色塊不對稱', w: 0.05, value: asymSim });
  totalW += 0.05;
  // 6) 耳／髮分區色
  let earSum = 0, earN = 0;
  for (const k of ['leftEarColor', 'rightEarColor', 'leftHairColor', 'rightHairColor']) {
    const r = _labSim(dnaA[k], dnaB[k], 30);
    if (r) { earSum += r.sim; earN++; }
  }
  if (earN) { parts.push({ key: 'earHair', label: '耳／髮分區色', w: 0.05, value: earSum / earN }); totalW += 0.05; }

  let weighted = 0;
  const breakdown = {};
  for (const p of parts) { weighted += p.value * p.w; breakdown[p.key] = +(p.value * 100).toFixed(1); }
  const score = totalW > 0 ? Math.round(clamp(weighted / totalW, 0, 1) * 100) : 0;
  return {
    score,
    breakdown,
    weights: Object.fromEntries(parts.map((p) => [p.key, +(p.w / totalW).toFixed(3)])),
    verdict: score >= 78 ? '高度可辨識' : score >= 60 ? '可辨識' : score >= 42 ? '部分相似' : '不同個體',
  };
}

// 以多張候選照片做 Top-1 誘餌測試：回傳每個查詢照片最像的候選索引與完整矩陣
export function rankIdentityMatches(queryPal, candidatePals) {
  const list = (candidatePals || []).map((cand, i) => ({ index: i, ...computeIdentityMatch(queryPal, cand) }));
  list.sort((a, b) => b.score - a.score);
  return { best: list[0] || null, ranking: list };
}
