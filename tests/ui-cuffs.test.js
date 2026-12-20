import './support/el.js';
/**
 * Pins the pure cuff-UI helpers in src/ui/cuffs-ui.js: off by default, per-exercise memory, hidden/ignored for exercises
 * without cuffs, viewer options, Greek section content, and the equipment chip short label.
 * Needs nothing (pure, fake exercises, in-memory prefs). Run: npm test  (or node --test tests/ui-cuffs.test.js)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CU from '../src/ui/cuffs-ui.js';
import { CUFF, CUFF_SAFETY, CUFF_ACL, CUFF_HEAVY, CUFF_PROGRESS, CUFF_DISCLAIMER } from '../src/data/cuffs.js';
import { EQUIPMENT } from '../src/data/areas.js';
import { EXERCISES, ROUTINES, byId } from '../src/ui/_fixtures.js';

const base = byId('glute-bridge');
const ankle = { ...base, id: 'fake-ankle', cuffsOn: 'ankles', cuffStarter: true, cuffFlag: null, cuffCaution: 'Μέση κάτω.', safety: `Ξεκίνα αργά. ${CUFF_SAFETY} ${CUFF_ACL} Μέση κάτω.` };
const wrist = { ...base, id: 'fake-wrist', cuffsOn: 'wrists', cuffStarter: false, cuffFlag: 'caution', cuffCaution: 'Μικρή γωνία.', safety: `${CUFF_SAFETY} ${CUFF_HEAVY}` };
const plain = { ...base, id: 'fake-plain', cuffsOn: null };
const mem = () => { const m = {}; return { getPref: (k, d = null) => m[k] ?? d, setPref: (k, v) => { m[k] = v; }, m }; };

test('hasCuffs: only ankles/wrists; fixtures and missing field are not cuff exercises', () => {
  assert.ok(CU.hasCuffs(ankle) && CU.hasCuffs(wrist));
  for (const e of [plain, base, null, undefined, { cuffsOn: 'knees' }]) assert.equal(CU.hasCuffs(e), false);
  assert.ok(EXERCISES.every((e) => !CU.hasCuffs(e)));
});

test('toggle is off by default for every exercise and every routine item', () => {
  const { getPref } = mem();
  for (const e of [ankle, wrist, plain, ...EXERCISES]) assert.equal(CU.getCuffsEnabled(e, getPref), false, e.id);
  const plan = ROUTINES[0].items.map((i) => ({ exercise: byId(i.exerciseId) }));
  assert.ok([...CU.initialCuffState(plan).values()].every((v) => v === false));
});

test('per-exercise memory: each exercise remembers its own switch, prefs key does not clash with the demo-source pref', () => {
  const { getPref, setPref, m } = mem();
  m['fake-ankle'] = 'clip'; // demo source pref of the same exercise
  assert.equal(CU.setCuffsEnabled(ankle, true, setPref), true);
  assert.equal(CU.getCuffsEnabled(ankle, getPref), true);
  assert.equal(CU.getCuffsEnabled(wrist, getPref), false);
  assert.equal(m['fake-ankle'], 'clip');
  assert.equal(CU.cuffPrefKey('fake-ankle'), 'fake-ankle:cuffs');
  CU.setCuffsEnabled(ankle, false, setPref);
  assert.equal(CU.getCuffsEnabled(ankle, getPref), false);
  // garbage values never count as on
  m['fake-wrist:cuffs'] = 'yes';
  assert.equal(CU.getCuffsEnabled(wrist, getPref), false);
});

test('exercises without cuffs: nothing is stored and the saved state is ignored', () => {
  const { getPref, setPref, m } = mem();
  assert.equal(CU.setCuffsEnabled(plain, true, setPref), false);
  assert.deepEqual(m, {});
  m['fake-plain:cuffs'] = true;
  assert.equal(CU.getCuffsEnabled(plain, getPref), false);
  assert.equal(CU.cuffSection(plain), null);
  assert.equal(CU.cuffTag(plain), null);
  assert.deepEqual(CU.cuffSafetyLines(plain), []);
  assert.equal(CU.plainSafety(plain), plain.safety);
});

test('viewer options: off => cuffs:false, on => { cuffs: { on: cuffsOn } }, never for non-cuff exercises', () => {
  assert.deepEqual(CU.cuffsViewerOpts(ankle, false), { cuffs: false });
  assert.deepEqual(CU.cuffsViewerOpts(ankle, true), { cuffs: { on: 'ankles' } });
  assert.deepEqual(CU.cuffsViewerOpts(wrist, true), { cuffs: { on: 'wrists' } });
  assert.deepEqual(CU.cuffsViewerOpts(plain, true), { cuffs: false });
});

test('single-exercise workout inherits the saved toggle, routines do not', () => {
  const { getPref, setPref } = mem();
  CU.setCuffsEnabled(ankle, true, setPref);
  const plan = [{ exercise: ankle }, { exercise: plain }];
  assert.deepEqual([...CU.initialCuffState(plan, { inherit: true, getPref }).values()], [true, false]);
  assert.deepEqual([...CU.initialCuffState(plan, { getPref }).values()], [false, false]);
});

test('detail section content: limbs, fixed 2 kg, tag, safety lines in order, progress and disclaimer', () => {
  const a = CU.cuffSection(ankle);
  assert.equal(CUFF.kg, 2);
  assert.equal(a.load, 'Στους αστραγάλους, 2 κιλά το καθένα');
  assert.deepEqual(a.safety, [CUFF_SAFETY, CUFF_ACL, 'Μέση κάτω.']);
  assert.equal(a.tag.text, 'Ξεκίνα');
  assert.equal(a.progress, CUFF_PROGRESS);
  assert.equal(a.disclaimer, CUFF_DISCLAIMER);
  const w = CU.cuffSection(wrist);
  assert.equal(w.load, 'Στους καρπούς, 2 κιλά το καθένα');
  assert.ok(!w.safety.includes(CUFF_ACL), 'no ACL line for wrist cuffs');
  assert.deepEqual(w.safety, [CUFF_SAFETY, 'Μικρή γωνία.', CUFF_HEAVY]);
  assert.deepEqual([w.tag.text, w.tag.kind], ['Προσοχή', 'caution']);
  assert.equal(CU.cuffTag({ ...wrist, cuffFlag: null }), null);
});

test('plainSafety strips the cuff lines already shown in the cuffs section', () => {
  assert.equal(CU.plainSafety(ankle), 'Ξεκίνα αργά.');
  assert.equal(CU.plainSafety(wrist), '');
});

test('equipment chip: cuffs use the short label, others fall back to the label; the full label stays available', () => {
  const cuffs = EQUIPMENT.find((e) => e.id === 'cuffs');
  assert.equal(CU.eqChipText(cuffs), 'Βαράκια');
  assert.ok(cuffs.label.length > cuffs.short.length);
  for (const e of EQUIPMENT.filter((x) => !x.short)) assert.equal(CU.eqChipText(e), e.label);
});
