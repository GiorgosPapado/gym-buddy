// The daily reminder: scheduling through a fake Capacitor plugin, and the calendar file of the web version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyReminder, canNotify, normalizeReminder, reminderIcs, DEFAULT_TIME, NOTIFICATION_ID } from '../src/habit/reminders.js';
import { setLocale, t } from '../src/i18n/index.js';
import { LOCALE_IDS } from '../src/i18n/locales.js';

const text = { channel: 'c', title: 'T', body: 'B' };
function fake({ display = 'granted', afterAsk = display, fail = false } = {}) {
  const calls = [];
  const log = (name, r) => async (o) => { calls.push([name, o]); if (fail && name === 'schedule') throw new Error('x'); return r; };
  return { calls, names: () => calls.map((c) => c[0]), checkPermissions: log('check', { display }), requestPermissions: log('ask', { display: afterAsk }),
    createChannel: log('channel'), schedule: log('schedule'), cancel: log('cancel') };
}

test('off by default, and a broken saved value falls back', () => {
  assert.deepEqual(normalizeReminder(undefined), { on: false, time: DEFAULT_TIME });
  assert.deepEqual(normalizeReminder({ on: 'yes', time: '24:00' }), { on: false, time: DEFAULT_TIME });
  assert.deepEqual(normalizeReminder({ on: true, time: '07:05' }), { on: true, time: '07:05' });
  assert.equal(canNotify(), false);
});

test('schedules one inexact daily notification under a fixed id', async () => {
  const p = fake();
  assert.equal(await applyReminder({ on: true, time: '07:05' }, text, { plugin: p }), 'on');
  assert.deepEqual(p.names(), ['check', 'channel', 'schedule']);
  const [n, ...more] = p.calls.at(-1)[1].notifications;
  assert.equal(more.length, 0);
  assert.equal(n.id, NOTIFICATION_ID);
  assert.deepEqual(n.schedule.on, { hour: 7, minute: 5, second: 0 });
  assert.equal(n.isExactNotification, false); // `true` would open the "Alarms & reminders" system screen
});

test('the permission dialog opens only when the user turns the reminder on', async () => {
  const silent = fake({ display: 'prompt', afterAsk: 'granted' });
  assert.equal(await applyReminder({ on: true }, text, { plugin: silent }), 'denied');
  assert.deepEqual(silent.names(), ['check']);
  const asked = fake({ display: 'prompt', afterAsk: 'granted' });
  assert.equal(await applyReminder({ on: true }, text, { plugin: asked, ask: true }), 'on');
  const refused = fake({ display: 'denied' });
  assert.equal(await applyReminder({ on: true }, text, { plugin: refused, ask: true }), 'denied');
  assert.ok(!refused.names().includes('schedule'));
});

test('off cancels without asking for anything; a plugin error is reported and does not block the next call', async () => {
  const p = fake({ display: 'prompt' });
  assert.equal(await applyReminder({ on: false }, text, { plugin: p, ask: true }), 'off');
  assert.deepEqual(p.calls, [['cancel', { notifications: [{ id: NOTIFICATION_ID }] }]]);
  const { error } = console; console.error = () => {};
  try { assert.equal(await applyReminder({ on: true }, text, { plugin: fake({ fail: true }) }), 'error'); } finally { console.error = error; }
  assert.equal(await applyReminder({ on: true }, text, { plugin: fake() }), 'on');
});

test('calendar file: daily from the next occurrence, valid lines in every language', async () => {
  const at = (h, m) => new Date(2026, 11, 31, h, m);
  assert.match(reminderIcs({ time: '18:00', title: 'x', now: at(17, 59) }), /\r\nDTSTART:20261231T180000\r\n/);
  assert.match(reminderIcs({ time: '18:00', title: 'x', now: at(18, 0) }), /\r\nDTSTART:20270101T180000\r\n/);
  assert.match(reminderIcs({ time: '18:00', title: 'a, b; c' }), /SUMMARY:a\\, b\\; c\r\n/);
  for (const id of LOCALE_IDS) {
    await setLocale(id);
    const ics = reminderIcs({ time: '18:00', title: t('reminder.push'), now: at(9, 0) });
    assert.match(ics, /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n[^]*\r\nRRULE:FREQ=DAILY\r\n[^]*BEGIN:VALARM/);
    for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75 && !line.includes('\n'), `${id}: ${line}`);
  }
});

test('Android: the exact-alarm permission is removed and the status icon exists', () => {
  const read = (p) => readFileSync(new URL(`../android/app/src/main/${p}`, import.meta.url), 'utf8');
  assert.match(read('AndroidManifest.xml'), /SCHEDULE_EXACT_ALARM" tools:node="remove"/);
  assert.match(read('res/drawable/ic_stat_reminder.xml'), /<vector/);
});
