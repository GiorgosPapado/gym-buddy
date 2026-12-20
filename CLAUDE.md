# Gym Buddy

An exercise PWA. A 3D coach (three.js) demonstrates fitness, strength and mobility exercises for healthy adults and gives voice cues in Greek. The app is built with Vite and plain ES modules; it has no framework.

## Product rules
- **Positioning: general fitness.** The product is fitness, strength, mobility, stretching and warm-up for healthy adults. Avoid rehab, treatment, patient, injury-recovery and diagnosis wording in all user-facing text (Greek and English), and do not build symptom or diagnosis-input features. A test (`tests/wording.test.js`) enforces a forbidden-word list. Keep the generic caution: general guidance, not medical advice; after any injury or surgery get clearance from a doctor or physiotherapist first. Legal drafts are in `docs/legal-drafts/`.
- **Languages:** the UI, exercise content and voice are Greek (el-GR TTS) for now and Greek remains the source language until the i18n phase lands. The app will then expand to English, Spanish, German and Greek. Code identifiers and comments stay in English.
- **Animation realism comes first.** The coach must move like a real personal trainer or gym coach. Favour animation quality over feature breadth.
- Priority areas are knees, back and core (waist), then shoulders. Equipment is limited to bodyweight, resistance bands, dumbbells and one pair of 2 kg ankle/wrist cuff weights.
- **Cuff weights** (`src/data/cuffs.js`, `src/scene/cuffs.js`): a fixed 2 kg black pair that the user moves between the ankles and the wrists. The user turns them on per exercise ("Με βαράκια"), they are **off by default** and routines never switch them on. Every cuff exercise carries the Greek joint-care safety lines (`CUFF_SAFETY`, and `CUFF_ACL` for ankles). This is general guidance, not medical advice: after any injury or surgery users should get clearance from their doctor or physiotherapist first. Do not add loaded open-chain knee extension (for example `short-arc-quad`).
- The app must look the same on Android (an APK built with Capacitor), so check every layout at phone width.
- **Asset licences:** this is a public MIT project that others may use commercially. Add only assets that are CC0, MIT-compatible or original work of this project, and record third-party licences in the notices. Never add assets that may not be redistributed (for example downloaded character models).

## Commands
- `npm run dev`: Vite dev server at http://localhost:5173 (exposed on the LAN with `--host`)
- `npm test`: runs `node --test tests/`. The tests use **node:test, not vitest**, so do not run them with `npx vitest`.
- `npm run build` / `npm run preview`

## Layout
- `src/rig/`: avatar loading (`avatar.js`), IK pose solver (`rig.js`), pose specs, presets, lerp and mirror (`pose.js`), keyframe `timeline.js`
- `src/anim/`: per-group exercise animations (`knees`, `back`, `core`, `shoulders`, `other`). The format and registry are in `src/anim/index.js`.
- `src/data/`: Greek exercise content (`exercises/<group>.js`), `areas.js`, `routines.js`
- `src/scene/`: stage and props (dumbbells, band, mat, chair, step, anchor)
- `src/coach/`: voice and the Greek cue text
- `src/ui/`: app shell, workout engine, PWA. The contract between the UI and the 3D viewer is in `src/ui/viewer-contract.md`.
- `src/viewer3d.js`: the 3D viewer used by the app
- `posecheck.html` + `src/posecheck.js`: dev tool for visually checking poses and animations
- `src/body/`: the parametric CC0 body that is the coach (shape, hair, outfit)
- `public/`: manifest, service worker, icons, body assets (`models/body/`)

## Animation work
Read `docs/ANIMATION_BRIEF.md` before you add or change an animation. It covers coordinates (meters, Y up, avatar faces +Z, avatar's left = +X), the realism checklist, the required tests and how to visually check animations with headless Chrome and posecheck. Key rules:
- Derive all targets from `C.dims` / `C.lens` so the same animation works on **every** body variant (Self, Self-F, Self-155, Self-200).
- Within one animation, each limb keeps one IK/world mode. Planted feet and hands must not slide, float or sink.
- `duration` should match the exercise tempo, and key times should line up with `phases[].at`.
- Check every change visually in side and front views, not only through the tests.

## Workflow
- For multi-file work, plan first. Then work in parallel on file-disjoint parts (for example, one per exercise group). Review the result, and check build, PWA or dependency changes separately.
- Don't commit unless asked. If you're on the default branch, create a branch first.
