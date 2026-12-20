// Lazy access to the parametric body engine in src/body/*.
// import.meta.glob (resolved by Vite at build time) keeps the modules out of the main bundle, and the app still
// builds and runs when they are absent: loadBodyModule() then rejects and the callers fall back / show an error.
// Never call this from Node (tests): import.meta.glob only exists under Vite.
// preset-catalog.js is excluded: it is small and imported statically by build/store/viewer3d/avatar-creator, so a lazy entry would not split it.
const modules = () => import.meta.glob(['./body/*.js', '!./body/preset-catalog.js']);

/** @param {'params'|'assets'|'build'|string} name file name without extension */
export async function loadBodyModule(name) {
  const load = modules()[`./body/${name}.js`];
  if (!load) throw new Error(`body module not available: ${name}`);
  return load();
}
