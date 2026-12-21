// Builds the coach phrase set of one language from its dictionary `D`. Grammar (number words, plural and case forms)
// lives in each language file; the sentence structure is shared. Pure: no DOM, no i18n state.
const capFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * D: { numberWord(n), duration(sec), kgWords(kg), to{ankles,wrists}, from{ankles,wrists}, on(to, kgWords), off(), offFrom(from),
 *      move(from, to), progress, disclaimer, setOf(set, sets), reps(n), rightSide, leftSide, ready, changeSide, go, halfway,
 *      last1, lastN(n), done, rest(durationWords), restTen, nextUp(name), voiceLabel(n, network),
 *      voiceTest: { ok, fell, failed, why(reason words), reasons: { 'voice off', 'no voice', 'no speech engine', interrupted } } }
 */
export function makePhrases(D, cuffKg = 2) {
  const cuffOnText = (on) => (D.to[on] ? D.on(D.to[on], D.kgWords(cuffKg)) : null);
  const cuffOffText = (from) => (D.from[from] ? D.offFrom(D.from[from]) : D.off());
  const cuffMoveText = (from, to) => (!D.from[from] || !D.to[to] || from === to ? null : D.move(D.from[from], D.to[to]));
  function cuffChangeText(prevOn, nextOn) {
    const p = D.from[prevOn] ? prevOn : null;
    const n = D.to[nextOn] ? nextOn : null;
    if (p === n) return null;
    if (!p) return cuffOnText(n);
    if (!n) return cuffOffText(p);
    return cuffMoveText(p, n);
  }
  const reasons = D.voiceTest.reasons;
  return {
    numberWord: D.numberWord,
    durationWords: D.duration,
    cuffKgWords: D.kgWords(cuffKg),
    cuffOnText,
    cuffOffText,
    cuffMoveText,
    cuffChangeText,
    cuffHasPosition: (on) => !!D.to[on],
    cuffProgressHintText: () => D.progress,
    cuffDisclaimerText: () => D.disclaimer,
    setIntro({ set, sets, kind, reps, holdSec, perSide, side, name, first, cuffsOn }) {
      const parts = [];
      if (first && name) parts.push(name + '.');
      if (first && D.to[cuffsOn]) parts.push(cuffOnText(cuffsOn));
      if (perSide && side === 1) parts.push(D.changeSide);
      else if (sets > 1) parts.push(D.setOf(set + 1, sets));
      const amount = kind === 'reps' ? capFirst(D.reps(reps)) : capFirst(D.duration(holdSec));
      parts.push(amount + (perSide ? (side === 1 ? D.rightSide : D.leftSide) : '.'));
      parts.push(D.ready);
      return parts.join(' ');
    },
    goText: () => D.go,
    voiceTestText({ ok, fallback, reason } = {}) {
      const v = D.voiceTest;
      if (ok) return fallback ? v.fell : v.ok;
      const key = reason === 'no Greek voice' ? 'no voice' : reason;
      const why = reasons[key];
      return why ? v.failed(why) : v.failedPlain;
    },
    countText: (n) => D.numberWord(n),
    restText: (sec) => D.rest(D.duration(sec)),
    restTenText: () => D.restTen,
    nextUpText: (name) => D.nextUp(name),
    halfwayText: () => D.halfway,
    lastRepsText: (remaining) => (remaining <= 1 ? D.last1 : D.lastN(remaining)),
    doneText: () => D.done,
    switchText: () => D.changeSide,
    voiceLabel: (n, network) => D.voiceLabel(n, network),
  };
}
