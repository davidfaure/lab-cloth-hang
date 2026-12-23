# Cloth hang

One image held by its two top corners. Click a corner and it lets go: the page hangs from the other one and swings like cloth. Let go of both and it falls, then a new one drops in. A small Verlet cloth in Three.js, no physics library. Tutorial: [davidfaure.eu/lab/cloth-hang](https://davidfaure.eu/lab/cloth-hang).

## Branches

| Branch   | What it adds                                           |
| -------- | ------------------------------------------------------ |
| `step-1` | The scene: one plane, one image                        |
| `step-2` | The plane becomes a grid of points and links           |
| `step-3` | The simulation: the page hangs from one corner         |
| `step-4` | Both corners held, a click lets one go                 |
| `step-5` | The corner travels back, the page lies flat            |
| `step-6` | Both corners loose: the page falls, a new one drops in |
| `step-7` | The settings, tunable live with `?gui`                 |
| `main`   | Ready for production: tap, reduced motion, `destroy()` |

Each branch builds on the one before. Compare two steps:

```bash
git diff step-2 step-3
git diff step-7 main
```

## How it works

- The page is a grid of points joined by links: to the next point in its row and column, across the diagonals, and to the point after next, which resists folding.
- Each step, every point keeps its speed (Verlet: the speed is `pos - prev`), the air slows down what moves across the page, and gravity pulls. Then every link pulls its two points back to the right length, 8 times over.
- A corner is held when its point can't move (`free` at `0`). Letting go is setting it back to `1`. The simulation runs at a fixed 120 steps per second, whatever the screen does.

On `step-7` and `main`, add `?gui` to the address to tune the cloth live (`settings` in `src/cloth.ts`).

## Frame

The title, branch and links around the demo live in `src/frame/` and aren't part of the effect. The text is in `src/frame/config.ts`, the branch comes from git when Vite starts, and the frame hides itself when the demo is embedded in an iframe.

## Getting started

```bash
npm install
npm run dev
```

On `main`, `npm run build:demos` builds the five demos of the tutorial, one folder each in `dist/`.

## Image

The image is the first one from my Codrops tutorial, [Creating a Smooth Horizontal Parallax Gallery: From DOM to WebGL](https://tympanus.net/codrops/2026/02/19/creating-a-smooth-horizontal-parallax-gallery-from-dom-to-webgl/).

## Stack

- TypeScript
- Vite
- Three.js
- lil-gui (`?gui`, from `step-7`)
