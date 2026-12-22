// Ported directly from moeru-ai/airi (MIT License):
// - packages/stage-ui-three/src/composables/vrm/utils/eye-motions.ts
// - packages/stage-ui-three/src/composables/vrm/animation.ts (useBlink, useIdleEyeSaccades, reAnchorRootPositionTrack)
// - packages/stage-ui-three/src/composables/vrm/expression.ts (emotion states & blink suppression)
import * as THREE from 'three';

const EYE_SACCADE_INT_STEP = 400;
const EYE_SACCADE_INT_P = [
  [0.075, 800], [0.110, 0], [0.125, 0], [0.140, 0], [0.125, 0],
  [0.050, 0], [0.040, 0], [0.030, 0], [0.020, 0], [1.000, 0],
];
for (let i = 1; i < EYE_SACCADE_INT_P.length; i++) {
  EYE_SACCADE_INT_P[i][0] += EYE_SACCADE_INT_P[i - 1][0];
  EYE_SACCADE_INT_P[i][1] = EYE_SACCADE_INT_P[i - 1][1] + EYE_SACCADE_INT_STEP;
}

export function randomSaccadeInterval() {
  const r = Math.random();
  for (let i = 0; i < EYE_SACCADE_INT_P.length; i++) {
    if (r <= EYE_SACCADE_INT_P[i][0]) {
      return EYE_SACCADE_INT_P[i][1] + Math.random() * EYE_SACCADE_INT_STEP;
    }
  }
  return EYE_SACCADE_INT_P[EYE_SACCADE_INT_P.length - 1][1] + Math.random() * EYE_SACCADE_INT_STEP;
}

export function reAnchorRootPositionTrack(clip, vrm) {
  const hipNode = vrm.humanoid?.getNormalizedBoneNode('hips');
  if (!hipNode) return;
  const defaultHipPos = hipNode.position.clone();
  const hipsTrack = clip.tracks.find(
    (t) => t instanceof THREE.VectorKeyframeTrack && t.name === `${hipNode.name}.position`
  );
  if (!(hipsTrack instanceof THREE.VectorKeyframeTrack)) return;
  const animeHipPos = new THREE.Vector3(hipsTrack.values[0], hipsTrack.values[1], hipsTrack.values[2]);
  const delta = animeHipPos.sub(defaultHipPos);
  clip.tracks.forEach((track) => {
    if (track.name.endsWith('.position') && track instanceof THREE.VectorKeyframeTrack) {
      for (let i = 0; i < track.values.length; i += 3) {
        track.values[i] -= delta.x;
        track.values[i + 1] -= delta.y;
        track.values[i + 2] -= delta.z;
      }
    }
  });
}

export function createBlinkController() {
  let isBlinking = false;
  let blinkProgress = 0;
  let isCycleSuppressed = false;
  let timeSinceLastBlink = 0;
  const BLINK_DURATION = 0.2;
  const MIN_BLINK_INTERVAL = 1.4;
  const MAX_BLINK_INTERVAL = 5.6;
  let nextBlinkTime = Math.random() * (MAX_BLINK_INTERVAL - MIN_BLINK_INTERVAL) + MIN_BLINK_INTERVAL;

  return {
    update(vrm, delta, { suppress = false } = {}) {
      if (!vrm?.expressionManager) return;
      timeSinceLastBlink += delta;
      if (!isBlinking && timeSinceLastBlink >= nextBlinkTime) {
        isBlinking = true;
        blinkProgress = 0;
        isCycleSuppressed = Boolean(suppress);
      }
      if (isBlinking) {
        blinkProgress += delta / BLINK_DURATION;
        if (suppress) isCycleSuppressed = true;
        const blinkValue = isCycleSuppressed ? 0 : Math.sin(Math.PI * Math.min(1, blinkProgress));
        vrm.expressionManager.setValue('blink', blinkValue);
        if (blinkProgress >= 1) {
          isBlinking = false;
          isCycleSuppressed = false;
          timeSinceLastBlink = 0;
          vrm.expressionManager.setValue('blink', 0);
          nextBlinkTime = Math.random() * (MAX_BLINK_INTERVAL - MIN_BLINK_INTERVAL) + MIN_BLINK_INTERVAL;
        }
      } else if (suppress) {
        vrm.expressionManager.setValue('blink', 0);
      }
    },
    forceBlink(vrm, value) {
      isBlinking = false;
      timeSinceLastBlink = 0;
      vrm?.expressionManager?.setValue('blink', value);
    },
  };
}

export function createIdleEyeSaccades() {
  let nextSaccadeAfter = -1;
  let timeSinceLastSaccade = 0;
  const fixationTarget = new THREE.Vector3(0, 1.45, 2.0);
  const smoothed = new THREE.Vector3(0, 1.45, 2.0);

  function ensureTarget(vrm) {
    if (!vrm?.lookAt) return;
    if (!vrm.lookAt.target) {
      vrm.lookAt.target = new THREE.Object3D();
      vrm.scene.add(vrm.lookAt.target);
    }
  }

  return {
    update(vrm, lookAtTarget, delta, temperament = 'gentle') {
      if (!vrm?.lookAt) return;
      ensureTarget(vrm);
      const rangeX = temperament === 'playful' ? 0.28 : temperament === 'clingy' ? 0.10 : temperament === 'cool' ? 0.14 : 0.18;
      const rangeY = temperament === 'playful' ? 0.15 : temperament === 'clingy' ? 0.06 : 0.10;
      const freqMul = temperament === 'playful' ? 0.65 : temperament === 'cool' ? 1.45 : temperament === 'clingy' ? 1.25 : 1.0;
      if (timeSinceLastSaccade >= nextSaccadeAfter) {
        fixationTarget.set(
          lookAtTarget.x + THREE.MathUtils.randFloat(-rangeX, rangeX),
          lookAtTarget.y + THREE.MathUtils.randFloat(-rangeY, rangeY),
          lookAtTarget.z
        );
        timeSinceLastSaccade = 0;
        nextSaccadeAfter = (randomSaccadeInterval() / 1000) * freqMul;
      }
      smoothed.lerp(fixationTarget, Math.min(1, delta * (temperament === 'playful' ? 15 : 11)));
      vrm.lookAt.target.position.copy(smoothed);
      vrm.lookAt.update(delta);
      timeSinceLastSaccade += delta;
    },
    instantLookAt(vrm, pt) {
      if (!vrm?.lookAt) return;
      ensureTarget(vrm);
      fixationTarget.set(pt.x, pt.y, pt.z);
      smoothed.copy(fixationTarget);
      vrm.lookAt.target.position.copy(fixationTarget);
      vrm.lookAt.update(0.016);
    },
  };
}

const EMOTION_STATES = {
  neutral: [],
  happy: [{ name: 'happy', value: 0.78 }],
  angry: [{ name: 'angry', value: 0.80 }, { name: 'ee', value: 0.22 }],
  sad: [{ name: 'sad', value: 0.80 }, { name: 'oh', value: 0.12 }],
  relaxed: [{ name: 'relaxed', value: 0.75 }],
  surprised: [{ name: 'surprised', value: 0.80 }],
};

const TEMPERAMENT_BASE = {
  clingy:  [{ name: 'happy', value: 0.24 }],
  playful: [{ name: 'happy', value: 0.14 }],
  gentle:  [{ name: 'relaxed', value: 0.20 }],
  cool:    [{ name: 'relaxed', value: 0.14 }, { name: 'angry', value: 0.14 }],
};

export function createEmoteController() {
  const managed = ['happy', 'angry', 'sad', 'relaxed', 'surprised'];
  let active = 'neutral';
  let temperament = 'gentle';
  let holdUntil = 0;

  return {
    get activeEmotion() { return active; },
    get temperament() { return temperament; },
    get suppressesBlink() { return active === 'happy' || active === 'relaxed'; },
    setTemperament(t) {
      temperament = TEMPERAMENT_BASE[t] ? t : 'gentle';
    },
    setEmotion(vrm, name, { durationMs = 0 } = {}) {
      active = EMOTION_STATES[name] ? name : 'neutral';
      holdUntil = durationMs > 0 ? performance.now() + durationMs : 0;
      this.apply(vrm, false);
    },
    apply(vrm, isSpeaking = false) {
      if (!vrm?.expressionManager) return;
      if (holdUntil > 0 && performance.now() > holdUntil) {
        active = 'neutral';
        holdUntil = 0;
      }
      const visemes = new Set(['aa', 'ih', 'ou', 'ee', 'oh']);
      for (const expr of managed) {
        if (vrm.expressionManager.getExpression(expr)) {
          vrm.expressionManager.setValue(expr, 0);
        }
      }
      const list = active === 'neutral' ? (TEMPERAMENT_BASE[temperament] || []) : EMOTION_STATES[active];
      for (const item of list) {
        if (isSpeaking && visemes.has(item.name)) continue;
        if (vrm.expressionManager.getExpression(item.name)) {
          vrm.expressionManager.setValue(item.name, item.value);
        }
      }
    },
  };
}
