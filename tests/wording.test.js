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
