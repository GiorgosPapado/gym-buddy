import './styles/app.css';
import { mountApp } from './ui/app.js';
import { registerSW } from './ui/pwa.js';
import { createViewer3D } from './viewer3d.js';

const root = document.getElementById('app');
const viewer = createViewer3D({ modelBase: `${import.meta.env.BASE_URL}models/` });
window.gbViewer = viewer;
mountApp(root, { viewer });
root.addEventListener('gb:avatar', (e) => viewer.setAvatar(e.detail));
registerSW();
