# Viewer contract

The host injects a viewer into `mountApp(rootEl, { viewer })`. The app calls `viewer.mount(el)` once, with one persistent
container element that it moves between screens (the canvas moves with it; a `resize` event is dispatched on `window`
after each move, so the viewer should resize on window resize / ResizeObserver).

```js
viewer = {
  mount(containerEl),             // attach canvas; container is sized by CSS
  showExercise(exercise, opts?),  // load animation/props/camera for the exercise; opts = { cuffs?: false | { on: 'ankles'|'wrists' } }
  play(), pause(), setSpeed(0.5|0.75|1|1.5|2), setView('front'|'side'|'threeQuarter'|'top'|'auto'),
  restart(),                      // back to cycle start, cycle index reset
  onCycle(cb(cycleIndex)),        // one cycle completed = exercise.repsPerCycle reps. Only one callback is registered (the app's).
  onPhase(cb(phaseIndex, phase)), // normalized cycle time passed exercise.phases[i].at
  getCycleDuration(),             // seconds, at current speed
  setMedia({ type: 'procedural'|'clip'|'video', src }) // src = object URL / URL
}
```

Notes: `onCycle`/`onPhase` are set once (last callback wins). The workout player treats cycles as the rep pace
(reps += `repsPerCycle` per cycle) and calls `restart()` + `play()` when a set becomes active.
A reference implementation is `fakeViewer.js`.

`showExercise(exercise, { cuffs })`: `cuffs` is optional. Omitted or `false` means no cuffs and behaviour is exactly as
before (cuffs are off by default, including inside routines; the app only passes them when the user turns the
per-exercise toggle on). `{ on: 'ankles' | 'wrists' }` makes the coach wear the fixed 2 kg cuffs there (the app passes
the exercise's `cuffsOn`). The viewer passes it to `getAnimation(id, rig, { cuffs })`, which adds `props.cuffs = { on }`
and the animation context `C.cuff = { on, thick }`. A viewer that does not draw cuffs ignores the option. Each call
replaces the previous option, so `showExercise(ex)` always shows no cuffs.

Host events from the app (dispatched on `rootEl`): `gb:avatar` with
`detail = { avatar: 'self'|'custom', blob?, self?, preview? }` (default `self`).
- `custom`: `blob` is the user's `.glb`. Without a `blob` the default coach is shown.
- `self`: `self` is the stored self avatar `{ v: 3, params, skin, hair, outfit, acc: { head, wrists } }` (a cap hides hair styles it cannot fit; sweatbands are hidden while wrist cuffs are worn), or `null` for the default coach
  (default body params and look). The viewer builds the body from `self.params` (clamped), `self.skin` (sRGB hex) and the
  look with the body engine in `src/body/`, and hands the model to `stage.setAvatarObject`. `preview: true` marks a live
  creator rebuild: when a self avatar is already shown the viewer keeps the user's camera angle/zoom (it only follows the
  new body height).

Optional viewer methods used if present:
- `setAvatar(detail)`: returns a Promise that never rejects and resolves to
  - `{ ok: true }` when the requested avatar is shown,
  - `{ ok: false, fellBack: true }` when it failed and the default coach (`self` without data) is shown instead,
  - `{ ok: false }` when the default coach itself failed (no fallback left),
  - `{ ok: false, stale: true }` when a newer `setAvatar` call superseded it.
- `showIdle()`: neutral standing pose with no exercise (the creator preview). The next `showExercise` leaves it.
- `avatar` (getter): the avatar kind currently shown (the app uses it on creator cancel: it skips the reload when it already
  equals the saved setting and is not `self`, because a self preview draft differs from the saved one).

Events from the viewer (dispatched on the mounted container, bubbling):
- `gb:avatar-loaded` `detail = { avatar }`: the avatar now shown (also after a fallback).
- `gb:avatar-error` `detail = { message (Greek), error, avatar, fallback }`: `avatar` (the requested kind) failed to load
  and `fallback` is shown instead: `'self'` (the default coach) after a failed custom file or saved self avatar, `null`
  when the default coach itself failed. The app toasts `message` and KEEPS the saved setting (the failure may
  be transient, e.g. offline before body assets are cached); Settings keeps the saved choice highlighted and shows a
  Greek note that the fallback is shown temporarily. Picking a coach again clears the note.
- `gb:media-error` `detail = { message }`: a clip/video failed, procedural is used.
- `gb:motion` `detail = { hasMotion }`.
