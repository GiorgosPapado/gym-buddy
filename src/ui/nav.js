// Navigation helpers: the Android hardware Back button (Capacitor) and the history bookkeeping of a declined Back.

/** What the hardware Back button does: 'exit' the app, leave the 'workout' (with confirmation), go 'back' or 'home'. */
export function nativeBackAction({ noticeOpen, inWorkout, hash, canGoBack }) {
  if (noticeOpen) return 'exit';
  if (inWorkout) return 'workout';
  if (hash === '' || hash === '#' || hash === '#/') return 'exit';
  return canGoBack ? 'back' : 'home';
}

/**
 * history.go() offset that returns to the guarded entry after the user declined to leave it. `arrived` is the index
 * stored on the entry we landed on, or null for a brand new entry (which sits right above the guarded one).
 */
export const returnDelta = (guarded, arrived) => (arrived == null ? -1 : guarded - arrived);

/** Route the hardware Back button to `onBack({ canGoBack })`. Does nothing outside the native app. */
export function initNativeBack(onBack, exitRef) {
  if (!globalThis.Capacitor?.isNativePlatform?.()) return;
  // The plugin object is used inside the callback only: a Capacitor proxy must never be returned from `then`.
  import('@capacitor/app').then(({ App }) => {
    exitRef(() => App.exitApp());
    App.addListener('backButton', onBack);
  }).catch((e) => console.error('back button unavailable', e));
}
