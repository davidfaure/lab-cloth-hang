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

/** Two points that want to stay `length` apart. */
interface Link {
  a: number;
  b: number;
  length: number;
  kind: 'stretch' | 'shear' | 'bend';
}

export class Cloth {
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
    // For now, only the top right corner holds the page. Section 4 gives it both.
    this.free[this.cornerPoints[1]] = 0;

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

  step(dt: number): void {
    const { pos, prev, normals } = this;
    const drag = settings.damping;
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

    for (let n = 0; n < settings.iterations; n++) {
      this.pin();
      this.solve();
    }
    this.pin();
  }

  /** Put the pinned points back where they belong. */
  private pin(): void {
    for (const p of this.cornerPoints) {
      if (!this.free[p]) this.pos.set(this.rest.subarray(p * 3, p * 3 + 3), p * 3);
    }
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
