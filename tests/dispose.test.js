import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disposeObject } from '../src/scene/dispose.js';
import { makeDraft } from '../src/ui/avatar-creator.js';

const spy = () => { const f = () => { f.n++; }; f.n = 0; return f; };

test('disposeObject frees geometry, material, textures and the shared skeleton once', () => {
  const skel = { dispose: spy() }, tex = { isTexture: true, dispose: spy() };
  const mat = { map: tex, dispose: spy() }, geo = { dispose: spy() };
  const mesh = () => ({ skeleton: skel, geometry: geo, material: mat });
  const root = { traverse(fn) { fn({}); fn(mesh()); fn(mesh()); } };
  disposeObject(root);
  assert.equal(skel.dispose.n, 1);
  assert.equal(tex.dispose.n, 1);
  assert.equal(mat.dispose.n, 1);
  assert.equal(geo.dispose.n, 1);
});

test('makeDraft validates the stored skin colour', () => {
  const mod = { defaultParams: () => ({}), clampParams: (p) => p };
  assert.equal(makeDraft({ skin: '#AABBCC' }, mod).skin, '#AABBCC');
  const d = makeDraft(null, mod).skin;
  assert.equal(makeDraft({ skin: 'red' }, mod).skin, d);
  assert.equal(makeDraft({ skin: 42 }, mod).skin, d);
});
