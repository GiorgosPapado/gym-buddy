// Structure only (ids, numbers, flags) of the multi-week programmes and the 5-10 minute quick sessions.
// Names and goals: src/i18n/locales/<lang>/routines.js (`routines` for quick sessions, `programmes` for programmes).
// Built only from existing exercises. Routines never switch cuffs on.
const i = (exerciseId, o = {}) => ({ exerciseId, ...o });

/** Quick sessions are routines with `quick: true`; `minutes` is at most 10. */
export const QUICK_DEFS = [
  {
    id: 'quick-knees', icon: '🦵', area: 'knees', level: 'beginner', minutes: 8, quick: true,
    items: [
      i('glute-bridge', { sets: 1, reps: 10, restSec: 10 }),
      i('clamshell', { sets: 1, reps: 10, restSec: 10 }),
      i('heel-slide', { sets: 1, reps: 8, restSec: 10 }),
      i('chair-sit-to-stand', { sets: 1, reps: 8, restSec: 10 }),
      i('standing-calf-raise', { sets: 1, reps: 12, restSec: 10 }),
    ],
  },
  {
    id: 'quick-back', icon: '🧘', area: 'back', level: 'beginner', minutes: 7, quick: true,
    items: [
      i('cat-cow', { sets: 1, reps: 8, restSec: 10 }),
      i('pelvic-tilt', { sets: 1, reps: 10, restSec: 10 }),
      i('bird-dog', { sets: 1, reps: 8, restSec: 10 }),
      i('bodyweight-hip-hinge', { sets: 1, reps: 10, restSec: 10 }),
      i('childs-pose', { sets: 1, holdSec: 40, restSec: 10 }),
    ],
  },
  {
    id: 'quick-core', icon: '🎯', area: 'waist', level: 'beginner', minutes: 7, quick: true,
    items: [
      i('pelvic-tilt', { sets: 1, reps: 8, restSec: 10 }),
      i('dead-bug', { sets: 2, reps: 8, restSec: 15 }),
      i('bird-dog', { sets: 1, reps: 8, restSec: 10 }),
      i('forearm-plank', { sets: 2, holdSec: 20, restSec: 15 }),
      i('childs-pose', { sets: 1, holdSec: 30, restSec: 10 }),
    ],
  },
  {
    id: 'quick-shoulders', icon: '🔄', area: 'shoulders', level: 'beginner', minutes: 6, quick: true,
    items: [
      i('arm-circles', { sets: 1, durationSec: 30, restSec: 10 }),
      i('scapular-squeeze', { sets: 1, reps: 12, restSec: 10 }),
      i('prone-y-t-raise', { sets: 1, reps: 8, restSec: 10 }),
      i('knee-push-up', { sets: 1, reps: 8, restSec: 10 }),
      i('cross-body-shoulder-stretch', { sets: 1, holdSec: 30, restSec: 10 }),
    ],
  },
];

/** Repeats a week of routine ids `times` times. */
const weeks = (times, ...ids) => Array.from({ length: times }, () => ids).flat();
const days = (...ids) => ids.map((routineId) => ({ routineId }));

/** Programme days are 1-based (days[0] is day 1) and unlock one at a time (src/habit/today.js). */
export const PROGRAMME_DEFS = [
  {
    id: 'foundations', icon: '🌱', area: 'knees', level: 'beginner', weeks: 4, daysPerWeek: 3,
    days: days(
      ...weeks(2, 'knee-care', 'back-pain-relief', 'core-basics'),
      ...weeks(2, 'cuff-knees-core', 'back-pain-relief', 'core-basics'),
    ),
  },
  {
    id: 'stronger-base', icon: '💪', area: 'knees', level: 'intermediate', weeks: 4, daysPerWeek: 3,
    days: days(
      ...weeks(2, 'strong-knees', 'strong-back', 'core-basics'),
      ...weeks(2, 'strong-knees', 'strong-back', 'full-body-dumbbell'),
    ),
  },
];
