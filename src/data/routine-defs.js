// Structure only (ids, numbers, flags). Names and goals: src/i18n/locales/<lang>/routines.js.
const i = (exerciseId, o = {}) => ({ exerciseId, ...o });

export const ROUTINE_DEFS = [
  {
    id: 'warm-up', icon: '🌡️', area: 'fullbody', level: 'beginner', minutes: 6, warmup: true,
    items: [
      i('arm-circles', { sets: 1, durationSec: 30, restSec: 10 }),
      i('hip-circles', { sets: 1, durationSec: 30, restSec: 10 }),
      i('standing-calf-raise', { sets: 1, reps: 10, restSec: 10 }),
      i('bodyweight-hip-hinge', { sets: 1, reps: 8, restSec: 10 }),
      i('cat-cow', { sets: 1, reps: 8, restSec: 10 }),
      i('glute-bridge', { sets: 1, reps: 8, restSec: 10 }),
      i('bird-dog', { sets: 1, reps: 6, restSec: 10 }),
    ],
  },
  {
    id: 'knee-care', icon: '🦵', area: 'knees', level: 'beginner', minutes: 15,
    items: [
      i('straight-leg-raise', { sets: 2, reps: 10 }),
      i('seated-knee-extension', { sets: 2, reps: 10 }),
      i('glute-bridge', { sets: 2, reps: 10 }),
      i('side-lying-leg-raise', { sets: 2, reps: 10 }),
      i('chair-sit-to-stand', { sets: 2, reps: 8 }),
      i('standing-calf-raise', { sets: 2, reps: 12 }),
    ],
  },
  {
    id: 'cuff-knees-core', icon: '⚖️', area: 'knees', level: 'beginner', minutes: 15,
    items: [
      i('pelvic-tilt', { sets: 2, reps: 10 }),
      i('side-lying-leg-raise', { sets: 2, reps: 8 }),
      i('standing-hip-abduction', { sets: 2, reps: 8 }),
      i('supine-heel-tap', { sets: 2, reps: 8 }),
      i('glute-bridge', { sets: 2, reps: 10 }),
      i('dead-bug', { sets: 2, reps: 8 }),
    ],
  },
  {
    id: 'strong-knees', icon: '💪', area: 'knees', level: 'intermediate', minutes: 25,
    items: [
      i('bodyweight-squat', { sets: 3, reps: 12 }),
      i('banded-terminal-knee-extension', { sets: 3, reps: 12 }),
      i('step-up', { sets: 3, reps: 10 }),
      i('reverse-lunge', { sets: 3, reps: 10 }),
      i('goblet-squat', { sets: 3, reps: 10 }),
      i('static-squat-hold', { sets: 2, holdSec: 30 }),
      i('standing-calf-raise', { sets: 2, reps: 15 }),
    ],
  },
  {
    id: 'back-pain-relief', icon: '🧘', area: 'back', level: 'beginner', minutes: 12,
    items: [
      i('pelvic-tilt', { sets: 2, reps: 10 }),
      i('knee-to-chest', { sets: 2, reps: 8 }),
      i('lumbar-rotation', { sets: 2, reps: 8 }),
      i('cat-cow', { sets: 2, reps: 10 }),
      i('thoracic-open-book', { sets: 2, reps: 6 }),
      i('childs-pose', { sets: 1, holdSec: 40 }),
    ],
  },
  {
    id: 'strong-back', icon: '🏋️', area: 'back', level: 'intermediate', minutes: 25,
    items: [
      i('cat-cow', { sets: 1, reps: 8 }),
      i('bird-dog', { sets: 3, reps: 10 }),
      i('bodyweight-hip-hinge', { sets: 2, reps: 10 }),
      i('dumbbell-romanian-deadlift', { sets: 3, reps: 10 }),
      i('dumbbell-bent-over-row', { sets: 3, reps: 10 }),
      i('superman', { sets: 3, reps: 10 }),
      i('childs-pose', { sets: 1, holdSec: 40 }),
    ],
  },
  {
    id: 'core-basics', icon: '🎯', area: 'waist', level: 'beginner', minutes: 15,
    items: [
      i('pelvic-tilt', { sets: 1, reps: 10 }),
      i('dead-bug', { sets: 3, reps: 10 }),
      i('bird-dog', { sets: 2, reps: 8 }),
      i('crunch', { sets: 3, reps: 12 }),
      i('forearm-plank', { sets: 3, holdSec: 20 }),
      i('side-plank', { sets: 2, holdSec: 15 }),
      i('childs-pose', { sets: 1, holdSec: 30 }),
    ],
  },
  {
    id: 'shoulder-health', icon: '🔄', area: 'shoulders', level: 'beginner', minutes: 12,
    items: [
      i('arm-circles', { sets: 1, durationSec: 40 }),
      i('scapular-squeeze', { sets: 2, reps: 12 }),
      i('band-pull-apart', { sets: 3, reps: 15 }),
      i('band-external-rotation', { sets: 2, reps: 12 }),
      i('prone-y-t-raise', { sets: 2, reps: 8 }),
      i('cross-body-shoulder-stretch', { sets: 1, holdSec: 30 }),
    ],
  },
  {
    id: 'shoulder-strength', icon: '🔥', area: 'shoulders', level: 'intermediate', minutes: 20,
    items: [
      i('arm-circles', { sets: 1, durationSec: 30 }),
      i('dumbbell-shoulder-press', { sets: 3, reps: 10 }),
      i('dumbbell-lateral-raise', { sets: 3, reps: 12 }),
      i('dumbbell-bent-over-row', { sets: 3, reps: 10 }),
      i('push-up', { sets: 3, reps: 8 }),
      i('dumbbell-overhead-triceps-extension', { sets: 2, reps: 10 }),
      i('cross-body-shoulder-stretch', { sets: 1, holdSec: 30 }),
    ],
  },
  {
    id: 'desk-worker-reset', icon: '💻', area: 'neck', level: 'beginner', minutes: 10,
    items: [
      i('chin-tuck', { sets: 1, reps: 10 }),
      i('neck-side-stretch', { sets: 1, holdSec: 20 }),
      i('scapular-squeeze', { sets: 1, reps: 12 }),
      i('thoracic-open-book', { sets: 1, reps: 6 }),
      i('kneeling-hip-flexor-stretch', { sets: 1, holdSec: 25 }),
      i('wrist-circles', { sets: 1, durationSec: 30 }),
      i('wrist-flexor-stretch', { sets: 1, holdSec: 20 }),
    ],
  },
  {
    id: 'full-body-dumbbell', icon: '🏋️', area: 'fullbody', level: 'intermediate', minutes: 30,
    items: [
      i('jumping-jacks', { sets: 1, durationSec: 40 }),
      i('goblet-squat', { sets: 3, reps: 10 }),
      i('dumbbell-romanian-deadlift', { sets: 3, reps: 10 }),
      i('dumbbell-bent-over-row', { sets: 3, reps: 10 }),
      i('dumbbell-shoulder-press', { sets: 3, reps: 10 }),
      i('dumbbell-biceps-curl', { sets: 2, reps: 12 }),
      i('forearm-plank', { sets: 2, holdSec: 30 }),
    ],
  },
  {
    id: 'morning-mobility', icon: '🌅', area: 'fullbody', level: 'beginner', minutes: 8,
    items: [
      i('cat-cow', { sets: 1, reps: 8 }),
      i('thoracic-open-book', { sets: 1, reps: 5 }),
      i('arm-circles', { sets: 1, durationSec: 30 }),
      i('hip-circles', { sets: 1, durationSec: 30 }),
      i('bodyweight-squat', { sets: 1, reps: 8 }),
      i('kneeling-hip-flexor-stretch', { sets: 1, holdSec: 20 }),
    ],
  },
];
