import type { PlaneGeometry } from 'three';

/** The numbers that make it look like cloth. Section 7 of the tutorial. */
const settings = {
  gravity: 12.6, // units per second²
  damping: 0.985, // share of the velocity kept at each step
  air: 4.5, // per second: how much the air slows the page down across its face
  stiffness: 1, // share of each stretch corrected at each pass
  shear: 0.05, // same, for the diagonals
  bending: 0.15, // same, for the links that resist folding
  iterations: 8, // passes over the links at each step
};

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

/** A top corner: held in place, or loose. */
type Corner = 'held' | 'loose';

export class Cloth {
  readonly corners: [Corner, Corner] = ['held', 'held'];
  /** Seconds the hanging page has barely moved, and whether it stopped for good. */
  private quiet = 0;
  private asleep = false;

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

  /** How many corners are loose. */
  get loose(): number {
    return this.corners.filter((corner) => corner === 'loose').length;
  }

  private wake(): void {
    this.quiet = 0;
    this.asleep = false;
  }

  release(side: 0 | 1): void {
    if (this.corners[side] !== 'held') return;
    this.corners[side] = 'loose';
    this.wake();
    // A small push toward the camera, so the page swings in depth too.
    const c = this.cornerPoints[side] * 3;
    for (let i = 0; i < this.pos.length; i += 3) {
      const d = Math.hypot(this.rest[i] - this.rest[c], this.rest[i + 1] - this.rest[c + 1]);
      this.prev[i + 2] -= 0.02 * Math.exp(-d * d);
    }
  }

  /** Where each corner must be at this step, or null if it's loose. */
  private cornerTargets(): (Vec3 | null)[] {
    return this.corners.map((corner, side) => {
      const i = this.cornerPoints[side] * 3;
      const home: Vec3 = [this.rest[i], this.rest[i + 1], this.rest[i + 2]];
      return corner === 'held' ? home : null;
    });
  }

  step(dt: number): void {
    if (this.asleep) return;
    const { pos, prev, normals } = this;
    const drag = settings.damping * (this.quiet > QUIET_TIME ? 0.9 : 1);
    const fall = settings.gravity * dt * dt;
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
        pos[k] += velocity;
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
