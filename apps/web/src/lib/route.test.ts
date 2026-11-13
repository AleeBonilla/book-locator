import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approachPoints, findRoute } from './route.ts';
import type { Point, Rect } from './route.ts';

const length = (r: Point[]) =>
  r.slice(1).reduce((s, p, i) => s + Math.abs(p[0] - r[i][0]) + Math.abs(p[1] - r[i][1]), 0);
const isAxisAligned = (r: Point[]) =>
  r.slice(1).every((p, i) => p[0] === r[i][0] || p[1] === r[i][1]);

test('piso abierto: va de A a B con a lo sumo una esquina', () => {
  const route = findRoute({ obstacles: [], bounds: { x: 0, z: 0, w: 300, d: 300 }, from: [10, 10], to: [250, 190] })!;
  assert.ok(route);
  assert.deepEqual(route[0], [10, 10]);
  assert.deepEqual(route[route.length - 1], [250, 190]);
  assert.ok(route.length <= 3, `esquinas de más: ${JSON.stringify(route)}`);
});

test('muro con hueco en un extremo: la ruta pasa por el hueco y respeta el margen', () => {
  const wall: Rect = { x: 0, z: 100, w: 200, d: 10 };
  const clearance = 4;
  const route = findRoute({ obstacles: [wall], bounds: { x: 0, z: 0, w: 300, d: 300 }, from: [10, 50], to: [10, 170], clearance })!;
  assert.ok(route);
  assert.ok(route.some((p) => p[0] > 200), 'no rodea el muro por el hueco');
  for (let k = 1; k < route.length; k++) {
    const [a, b] = [route[k - 1], route[k]];
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let t = 0; t <= steps; t++) {
      const x = a[0] + ((b[0] - a[0]) * t) / steps;
      const z = a[1] + ((b[1] - a[1]) * t) / steps;
      const dist = Math.hypot(
        Math.max(wall.x - x, 0, x - (wall.x + wall.w)),
        Math.max(wall.z - z, 0, z - (wall.z + wall.d)),
      );
      assert.ok(dist >= clearance, `punto (${x}, ${z}) a ${dist} del muro`);
    }
  }
});

test('destino encerrado: no hay ruta', () => {
  const box: Rect[] = [
    { x: 100, z: 100, w: 100, d: 10 },
    { x: 100, z: 190, w: 100, d: 10 },
    { x: 100, z: 110, w: 10, d: 80 },
    { x: 190, z: 110, w: 10, d: 80 },
  ];
  assert.equal(findRoute({ obstacles: box, bounds: { x: 0, z: 0, w: 300, d: 300 }, from: [10, 10], to: [150, 150] }), null);
});

test('todos los tramos son paralelos a los ejes, aun con extremos fuera de la malla', () => {
  const obstacles: Rect[] = [{ x: 50, z: 80, w: 150, d: 12 }, { x: 120, z: 160, w: 12, d: 100 }];
  const cases: [Point, Point][] = [[[13, 57], [251, 203]], [[7, 7], [290, 290]], [[201.5, 33.3], [64.2, 120.9]]];
  for (const [from, to] of cases) {
    const route = findRoute({ obstacles, bounds: { x: 0, z: 0, w: 300, d: 300 }, from, to })!;
    assert.ok(route);
    assert.deepEqual(route[0], from);
    assert.deepEqual(route[route.length - 1], to);
    assert.ok(isAxisAligned(route), JSON.stringify(route));
  }
});

test('extremo dentro de un obstáculo se acerca a la celda libre más cercana', () => {
  const route = findRoute({
    obstacles: [{ x: 100, z: 100, w: 20, d: 20 }],
    bounds: { x: 0, z: 0, w: 300, d: 300 },
    from: [10, 10],
    to: [110, 110],
  });
  assert.ok(route);
});

test('approachPoints: dos muebles espalda con espalda dan un punto cada uno, en lados opuestos', () => {
  const a: Rect = { x: 100, z: 100, w: 21, d: 9 };
  const b: Rect = { x: 100, z: 109, w: 21, d: 9 };
  const pa = approachPoints(a, [a, b]);
  const pb = approachPoints(b, [a, b]);
  assert.deepEqual(pa, [[110.5, 88]]);
  assert.deepEqual(pb, [[110.5, 130]]);
});

test('approachPoints: un mueble suelto da dos puntos', () => {
  const u: Rect = { x: 100, z: 100, w: 21, d: 9 };
  assert.deepEqual(approachPoints(u, [u]), [[110.5, 88], [110.5, 121]]);
});

test('approachPoints: sin lados largos libres no da puntos', () => {
  const u: Rect = { x: 100, z: 100, w: 21, d: 9 };
  const blockers: Rect[] = [{ x: 90, z: 90, w: 40, d: 9 }, { x: 90, z: 109, w: 40, d: 9 }];
  assert.deepEqual(approachPoints(u, [u, ...blockers]), []);
});

test('approachPoints: un mueble más largo en z se aborda por x', () => {
  const u: Rect = { x: 100, z: 100, w: 9, d: 21 };
  assert.deepEqual(approachPoints(u, [u]), [[88, 110.5], [121, 110.5]]);
});

test('sala real: diez filas de dos líneas de 16 estantes con pasillo central', () => {
  const units: Rect[] = [];
  for (let row = 0; row < 10; row++) {
    const z = 60 + row * 54;
    for (const dz of [0, 9]) {
      for (let k = 0; k < 16; k++) {
        const x = 67 + k * 21 + (k >= 8 ? 50 : 0);
        units.push({ x, z: z + dz, w: 21, d: 9 });
      }
    }
  }
  const target = units.find((u) => u.z === 60 + 4 * 54 && u.x === 67 + 2 * 21)!;
  const points = approachPoints(target, units);
  assert.equal(points.length, 1);

  const t0 = performance.now();
  const route = findRoute({ obstacles: units, bounds: { x: 0, z: 0, w: 520, d: 780 }, from: [10, 30], to: points[0] })!;
  console.log(`sala real: ${(performance.now() - t0).toFixed(0)} ms`);
  assert.ok(route);
  assert.ok(isAxisAligned(route));
  const manhattan = Math.abs(points[0][0] - 10) + Math.abs(points[0][1] - 30);
  assert.ok(length(route) <= 1.3 * manhattan, `largo ${length(route)} vs Manhattan ${manhattan}`);
});
