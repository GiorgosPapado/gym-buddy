# Gym Buddy

An exercise coach that runs in the browser and as an Android app.
A 3D coach demonstrates fitness, strength and mobility exercises for healthy adults and gives voice cues in your language.

- **Focus areas:** knees, back and core first, then shoulders
- **Equipment:** bodyweight, resistance bands, dumbbells, and one pair of 2 kg ankle/wrist cuff weights
- **72 exercises**, each with a procedural 3D animation, phases and spoken cues
- **Cuff weights:** 13 exercises have a cuff-weight toggle (off by default, per exercise). The coach then wears black 2 kg cuffs on the ankles or wrists and the voice guides you.
- **Languages:** English and Greek; Spanish, German and Serbian are in beta until a fluent speaker has checked their safety lines
- **Coach:** a parametric CC0 body that you can adjust in the app, or your own `.glb` model
- **Works offline** as an installable PWA

The app gives general fitness guidance, not medical advice. After any injury
or surgery, get clearance from your doctor or physiotherapist first.

## Getting started

Requires Node.js 18 or later (the Android tooling needs Node 24, see
[docs/BUILD-android.md](docs/BUILD-android.md)).

```sh
npm install
npm run dev       # http://localhost:5173 (also on your LAN, for testing on a phone)
npm test          # unit and animation tests (node:test)
npm run build     # production build in dist/
npm run preview   # serve the production build
```

## How it works

The coach is a parametric human body, built at runtime and driven by a small IK
pose solver. Each exercise animation is a set of keyframed poses whose targets
are derived from the body's own dimensions, so the same animation works for
different heights and body shapes.

| Path | Contents |
|---|---|
| `src/body/` | the parametric body (shape, hair, outfit) |
| `src/rig/` | avatar loading, IK pose solver, pose presets, keyframe timeline |
| `src/anim/` | exercise animations per group (`knees`, `back`, `core`, `shoulders`, `other`) |
| `src/data/` | exercise, area, routine and programme structure (no text) |
| `src/i18n/` | languages: UI text, exercise content and spoken phrases |
| `src/scene/` | stage and props (dumbbells, band, mat, chair, step, cuff weights) |
| `src/coach/` | voice and cue text |
| `src/ui/` | app shell, workout engine, PWA |
| `posecheck.html` | dev tool for visually checking poses and animations |
| `docs/ANIMATION_BRIEF.md` | rules and checklist for writing animations |
| `docs/DEPLOY-web.md` | putting the web app online |
| `docs/BUILD-android.md` | building the Android APK |

## Roadmap

- On-device testing of voice, performance and animation loops
- More knee, back and core exercises
- Optional motion-capture clips and videos per exercise

## License

The code and the graphics are all rights reserved; see [LICENSE](LICENSE). You
may view the source on GitHub. Copying, modifying, distributing or selling it
needs written permission. The initial public release (commit `defe0f5`) was
published under the MIT licence and stays available under it; the text is in
[LICENSE-MIT-defe0f5](LICENSE-MIT-defe0f5).

The coach body, hair and outfit are CC0 or original work of this project; see
[public/models/body/LICENSE.md](public/models/body/LICENSE.md). Third-party
libraries and models keep their own licences, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
