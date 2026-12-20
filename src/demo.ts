import * as THREE from 'three';
import imageUrl from './assets/gallery-1.webp';
import { Cloth } from './cloth';

const WIDTH = 2.25;
const HEIGHT = 3;
const STEP = 1 / 120;

export interface DemoOptions {
  /** Show the grid instead of the image. */
  wireframe?: boolean;
  /** Start with the left corner loose and the page hanging still. */
  hanging?: boolean;
  /** Let the second corner go too, so the page falls. */
  fall?: boolean;
}

/** The whole demo in one element. Call destroy() before removing it. */
export function createDemo(root: HTMLElement, options: DemoOptions = {}) {
  const { wireframe = false, hanging = false, fall = true } = options;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(hover: none)');
  const listeners = new AbortController();
  const { signal } = listeners;

  // 1. The scene: a black background, one plane, one image.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  root.appendChild(renderer.domElement);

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
  const material = wireframe
    ? new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 })
    : new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide });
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
  addEventListener('resize', resize, { signal });

  // 4. Click or tap near a top corner to let it go, again to hang it back.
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
    const canRelease = fall || !cloth.loose;
    if (side !== null && canRelease && cloth.corners[side] === 'held') return () => cloth.release(side);
    return cloth.loose ? () => cloth.rehang() : null;
  }

  /** Run the simulation for `seconds` in one go: the page lands in its final pose, no swing. */
  function skip(seconds: number): void {
    for (let t = 0; t < seconds; t += STEP) {
      cloth.step(STEP);
      cloth.update();
    }
  }

  const canvas = renderer.domElement;
  canvas.addEventListener(
    'click',
    (e) => {
      const run = action(e.clientX, e.clientY);
      if (!run) return;
      run();
      if (reduced.matches) skip(4);
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => (canvas.style.cursor = action(e.clientX, e.clientY) ? 'pointer' : ''),
    { signal },
  );

  if (hanging) {
    cloth.release(0);
    skip(6);
  }

  // What to do next, under the page. Kept as is while something moves.
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.setAttribute('aria-live', 'polite');
  root.appendChild(hint);
  let hintText = '';
  let hintTimer = 0;

  function nextHint(): string | null {
    if (cloth.busy) return null;
    const verb = touch.matches ? 'Tap' : 'Click';
    if (cloth.loose === 2) return cloth.top > -halfView() ? null : `${verb} anywhere to hang it back.`;
    if (cloth.loose === 1) return fall ? `${verb} the other corner to let it fall.` : `${verb} anywhere to hang it back.`;
    return `${verb} a top corner to unpin it.`;
  }

  function updateHint(): void {
    const text = nextHint();
    if (text === null || text === hintText) return;
    const first = !hintText;
    hintText = text;
    clearTimeout(hintTimer);
    hint.classList.add('hint--out');
    hintTimer = window.setTimeout(() => {
      hint.textContent = text;
      hint.classList.remove('hint--out');
    }, first ? 0 : 250);
  }

  // The simulation runs at a fixed step, whatever the screen's refresh rate.
  // Frame times only, never performance.now(): in an iframe the two clocks can start
  // a minute apart, and the page would wait that minute before it moves.
  let last = -1;
  let pending = 0;

  function frame(now: number): void {
    // With reduced motion, skip() already moved the page to its final pose: it stays still.
    const elapsed = last < 0 ? 0 : (now - last) / 1000;
    pending = reduced.matches ? 0 : pending + Math.min(0.1, elapsed);
    last = now;
    while (pending >= STEP) {
      cloth.step(STEP);
      pending -= STEP;
    }
    cloth.update();
    updateHint();
    renderer.render(scene, camera);
  }

  // Nothing to compute while the tab is hidden.
  function play(): void {
    last = -1;
    renderer.setAnimationLoop(document.hidden ? null : frame);
  }
  document.addEventListener('visibilitychange', play, { signal });
  play();

  return {
    destroy(): void {
      listeners.abort();
      clearTimeout(hintTimer);
      renderer.setAnimationLoop(null);
      geometry.dispose();
      material.dispose();
      texture.dispose();
      // Hand the context back now, not whenever the garbage collector passes.
      renderer.forceContextLoss();
      renderer.dispose();
      canvas.remove();
      hint.remove();
    },
  };
}
