// 2D-canvas placeholder implementing the viewer contract (see viewer-contract.md).
export function createFakeViewer() {
  let canvas, ctx, cuffs = null, ex = null, playing = false, speed = 1, view = 'auto', t = 0, last = 0, raf = 0;
  let cycleIdx = 0, phaseIdx = -1, cycleCb = null, phaseCb = null, media = { type: 'procedural' };
  const dur = () => (ex && ex.tempo ? ex.tempo.down + ex.tempo.hold + ex.tempo.up : 3) / speed;
  function draw(p) {
    if (!ctx) return;
    const w = canvas.width = canvas.clientWidth || 300, h = canvas.height = canvas.clientHeight || 300;
    ctx.fillStyle = '#10161c'; ctx.fillRect(0, 0, w, h);
    const k = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    ctx.fillStyle = '#2dd4bf'; ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 40 + k * 30, 22, 0, 7); ctx.fill();
    ctx.fillRect(w / 2 - 6, h / 2 - 18 + k * 30, 12, 80);
    ctx.fillStyle = '#9fb3c8'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${ex ? ex.name : ''} · ${view} · ${media.type}${cuffs ? ' · ' + cuffs : ''}`, w / 2, h - 16);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && ex) {
      const prev = t / dur(); t += dt; let p = t / dur();
      if (p >= 1) { t = 0; p = 0; phaseIdx = -1; cycleIdx++; cycleCb && cycleCb(cycleIdx); }
      const ph = ex.phases || [];
      for (let i = ph.length - 1; i >= 0; i--) if (p >= ph[i].at && i > phaseIdx) { phaseIdx = i; phaseCb && phaseCb(i, ph[i]); break; }
      void prev;
    }
    draw(ex ? t / dur() : 0);
  }
  return {
    mount(el) { canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block'; el.appendChild(canvas); ctx = canvas.getContext('2d'); last = performance.now(); raf = requestAnimationFrame(loop); },
    // opts.cuffs: false/undefined = off, or { on: 'ankles'|'wrists' } (shown as text only).
    showExercise(e, opts = {}) { ex = e; cuffs = opts && opts.cuffs && opts.cuffs.on || null; t = 0; cycleIdx = 0; phaseIdx = -1; },
    play() { playing = true; }, pause() { playing = false; },
    setSpeed(s) { speed = s; }, setView(v) { view = v; },
    restart() { t = 0; phaseIdx = -1; cycleIdx = 0; },
    onCycle(cb) { cycleCb = cb; }, onPhase(cb) { phaseCb = cb; },
    getCycleDuration: dur,
    setMedia(m) { media = m; },
    dispose() { cancelAnimationFrame(raf); },
  };
}
