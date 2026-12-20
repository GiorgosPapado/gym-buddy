// Studio stage: renderer, lights, IBL, backdrop, floor, orbit camera, avatar loading.
import { disposeObject } from './dispose.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildRig } from '../rig/avatar.js';

const VIEW_DIRS = {
  front: [0, 0.1, 1],
  back: [0, 0.1, -1],
  side: [1, 0.1, 0],
  threeQuarter: [0.7, 0.22, 0.68],
  top: [0, 1, 0.0001],
};
export const VIEWS = Object.keys(VIEW_DIRS);

const BACKDROP_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const BACKDROP_FS = `
uniform vec2 uRes; uniform vec3 uCenter; uniform vec3 uEdge; uniform vec3 uBottom;
varying vec3 vDir;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (uv - vec2(0.5, 0.56)) * vec2(uRes.x / uRes.y, 1.0);
  float r = clamp(length(p) * 1.25, 0.0, 1.0);
  vec3 c = mix(uCenter, uEdge, smoothstep(0.0, 1.0, r));
  c = mix(c, uBottom, smoothstep(0.55, 0.0, uv.y) * 0.5);
  // dither to hide banding in the gradient
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

function radialAlphaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, '#fff'); grd.addColorStop(0.35, '#fff'); grd.addColorStop(0.75, '#555'); grd.addColorStop(1, '#000');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  return t;
}

const easeInOut = (s) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(s, 0), 1));

export function createStage(container, opts = {}) {
  const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || (matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 900);
  const quality = opts.quality === 'low' || opts.quality === 'high' ? opts.quality : mobile ? 'low' : 'high';

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dprMax = 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  // lights
  const key = new THREE.DirectionalLight(0xffe9d2, 2.6);
  key.position.set(2.6, 4.4, 3.2);
  key.target.position.set(0, 0.8, 0);
  key.castShadow = true;
  const sm = quality === 'high' ? 2048 : 1024;
  key.shadow.mapSize.set(sm, sm);
  const sc = key.shadow.camera;
  sc.left = -2.2; sc.right = 2.2; sc.top = 2.2; sc.bottom = -2.2; sc.near = 1; sc.far = 12;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 3;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9cc3ff, 1.5);
  rim.position.set(-3, 2.8, -3.6);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1c2028, 0.35));

  // backdrop (screen-space radial gradient, no horizon)
  const backdropMat = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VS, fragmentShader: BACKDROP_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uRes: { value: new THREE.Vector2(1, 1) },
      uCenter: { value: new THREE.Color(0.2, 0.235, 0.3) },
      uEdge: { value: new THREE.Color(0.055, 0.065, 0.085) },
      uBottom: { value: new THREE.Color(0.1, 0.115, 0.145) },
    },
  });
  const backdrop = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), backdropMat);
  backdrop.renderOrder = -10; backdrop.frustumCulled = false;
  scene.add(backdrop);

  // floor disc that fades out radially
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.5, 96),
    new THREE.MeshStandardMaterial({ color: 0x3a404c, roughness: 0.92, metalness: 0, transparent: true, alphaMap: radialAlphaTexture(), depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = -5;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  camera.position.set(0, 1.2, 4);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.screenSpacePanning = true;
  controls.minDistance = 0.8;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.499;
  controls.rotateSpeed = 0.8;
  controls.target.set(0, 0.95, 0);

  const stage = {
    renderer, scene, camera, controls, container, quality, floor, key, rim,
    avatar: null,
    focus: { center: new THREE.Vector3(0, 0.88, 0), radius: 1.15 },
    onFrame: opts.onFrame || null,
    time: 0,
    _tween: null,
    _running: false,
  };

  function syncRes() {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    backdropMat.uniforms.uRes.value.copy(s);
  }
  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    syncRes();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  function viewPlacement(name, cam = camera, focus = stage.focus) {
    const dir = new THREE.Vector3(...(VIEW_DIRS[name] || VIEW_DIRS.front)).normalize();
    const vf = cam.fov * Math.PI / 180;
    const hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
    const dist = (focus.radius * 1.08) / Math.sin(Math.min(vf, hf) / 2);
    return { pos: focus.center.clone().addScaledVector(dir, dist), target: focus.center.clone() };
  }
  /**
   * Keep the current camera angle and zoom level but follow a changed focus (e.g. the avatar got taller).
   * `prevRadius` is the focus radius from before the change.
   */
  stage.refit = (prevRadius) => {
    const off = camera.position.clone().sub(controls.target);
    if (off.lengthSq() < 1e-8 || !(prevRadius > 0)) return;
    off.multiplyScalar(stage.focus.radius / prevRadius);
    camera.position.copy(stage.focus.center).add(off);
    controls.target.copy(stage.focus.center);
    controls.update(); stage._tween = null;
  };

  /** Move the camera to a named view around the current focus. */
  stage.setView = (name, animate = true) => {
    const to = viewPlacement(name);
    if (!animate) {
      camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); stage._tween = null;
      return;
    }
    stage._tween = { t: 0, dur: 0.75, fromP: camera.position.clone(), fromT: controls.target.clone(), toP: to.pos, toT: to.target };
  };
  stage.setAutoRotate = (on, speed = 1.2) => { controls.autoRotate = !!on; controls.autoRotateSpeed = speed; };
  stage.setFocus = (center, radius) => { stage.focus.center.copy(center); stage.focus.radius = radius; };
  /** Set the focus sphere from the posed skeleton's bone positions. */
  stage.frameRig = (rig = stage.avatar && stage.avatar.rig, pad = 0.14) => {
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (const b of rig.order) box.expandByPoint(rig._worldP(b, p));
    box.expandByScalar(pad);
    const c = box.getCenter(new THREE.Vector3());
    stage.setFocus(c, box.getSize(new THREE.Vector3()).length() * 0.5);
  };

  /**
   * Adopt a ready-made avatar Object3D (a GLB scene or a procedurally built body): wraps it in an identity
   * parent, builds the Rig, applies the material look and swaps out the previous avatar.
   */
  function setAvatarObject(model, animations = [], gltf = null) {
    const group = new THREE.Group(); // identity parent: world space == character space
    group.add(model);
    scene.add(group);
    const rig = buildRig(model, animations);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      for (const m of [].concat(o.material)) {
        if (!m || !m.isMeshStandardMaterial) continue;
        const nm = (o.name + ' ' + (m.name || '')).toLowerCase();
        if (/eye|cornea|lens/.test(nm)) continue;
        m.roughness = Math.min(1, Math.max(m.roughness, /hair|lash|brow/.test(nm) ? 0.7 : 0.58));
        m.metalness = Math.min(m.metalness, 0.05);
        m.envMapIntensity = 0.7;
        m.needsUpdate = true;
      }
    });
    stage.removeAvatar();
    stage.avatar = { model, group, rig, gltf };
    return stage.avatar;
  }
  async function loadAvatar(url) {
    const gltf = await new GLTFLoader().loadAsync(url);
    return setAvatarObject(gltf.scene, gltf.animations, gltf);
  }
  /** Load a GLB without adopting it (caller may discard it via disposeObject, then call setAvatarObject). */
  stage.loadModel = (url) => new GLTFLoader().loadAsync(url);
  stage.setAvatarObject = setAvatarObject;
  stage.loadAvatar = loadAvatar;
  stage.removeAvatar = () => {
    if (!stage.avatar) return;
    scene.remove(stage.avatar.group);
    disposeObject(stage.avatar.group);
    stage.avatar = null;
  };

  function renderNow() {
    backdrop.position.copy(camera.position);
    syncRes();
    renderer.render(scene, camera);
  }
  stage.render = renderNow;

  /** Render one still from a named view into a fresh 2D canvas (does not disturb the live camera). */
  stage.snapshot = ({ width = 360, height = 440, view = 'front', focus = stage.focus } = {}) => {
    const oldSize = renderer.getSize(new THREE.Vector2());
    const oldPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    const cam = new THREE.PerspectiveCamera(camera.fov, width / height, camera.near, camera.far);
    const to = viewPlacement(view, cam, focus);
    cam.position.copy(to.pos); cam.lookAt(to.target);
    backdrop.position.copy(cam.position);
    syncRes();
    renderer.render(scene, cam);
    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    out.getContext('2d').drawImage(canvas, 0, 0);
    renderer.setPixelRatio(oldPR);
    renderer.setSize(oldSize.x, oldSize.y, false);
    syncRes();
    return out;
  };

  const clock = new THREE.Clock();
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.1);
    stage.time += dt;
    const tw = stage._tween;
    if (tw) {
      tw.t += dt / tw.dur;
      const e = easeInOut(tw.t);
      camera.position.lerpVectors(tw.fromP, tw.toP, e);
      controls.target.lerpVectors(tw.fromT, tw.toT, e);
      if (tw.t >= 1) stage._tween = null;
    }
    controls.update();
    if (stage.onFrame) stage.onFrame(dt, stage.time);
    renderNow();
  }
  stage.start = () => { if (!stage._running) { stage._running = true; clock.getDelta(); renderer.setAnimationLoop(tick); } };
  stage.stop = () => { stage._running = false; renderer.setAnimationLoop(null); };
  stage.dispose = () => { stage.stop(); ro.disconnect(); controls.dispose(); renderer.dispose(); canvas.remove(); };
  controls.addEventListener('start', () => { stage._tween = null; });

  stage.setView('front', false);
  stage.start();
  return stage;
}
