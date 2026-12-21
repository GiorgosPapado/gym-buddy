// Writes public/third-party-notices.txt (shipped in dist/ and in the APK) from the licence files of the runtime
// dependencies and the vendored MediaPipe files. The output is deterministic: sorted, LF endings, no dates, no paths.
// Run with `npm run notices` after any dependency change.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OUTPUT = 'public/third-party-notices.txt';

const LICENSE_FILE = /^(licen[cs]e|notice|copying|copyrightnotice)(\.(md|txt))?$/i;
const RULE = '='.repeat(78);

const read = (path) => readFileSync(path, 'utf8')
  .replace(/^﻿/, '')
  .replace(/\r\n?/g, '\n')
  .replace(/[ \t\f]+$/gm, '')
  .replace(/^\n+|\n+$/g, '');

const packageJson = (root, name) => JSON.parse(read(join(root, 'node_modules', name, 'package.json')));

/** Every runtime dependency and everything it depends on, sorted by name. */
export function runtimePackages(root = ROOT) {
  const seen = new Set();
  const queue = Object.keys(JSON.parse(read(join(root, 'package.json'))).dependencies);
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...Object.keys(packageJson(root, name).dependencies ?? {}));
  }
  return [...seen].sort();
}

const section = (title, body) => `${RULE}\n${title}\n${RULE}\n\n${body}`;

function packageSection(root, name) {
  const dir = join(root, 'node_modules', name);
  const { version, license } = packageJson(root, name);
  const files = readdirSync(dir).filter((file) => LICENSE_FILE.test(file)).sort();
  if (!files.length) throw new Error(`No licence file in node_modules/${name}. Add its licence text by hand.`);
  return section(`${name} ${version} (${license})`, files.map((file) => read(join(dir, file))).join('\n\n'));
}

export function buildNotices(root = ROOT) {
  const vendor = join(root, 'public', 'vendor', 'mediapipe');
  const parts = [
    'Third-party notices for Gym Buddy\n\n'
      + 'Gym Buddy itself is all rights reserved (the initial public release, commit defe0f5, remains\n'
      + 'available under the MIT licence). It includes the third-party software and data\n'
      + 'listed below, each under its own licence.',
    ...runtimePackages(root).map((name) => packageSection(root, name)),
    section('MediaPipe Tasks Vision 1.3.0 and pose landmarker model (Apache-2.0)',
      'Files in vendor/mediapipe/, used for photo measurement. See vendor/mediapipe/PROVENANCE.md\n'
      + 'for the source of each file. The NOTICE file, with the notices of the components compiled\n'
      + 'into MediaPipe, is shipped unchanged as vendor/mediapipe/NOTICE.\n\n'
      + `--- LICENSE ---\n\n${read(join(vendor, 'LICENSE'))}`),
    section('MakeHuman community assets (CC0 1.0)',
      'The body model data in models/body/ is derived from the MakeHuman community assets, released\n'
      + 'under the CC0 1.0 Universal public domain dedication:\n'
      + 'https://creativecommons.org/publicdomain/zero/1.0/\n'
      + 'Source: https://github.com/makehumancommunity/makehuman'),
    section('Android app (APK) libraries (Apache-2.0)',
      'The Android app also bundles these libraries. They are licensed under the Apache License,\n'
      + 'Version 2.0, the full text of which is in the MediaPipe section above.\n\n'
      + '- AndroidX (Jetpack) libraries, The Android Open Source Project\n'
      + '- Kotlin standard library and kotlinx.coroutines\n'
      + '- JetBrains annotations\n'
      + '- JSpecify annotations\n'
      + '- Guava ListenableFuture'),
  ];
  return `${parts.join('\n\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(join(ROOT, OUTPUT), buildNotices());
  console.log(`Wrote ${OUTPUT}`);
}
