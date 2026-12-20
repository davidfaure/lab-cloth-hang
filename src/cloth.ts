import type { PlaneGeometry } from 'three';

/**
 * The numbers that make it look like cloth. Section 7 of the tutorial.
 * Defaults taken from the portfolio's cloth, converted to this page (3 units tall).
 */
export const settings = {
  gravity: 12.6, // units per second²
  damping: 0.985, // share of the velocity kept at each step
  air: 4.5, // per second: how much the air slows the page down across its face
  stiffness: 1, // share of each stretch corrected at each pass
  shear: 0.05, // same, for the diagonals
  bending: 0.15, // same, for the links that resist folding
  iterations: 8, // passes over the links at each step
};

/** Seconds for a loose corner to travel back to its place, and how far it lifts on the way. */
const REHANG_TIME = 1.15;
const REHANG_LIFT = 0.3;
/** Seconds for the page to lie flat once both corners are held. */
const SETTLE_TIME = 1.2;
/** A page coming back from above: falls for CATCH seconds, bounces until DROP_END. */
const CATCH = 0.76;
const DROP_END = 1.45;

/**
 * A hanging page never quite stops: the links keep nudging each other. Once it
 * barely moves for a while, it gets braked harder, then sleeps until the next click.
 */
const QUIET_SPEED = 0.3; // units per second
const QUIET_TIME = 0.5; // seconds below QUIET_SPEED before the extra brake
const SLEEP_SPEED = 0.05; // units per second: under this, the eye sees no motion

type Vec3 = [number, number, number];
/** Two points that want to stay `length` apart. */
interface Link {
  a: number;
  b: number;
  length: number;
  kind: 'stretch' | 'shear' | 'bend';
}
/** A top corner: held in place, loose, or on its way back since `start`. */
type Corner = 'held' | 'loose' | { from: Vec3; start: number };

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export class Cloth {
  readonly corners: [Corner, Corner] = ['held', 'held'];
  /** Seconds the hanging page has barely moved, and whether it stopped for good. */
  private quiet = 0;
  private asleep = false;
  private settingsKey = '';
  private time = 0;
  /** When both corners were last held. -Infinity: flat from the start. */
  private heldSince = -Infinity;
  /** A new page dropping in from `height` above, since `start`. */
  private drop: { start: number; height: number } | null = null;

  private readonly pos: Float32Array; // where each point is
  private readonly prev: Float32Array; // where it was one step ago
  private readonly rest: Float32Array; // where it sits when the page is flat
  private readonly normals: Float32Array; // which way each point faces
  private readonly free: Float32Array; // 1 if the point can move, 0 if pinned
  private readonly links: Link[] = [];
  private readonly cornerPoints: [number, number];

  constructor(private readonly geometry: PlaneGeometry) {
    const { widthSegments: cols, heightSegments: rows } = geometry.parameters;
    this.pos = geometry.attributes.position.array as Float32Array;
    this.normals = geometry.attributes.normal.array as Float32Array;
    this.prev = this.pos.slice();
    this.rest = this.pos.slice();
    this.free = new Float32Array(this.pos.length / 3).fill(1);
    // PlaneGeometry lists its vertices row by row, from the top left.
    const id = (x: number, y: number) => y * (cols + 1) + x;
    this.cornerPoints = [id(0, 0), id(cols, 0)];

    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= cols; x++) {
        if (x < cols) this.link(id(x, y), id(x + 1, y), 'stretch');
        if (y < rows) this.link(id(x, y), id(x, y + 1), 'stretch');
        if (x < cols && y < rows) {
          this.link(id(x, y), id(x + 1, y + 1), 'shear');
          this.link(id(x + 1, y), id(x, y + 1), 'shear');
        }
        if (x < cols - 1) this.link(id(x, y), id(x + 2, y), 'bend');
        if (y < rows - 1) this.link(id(x, y), id(x, y + 2), 'bend');
      }
    }
  }

  private link(a: number, b: number, kind: Link['kind']): void {
    const { rest } = this;
    const length = Math.hypot(rest[b * 3] - rest[a * 3], rest[b * 3 + 1] - rest[a * 3 + 1]);
    this.links.push({ a, b, length, kind });
  }

  /** How many corners are loose: 0, 1, or 2 when the page is falling. */
  get loose(): number {
    return this.corners.filter((corner) => corner === 'loose').length;
  }

  /** A corner travelling back, or a page dropping in: clicks wait. */
  get busy(): boolean {
    return this.drop !== null || this.corners.some((corner) => typeof corner === 'object');
  }

  /** The highest point of the page. */
  get top(): number {
    let top = -Infinity;
    for (let i = 1; i < this.pos.length; i += 3) top = Math.max(top, this.pos[i]);
    return top;
  }

  private wake(): void {
    this.quiet = 0;
    this.asleep = false;
  }

  release(side: 0 | 1): void {
    if (this.corners[side] !== 'held') return;
    this.corners[side] = 'loose';
    this.wake();
    this.heldSince = Infinity;
    // A small push toward the camera, so the page swings in depth too.
    const c = this.cornerPoints[side] * 3;
    for (let i = 0; i < this.pos.length; i += 3) {
      const d = Math.hypot(this.rest[i] - this.rest[c], this.rest[i + 1] - this.rest[c + 1]);
      this.prev[i + 2] -= 0.02 * Math.exp(-d * d);
    }
  }

  rehang(): void {
    this.wake();
    this.corners.forEach((corner, side) => {
      if (corner !== 'loose') return;
      const i = this.cornerPoints[side] * 3;
      const from: Vec3 = [this.pos[i], this.pos[i + 1], this.pos[i + 2]];
      this.corners[side] = { from, start: this.time };
    });
  }

  /** The page has fallen: a flat one comes back from `height` above, held by both corners. */
  comeBack(height: number): void {
    this.wake();
    for (let i = 0; i < this.pos.length; i++) {
      this.pos[i] = this.rest[i] + (i % 3 === 1 ? height : 0);
    }
    this.prev.set(this.pos);
    this.corners[0] = this.corners[1] = 'held';
    this.drop = { start: this.time, height };
    this.heldSince = this.time + CATCH + 0.16;
  }

  /** Where the corners hang: lowered while the page drops in, and a bit closer together. */
  private anchor(): { y: number; near: number } {
    if (!this.drop) return { y: 0, near: 1 };
    const t = this.time - this.drop.start;
    if (t >= DROP_END) {
      this.drop = null;
      return { y: 0, near: 1 };
    }
    const near = 1 - 0.05 * (1 - smoothstep((t - CATCH + 0.04) / 0.28));
    if (t < CATCH) return { y: this.drop.height * (1 - (t / CATCH) ** 2), near };
    const u = t - CATCH;
    return { y: -0.21 * Math.exp(-5.5 * u) * Math.sin(10 * u), near };
  }

  /** Where each corner must be at this step, or null if it's loose. */
  private cornerTargets(): (Vec3 | null)[] {
    const { y, near } = this.anchor();
    return this.corners.map((corner, side) => {
      const i = this.cornerPoints[side] * 3;
      const home: Vec3 = [this.rest[i] * near, this.rest[i + 1] + y, this.rest[i + 2]];
      if (corner === 'loose') return null;
      if (corner === 'held') return home;
      const t = Math.min(1, (this.time - corner.start) / REHANG_TIME);
      if (t === 1) {
        this.corners[side] = 'held';
        if (!this.loose) this.heldSince = this.time;
      }
      const e = easeOut(t);
      return [
        corner.from[0] + (home[0] - corner.from[0]) * e,
        corner.from[1] + (home[1] - corner.from[1]) * e,
        corner.from[2] + (home[2] - corner.from[2]) * e + Math.sin(Math.PI * t) * REHANG_LIFT,
      ];
    });
  }

  step(dt: number): void {
    this.time += dt;
    // A setting changed in ?gui: wake the page so the change shows.
    const key = Object.values(settings).join();
    if (key !== this.settingsKey) {
      this.settingsKey = key;
      this.wake();
    }
    if (this.asleep) return;
    const { pos, prev, rest, normals } = this;

    // 0 while a corner hangs, then up to 1 as the page settles back.
    const settle = smoothstep((this.time - this.heldSince) / SETTLE_TIME);
    const drag = settings.damping * (1 - settle) * (this.quiet > QUIET_TIME ? 0.9 : 1);
    // A page dropping in falls exactly as fast as its corners.
    const falling = this.drop && this.time - this.drop.start < CATCH;
    const gravity = falling ? (2 * this.drop!.height) / CATCH ** 2 : settings.gravity;
    const fall = gravity * (1 - settle) * dt * dt;
    const air = Math.min(1, settings.air * dt);

    // Verlet: the velocity is the distance travelled during the last step.
    for (let i = 0; i < pos.length; i += 3) {
      // The air brakes what moves across the page, not what slides along it.
      const across =
        (pos[i] - prev[i]) * normals[i] +
        (pos[i + 1] - prev[i + 1]) * normals[i + 1] +
        (pos[i + 2] - prev[i + 2]) * normals[i + 2];
      for (let k = i; k < i + 3; k++) {
        const velocity = (pos[k] - prev[k] - normals[k] * across * air) * drag;
        prev[k] = pos[k];
        pos[k] += velocity + (rest[k] - pos[k]) * settle * 0.1;
      }
      pos[i + 1] -= fall;
    }

    const targets = this.cornerTargets();
    targets.forEach((target, side) => (this.free[this.cornerPoints[side]] = target ? 0 : 1));
    for (let n = 0; n < settings.iterations; n++) {
      this.pin(targets);
      this.solve();
    }
    this.pin(targets);

    if (this.loose === 1) {
      const speed = this.maxMove() / dt;
      this.quiet = speed < QUIET_SPEED ? this.quiet + dt : 0;
      if (this.quiet > QUIET_TIME && speed < SLEEP_SPEED) this.asleep = true;
    } else {
      this.quiet = 0;
    }
  }

  /** The longest way a point went, on one axis, during the last step. */
  private maxMove(): number {
    let max = 0;
    for (let i = 0; i < this.pos.length; i++) max = Math.max(max, Math.abs(this.pos[i] - this.prev[i]));
    return max;
  }

  private pin(targets: (Vec3 | null)[]): void {
    targets.forEach((target, side) => {
      if (target) this.pos.set(target, this.cornerPoints[side] * 3);
    });
  }

  /** Pull every link back toward its rest length. */
  private solve(): void {
    const { pos, free } = this;
    const stiffness = { stretch: settings.stiffness, shear: settings.shear, bend: settings.bending };
    for (const { a, b, length, kind } of this.links) {
      const wa = free[a];
      const wb = free[b];
      if (wa + wb === 0) continue;
      const dx = pos[b * 3] - pos[a * 3];
      const dy = pos[b * 3 + 1] - pos[a * 3 + 1];
      const dz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const d = Math.hypot(dx, dy, dz) || 1e-6;
      // Share of the gap to close, split between the two ends that can move.
      const k = ((d - length) / d / (wa + wb)) * stiffness[kind];
      pos[a * 3] += dx * k * wa;
      pos[a * 3 + 1] += dy * k * wa;
      pos[a * 3 + 2] += dz * k * wa;
      pos[b * 3] -= dx * k * wb;
      pos[b * 3 + 1] -= dy * k * wb;
      pos[b * 3 + 2] -= dz * k * wb;
    }
  }

  /** Send the new positions to the GPU, and update the normals for the light and the air. */
  update(): void {
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
