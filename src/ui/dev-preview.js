// Dev preview: mounts the app with the fake viewer and Greek fixtures (no 3D, no real data needed).
// Host entry (ui-preview.html): <html lang="el"> <div id="app"></div>
//   <script type="module" src="/src/ui/dev-preview.js"></script>
import '../styles/app.css';
import { mountApp } from './app.js';
import { createFakeViewer } from './fakeViewer.js';
import { fixtureData } from './_fixtures.js';

const root = document.getElementById('app') || document.body.appendChild(document.createElement('div'));
window.gbApp = mountApp(root, { viewer: createFakeViewer(), data: fixtureData });
root.addEventListener('gb:avatar', (e) => console.log('gb:avatar', e.detail));
