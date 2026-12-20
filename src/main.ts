import { settings } from './cloth';
import { createDemo, type DemoOptions } from './demo';
import './style.css';

/** The demos of the tutorial, one build each: npm run build:demos. */
const variants: Record<string, DemoOptions & { settings?: Partial<typeof settings> }> = {
  grid: { wireframe: true, fall: false, settings: { bending: 0, air: 0 } },
  hang: { fall: false },
  fall: { hanging: true },
  bending: { hanging: true, fall: false },
};

const params = new URLSearchParams(location.search);
const name = params.get('demo') ?? import.meta.env.MODE;
const variant = variants[name] ?? {};
Object.assign(settings, variant.settings);

// One WebGL context per demo, and a page can hold several demos: only the ones on screen live.
// Inside an iframe, the observer looks at the parent page's viewport.
let demo: ReturnType<typeof createDemo> | null = null;
new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && !demo) demo = createDemo(document.body, variant);
  if (!entry.isIntersecting && demo) {
    demo.destroy();
    demo = null;
  }
}).observe(document.documentElement);

if (name === 'bending') {
  import('./bending').then(({ bendingControls }) => bendingControls(document.body));
}

// Open the page with ?gui to tune the cloth live.
if (params.has('gui')) {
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
