# Body model data (CC0 1.0)

`body.json` and `body.bin` are derived from the MakeHuman community assets, which their authors released
under the **Creative Commons CC0 1.0 Universal** public domain dedication
(https://creativecommons.org/publicdomain/zero/1.0/). No attribution is required; it is given here for provenance.

- Source repository: https://github.com/makehumancommunity/makehuman
- Pinned commit: `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`
- License text: `LICENSE.ASSETS.md` at the root of that commit (CC0 1.0)
- Files used, all under `makehuman/data/`:
  - `3dobjs/base.obj` (only the `body` group: topology, UV coordinates, rest positions)
  - `rigs/default.mhskel` and `rigs/default_weights.mhw` (joint vertex lists and skin weights)
  - `targets/macrodetails/**` (adult subset: young/old, male/female, universal, height, proportions)
  - `targets/measure/**`
- Copyright holders named in those files at the time of the CC0 release (September 2020): Data Collection AB,
  Joel Palmius, Jonas Hauquier.

## What the build changed

`scripts/build-body.mjs` converts the files above into a compact binary (decimetres to metres, helper geometry dropped,
the three ethnicity targets averaged into one, deltas quantised to 0.1 mm, identical targets stored once, MakeHuman
bones collapsed onto a Mixamo-named skeleton, deflate-compressed). Re-run it with `node scripts/build-body.mjs`; it
downloads the pinned files into the git-ignored `.cache/makehuman/`.

The eyes, the skeleton mapping, the morph interpolation (`src/body/morph.js`) and the T-pose are our own work.

## Presets: our own work

The hair, clothing and outfit presets (`src/body/presets.js`, `src/body/preset-catalog.js`) are generated in code from
the CC0 base mesh above. They are our own work. No third-party hair or clothing assets are used.

- Verified 2026-12-05 via the GitHub contents API: at the pinned commit `a8bc2d54`, the `data/hair`, `data/eyebrows`
  and `data/proxymeshes` folders of the MakeHuman repository contain only `clear.thumb`, and there is no `data/clothes`
  folder. There was nothing to use, so none of these were used.
- `communityassets-wip` and `mpfb2` were deliberately NOT used, because their licences are mixed or unverified.
