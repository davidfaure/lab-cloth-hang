import * as THREE from 'three';
import imageUrl from './assets/gallery-1.webp';
import { Cloth } from './cloth';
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

// 3. The simulation runs at a fixed step, whatever the screen's refresh rate.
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
