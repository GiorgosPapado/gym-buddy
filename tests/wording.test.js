import './support/el.js';
// Pins the fitness-first positioning: no rehab/treatment wording in user-facing text.
// Code comments are skipped and identifiers such as CUFF_ACL do not match (word boundary).
// "φυσικοθεραπευτής" (physiotherapist) stays allowed: it is used in the generic clearance caution.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = [/rehab/i, /αποκατάσταση|αποκατάστασης/i, /φυσικοθεραπεία|φυσικοθεραπείας/i, /\bACL\b/];
const root = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|html|css)$/.test(name)) yield p;
  }
}
const stripComments = (line) => {
  const t = line.trim();
  if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return '';
  return line.replace(/\s\/\/\s[^]*$/, '');
};

test('wording: no rehab/treatment wording in src/, index.html or README', () => {
  const targets = [...files(join(root, 'src')), join(root, 'index.html')];
  const hits = [];
  for (const f of targets) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      const code = stripComments(line);
      if (FORBIDDEN.some((re) => re.test(code))) hits.push(`${f}:${i + 1}`);
    });
  }
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  if (FORBIDDEN.some((re) => re.test(readme))) hits.push('README.md');
  assert.deepEqual(hits, []);
});

// Per-language banned terms for locale text (src/i18n/locales/<id>/**). Same policy as docs/i18n-glossary.md.
// Greek: "φυσικοθεραπευτής" stays allowed (generic clearance caution), so the stem is only matched without the "φυσικο" prefix.
const BANNED_BY_LOCALE = {
  en: [/rehab/i, /\btreat(s|ed|ing|ment|ments)?\b/i, /\bheal(s|ed|ing)?\b/i, /\bcure[sd]?\b/i, /\bACL\b/, /\bpatients?\b/i, /\bdiagnos/i, /\btherap(y|ies|ist)\b/i],
  es: [/rehabilita/i, /tratamiento|tratar\b/i, /\bcura(r|ción|rse)?\b|\bsanar\b/i, /\bpacientes?\b/i, /\bLCA\b/, /diagnóstic/i, /terapia|terapéutic/i],
  de: [/rehabilit/i, /behandl/i, /\bheil(en|ung|t)\b/i, /\bpatient/i, /\bVKB\b/, /diagnos/i, /therapie|therapeut/i],
  el: [/αποκατάσταση|αποκατάστασης/i, /(?<!φυσικο)θεραπεία|(?<!φυσικο)θεραπείας|(?<!φυσικο)θεραπευτικ/i, /ασθενή?ς|ασθενείς/i, /διάγνωση|διάγνωσης/i, /\bACL\b/, /rehab/i],
  // Serbian (Latin). "fizioterapeut" stays allowed (clearance caution), so the therapy stems skip the "fizio" prefix.
  sr: [/rehab/i, /tretman/i, /(?<!\p{L})(iz|za|po)?leč(i|e|en)/iu, /isceli|zaceli/i, /pacijent/i, /dijagno/i, /(?<!fizio)(terapij|terapeut)/i, /\bACL\b|\bPUL\b/],
};

test('wording: locale files contain no banned term of their language', () => {
  const hits = [];
  for (const [id, banned] of Object.entries(BANNED_BY_LOCALE)) {
    const dir = join(root, 'src', 'i18n', 'locales', id);
    for (const f of files(dir)) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const code = stripComments(line);
        if (banned.some((re) => re.test(code))) hits.push(`${f}:${i + 1}`);
      });
    }
  }
  assert.deepEqual(hits, []);
});

test('wording: the banned-term lists actually match their own examples', () => {
  const samples = { en: 'rehab programme', es: 'tratamiento del dolor', de: 'Behandlung der Schulter', el: 'θεραπεία του πόνου', sr: 'lečenje bola u ramenu' };
  for (const [id, text] of Object.entries(samples)) assert.ok(BANNED_BY_LOCALE[id].some((re) => re.test(text)), id);
  assert.ok(!BANNED_BY_LOCALE.el.some((re) => re.test('ρώτα τον φυσικοθεραπευτή σου')), 'physiotherapist caution stays allowed');
});

// Phase A completes when no Greek text is left outside the Greek locale files (UI strings move in A2a, voice phrases in A2b).
const VOICE_PATHS = /[\\/]i18n[\\/]phrases[\\/]el\.js$/;
test('no Greek text in src outside the Greek locale files, i18n/phrases/el.js and the dev fixtures', () => {
  const greek = /[Ͱ-Ͽ]/;
  const allowed = (f) => /[\\/]i18n[\\/]locales[\\/]el[\\/]/.test(f) || /i18n[\\/]locales\.js$/.test(f) || /ui[\\/]_fixtures\.js$/.test(f) || VOICE_PATHS.test(f);
  const hits = [];
  for (const f of files(join(root, 'src'))) {
    if (allowed(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => { if (greek.test(line) && !/^\s*(\/\/|\/?\*)/.test(line)) hits.push(`${f}:${i + 1}`); });
  }
  for (const f of ['index.html', 'public/404.html', 'public/manifest.webmanifest']) {
    if (greek.test(readFileSync(join(root, f), 'utf8'))) hits.push(f);
  }
  assert.deepEqual(hits, []);
});

test('wording: the landing site (site/) has no rehab/treatment wording', () => {
  const hits = [];
  for (const f of files(join(root, 'site'))) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (FORBIDDEN.some((re) => re.test(line))) hits.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, []);
});
