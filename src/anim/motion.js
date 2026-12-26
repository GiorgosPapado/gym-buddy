// Motion mathematics for exercise animations: smooth human reaching curves, ballistic flight, spring landings.
// An animation describes every channel (hips, foot, torso, arms) as its own function of time, so body parts can lead,
// lag and overlap like a person's do; bakeKeys() then samples them into ordinary timeline keys.

export const G = 9.81; // m/s^2
const TAU = Math.PI * 2;
export const clamp01 = (s) => Math.min(1, Math.max(0, s));
export const mix = (a, b, t) => a + (b - a) * t;

/** Minimum-jerk progress 0..1 (Flash & Hogan 1985): how people naturally move a limb from rest to rest. */
export const minJerk = (s) => { const x = clamp01(s); return x * x * x * (10 - 15 * x + 6 * x * x); };

/** Smooth 0 -> 1 -> 0 pulse over s = 0..1, with zero velocity and acceleration at both ends. */
export const pulse = (s) => { const x = clamp01(s); return 64 * (x * (1 - x)) ** 3; };

/** Rest-to-rest track through [[t, value], ...]: minimum jerk between stops, constant outside them. */
export function restTrack(stops) {
  return (t) => {
    if (t <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [t0, a] = stops[i - 1], [t1, b] = stops[i];
      if (t <= t1) return mix(a, b, minJerk((t - t0) / (t1 - t0)));
    }
    return stops[stops.length - 1][1];
  };
}

/**
 * Flowing track through [[t, value], ...] (monotone cubic, Fritsch-Carlson): passes through each stop without pausing
 * there and never overshoots. Velocity is zero at the first and last stop, so a rep can loop.
 */
export function flowTrack(stops) {
  const n = stops.length;
  const slope = stops.slice(1).map((s, i) => (s[1] - stops[i][1]) / (s[0] - stops[i][0]));
  const m = stops.map((_, i) => {
    if (i === 0 || i === n - 1 || slope[i - 1] * slope[i] <= 0) return 0;
    const h0 = stops[i][0] - stops[i - 1][0], h1 = stops[i + 1][0] - stops[i][0];
    const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
    return (w0 + w1) / (w0 / slope[i - 1] + w1 / slope[i]);
  });
  return (t) => {
    if (t <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < n; i++) {
      const [t0, a] = stops[i - 1], [t1, b] = stops[i];
      if (t > t1) continue;
      const h = t1 - t0, s = (t - t0) / h, s2 = s * s, s3 = s2 * s;
      return a * (2 * s3 - 3 * s2 + 1) + m[i - 1] * h * (s3 - 2 * s2 + s) + b * (3 * s2 - 2 * s3) + m[i] * h * (s3 - s2);
    }
    return stops[n - 1][1];
  };
}

/** Free flight from height y0 to y1 in T seconds under gravity. */
export function flight(y0, y1, T) {
  const v0 = (y1 - y0) / T + (G * T) / 2;
  return { at: (t) => y0 + v0 * t - (G * t * t) / 2, vTakeoff: v0, vLanding: v0 - G * T };
}

/**
 * Ground contact as a spring: height from y0 to y1 in T seconds, entering at vIn (down, < 0) and leaving at vOut
 * (up, > 0), so it joins the flights before and after without a jolt.
 */
export function springContact(y0, y1, T, vIn, vOut) {
  const slope = (y1 - y0) / T, a = vIn - slope, b = vOut - slope;
  const A = ((a - b) * T) / TAU, B = ((a + b) * T) / (2 * TAU);
  return (t) => y0 + slope * t + A * Math.sin((Math.PI * t) / T) + B * Math.sin((TAU * t) / T);
}

/** Damped settling after a load arrives: starts at 0, dips by about `amp`, dies out. t in seconds. */
export const settle = (t, amp, hz = 2.2, damp = 6) => (t <= 0 ? 0 : -amp * Math.exp(-damp * t) * Math.sin(TAU * hz * t));

/** Sample poseAt(u), u = 0..1, into evenly spaced linear keys, about `fps` per second. */
export function bakeKeys(duration, poseAt, fps = 30) {
  const n = Math.round(duration * fps);
  return Array.from({ length: n }, (_, i) => ({ t: i / n, pose: poseAt(i / n), ease: 'linear' }));
}
