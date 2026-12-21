// Builds the static landing site (site/) from docs/legal-drafts. No dependencies.
// Run: node scripts/build-site.mjs   (the generated pages are committed; tests/site.test.js checks they are current)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Brand name is a placeholder until the clearance search is done.
export const BRAND = '[Product name]';
// Add es/de/el/sr here later; each locale gets its own folder (en is the site root).
export const LOCALES = {
  en: {
    dir: '',
    nav: { home: 'Home', privacy: 'Privacy', terms: 'Terms', contact: 'Contact' },
    skip: 'Skip to content',
    footer: 'General fitness guidance, not medical advice. Draft site, not yet published.',
  },
};

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/`([^`]+)`/g, '<code>$1</code>');

// Minimal markdown: #/## headings, "> " quotes, "- " lists (one nested level), paragraphs.
export function markdown(md) {
  const out = [];
  let list = 0; // open list depth
  const closeTo = (d) => { while (list > d) { out.push(list === 2 ? '</ul></li>' : '</ul>'); list--; } };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    const li = /^(\s*)- (.*)$/.exec(line);
    if (li) {
      const depth = li[1].length >= 2 ? 2 : 1;
      while (list < depth) { if (list === 1) out[out.length - 1] = out[out.length - 1].replace(/<\/li>$/, ''); out.push('<ul>'); list++; }
      closeTo(depth);
      out.push(`<li>${inline(li[2])}</li>`);
      continue;
    }
    closeTo(0);
    if (!line) continue;
    const h = /^(#{1,2}) (.*)$/.exec(line);
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (line.startsWith('> ')) out.push(`<p class="draft">${inline(line.slice(2))}</p>`);
    else out.push(`<p>${inline(line)}</p>`);
  }
  closeTo(0);
  return out.join('\n');
}

function page(loc, key, title, body, depth) {
  const t = LOCALES[loc];
  const up = '../'.repeat(depth);
  const link = (k, path) => `<li><a href="${up}${path}"${k === key ? ' aria-current="page"' : ''}>${esc(t.nav[k])}</a></li>`;
  return `<!doctype html>
<html lang="${loc}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(title)} | ${esc(BRAND)}</title>
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}assets/style.css">
</head>
<body>
<a class="skip" href="#main">${esc(t.skip)}</a>
<header>
<a class="brand" href="${up}"><img src="${up}assets/icon.svg" alt="" width="32" height="32"><span>${esc(BRAND)}</span></a>
<nav aria-label="Main"><ul>
${link('home', '')}
${link('privacy', 'privacy/')}
${link('terms', 'terms/')}
${link('contact', 'contact/')}
</ul></nav>
</header>
<main id="main">
${body}
</main>
<footer><p>${esc(t.footer)}</p></footer>
</body>
</html>
`;
}

const HOME = `<h1>Simple guided workouts with a 3D coach</h1>
<p>${esc(BRAND)} shows each exercise with a lifelike 3D coach and gives you spoken cues, so you can strengthen, stretch and move well at home. Bodyweight, resistance bands and dumbbells are enough.</p>
<p class="draft">General fitness guidance, not medical advice. It is meant for healthy adults. If you have an injury or a health condition, check with your doctor or physiotherapist before you exercise.</p>
<p><a class="button" href="#install">Open the app (link coming soon)</a></p>
<h2>What you get</h2>
<ul>
<li>Step-by-step exercises for knees, back, core and shoulders, in plain language.</li>
<li>A 3D coach that moves like a real trainer, with spoken cues.</li>
<li>Short routines and a coach that looks like you.</li>
<li>Your data stays on your device. No accounts, no ads, no tracking.</li>
</ul>
<h2>Screenshots</h2>
<div class="shots" role="group" aria-label="Screenshots (placeholders)">
<div class="shot">Screenshot placeholder</div>
<div class="shot">Screenshot placeholder</div>
<div class="shot">Screenshot placeholder</div>
</div>
<h2 id="install">Install</h2>
<p class="muted">The web app will live on its own subdomain (placeholder: app.&lt;DOMAIN&gt;). Open it in your phone browser and choose "Add to home screen". The Android app will follow.</p>`;

const CONTACT = `<h1>Contact</h1>
<p class="draft">DRAFT. Placeholder details, to be filled in before publishing.</p>
<p>Email: &lt;CONTACT_EMAIL&gt;</p>
<p>Provider: &lt;BUSINESS_NAME&gt;, &lt;BUSINESS_ADDRESS&gt;</p>`;

function write(rel, html) {
  const f = join(root, 'site', rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, html);
}

export function build() {
  for (const loc of Object.keys(LOCALES)) {
    const base = LOCALES[loc].dir;
    const d = base ? 1 : 0;
    const legal = (name) => markdown(readFileSync(join(root, 'docs', 'legal-drafts', name), 'utf8'));
    write(`${base}index.html`, page(loc, 'home', 'Home', HOME, d));
    write(`${base}privacy/index.html`, page(loc, 'privacy', 'Privacy Policy', legal('PRIVACY.md'), d + 1));
    write(`${base}terms/index.html`, page(loc, 'terms', 'Terms of Use', legal('TERMS.md'), d + 1));
    write(`${base}contact/index.html`, page(loc, 'contact', 'Contact', CONTACT, d + 1));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) build();
