export function registerSW(url = './sw.js') {
  // The native app ships its files in the APK: a service worker would only serve stale copies.
  if (globalThis.Capacitor?.isNativePlatform?.()) return Promise.resolve(null);
  if (!('serviceWorker' in navigator) || !import.meta.env || !import.meta.env.PROD) return Promise.resolve(null);
  return new Promise((res) => {
    const go = () => navigator.serviceWorker.register(url).then(res, () => res(null));
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  });
}
