# Animation authoring brief (for animation agents)

Goal: each exercise is demonstrated by the 3D coach **like a real human coach**: correct form, natural timing, believable weight. Animation realism is the project's #1 priority.

## Where things are
- Format + registry: `src/anim/index.js` (read the header). Your animations go in `src/anim/<group>.js` as `{ '<exercise-id>': (C) => AnimSpec }`.
- Template / quality reference: `src/anim/knees.js` → `bodyweight-squat`.
- Pose spec semantics: `src/rig/rig.js` (solver) + `src/rig/pose.js` (defaults, `normalizePose`, `lerpPose`, `mirrorPose`, presets in `buildPresets`: STAND, SQUAT_BOTTOM, SUPINE, SUPINE_KNEES_BENT, QUADRUPED, PRONE, PLANK_HIGH — study how they compute IK targets from `rig.dims` and limb lengths; copy those techniques into local helpers in your own file).
- Exercise content (Greek): `src/data/exercises/<group>.js` — follow its `setup`, `steps`, `tempo`, `phases`, `view`, `props`, `repsPerCycle`, `perSide`.
- Props: `src/scene/props.js` `createPropManager(...).set(spec)` — spec keys `dumbbells:{L,R,kg}`, `band:{from,to,restLength?,color?}` (endpoints 'handL'|'handR'|'footL'|'footR'|[x,y,z]; `to` may be an array for an anchor→both hands), `mat:true` (floor becomes mat top automatically), `chair:{pos,yaw}` (seat top 0.46 m, seat faces +Z), `step:{pos,height}`, `anchor:{pos}`.

## Coordinates & conventions
Meters, Y up, floor y=0, avatar faces +Z, avatar's LEFT = +X. Degrees everywhere. Alternating exercises (repsPerCycle 2): one cycle = left rep + right rep (use `C.mirror(partial)` for the right-side pose — it returns a normalized pose). perSide exercises animate ONE side (left) — the app mirrors nothing; pick the left side.

## Realism checklist (every exercise)
1. Planted hands/feet use IK (no sliding, no floating, no sinking into floor/mat). Feet flat (`flat:true`) unless the exercise lifts the heel/foot.
2. Correct joint ranges & alignment as a physio would cue (knees track over toes, neutral spine unless the exercise is spinal movement, shoulder blades, neck neutral, wrists stacked under shoulders, etc.).
3. Timing: `duration` ≈ tempo sum (+ ≤0.6 s reset). Key times line up with `phases[].at` (the UI shows phase labels and the voice says `say` at those times). Use `ease` deliberately: 'inOut' for most segments, 'in'/'out' to make an accelerating concentric / decelerating eccentric, 'hold' for isometric pauses.
4. Secondary motion: head follows naturally (eyes on the floor ~1 m ahead in hinges, looking at the ceiling in supine work…), relaxed hands (`grip` ~0.25) unless gripping (dumbbell 0.85, band 0.8, flat palm on floor 0–0.05 with `handWorld`), breathing via life layer (set `life: { sway: 0 }` for anything not quietly standing).
5. No interpenetration: limbs not through torso/floor/props; dumbbells not through thighs; check front AND side views.
6. Within one animation, each limb keeps one mode (ik null vs array; handWorld null vs array; footWorld null vs array). `frame` strings don't interpolate — keep them equal across keys.
7. Same numbers must look right on EVERY body variant (Self, Self-F, Self-155, Self-200) — derive targets from `C.dims` / `C.lens`, never hard-code absolute coordinates that only fit one body.

## Visual verification (mandatory, iterate until it looks coach-quality)
Use the Vite dev server at http://localhost:5173 (`npm run dev`). If one is already running, do not stop it.
Contact strip URL: `http://localhost:5173/posecheck.html?model=Self&ex=<id>&strip=0,0.25,0.5,0.75&views=side,front`
(`&self={"height":165,"gender":0}` changes the body (that one is Self-F; Self-155 is height 155, gender 0; Self-200 is height 200, gender 1); `&t=0.4` freezes a single frame instead; views: front, side, threeQuarter, top, back).
Headless screenshot (Windows):
```
"C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --window-size=1300,860 --virtual-time-budget=20000 --screenshot="<scratch>/x.png" "<url>"
```
then Read the PNG. Look critically, like a physiotherapist reviewing form. Fix, re-shoot. Check every exercise at ≥4 times in ≥2 views, and at least the key pose on Self-F, Self-155 and Self-200.

## Tests
Write `tests/anim-<group>.test.js` (node:test; reuse `AVATARS` and `setupAvatar` from `tests/support/avatars.js`). For every animation in your group, on every body variant: builds without throwing; sample 24 times across the cycle → every sample's lowest point within 1 cm of floor (mat top when mat); IK-planted end effectors drift < 1.5 cm across the cycle (where planted); duration within 15% of the exercise's tempo sum (reps exercises).

## Cuffs
Ankle/wrist cuff weights (a 2 kg black pair). An exercise supports them when `cuffsOn` is `'ankles'|'wrists'` (and `'cuffs'` is in `equipment`).
- Engine: `getAnimation(id, rig, { cuffs: { on } })` (off by default, identical animation without cuffs). With cuffs, the authoring context has `C.cuff = { on, thick }` (`thick` = `CUFF_THICK`, 0.02 m clearance; `C.cuff` is `null` when off) and `anim.props.cuffs = { on }`. The viewer passes it via `showExercise(ex, { cuffs: { on } })`; `props.js` renders it with `createCuffs` (cuffs are children of the Leg/ForeArm bones and are disposed with the props).
- Clearance: a cuffed limb resting on the mat lifts by `C.cuff.thick` (side-lying base, SLR start, quadruped), so the cuff never sinks into the floor.
- Caps (product rule): with cuffs, the range of motion stays conservative: hamstring curl knee flexion at most 90 degrees, SLR only to the height of the other knee, heel tap knee at 90 degrees, hip extension at most 15 degrees, raises to shoulder height. Wrist-cuff reaches get a little shorter (less lever).
- Tests: every anim test loop (floor, drift, tempo) must pass with cuffs off AND on for cuff exercises. `tests/cuffs.test.js` pins the cuff fit on every avatar; `tests/props.test.js` pins the manager wiring and disposal.
- Visual check: posecheck `&cuffs=ankles` or `&cuffs=wrists`, e.g. `posecheck.html?model=Self&ex=side-lying-leg-raise&cuffs=ankles&strip=0,0.25,0.5,0.75&views=side,front`. Check Self and Self-F, off and on.

## Boundaries
Only edit the files your task lists. Do NOT edit shared engine files (rig.js, pose.js, timeline.js, anim/index.js, props.js, stage.js, posecheck.js). If the engine blocks realism, work around it locally and report precisely what engine change you would want. Do not git commit.
