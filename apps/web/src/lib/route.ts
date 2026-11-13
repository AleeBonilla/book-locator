// Rectángulo en el piso, alineado a los ejes: ocupa x..x+w y z..z+d.
export interface Rect { x: number; z: number; w: number; d: number }
export type Point = [number, number]; // [x, z]

// Costo de girar, en celdas: pocas esquinas en vez de una escalera.
const TURN_COST = 0.5;
// Cuánto se busca (en celdas) una celda libre cerca de un extremo bloqueado.
const SNAP_RADIUS = 6;
const DIRS: Point[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Cola de prioridad mínima (montículo binario) sobre pares (prioridad, estado).
function createHeap() {
  const keys: number[] = [];
  const vals: number[] = [];
  return {
    get size() { return keys.length; },
    push(key: number, val: number) {
      let i = keys.length;
      keys.push(key);
      vals.push(val);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (keys[p] <= key) break;
        keys[i] = keys[p];
        vals[i] = vals[p];
        i = p;
      }
      keys[i] = key;
      vals[i] = val;
    },
    pop(): number {
      const top = vals[0];
      const key = keys.pop()!;
      const val = vals.pop()!;
      const n = keys.length;
      if (n > 0) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && keys[c + 1] < keys[c]) c++;
          if (keys[c] >= key) break;
          keys[i] = keys[c];
          vals[i] = vals[c];
          i = c;
        }
        keys[i] = key;
        vals[i] = val;
      }
      return top;
    },
  };
}

// Quita los puntos que están en línea recta entre sus vecinos.
function dropCollinear(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const a = out[out.length - 1];
    if (a && a[0] === p[0] && a[1] === p[1]) continue;
    const b = out[out.length - 2];
    if (b && a && ((b[0] === a[0] && a[0] === p[0]) || (b[1] === a[1] && a[1] === p[1]))) out.pop();
    out.push(p);
  }
  return out;
}

export function findRoute(options: {
  obstacles: Rect[];
  bounds: Rect;
  from: Point;
  to: Point;
  cell?: number;
  clearance?: number;
}): Point[] | null {
  const { obstacles, bounds, from, to, cell = 4, clearance = 4 } = options;
  const cols = Math.ceil(bounds.w / cell);
  const rows = Math.ceil(bounds.d / cell);
  const cx = (i: number) => bounds.x + (i + 0.5) * cell;
  const cz = (j: number) => bounds.z + (j + 0.5) * cell;

  // Se marca cada obstáculo engordado por el margen: un solo pase por rectángulo.
  const blocked = new Uint8Array(cols * rows);
  for (const o of obstacles) {
    const i0 = Math.max(0, Math.ceil((o.x - clearance - bounds.x) / cell - 0.5));
    const i1 = Math.min(cols - 1, Math.floor((o.x + o.w + clearance - bounds.x) / cell - 0.5));
    const j0 = Math.max(0, Math.ceil((o.z - clearance - bounds.z) / cell - 0.5));
    const j1 = Math.min(rows - 1, Math.floor((o.z + o.d + clearance - bounds.z) / cell - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * cols + i] = 1;
  }

  // Celda libre más cercana al punto, o -1.
  const snap = (p: Point): number => {
    const ci = Math.floor((p[0] - bounds.x) / cell);
    const cj = Math.floor((p[1] - bounds.z) / cell);
    let best = -1;
    let bestDist = Infinity;
    for (let j = cj - SNAP_RADIUS; j <= cj + SNAP_RADIUS; j++) {
      for (let i = ci - SNAP_RADIUS; i <= ci + SNAP_RADIUS; i++) {
        if (i < 0 || j < 0 || i >= cols || j >= rows || blocked[j * cols + i]) continue;
        const dist = (cx(i) - p[0]) ** 2 + (cz(j) - p[1]) ** 2;
        if (dist < bestDist) { bestDist = dist; best = j * cols + i; }
      }
    }
    return best;
  };

  const start = snap(from);
  const goal = snap(to);
  if (start < 0 || goal < 0) return null;
  const gi = goal % cols;
  const gj = (goal - gi) / cols;

  // Estado = celda * 5 + dirección con la que se llegó (4 = salida, sin giro).
  const g = new Float64Array(cols * rows * 5).fill(Infinity);
  const prev = new Int32Array(cols * rows * 5).fill(-1);
  const heap = createHeap();
  const h = (i: number, j: number) => Math.abs(i - gi) + Math.abs(j - gj);
  const s0 = start * 5 + 4;
  g[s0] = 0;
  heap.push(h(start % cols, Math.floor(start / cols)), s0);

  let end = -1;
  while (heap.size > 0) {
    const s = heap.pop();
    const c = Math.floor(s / 5);
    const dir = s % 5;
    const i = c % cols;
    const j = (c - i) / cols;
    if (c === goal) { end = s; break; }
    for (let d = 0; d < 4; d++) {
      const ni = i + DIRS[d][0];
      const nj = j + DIRS[d][1];
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows || blocked[nj * cols + ni]) continue;
      const ns = (nj * cols + ni) * 5 + d;
      const cost = g[s] + 1 + (dir !== 4 && dir !== d ? TURN_COST : 0);
      if (cost >= g[ns]) continue;
      g[ns] = cost;
      prev[ns] = s;
      heap.push(cost + h(ni, nj), ns);
    }
  }
  if (end < 0) return null;

  const cells: Point[] = [];
  for (let s = end; s >= 0; s = prev[s]) {
    const c = Math.floor(s / 5);
    cells.push([cx(c % cols), cz(Math.floor(c / cols))]);
  }
  cells.reverse();

  // Los extremos reales casi nunca caen en un centro de celda: un codo por
  // extremo mantiene todos los tramos paralelos a los ejes.
  const first = cells[0];
  const last = cells[cells.length - 1];
  return dropCollinear([from, [first[0], from[1]], ...cells, [last[0], to[1]], to]);
}

// Puntos donde se para una persona para alcanzar un mueble: frente a la mitad
// de cada lado largo. Un lado cuenta solo si el tramo hasta el punto está
// libre (espalda con espalda, el lado de atrás topa con la otra estantería).
export function approachPoints(unit: Rect, obstacles: Rect[], gap = 12): Point[] {
  const alongX = unit.w >= unit.d;
  const mx = unit.x + unit.w / 2;
  const mz = unit.z + unit.d / 2;
  const candidates: [Point, Rect][] = alongX
    ? [
        [[mx, unit.z - gap], { x: mx - 1, z: unit.z - gap, w: 2, d: gap }],
        [[mx, unit.z + unit.d + gap], { x: mx - 1, z: unit.z + unit.d, w: 2, d: gap }],
      ]
    : [
        [[unit.x - gap, mz], { x: unit.x - gap, z: mz - 1, w: gap, d: 2 }],
        [[unit.x + unit.w + gap, mz], { x: unit.x + unit.w, z: mz - 1, w: gap, d: 2 }],
      ];
  const others = obstacles.filter(
    (o) => o !== unit && !(o.x === unit.x && o.z === unit.z && o.w === unit.w && o.d === unit.d),
  );
  return candidates
    .filter(([, s]) =>
      !others.some((o) =>
        s.x < o.x + o.w + 1 && s.x + s.w > o.x - 1 && s.z < o.z + o.d + 1 && s.z + s.d > o.z - 1))
    .map(([p]) => p);
}
