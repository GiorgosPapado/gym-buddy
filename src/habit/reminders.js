// The optional daily reminder. Android app: one local notification a day through the Capacitor plugin. Web: a calendar
// file (.ics), because a website cannot notify at a set time without a push server. Off by default; nothing leaves the device.
export const DEFAULT_TIME = '18:00';
export const NOTIFICATION_ID = 1;
const CHANNEL = 'reminder';

/** The saved reminder ({ on, time: 'HH:MM' }) with unusable values replaced. */
export const normalizeReminder = (r) => ({
  on: r?.on === true,
  time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r?.time) ? r.time : DEFAULT_TIME,
});

export const canNotify = () => { try { return !!globalThis.Capacitor?.isNativePlatform?.(); } catch { return false; } };

async function apply(reminder, text, { ask = false, plugin } = {}) {
  try {
    // The plugin is only used inside this function: a Capacitor proxy must never be the result of a promise.
    const P = plugin || (await import('@capacitor/local-notifications')).LocalNotifications;
    const { on, time } = normalizeReminder(reminder);
    if (!on) { await P.cancel({ notifications: [{ id: NOTIFICATION_ID }] }); return 'off'; }
    let { display } = await P.checkPermissions();
    if (display !== 'granted' && ask) ({ display } = await P.requestPermissions());
    if (display !== 'granted') return 'denied';
    await P.createChannel({ id: CHANNEL, name: text.channel, importance: 3 });
    const [hour, minute] = time.split(':').map(Number);
    // The same id replaces the earlier reminder. Inexact on purpose: no exact-alarm permission for a workout reminder, so
    // Android may deliver it up to an hour late (seen on Android 15; the texts say so).
    await P.schedule({ notifications: [{
      id: NOTIFICATION_ID, title: text.title, body: text.body, channelId: CHANNEL, smallIcon: 'ic_stat_reminder',
      isExactNotification: false, schedule: { on: { hour, minute, second: 0 }, allowWhileIdle: true },
    }] });
    return 'on';
  } catch (err) {
    console.error('reminder failed', err);
    return 'error';
  }
}

let queue = Promise.resolve();
/**
 * Makes the phone match the saved reminder; calls run one after another, so the last one wins. The system permission
 * dialog opens only with `ask` (the user has just turned the reminder on).
 * @param {{channel:string, title:string, body:string}} text in the active language
 * @returns {Promise<'on'|'off'|'denied'|'error'>}
 */
export function applyReminder(reminder, text, opts) {
  queue = queue.then(() => apply(reminder, text, opts));
  return queue;
}

const two = (n) => String(n).padStart(2, '0');
const icsText = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** A calendar file with one event a day at `time`, from the next occurrence on. Local ("floating") time: it follows the phone. */
export function reminderIcs({ time, title, now = new Date() }) {
  const [h, m] = normalizeReminder({ time }).time.split(':').map(Number);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (start <= now) start.setDate(start.getDate() + 1);
  const day = `${start.getFullYear()}${two(start.getMonth() + 1)}${two(start.getDate())}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Workout reminder//EN', 'BEGIN:VEVENT', 'UID:daily-workout-reminder',
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${day}T${two(h)}${two(m)}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
    `SUMMARY:${icsText(title)}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
