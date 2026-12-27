// HTML builders for the Today, Progress and programme screens. Pure (no DOM, clock injected); app.js binds the events.
import { t, fmtDate } from '../i18n/index.js';
import { suggestToday, programmeStatus, quickRoutines } from '../habit/today.js';
import { dailyStreak } from '../habit/streak.js';
import { weekProgress, normalizeGoal, MIN_WEEKLY_GOAL, MAX_WEEKLY_GOAL } from '../habit/goals.js';
import { badges } from '../habit/badges.js';
import { levelOf, sessionCounts, workedCount } from '../progress/score.js';
import { leagueStatus, nextTier } from '../progress/league.js';
import { GOLD } from '../progress/ledger.js';
import { HAIR_COLORS, OUTFIT_COLORS } from '../body/preset-catalog.js';
import { groupByKind, itemStatus } from '../cosmetics/wardrobe.js';

const CIRC = 2 * Math.PI * 52;
const BADGE_ICONS = { sessions: '🏋️', streak: '🔥', weeks: '📅' };
const TIER_ICONS = { bronze: '🥉', silver: '🥈', gold: '🥇', platinum: '💎' };
const DATE_OPTS = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (sec) => { sec = Math.max(0, Math.round(sec || 0)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
const levelName = (k) => (['beginner', 'intermediate', 'advanced'].includes(k) ? t(`level.${k}`) : '');

export const routinesOf = (D) => D.ALL_ROUTINES || D.ROUTINES || [];
export const programmesOf = (D) => D.PROGRAMMES || [];
const routineById = (D, id) => routinesOf(D).find((r) => r.id === id);
const programmeById = (D, id) => programmesOf(D).find((p) => p.id === id);

export const programmeWorkoutHash = (programmeId, day) => `#/workout/p::${programmeId}::${day}`;

/**
 * Resolves a workout parameter `p::<programmeId>::<day>`. Only the next day of a programme, once unlocked, can be run.
 * @returns {{programmeId:string, day:number, routine:object}|null}
 */
export function programmeSession(D, param, history, now, tz, run) {
  const [, id, dayText] = param.split('::');
  const programme = programmeById(D, id);
  if (!programme) return null;
  const st = programmeStatus(programme, history, now, tz, run);
  const day = Number(dayText);
  if (!st.unlocked || st.nextDay !== day) return null;
  const routine = routineById(D, programme.days[day - 1]?.routineId);
  return routine ? { programmeId: id, day, run: st.run, routine } : null;
}

/** A programme day only counts when the workout was finished, or enough of it was done to count as a session. */
export const countsForProgramme = (entry) => sessionCounts(entry);

/** The name of a history entry in the active language; the stored name is the fallback. */
export function historyName(D, entry) {
  const id = String(entry.routineId || '');
  const found = id.startsWith('ex::') ? D.byId(id.slice(4)) : routineById(D, id);
  return found?.name || entry.name || t('history.defaultName');
}

export function routineCard(r) {
  return `<a class="card routine" href="#/routine/${esc(r.id)}"><span class="ri" aria-hidden="true">${r.icon}</span><h3>${esc(r.name)}</h3><p class="muted">${esc(t('routines.meta', { minutes: r.minutes, count: r.items.length }))}</p><span class="pill lvl-${esc(r.level)}">${levelName(r.level)}</span></a>`;
}

function ring(ratio, big) {
  return `<div class="ring goal-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="52"/><circle class="ring-fg" cx="60" cy="60" r="52" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - ratio)}"/></svg><div class="ring-t"><b>${big}</b></div></div>`;
}

function weekCard(history, goal, now, tz, link = true) {
  const w = weekProgress(history.filter(sessionCounts), now, goal, tz); // same session rule as gold; repeat runs still count here
  const tag = link ? 'a class="card week" href="#/progress"' : 'div class="card week"';
  return `<${tag}>${ring(w.ratio, `${w.done}/${w.goal}`)}<div><h3>${t('today.week')}</h3><p class="muted">${t('today.goalProgress', { done: w.done, goal: w.goal })}</p>${w.met ? `<p class="met">${t('today.goalMet')}</p>` : ''}</div></${link ? 'a' : 'div'}>`;
}

/** The personal league: this user against their own past weeks. Shows what ledger.js already pays; it credits nothing. */
function leagueCard(progress, now, tz) {
  const l = leagueStatus(progress, now, tz);
  const next = nextTier(l.run);
  const lines = [
    t('league.run', { n: l.run }),
    next ? t('league.next', { tier: t(`league.tier.${next.id}`), n: next.weeks }) : t('league.top'),
    t('league.xp', { now: l.score, last: l.lastScore }),
  ];
  return `<div class="card league"><span class="ri" aria-hidden="true">${TIER_ICONS[l.tier]}</span><div><div class="row"><h3>${t('league.title')}</h3><span class="pill">${t(`league.tier.${l.tier}`)}</span></div>
    ${lines.map((x) => `<p class="muted">${x}</p>`).join('')}
    ${l.beatLast ? `<p class="met">${t('league.beat')}</p>` : ''}<p class="${l.met ? 'met' : 'muted'}">${t(l.met ? 'league.paid' : 'league.reward', { n: GOLD.league })}</p></div></div>`;
}

export function programmeCard(p, history, now, tz, active = false, run) {
  const st = programmeStatus(p, history, now, tz, run);
  const total = p.days.length;
  const meta = active ? t('programme.progress', { done: st.doneDays.length, total }) : t('programme.meta', { weeks: p.weeks, days: p.daysPerWeek });
  return `<a class="card prg" href="#/programme/${esc(p.id)}"><span class="ri" aria-hidden="true">${p.icon}</span><div><h3>${esc(p.name)}</h3><p class="muted">${esc(meta)}</p>${active ? `<progress max="${total}" value="${st.doneDays.length}"></progress>` : ''}</div></a>`;
}

export function todayHtml({ D, history, habit, programmeState, now, tz }) {
  const programme = programmeState ? programmeById(D, programmeState.id) : null;
  const run = programmeState?.run;
  const s = suggestToday({ routines: routinesOf(D), history, programme, run, now, tz });
  const main = s.primary && routineById(D, s.primary.routineId);
  const hour = new Date(now).getHours();
  const greet = t(hour < 12 ? 'greet.morning' : hour < 20 ? 'greet.afternoon' : 'greet.evening');
  const streak = dailyStreak(history, now, tz).current;
  let hero = '';
  if (main) {
    const isProgramme = s.primary.kind === 'programme';
    const href = isProgramme ? programmeWorkoutHash(s.primary.programmeId, s.primary.day) : `#/workout/${esc(main.id)}`;
    const label = isProgramme ? t('today.programmeDay', { programme: programme.name, day: s.primary.day }) : t('today.suggestion');
    hero = `<a class="card hero" href="${href}"><span class="pill wrap">${esc(label)}</span><h2>${main.icon} ${esc(main.name)}</h2><p>${esc(main.goal)} · ${t('common.minutes', { count: main.minutes })} · ${levelName(main.level)}</p><span class="btn primary">${t('today.start')}</span></a>`;
  }
  // The suggested quick session leads the list.
  const quick = quickRoutines(routinesOf(D)).filter((r) => r.quick).sort((a, b) => (b.id === s.quick) - (a.id === s.quick));
  const finished = programme && programmeStatus(programme, history, now, tz, run).finished;
  return `<header class="hd"><div><p class="muted">${greet}!</p><h1>${t('today.title')}</h1></div>${streak ? `<span class="pill streak" title="${t('today.streak')}" aria-label="${t('today.streak')}: ${streak}">🔥 ${streak}</span>` : ''}</header>
    ${s.waitingDay ? `<p class="hint">${t('programme.tomorrow', { day: s.waitingDay })}</p>` : ''}${finished ? `<p class="hint">${t('programme.finished')}</p>` : ''}
    ${hero}
    ${weekCard(history, habit.weeklyGoal, now, tz)}
    ${quick.length ? `<h2 class="sec">${t('today.quick')}</h2><div class="hscroll">${quick.map(routineCard).join('')}</div>` : ''}
    ${programme ? `<h2 class="sec">${t('programme.mine')}</h2>${programmeCard(programme, history, now, tz, true, run)}`
    : programmesOf(D).length ? `<h2 class="sec">${t('programme.title')}</h2><a class="card" href="#/library"><h3>${t('programme.browse')}</h3><p class="muted">${t('programme.browseText')}</p></a>` : ''}`;
}

const LABEL_KIND = { hairColor: 'hairColor', outfit: 'outfit', outfitColor: 'outfitColor', head: 'headAccessory', wrists: 'wristAccessory', hairStyle: 'hairStyle' };
/** The name of a catalogue item in the active language. */
export const itemLabel = (it) => t(`creator.${LABEL_KIND[it.slot]}.${it.ref}`);

function swatchOf(it) {
  const col = it.slot === 'hairColor' ? HAIR_COLORS.find((c) => c.id === it.ref)
    : it.slot === 'outfitColor' ? OUTFIT_COLORS.find((c) => c.id === it.ref) : null;
  if (!col) return `<span class="wd-ico" aria-hidden="true">${it.slot === 'wrists' ? '🤲' : it.slot === 'head' ? '🧢' : '👕'}</span>`;
  const bg = col.color ? col.color : `linear-gradient(135deg,${col.top} 50%,${col.bottom} 50%)`;
  return `<span class="wd-sw" style="--sw:${bg}" aria-hidden="true"></span>`;
}

/**
 * The wardrobe screen. `w` = store.getWardrobe(); `confirming` = the item id waiting for its confirm line.
 * Buttons: data-buy (ask), data-confirm / data-cancel (answer), data-equip (put it into the creator draft).
 */
export function wardrobeHtml({ w, confirming = null, custom = false, back = '' }) {
  const state = { earned: w.earned, unlocked: w.unlocked, levels: w.levels };
  const card = (it) => {
    const s = itemStatus(it.id, state);
    const name = esc(itemLabel(it));
    let note = '', action = '';
    if (s.status === 'owned') action = `<span class="pill">${t('wardrobe.owned')}</span><button type="button" class="btn" data-equip="${esc(it.id)}">${t('wardrobe.equip')}</button>`;
    else if (s.status === 'milestone') note = `<p class="muted">${esc(t('wardrobe.milestone', { need: s.need, level: s.level, have: Math.min(s.have, s.need) }))}</p>`;
    else if (s.status === 'gold') { note = `<p class="muted">${esc(t('wardrobe.notEnough', { n: s.missing }))}</p>`; action = `<span class="pill" aria-hidden="true">🪙 ${s.price}</span>`; }
    else if (s.status === 'ready') {
      if (confirming === it.id) {
        const msg = s.price > 0 ? t('wardrobe.confirm', { item: itemLabel(it), n: s.price, left: w.balance - s.price }) : t('wardrobe.confirmFree', { item: itemLabel(it) });
        note = `<p class="wd-confirm" role="alert">${esc(msg)}</p>`;
        action = `<button type="button" class="btn primary" data-confirm="${esc(it.id)}">${t('wardrobe.confirmYes')}</button><button type="button" class="btn" data-cancel-buy>${t('wardrobe.cancel')}</button>`;
      } else action = `<button type="button" class="btn primary" data-buy="${esc(it.id)}">${s.price > 0 ? t('wardrobe.unlock', { n: s.price }) : t('wardrobe.unlockFree')}</button>`;
    }
    const done = s.status === 'ready' && it.minLevel ? `<p class="muted">${t('wardrobe.milestoneDone')}</p>` : '';
    return `<li class="card wd-item ${s.status}">${swatchOf(it)}<div class="wd-body"><h3>${name}</h3>${note}${done}</div><div class="wd-act">${action}</div></li>`;
  };
  const groups = groupByKind().map(([kind, list]) => `<section class="blk"><h2>${t(`wardrobe.kind.${kind}`)}</h2><ul class="wd-list">${list.map(card).join('')}</ul></section>`).join('');
  return `<header class="hd">${back}<h1>${t('wardrobe.title')}</h1></header>
    <div class="card wd-bal"><b>🪙 ${t('wardrobe.balance', { n: w.balance })}</b></div>
    <p class="muted">${t('wardrobe.intro')}</p>${custom ? `<p class="hint">${t('wardrobe.custom')}</p>` : ''}${groups}`;
}

export function progressHtml({ D, history, habit, progress, wardrobe, now, tz }) {
  const goal = normalizeGoal(habit.weeklyGoal);
  const streak = dailyStreak(history, now, tz);
  const xp = Object.entries(progress.xp || {}).sort((a, b) => b[1] - a[1]);
  const totalXp = xp.reduce((n, [, v]) => n + v, 0);
  const stat = (value, key) => `<div><b>${value}</b><span>${t(`progress.${key}`)}</span></div>`;
  const levels = xp.slice(0, 5).map(([id, v]) => (D.byId(id) ? `<a class="card row" href="#/exercise/${esc(id)}"><h3>${esc(D.byId(id).name)}</h3><span class="pill">${t('progress.level', { n: levelOf(v) })}</span></a>` : '')).join('');
  return `<header class="hd"><h1>${t('progress.title')}</h1></header>
    ${weekCard(history, goal, now, tz, false)}
    <div class="card goal"><div><h3>${t('progress.goal')}</h3><p class="muted">${t('progress.goalUnit')}</p></div>
      <div class="stepper"><button type="button" class="icon-btn" data-goal="${goal - 1}" aria-label="${t('progress.less')}" ${goal <= MIN_WEEKLY_GOAL ? 'disabled' : ''}>−</button><b aria-live="polite">${goal}</b><button type="button" class="icon-btn" data-goal="${goal + 1}" aria-label="${t('progress.more')}" ${goal >= MAX_WEEKLY_GOAL ? 'disabled' : ''}>+</button></div></div>
    ${leagueCard(progress, now, tz)}
    <div class="stats">${stat(streak.current, 'streak')}${stat(streak.best, 'best')}${stat(history.length, 'workouts')}${stat(history.reduce((a, x) => a + (x.totalReps || 0), 0), 'reps')}${stat(`🪙 ${progress.gold?.earned || 0}`, 'gold')}${stat(totalXp, 'xp')}</div>
    <a class="card row" href="#/wardrobe"><h3>${t('wardrobe.title')}</h3><span class="pill">🪙 ${t('wardrobe.balance', { n: wardrobe?.balance ?? 0 })}</span></a>
    <h2 class="sec">${t('progress.levels')}</h2>${levels ? `<div class="list">${levels}</div>` : `<p class="muted">${t('progress.noLevels')}</p>`}
    <h2 class="sec">${t('progress.badges')}</h2><ul class="badges">${badges(history, now, tz).map((b) => `<li class="${b.earned ? 'on' : ''}"><span aria-hidden="true">${BADGE_ICONS[b.group]}</span><b>${t(`badge.${b.id}`)}</b><small>${b.earned ? t('progress.earned') : `${Math.min(b.value, b.target)}/${b.target}`}</small></li>`).join('')}</ul>
    <h2 class="sec">${t('progress.history')}</h2>
    <div class="list">${history.length ? history.map((x) => `<div class="card"><div class="row"><h3>${esc(historyName(D, x))}</h3><span class="muted">${fmtTime(x.durationSec)}</span></div><p class="muted">${esc(t('history.entry', { date: fmtDate(new Date(x.date), DATE_OPTS), exercises: workedCount(x), reps: x.totalReps || 0 }))}</p></div>`).join('') : `<p class="empty">${t('history.empty')}</p>`}</div>`;
}

/** Body of the programme screen (without the header). Returns null for an unknown id. */
export function programmeHtml({ D, id, history, programmeState, now, tz }) {
  const p = programmeById(D, id);
  if (!p) return null;
  const st = programmeStatus(p, history, now, tz, programmeState?.id === p.id ? programmeState.run : 1);
  const active = programmeState?.id === p.id;
  const total = p.days.length;
  let action;
  if (st.finished) action = `<p class="hint">${t('programme.finished')}</p><button type="button" class="btn primary big" data-restart="${st.run + 1}">${t('programme.restart')}</button><p class="muted">${t('programme.repeatHint')}</p>`;
  else if (!active) action = `<button type="button" class="btn primary big" data-enrol="${esc(p.id)}">${t('programme.start')}</button>`;
  else if (st.unlocked) action = `<a class="btn primary big" href="${programmeWorkoutHash(p.id, st.nextDay)}">${t('programme.startDay', { day: st.nextDay })}</a>`;
  else action = `<p class="hint">${t('programme.tomorrow', { day: st.nextDay })}</p>`;
  if (!st.finished && st.run > 1) action += `<p class="muted">${t('programme.repeatHint')}</p>`;
  const perWeek = p.daysPerWeek || 3;
  const weeks = [];
  for (let w = 0; w * perWeek < total; w++) {
    const rows = p.days.slice(w * perWeek, (w + 1) * perWeek).map((d, i) => {
      const day = w * perWeek + i + 1;
      const r = routineById(D, d.routineId);
      const done = st.doneDays.includes(day);
      const state = done ? t('programme.done') : day === st.nextDay ? t('programme.next') : '';
      // The next unlocked day must run as a programme workout, or finishing it would not count.
      const href = active && st.unlocked && day === st.nextDay ? programmeWorkoutHash(p.id, day) : `#/routine/${esc(d.routineId)}`;
      return `<li><a class="card row day ${done ? 'done' : ''}" href="${href}"><div><p class="muted">${t('programme.day', { day })}</p><h3>${esc(r?.name || d.routineId)}</h3></div>${state ? `<span class="pill">${done ? '✓ ' : ''}${state}</span>` : ''}</a></li>`;
    }).join('');
    weeks.push(`<h2 class="sec">${t('programme.week', { n: w + 1 })}</h2><ol class="list steps-list">${rows}</ol>`);
  }
  return {
    title: `${p.icon} ${p.name}`,
    body: `<p class="muted">${esc(p.goal)} · ${esc(t('programme.meta', { weeks: p.weeks, days: p.daysPerWeek }))}</p>
      <p>${t('programme.progress', { done: st.doneDays.length, total })}</p>${action}${weeks.join('')}
      ${active ? `<button type="button" class="btn danger big" data-leave>${t('programme.leave')}</button>` : ''}`,
  };
}
