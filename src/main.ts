import * as THREE from 'three';
import imageUrl from './assets/gallery-1.webp';
import { Cloth, settings } from './cloth';
import './style.css';

const WIDTH = 2.25;
const HEIGHT = 3;
const STEP = 1 / 120;

// 1. The scene: a black background, one plane, one image.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

scene.add(new THREE.AmbientLight(0xffffff, 1.5));
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(1, 2, 4);
scene.add(light);

const texture = new THREE.TextureLoader().load(imageUrl, (t) => cover(t, WIDTH / HEIGHT));
texture.colorSpace = THREE.SRGBColorSpace;

// 2. The plane becomes a grid of points: 20 × 26 squares, about 0.115 units each.
const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT, 20, 26);
const material = new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide });
scene.add(new THREE.Mesh(geometry, material));

const cloth = new Cloth(geometry);

/** object-fit: cover, with the texture's repeat and offset. */
function cover(t: THREE.Texture, aspect: number): void {
  const image = t.image as HTMLImageElement;
  const ratio = image.width / image.height;
  if (ratio > aspect) t.repeat.set(aspect / ratio, 1);
  else t.repeat.set(1, ratio / aspect);
  t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
}

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // Far enough for the hanging page to stay on screen, even on a narrow window.
  camera.position.z = 8 / Math.min(1, camera.aspect / 0.9);
  camera.updateProjectionMatrix();
}
resize();
addEventListener('resize', resize);

// 4. Click near a top corner to let it go, click again to hang it back.
const corner = new THREE.Vector3();

function cornerUnder(x: number, y: number): 0 | 1 | null {
  const sides = [0, 1] as const;
  const distances = sides.map((side) => {
    corner.set(side ? WIDTH / 2 : -WIDTH / 2, HEIGHT / 2, 0).project(camera);
    const cx = ((corner.x + 1) / 2) * innerWidth;
    const cy = ((1 - corner.y) / 2) * innerHeight;
    return Math.hypot(x - cx, y - cy);
  });
  const side = distances[0] < distances[1] ? 0 : 1;
  const reach = Math.max(60, innerHeight * 0.15);
  return distances[side] < reach ? side : null;
}

/** Half the height the camera sees at the page's depth. */
const halfView = () => camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

/** What a click does right now, or null if it does nothing. */
function action(x: number, y: number): (() => void) | null {
  if (cloth.busy) return null;
  // 6. Both corners loose: once the page is below the screen, a new one comes from above.
  if (cloth.loose === 2) {
    if (cloth.top > -halfView()) return null;
    return () => cloth.comeBack(halfView() + HEIGHT / 2 + 0.2);
  }
  const side = cornerUnder(x, y);
  if (side !== null && cloth.corners[side] === 'held') return () => cloth.release(side);
  return cloth.loose ? () => cloth.rehang() : null;
}

addEventListener('click', (e) => action(e.clientX, e.clientY)?.());

addEventListener('pointermove', (e) => {
  document.body.style.cursor = action(e.clientX, e.clientY) ? 'pointer' : '';
});

// The simulation runs at a fixed step, whatever the screen's refresh rate.
let last = performance.now();
let pending = 0;

renderer.setAnimationLoop((now) => {
  pending += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (pending >= STEP) {
    cloth.step(STEP);
    pending -= STEP;
  }
  cloth.update();
  renderer.render(scene, camera);
});

// Open the page with ?gui to tune the cloth live.
if (new URLSearchParams(location.search).has('gui')) {
  import('lil-gui').then(({ default: GUI }) => {
    const gui = new GUI();
    gui.add(settings, 'gravity', 0, 40, 0.5);
    gui.add(settings, 'damping', 0.9, 1, 0.001);
    gui.add(settings, 'air', 0, 20, 0.1);
    gui.add(settings, 'stiffness', 0.05, 1, 0.01);
    gui.add(settings, 'shear', 0, 1, 0.01);
    gui.add(settings, 'bending', 0, 1, 0.01);
    gui.add(settings, 'iterations', 1, 40, 1);
  });
}
