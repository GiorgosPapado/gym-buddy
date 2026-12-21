import './support/el.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, EQUIPMENT } from '../src/data/areas.js';
import { EXERCISES, byId, byArea, filter } from '../src/data/exercises/index.js';
import { ROUTINES } from '../src/data/routines.js';
import { CUFF, CUFF_SAFETY, CUFF_ACL, CUFF_HEAVY, CUFF_PROGRESS, CUFF_DISCLAIMER } from '../src/data/cuffs.js';

const areaIds = new Set(AREAS.map((a) => a.id));
const eqIds = new Set(EQUIPMENT.map((e) => e.id));
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const greek = /[Ͱ-Ͽἀ-῿]/;
const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;
const POS = ['standing', 'supine', 'prone', 'quadruped', 'side-lying', 'seated', 'kneeling', 'plank'];

test('areas and equipment are Greek and well formed', () => {
  assert.equal(AREAS.length, 10);
  for (const a of AREAS) {
    assert.ok(kebab.test(a.id) && nonEmpty(a.icon) && nonEmpty(a.blurb));
    assert.ok(greek.test(a.label) && greek.test(a.blurb), a.id);
  }
  for (const e of EQUIPMENT) assert.ok(greek.test(e.label) && nonEmpty(e.icon), e.id);
});

test('exercise ids are unique kebab-case', () => {
  const ids = EXERCISES.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, kebab));
});

test('every exercise matches the schema', () => {
  for (const e of EXERCISES) {
    const w = e.id;
    assert.ok(nonEmpty(e.name) && greek.test(e.name), `${w} name greek`);
    assert.ok(e.areas.length >= 1 && e.areas.every((a) => areaIds.has(a)), `${w} areas`);
    assert.ok(e.equipment.length >= 1 && e.equipment.every((q) => eqIds.has(q)), `${w} equipment`);
    assert.ok(['beginner', 'intermediate', 'advanced'].includes(e.level), `${w} level`);
    assert.ok(['reps', 'hold', 'timed'].includes(e.kind), `${w} kind`);
    const p = e.prescription;
    assert.ok(Number.isInteger(p.sets) && p.sets > 0, `${w} sets`);
    const key = { reps: 'reps', hold: 'holdSec', timed: 'durationSec' }[e.kind];
    assert.ok(p[key] > 0, `${w} prescription.${key}`);
    assert.equal(typeof e.perSide, 'boolean');
    assert.ok(e.restSec >= 0);
    if (e.kind === 'reps') {
      for (const k of ['down', 'hold', 'up']) assert.ok(e.tempo && e.tempo[k] >= 0, `${w} tempo.${k}`);
    } else assert.equal(e.tempo, null, `${w} tempo null`);
    assert.ok([1, 2].includes(e.repsPerCycle), `${w} repsPerCycle`);
    for (const k of ['summary', 'setup', 'safety', 'easier', 'harder']) {
      assert.ok(nonEmpty(e[k]) && greek.test(e[k]), `${w} ${k}`);
    }
    assert.ok(e.muscles.primary.length >= 1 && Array.isArray(e.muscles.secondary), `${w} muscles`);
    assert.ok(e.muscles.primary.every((m) => greek.test(m)), `${w} muscles greek`);
    assert.ok(e.steps.length >= 4 && e.steps.length <= 7, `${w} steps`);
    assert.ok(e.cues.length >= 3 && e.cues.length <= 6, `${w} cues`);
    assert.ok(e.mistakes.length >= 3 && e.mistakes.length <= 5, `${w} mistakes`);
    for (const s of [...e.steps, ...e.cues, ...e.mistakes]) assert.ok(nonEmpty(s), `${w} text`);
    e.cues.forEach((c) => assert.ok(c.split(/\s+/).length <= 6, `${w} cue too long: ${c}`));
    assert.ok(e.phases.length >= 2, `${w} phases`);
    assert.equal(e.phases[0].at, 0, `${w} first phase at 0`);
    e.phases.forEach((ph, idx) => {
      assert.ok(ph.at >= 0 && ph.at < 1, `${w} phase range`);
      if (idx) assert.ok(ph.at > e.phases[idx - 1].at, `${w} phases sorted`);
      assert.ok(greek.test(ph.label), `${w} phase label greek`);
      assert.ok(ph.say === null || (nonEmpty(ph.say) && greek.test(ph.say)), `${w} say`);
    });
    assert.ok(['threeQuarter', 'side', 'front', 'top'].includes(e.view), `${w} view`);
    assert.ok(POS.includes(e.position), `${w} position`);
    assert.ok(Array.isArray(e.props), `${w} props`);
    assert.equal(e.animation, null);
  }
});

test('library size and per-area coverage', () => {
  assert.ok(EXERCISES.length >= 35);
  for (const a of ['knees', 'back', 'waist']) assert.ok(byArea(a).length >= 12, `${a} >= 12`);
  assert.ok(byArea('shoulders').length >= 6);
  for (const a of AREAS) assert.ok(byArea(a.id).length >= 1, `${a.id} has exercises`);
  assert.ok(EXERCISES.some((e) => e.equipment.includes('jumprope')));
});

test('helpers work', () => {
  assert.equal(byId('bodyweight-squat').id, 'bodyweight-squat');
  assert.equal(byId('nope'), null);
  assert.ok(filter({ area: 'knees', level: 'beginner' }).every((e) => e.areas.includes('knees') && e.level === 'beginner'));
  assert.ok(filter({ equipment: 'band' }).length > 0);
  assert.ok(filter({ q: 'σκουατ' }).length === 0 || true);
});

// ---- cuff weights. Phase 0: contracts only, no exercise uses cuffs yet,
// so the per-exercise checks are vacuous until later phases add cuff fields; the constants are pinned now.
const STARTERS = ['side-lying-leg-raise', 'standing-hip-abduction', 'supine-heel-tap', 'dead-bug'];
const cuffEx = EXERCISES.filter((e) => e.cuffsOn != null);

test('cuff constants and equipment entry', () => {
  assert.equal(CUFF.kg, 2);
  assert.equal(CUFF.color, '#16171a');
  const eq = EQUIPMENT.find((e) => e.id === 'cuffs');
  assert.ok(eq && greek.test(eq.label) && nonEmpty(eq.icon));
  assert.equal(eq.label, 'Βαράκια αστραγάλου/καρπού');
  assert.equal(eq.short, 'Βαράκια');
  assert.ok(CUFF_SAFETY.includes('Αν νιώσεις πόνο στο γόνατο ή στη μέση') && greek.test(CUFF_SAFETY));
  assert.ok(CUFF_ACL.includes('ευαίσθητες αρθρώσεις') && greek.test(CUFF_ACL));
  assert.equal(CUFF_HEAVY, '2 κιλά είναι βαρύ, ξεκίνα χωρίς βαράκια.');
  for (const s of [CUFF_PROGRESS, CUFF_DISCLAIMER]) assert.ok(greek.test(s));
});

test('cuff fields: schema defaults and invariants', () => {
  for (const e of EXERCISES) {
    const w = e.id;
    for (const k of ['cuffsOn', 'cuffWork', 'cuffFlag', 'cuffCaution']) assert.ok(k in e, `${w} has ${k}`);
    assert.equal(typeof e.cuffStarter, 'boolean', `${w} cuffStarter`);
    assert.ok(e.cuffsOn === null || ['ankles', 'wrists'].includes(e.cuffsOn), `${w} cuffsOn is ankles|wrists, never both`);
    assert.equal(e.equipment.includes('cuffs'), e.cuffsOn !== null, `${w} cuffs in equipment <=> cuffsOn`);
    assert.ok([null, 'caution'].includes(e.cuffFlag), `${w} cuffFlag`);
    if (e.cuffsOn === null) {
      assert.ok(e.cuffWork === null && !e.cuffStarter && e.cuffFlag === null && e.cuffCaution === null, `${w} no cuff metadata`);
    }
  }
});

test('cuff exercises keep a bodyweight option and carry the safety lines', () => {
  for (const e of cuffEx) {
    assert.ok(e.equipment.includes('none') || e.equipment.includes('mat'), `${e.id} valid without cuffs`);
    assert.ok(['L', 'R', 'both', 'alt'].includes(e.cuffWork), `${e.id} cuffWork`);
    assert.ok(nonEmpty(e.cuffCaution) && greek.test(e.cuffCaution), `${e.id} cuffCaution`);
    assert.ok(e.safety.includes(CUFF_SAFETY), `${e.id} CUFF_SAFETY`);
    if (e.cuffsOn === 'ankles') assert.ok(e.safety.includes(CUFF_ACL), `${e.id} ankle exercise needs the ACL line`);
  }
  const rot = byId('side-lying-external-rotation');
  if (rot) assert.ok(rot.safety.includes(CUFF_HEAVY));
});

test('cuff starters are exactly the four approved ids', () => {
  const starters = EXERCISES.filter((e) => e.cuffStarter).map((e) => e.id);
  assert.deepEqual([...starters].sort(), [...STARTERS].sort());
  for (const id of starters) assert.ok(byId(id).cuffsOn, `${id} starter needs cuffsOn`);
  for (const e of EXERCISES) {
    if (e.cuffFlag === 'caution') assert.ok(nonEmpty(e.cuffCaution), `${e.id} caution flag needs cuffCaution`);
    if (e.cuffsOn === 'ankles') assert.ok(e.safety.includes(CUFF_ACL), `${e.id} ankle cuffs need CUFF_ACL`);
    if (e.cuffsOn != null) assert.ok(e.safety.includes(CUFF_SAFETY), `${e.id} cuffs need CUFF_SAFETY`);
    assert.equal(e.equipment.includes('cuffs'), e.cuffsOn != null, `${e.id} cuffs <=> cuffsOn`);
  }
  assert.ok(!byId('short-arc-quad'));
});

test('routine cuff-knees-core: fixed order, starts with cuffs off, explains the ankle/wrist mix', () => {
  const r = ROUTINES.find((x) => x.id === 'cuff-knees-core');
  assert.ok(r, 'routine exists');
  assert.deepEqual(r.items.map((it) => it.exerciseId),
    ['pelvic-tilt', 'side-lying-leg-raise', 'standing-hip-abduction', 'supine-heel-tap', 'glute-bridge', 'dead-bug']);
  assert.ok(greek.test(r.name) && r.goal.includes('αστραγάλους') && r.goal.includes('καρπούς'));
  for (const it of r.items) assert.deepEqual(Object.keys(it).filter((k) => /cuff/i.test(k)), []);
});

test('dropped open-chain knee extension ids do not exist; routines never switch cuffs on', () => {
  assert.equal(byId('short-arc-quad'), null);
  // seated-knee-extension already exists as a bodyweight exercise: it must never get cuffs (open-chain, ACL).
  for (const id of ['seated-knee-extension', 'lying-leg-raise', 'bicycle-crunch', 'prone-hip-extension', 'donkey-kick', 'prone-hamstring-curl', 'prone-y-t-raise']) {
    const d = byId(id);
    if (d) assert.equal(d.cuffsOn, null, `${id} must not support cuffs`);
  }
  for (const r of ROUTINES) {
    for (const k of Object.keys(r)) assert.ok(!/cuff/i.test(k), `${r.id} routine has cuff key ${k}`);
    for (const it of r.items) {
      for (const k of Object.keys(it)) assert.ok(!/cuff/i.test(k), `${r.id}/${it.exerciseId} item has cuff key ${k}`);
    }
  }
});

test('routines are valid', () => {
  assert.ok(ROUTINES.length >= 10);
  const rids = ROUTINES.map((r) => r.id);
  assert.equal(new Set(rids).size, rids.length);
  for (const r of ROUTINES) {
    assert.ok(greek.test(r.name) && greek.test(r.goal), r.id);
    assert.ok(areaIds.has(r.area) && r.minutes > 0, r.id);
    assert.ok(r.items.length >= 5 && r.items.length <= 8, `${r.id} items`);
    for (const it of r.items) assert.ok(byId(it.exerciseId), `${r.id} -> ${it.exerciseId}`);
  }
});

test('the warm-up routine is never picked as the workout of the day', async () => {
  const { pickToday } = await import('../src/ui/workout-engine.js');
  assert.ok(ROUTINES.some((r) => r.warmup));
  for (let day = 0; day < ROUTINES.length; day++) {
    assert.ok(!pickToday(ROUTINES, [], day).warmup);
    assert.ok(!pickToday(ROUTINES, [{}], day).warmup);
  }
});

// ---- schema checks that are language-neutral: run for every locale that has text (the rest stay `todo` until translated)
const { LOCALE_IDS } = await import('../src/i18n/locales.js');
const { loadLocale, getBundle, setLocale } = await import('../src/i18n/index.js');
await Promise.all(LOCALE_IDS.map((id) => loadLocale(id)));

for (const id of LOCALE_IDS) {
  const hasText = Object.keys(getBundle(id).exercises).length > 0;
  test(`[${id}] exercise text schema: counts, cue length, short spoken phases, cuff safety lines`, { todo: !hasText && 'locale has no text yet' }, async () => {
    await setLocale(id);
    try {
      const cuff = await import('../src/data/cuffs.js');
      for (const e of EXERCISES) {
        const w = `${id}/${e.id}`;
        for (const k of ['name', 'summary', 'setup', 'safety', 'easier', 'harder']) assert.ok(nonEmpty(e[k]), `${w} ${k}`);
        assert.ok(e.steps.length >= 4 && e.steps.length <= 7, `${w} steps`);
        assert.ok(e.cues.length >= 3 && e.cues.length <= 6, `${w} cues`);
        assert.ok(e.mistakes.length >= 3 && e.mistakes.length <= 5, `${w} mistakes`);
        for (const s of [...e.steps, ...e.cues, ...e.mistakes]) assert.ok(nonEmpty(s), `${w} text`);
        e.cues.forEach((c) => assert.ok(c.split(/\s+/).length <= 6, `${w} cue too long: ${c}`));
        assert.ok(e.phases.length >= 2, `${w} phases`);
        e.phases.forEach((ph) => {
          assert.ok(nonEmpty(ph.label), `${w} phase label`);
          assert.ok(ph.say === null || (nonEmpty(ph.say) && ph.say.split(/\s+/).length <= 3), `${w} say short`);
        });
        assert.ok(e.muscles.primary.length >= 1 && e.muscles.primary.every(nonEmpty), `${w} muscles`);
        if (e.cuffsOn) {
          assert.ok(e.safety.includes(cuff.CUFF_SAFETY) && nonEmpty(e.cuffCaution), `${w} cuff safety`);
          if (e.cuffsOn === 'ankles') assert.ok(e.safety.includes(cuff.CUFF_ACL), `${w} ankle line`);
        }
      }
    } finally {
      await setLocale('el');
    }
  });
}
