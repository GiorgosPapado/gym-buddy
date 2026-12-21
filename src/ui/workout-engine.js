// Pure workout state machine. No DOM, no timers: the host feeds events.
// status: 'countdown' | 'active' | 'rest' | 'done'  (+ paused flag)
// Events: {type:'cycle'} {type:'tick',dt} {type:'skip'} {type:'skipExercise'} {type:'prev'}
//         {type:'pause'} {type:'resume'} {type:'adjustRep',delta}
// Every reduce() returns a NEW state with state.fx = [{type,...}] describing what just happened.
import { setIntro, cuffChangeText, cuffGuidancePhrases } from '../coach/voice-text.js';
import { CUFF_SAFETY, CUFF_ACL } from '../data/cuffs.js';

export const COUNTDOWN_SEC = 3;

/**
 * Spoken intro of a set, with the cuff voice on top (voice hook; pure).
 * args = setIntro args; prevOn / curOn = cuff position announced before / now ('ankles' | 'wrists' | null).
 * Only the first set of an exercise speaks cuff text: "put on" (via setIntro), the change phrase when the state differs
 * from the previous exercise (ankles->wrists, on->off) and, once, the guidance (progress hint, safety, disclaimer).
 * With cuffs off and nothing to take off, the result equals setIntro(args).
 */
export function introWithCuffs(args, prevOn = null, curOn = null) {
  const { intro, guidance } = introPartsWithCuffs(args, prevOn, curOn);
  return [intro, ...guidance].join(' ');
}

/**
 * Same as introWithCuffs but split: `intro` (change phrase + setIntro) and `guidance` (progress hint, safety, ACL line
 * for ankles, disclaimer; [] when cuffs are off or not the first set). The host speaks guidance guarded so the
 * countdown cannot cancel it.
 */
export function introPartsWithCuffs(args, prevOn = null, curOn = null) {
  if (!args.first) return { intro: setIntro(args), guidance: [] };
  const fresh = !!curOn && !prevOn; // "put on" is spoken by setIntro itself
  const text = setIntro({ ...args, cuffsOn: fresh ? curOn : undefined });
  const change = fresh || prevOn === curOn ? null : cuffChangeText(prevOn, curOn);
  const guidance = [];
  if (curOn) {
    for (const p of cuffGuidancePhrases(curOn).slice(1)) {
      guidance.push(p);
      if (CUFF_ACL && p === CUFF_SAFETY && curOn === 'ankles') guidance.push(CUFF_ACL); // safety line must always include the ACL line for ankles
    }
  }
  return { intro: [change, text].filter(Boolean).join(' '), guidance };
}

export function resolveItem(exercise, override = {}) {
  const p = exercise.prescription || {};
  return {
    exercise,
    kind: exercise.kind || 'reps',
    sets: override.sets ?? p.sets ?? 1,
    reps: override.reps ?? p.reps ?? 10,
    holdSec: override.holdSec ?? override.durationSec ?? p.holdSec ?? p.durationSec ?? 30,
    restSec: override.restSec ?? exercise.restSec ?? 30,
    perSide: !!exercise.perSide,
    repsPerCycle: exercise.repsPerCycle || 1,
  };
}

/** How long a workout waits for the coach model before it goes on without it. */
export const COACH_WAIT_SEC = 20;
/** 'loading' | 'ready' | 'failed' as the workout sees it: a download that stalls counts as failed. */
export const coachState = (status, waitedSec) => (status === 'loading' && waitedSec >= COACH_WAIT_SEC ? 'failed' : status);

/** The home screen's routine of the day. Without any history only beginner routines are offered. */
export function pickToday(routines, history, day) {
  const workouts = routines.filter((r) => !r.warmup); // a warm-up is never the workout of the day
  const pool = history.length ? workouts : workouts.filter((r) => r.level === 'beginner');
  return pool.length ? pool[day % pool.length] : null;
}

/** routine: {items:[{exerciseId,...}]}, getExercise(id) */
export function buildPlan(routine, getExercise) {
  return routine.items
    .map((it) => { const ex = getExercise(it.exerciseId); return ex ? resolveItem(ex, it) : null; })
    .filter(Boolean);
}

const isTimed = (it) => it.kind !== 'reps';

function enter(plan, s, pos, fx = []) {
  const it = plan[pos.i];
  return {
    ...s, status: 'countdown', ...pos, rep: 0, countdown: COUNTDOWN_SEC,
    timeLeft: isTimed(it) ? it.holdSec : 0, restLeft: 0, restTotal: 0, next: null,
    fx: [...fx, { type: 'setStart', i: pos.i, set: pos.set, side: pos.side, first: pos.set === 0 && pos.side === 0 }],
  };
}

export function initState(plan) {
  const zeros = () => plan.map(() => 0);
  const base = { plan, paused: false, elapsed: 0, totalReps: 0, repsByItem: zeros(), workByItem: zeros(), setsByItem: zeros(), fx: [] };
  if (!plan.length) return { ...base, status: 'done', i: 0, set: 0, side: 0, rep: 0, countdown: 0, timeLeft: 0, restLeft: 0, restTotal: 0, next: null, fx: [{ type: 'done' }] };
  return enter(plan, base, { i: 0, set: 0, side: 0 });
}

export function target(s) { const it = s.plan[s.i]; return isTimed(it) ? it.holdSec : it.reps; }

function startRest(s, next) {
  const it = s.plan[s.i];
  const sec = it.restSec;
  if (sec <= 0) return enter(s.plan, s, next);
  return { ...s, status: 'rest', restLeft: sec, restTotal: sec, next, fx: [{ type: 'rest', sec, nextItem: next.i !== s.i, nextIndex: next.i }] };
}

/** Counts the running set (each side on its own) when at least half of its reps or hold time was done. */
function endSet(s) {
  if (s.status !== 'active') return s;
  const it = s.plan[s.i];
  if ((isTimed(it) ? it.holdSec - s.timeLeft : s.rep) < target(s) / 2) return s;
  const setsByItem = s.setsByItem.slice(); setsByItem[s.i] += 1;
  return { ...s, setsByItem };
}

function addWork(s, sec) {
  const workByItem = s.workByItem.slice(); workByItem[s.i] += sec;
  return { ...s, workByItem };
}

function completeSet(s) {
  s = endSet(s);
  const it = s.plan[s.i];
  if (it.perSide && s.side === 0) return enter(s.plan, s, { i: s.i, set: s.set, side: 1 }, [{ type: 'switchSide' }]);
  if (s.set + 1 < it.sets) return startRest(s, { i: s.i, set: s.set + 1, side: 0 });
  return nextItem(s);
}

function nextItem(s) {
  if (s.i + 1 < s.plan.length) return startRest(s, { i: s.i + 1, set: 0, side: 0 });
  return { ...s, status: 'done', fx: [{ type: 'done' }] };
}

function startActive(s) {
  return { ...s, status: 'active', fx: [{ type: 'go' }] };
}

function prevPos(s) {
  const it = s.plan[s.i];
  if (it.perSide && s.side === 1) return { i: s.i, set: s.set, side: 0 };
  if (s.set > 0) return { i: s.i, set: s.set - 1, side: it.perSide ? 1 : 0 };
  if (s.i > 0) { const p = s.plan[s.i - 1]; return { i: s.i - 1, set: p.sets - 1, side: p.perSide ? 1 : 0 }; }
  return { i: 0, set: 0, side: 0 };
}

function addReps(s, n) {
  const it = s.plan[s.i];
  const rep = Math.max(0, Math.min(it.reps, s.rep + n));
  const d = rep - s.rep;
  const repsByItem = s.repsByItem.slice(); repsByItem[s.i] += d;
  return { ...s, rep, totalReps: Math.max(0, s.totalReps + d), repsByItem };
}

export function reduce(s, e) {
  s = { ...s, fx: [] };
  if (s.status === 'done') return s;
  switch (e.type) {
    case 'pause': return { ...s, paused: true };
    case 'resume': return { ...s, paused: false };
    case 'skip':
      if (s.status === 'countdown') return startActive(s);
      if (s.status === 'active') return completeSet(s);
      if (s.status === 'rest') return enter(s.plan, s, s.next);
      return s;
    case 'skipExercise':
      return nextItem(endSet(s));
    case 'prev': {
      const it = s.plan[s.i];
      if (s.status === 'rest') return enter(s.plan, s, { i: s.i, set: s.set, side: it.perSide ? 1 : 0 });
      const progressed = s.rep > 0 || (isTimed(it) && s.timeLeft < it.holdSec);
      if (s.status === 'active' && progressed) return enter(s.plan, s, { i: s.i, set: s.set, side: s.side });
      return enter(s.plan, s, prevPos(s));
    }
    case 'adjustRep': {
      if (s.status !== 'active' || isTimed(s.plan[s.i])) return s;
      const n = addReps(s, e.delta);
      return n.rep >= s.plan[s.i].reps && e.delta > 0 ? completeSet(n) : n;
    }
    case 'cycle': {
      if (s.paused || s.status !== 'active') return s;
      const it = s.plan[s.i];
      if (isTimed(it)) return s;
      const before = s.rep;
      const n = addReps(s, it.repsPerCycle);
      if (n.rep === before) return s;
      const fx = [{ type: 'rep', n: n.rep, target: it.reps }];
      const half = Math.floor(it.reps / 2);
      if (it.reps >= 6 && before < half && n.rep >= half) fx.push({ type: 'half' });
      if (it.reps >= 6 && n.rep < it.reps && it.reps - n.rep <= 2 && it.reps - before > 2) fx.push({ type: 'last', remaining: it.reps - n.rep });
      if (n.rep >= it.reps) return completeSet({ ...n, fx });
      return { ...n, fx };
    }
    case 'tick': {
      if (s.paused) return s;
      const dt = e.dt;
      const el = { ...s, elapsed: s.elapsed + dt };
      if (s.status === 'countdown') {
        const c = s.countdown - dt;
        const fx = Math.ceil(c) < Math.ceil(s.countdown) && c > 0 ? [{ type: 'count', n: Math.ceil(c) }] : [];
        return c <= 0 ? startActive(el) : { ...el, countdown: c, fx };
      }
      if (s.status === 'rest') {
        const r = s.restLeft - dt;
        if (r <= 0) return enter(s.plan, el, s.next);
        const fx = [];
        if (s.restTotal > 15 && s.restLeft > 10 && r <= 10) fx.push({ type: 'restTen' });
        if (Math.ceil(r) <= 3 && Math.ceil(r) < Math.ceil(s.restLeft)) fx.push({ type: 'count', n: Math.ceil(r) });
        return { ...el, restLeft: r, fx };
      }
      if (s.status === 'active' && isTimed(s.plan[s.i])) {
        const it = s.plan[s.i];
        const t = s.timeLeft - dt;
        const worked = addWork(el, Math.min(dt, s.timeLeft));
        if (t <= 0) return completeSet({ ...worked, timeLeft: 0 });
        const fx = [];
        if (Math.ceil(t) <= 3 && Math.ceil(t) < Math.ceil(s.timeLeft)) fx.push({ type: 'count', n: Math.ceil(t) });
        else if (it.holdSec >= 20 && Math.ceil(t) === Math.ceil(it.holdSec / 2) && Math.ceil(s.timeLeft) > Math.ceil(t)) fx.push({ type: 'half' });
        return { ...worked, timeLeft: t, fx };
      }
      // Reps are paced by the demo, so scale by its speed: the same reps earn the same work at 0.5x and 2x.
      return s.status === 'active' ? addWork(el, dt * (e.rate || 1)) : el;
    }
  }
  return s;
}

/** `meta` marks a programme session ({ programmeId, day }, read by habit/today.js) and may carry the routine's `minutes`. */
export function summarize(s, meta = {}) {
  const out = {
    durationSec: Math.round(s.elapsed),
    exercises: s.plan.map((it, k) => ({
      id: it.exercise.id, name: it.exercise.name, reps: s.repsByItem[k],
      workSec: Math.round(s.workByItem[k]), setsDone: s.setsByItem[k],
      // Reps or seconds asked for, with routine overrides: what XP is measured against.
      planned: it.sets * (isTimed(it) ? it.holdSec : it.reps) * (it.perSide ? 2 : 1),
    })),
    totalReps: s.totalReps,
  };
  if (typeof meta.programmeId === 'string' && Number.isInteger(meta.day)) { out.programmeId = meta.programmeId; out.day = meta.day; if (meta.run > 1) out.run = meta.run; }
  if (Number.isFinite(meta.minutes)) out.minutes = meta.minutes;
  return out;
}
