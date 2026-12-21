// Pins the licensing metadata: public/third-party-notices.txt matches its generator and lists every runtime
// dependency. Needs node_modules (`npm ci`), nothing else. Run: node --test tests/notices.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUTPUT, buildNotices } from '../scripts/third-party-notices.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(read('package.json'));
const notices = read(OUTPUT);

test('notices: the committed file is up to date (run `npm run notices`)', () => {
  assert.equal(notices, buildNotices());
});

test('notices: every runtime dependency has its own section', () => {
  for (const name of Object.keys(pkg.dependencies)) {
    assert.ok(notices.includes(`\n${name} `), `${name} is missing`);
  }
});

test('notices: MediaPipe, MakeHuman CC0 and the Android libraries are listed', () => {
  assert.match(notices, /MediaPipe Tasks Vision .*Apache-2\.0/);
  assert.match(notices, /Apache License\s+Version 2\.0, January 2004/);
  assert.match(notices, /MakeHuman community assets \(CC0 1\.0\)/);
  assert.match(notices, /AndroidX/);
  // the NOTICE is referenced, not copied, so the file it points to must ship
  assert.match(notices, /vendor\/mediapipe\/NOTICE/);
  assert.ok(read('public/vendor/mediapipe/NOTICE').length > 0);
});

test('notices: package metadata declares all rights reserved and LICENSE points to the notices', () => {
  assert.equal(pkg.license, 'SEE LICENSE IN LICENSE');
  const license = read('LICENSE');
  assert.match(license, /^Copyright \(c\) 2026 GiorgosPapado\. All rights reserved\./);
  assert.match(license, /defe0f5/);
  assert.match(read('LICENSE-MIT-defe0f5'), /^MIT License/);
  assert.match(read('THIRD_PARTY_NOTICES.md'), /all rights reserved/i);
  assert.match(read('README.md'), /THIRD_PARTY_NOTICES\.md|third-party-notices/);
  assert.doesNotMatch(license, /Mixamo/i);
});
