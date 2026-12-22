import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { markdown } from '../scripts/build-site.mjs';

const root = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const site = join(root, 'site');
function* pages(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* pages(p);
    else if (n.endsWith('.html')) yield p;
  }
}

test('site: pages exist, are accessible and keep DRAFT markers and placeholders', () => {
  const all = [...pages(site)];
  assert.equal(all.length, 4);
  for (const f of all) {
    const h = readFileSync(f, 'utf8');
    assert.match(h, /<html lang="en">/, f);
    assert.match(h, /name="viewport"/, f);
    assert.match(h, /<a class="skip"/, f);
    assert.equal((h.match(/<h1>/g) || []).length, 1, `${f} has one h1`);
    assert.doesNotMatch(h, /<script/i, f);
  }
  for (const n of ['privacy', 'terms']) {
    const h = readFileSync(join(site, n, 'index.html'), 'utf8');
    assert.match(h, /DRAFT\./);
    assert.match(h, /&lt;BUSINESS_NAME&gt;/);
    assert.match(h, /&lt;CONTACT_EMAIL&gt;/);
  }
});

test('site: the legal pages have no open TODO; only the owner details stay as placeholders', () => {
  const allowed = ['BUSINESS_NAME', 'BUSINESS_ADDRESS', 'CONTACT_EMAIL', 'DATE', 'LOG_RETENTION'];
  for (const n of ['PRIVACY.md', 'TERMS.md']) {
    const md = readFileSync(join(root, 'docs', 'legal-drafts', n), 'utf8');
    assert.doesNotMatch(md, /TODO/, n);
    for (const [, id] of md.matchAll(/<([A-Z_]+)>/g)) assert.ok(allowed.includes(id), `${n}: ${id}`);
  }
});

test('site: no third-party requests, cookies or trackers', () => {
  for (const f of [...pages(site), join(site, 'assets', 'style.css')]) {
    const t = readFileSync(f, 'utf8');
    assert.doesNotMatch(t.replace(/xmlns="[^"]*"/g, ''), /(src|href|action)="(https?:)?\/\//i, f);
    assert.doesNotMatch(t, /url\(\s*['"]?(https?:)?\/\//i, f);
    assert.doesNotMatch(t, /@import|document\.cookie|gtag|googletagmanager|fonts\.googleapis/i, f);
  }
});

test('site: legal pages are current with docs/legal-drafts (run node scripts/build-site.mjs)', () => {
  for (const [md, page] of [['PRIVACY.md', 'privacy'], ['TERMS.md', 'terms']]) {
    const lf = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); // Git may check files out with CRLF
    const body = markdown(lf(join(root, 'docs', 'legal-drafts', md)));
    assert.ok(lf(join(site, page, 'index.html')).includes(body), `${page} is stale`);
  }
});

test('site: markdown renderer escapes placeholders and nests lists', () => {
  const h = markdown('# T\n\n- a <X>\n  - b\n- c');
  assert.ok(h.includes('&lt;X&gt;'));
  assert.equal((h.match(/<ul>/g) || []).length, 2);
  assert.equal((h.match(/<\/ul>/g) || []).length, 2);
});
