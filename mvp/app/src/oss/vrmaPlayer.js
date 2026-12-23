// CR-0022 + CR-0026：標準 VRMA 動作播放器（@pixiv/three-vrm-animation + AIRI reAnchorRootPositionTrack）
// 支援非累加視線疊加、胖貓手臂安全外展防穿模、以及老年溫和微傾體態與慢速播放（120Hz 零累加轉圈保證）。
import * as THREE from 'three';
import { createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import { reAnchorRootPositionTrack } from './airiBehavior.js';

export const MOTIONS = [
  { id: 'idle',  label: '待機', loop: true,  file: 'idle.vrma' },
  { id: 'wave',  label: '揮手', loop: false, file: 'wave.vrma' },
  { id: 'happy', label: '開心', loop: false, file: 'happy.vrma' },
  { id: 'clap',  label: '拍手', loop: false, file: 'clap.vrma' },
  { id: 'talk',  label: '說話', loop: true,  file: 'talk.vrma' },
  { id: 'nod',   label: '點頭', loop: false, file: 'nod.vrma' },
  { id: 'bow',   label: '鞠躬', loop: false, file: 'bow.vrma' },
  { id: 'walk',  label: '走路', loop: true,  file: 'walk.vrma' },
];

const vrmaCache = new Map();

export async function loadVrmaLibrary(loader, baseUrl = './assets/vrma/') {
  const t0 = performance.now();
  await Promise.all(MOTIONS.map(async (m) => {
    if (vrmaCache.has(m.id)) return;
    const gltf = await loader.loadAsync(`${baseUrl}${m.file}`);
    const vrma = gltf.userData.vrmAnimations?.[0];
    if (!vrma) throw new Error(`Missing vrmAnimation in ${m.file}`);
    vrmaCache.set(m.id, vrma);
  }));
  return { lib: vrmaCache, loadMs: performance.now() - t0 };
}

export class VrmaMotionPlayer {
  constructor(vrm, lib) {
    this.vrm = vrm;
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.actions = {};
    this.ids = [];
    this.base = 'idle';
    this.current = null;
    this.lookYaw = 0;
    this.lookPitch = 0;

    // CR-0026：非累加體態與年齡速度參數
    this.armAbduct = 0;
    this.spinePitch = 0;
    this.chestPitch = 0;
    this.timeScale = 1.0;

    this._saved = new Map();
    this._tmpQ = new THREE.Quaternion();
    this._tmpE = new THREE.Euler(0, 0, 0, 'YXZ');

    const t0 = performance.now();
    for (const m of MOTIONS) {
      const vrma = lib.get(m.id);
      if (!vrma) continue;
      const clip = createVRMAnimationClip(vrma, vrm);
      reAnchorRootPositionTrack(clip, vrm);
      const act = this.mixer.clipAction(clip);
      act.setLoop(m.loop ? THREE.LoopRepeat : THREE.LoopOnce, m.loop ? Infinity : 1);
      act.clampWhenFinished = !m.loop;
      this.actions[m.id] = act;
      this.ids.push(m.id);
    }
    this.bakeMs = performance.now() - t0;

    this._onFinished = (e) => {
      if (this.actions[this.current] === e.action) {
        this.play(this.base, 0.25);
      }
    };
    this.mixer.addEventListener('finished', this._onFinished);
    if (this.actions.idle) this.play('idle', 0);
  }

  setPostureProfile({ armAbduct = 0, spinePitch = 0, chestPitch = 0, motionTimeScale = 1.0 } = {}) {
    this.armAbduct = THREE.MathUtils.clamp(Number(armAbduct) || 0, 0, 0.28);
    this.spinePitch = THREE.MathUtils.clamp(Number(spinePitch) || 0, -0.15, 0.15);
    this.chestPitch = THREE.MathUtils.clamp(Number(chestPitch) || 0, -0.15, 0.15);
    this.timeScale = THREE.MathUtils.clamp(Number(motionTimeScale) || 1.0, 0.65, 1.25);
  }

  setBase(id) {
    if (!this.actions[id]) return;
    if (this.base === id) return;
    this.base = id;
    const curMeta = MOTIONS.find((m) => m.id === this.current);
    if (!curMeta || curMeta.loop) this.play(id, 0.25);
  }

  play(id, fadeSec = 0.22) {
    const next = this.actions[id];
    if (!next) return;
    const prev = this.current ? this.actions[this.current] : null;
    if (prev === next && next.isRunning()) return;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) {
      if (fadeSec > 0) prev.crossFadeTo(next, fadeSec, false);
      else prev.stop();
    }
    this.current = id;
  }

  setLook(yaw, pitch) {
    this.lookYaw = THREE.MathUtils.clamp(yaw || 0, -0.35, 0.35);
    this.lookPitch = THREE.MathUtils.clamp(pitch || 0, -0.22, 0.22);
  }

  _applyAdditive(boneName, rx, ry, rz) {
    if (Math.abs(rx) < 1e-5 && Math.abs(ry) < 1e-5 && Math.abs(rz) < 1e-5) return;
    const b = this.vrm.humanoid?.getNormalizedBoneNode(boneName);
    if (!b) return;
    let saved = this._saved.get(boneName);
    if (!saved) {
      saved = new THREE.Quaternion();
      this._saved.set(boneName, saved);
    }
    saved.copy(b.quaternion);
    this._tmpE.set(rx, ry, rz, 'YXZ');
    this._tmpQ.setFromEuler(this._tmpE);
    b.quaternion.multiply(this._tmpQ);
  }

  update(dt) {
    // 1. 先還原上一幀所有疊加骨頭的四元數，保證 120Hz 絕對零累加
    for (const [boneName, savedQ] of this._saved.entries()) {
      const b = this.vrm.humanoid?.getNormalizedBoneNode(boneName);
      if (b) b.quaternion.copy(savedQ);
    }
    this._saved.clear();

    // 2. 更新 VRMA 動作混合器（老年自動 0.85x 溫和節奏）
    this.mixer.update(dt * this.timeScale);

    // 3. 套用受限的視線疊加
    this._applyAdditive('head', this.lookPitch * 0.65, this.lookYaw * 0.65, 0);
    this._applyAdditive('neck', this.lookPitch * 0.35, this.lookYaw * 0.35, 0);

    // 4. 老年慈祥微前傾體態
    if (this.spinePitch !== 0) this._applyAdditive('spine', this.spinePitch, 0, 0);
    if (this.chestPitch !== 0) this._applyAdditive('chest', this.chestPitch, 0, 0);

    // 5. 肥胖／臃腫大胖貓安全肩臂微外展（讓手臂自然繞開大肚腩，走路與待機零穿模！）
    if (this.armAbduct > 0.001) {
      // VRM normalized space: +Z 前、+Y 上、+X 左；左臂繞 +Z 正轉向上外展、右臂繞 +Z 負轉向上外展
      // 舉手動作（wave / happy）時減半外展避免過度高舉
      const armFactor = (this.current === 'wave' || this.current === 'happy') ? 0.35 : 1.0;
      const a = this.armAbduct * armFactor;
      // CR-0035：修正外展方向（原本 +Z 會把手臂往軀幹內收、手掌埋進裙子；實測 hand.x 0.219→0.105）
      // 左臂繞 −Z、右臂繞 +Z 才是向外抬起，讓胖貓手臂自然落在裙臀外側零穿模
      this._applyAdditive('leftUpperArm', 0, 0, -a);
      this._applyAdditive('rightUpperArm', 0, 0, a);
    }
  }

  getHeadNeckAnglesDeg() {
    const head = this.vrm.humanoid?.getNormalizedBoneNode('head');
    const neck = this.vrm.humanoid?.getNormalizedBoneNode('neck');
    const deg = (q) => q ? +(2 * Math.acos(THREE.MathUtils.clamp(Math.abs(q.w), 0, 1)) * 180 / Math.PI).toFixed(2) : 0;
    return { headDeg: deg(head?.quaternion), neckDeg: deg(neck?.quaternion) };
  }

  dispose() {
    this.mixer.removeEventListener('finished', this._onFinished);
    this.mixer.stopAllAction();
  }
}
