// Structure only: ids and numbers. All text lives in src/i18n/locales/<lang>/exercises/other.js.
import { ex } from './_make.js';

export default [
  ex({
    id: 'neck-side-stretch', areas: ['neck'], equipment: ['none'],
    level: 'beginner', kind: 'hold', prescription: { sets: 2, holdSec: 25 }, perSide: true, restSec: 10, tempo: null,
    muscles: { primary: ['ascending-trapezius', 'levator-scapulae'], secondary: ['scalenes'] },
    phases: [{ at: 0 }, { at: 0.2 }],
    view: 'front', position: 'seated',
  }),
  ex({
    id: 'chin-tuck', areas: ['neck'], equipment: ['none'],
    level: 'beginner', kind: 'reps', prescription: { sets: 2, reps: 10 }, restSec: 20, tempo: { down: 2, hold: 3, up: 2 },
    muscles: { primary: ['deep-neck-flexors'], secondary: ['levator-scapulae'] },
    phases: [{ at: 0 }, { at: 0.286 }, { at: 0.714 }],
    view: 'side', position: 'standing',
  }),
  ex({
    id: 'wrist-circles', areas: ['wrists'], equipment: ['none'],
    level: 'beginner', kind: 'timed', prescription: { sets: 2, durationSec: 30 }, restSec: 10, tempo: null,
    muscles: { primary: ['wrist-flexors', 'wrist-extensors'], secondary: ['forearm-muscles'] },
    phases: [{ at: 0 }, { at: 0.5 }],
    view: 'front', position: 'standing',
  }),
  ex({
    id: 'wrist-flexor-stretch', areas: ['wrists'], equipment: ['none'],
    level: 'beginner', kind: 'hold', prescription: { sets: 2, holdSec: 25 }, perSide: true, restSec: 10, tempo: null,
    muscles: { primary: ['wrist-flexors'], secondary: ['finger-flexors'] },
    phases: [{ at: 0 }, { at: 0.2 }],
    view: 'front', position: 'standing',
  }),
  ex({
    id: 'dumbbell-biceps-curl', areas: ['arms'], equipment: ['dumbbells'],
    level: 'beginner', kind: 'reps', prescription: { sets: 3, reps: 12 }, restSec: 45, tempo: { down: 3, hold: 1, up: 2 },
    muscles: { primary: ['biceps-brachii'], secondary: ['brachialis', 'forearms'] },
    phases: [{ at: 0 }, { at: 0.333 }, { at: 0.5 }],
    view: 'front', position: 'standing',
  }),
  ex({
    id: 'dumbbell-overhead-triceps-extension', areas: ['arms', 'shoulders'], equipment: ['dumbbells'],
    level: 'intermediate', kind: 'reps', prescription: { sets: 3, reps: 10 }, restSec: 45, tempo: { down: 3, hold: 1, up: 2 },
    muscles: { primary: ['triceps-brachii'], secondary: ['deltoid', 'trunk'] },
    phases: [{ at: 0 }, { at: 0.5 }, { at: 0.667 }],
    view: 'side', position: 'standing',
  }),
  ex({
    id: 'kneeling-hip-flexor-stretch', areas: ['hips', 'back'], equipment: ['none', 'mat'],
    level: 'beginner', kind: 'hold', prescription: { sets: 2, holdSec: 30 }, perSide: true, restSec: 10, tempo: null,
    muscles: { primary: ['iliopsoas', 'rectus-femoris'], secondary: ['glutes'] },
    phases: [{ at: 0 }, { at: 0.2 }],
    view: 'side', position: 'kneeling', props: ['mat'],
  }),
  ex({
    id: 'seated-forward-fold', areas: ['legs', 'back'], equipment: ['none', 'mat'],
    level: 'beginner', kind: 'hold', prescription: { sets: 2, holdSec: 30 }, restSec: 15, tempo: null,
    muscles: { primary: ['hamstrings'], secondary: ['calves', 'lower-back-extensors'] },
    phases: [{ at: 0 }, { at: 0.2 }],
    view: 'side', position: 'seated', props: ['mat'],
  }),
  ex({
    id: 'jumping-jacks', areas: ['fullbody'], equipment: ['none'],
    level: 'beginner', kind: 'timed', prescription: { sets: 3, durationSec: 30 }, restSec: 30, tempo: null,
    muscles: { primary: ['quadriceps-group', 'calves', 'deltoid'], secondary: ['trunk', 'glutes'] },
    phases: [{ at: 0 }, { at: 0.5 }],
    view: 'front', position: 'standing',
  }),
  ex({
    id: 'jump-rope', areas: ['fullbody', 'legs'], equipment: ['jumprope'],
    level: 'intermediate', kind: 'timed', prescription: { sets: 3, durationSec: 40 }, restSec: 30, tempo: null,
    muscles: { primary: ['calves', 'quadriceps-group'], secondary: ['shoulders', 'forearms', 'trunk'] },
    phases: [{ at: 0 }, { at: 0.5 }],
    view: 'front', position: 'standing',
  }),
  ex({
    id: 'hip-circles', areas: ['hips', 'back'], equipment: ['none'],
    level: 'beginner', kind: 'timed', prescription: { sets: 2, durationSec: 30 }, restSec: 10, tempo: null,
    muscles: { primary: ['hip-muscles', 'glutes'], secondary: ['trunk', 'lower-back-extensors'] },
    phases: [{ at: 0 }, { at: 0.5 }],
    view: 'top', position: 'standing',
  }),
];
