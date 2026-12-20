import type { PlaneGeometry } from 'three';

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
}
