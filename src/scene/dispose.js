// Frees the GPU resources of an Object3D tree (geometry, materials, their textures, skeleton bone textures).
// Pure duck-typing (no three import) so it can be unit-tested in node. Shared resources are disposed once.
export function disposeObject(root) {
  const done = new Set();
  const once = (r) => { if (!r || done.has(r)) return false; done.add(r); return true; };
  root.traverse((o) => {
    if (o.skeleton && once(o.skeleton) && o.skeleton.dispose) o.skeleton.dispose();
    if (o.geometry && once(o.geometry)) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) {
      if (!m || !once(m)) continue;
      for (const v of Object.values(m)) if (v && v.isTexture && once(v)) v.dispose();
      m.dispose();
    }
  });
}
