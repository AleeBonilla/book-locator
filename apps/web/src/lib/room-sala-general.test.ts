import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesPlan, roomObstacles, SALA_GENERAL } from './room-sala-general.ts';

const dentro = (r: { x: number; z: number; w: number; d: number }, [px, pz]: [number, number]) =>
  px > r.x && px < r.x + r.w && pz > r.z && pz < r.z + r.d;
const obstaculos = roomObstacles(SALA_GENERAL);
const bloqueado = (p: [number, number]) => obstaculos.some((r) => dentro(r, p));

test('la puerta de la entrada y 10 unidades hacia adentro son transitables', () => {
  assert.equal(bloqueado(SALA_GENERAL.entrance), false);
  assert.equal(bloqueado([585, 336]), false);
});

test('alfombra y losas no son obstáculos; un sofá y un banco de escritorio sí', () => {
  // sobre la alfombra, entre exhibidores (z 266..308 de a 21, ancho 20): punto libre de exhibidor
  assert.equal(bloqueado([480, 287]), false);
  assert.equal(bloqueado([700, 0]), false); // solo losa
  assert.equal(bloqueado([478, 240]), true); // asiento de un sofá rojo
  assert.equal(bloqueado([700, 252]), true); // tablero del banco de 3 módulos (x 695..806)
});

test('toda caja tiene números finitos, tamaños positivos y cae dentro del piso + 5', () => {
  const xs = SALA_GENERAL.floor.flatMap((r) => [r.x, r.x + r.w]);
  const zs = SALA_GENERAL.floor.flatMap((r) => [r.z, r.z + r.d]);
  const [x0, x1, z0, z1] = [Math.min(...xs) - 5, Math.max(...xs) + 5, Math.min(...zs) - 5, Math.max(...zs) + 5];
  for (const b of SALA_GENERAL.boxes) {
    for (const n of [b.x, b.y, b.z, b.w, b.h, b.d]) assert.ok(Number.isFinite(n), JSON.stringify(b));
    assert.ok(b.w > 0 && b.h > 0 && b.d > 0, JSON.stringify(b));
    assert.ok(b.x - b.w / 2 >= x0 && b.x + b.w / 2 <= x1 && b.z - b.d / 2 >= z0 && b.z + b.d / 2 <= z1, JSON.stringify(b));
  }
});

const rects = (n: number, dx = 0) =>
  Array.from({ length: n }, (_, i) => ({
    x: (i === 0 ? 366 : i === 1 ? 775 - 10 : 500) + dx,
    z: i === 2 ? -334 : i === 3 ? 182 - 10 : 0,
    w: 10, d: 10,
  }));

test('matchesPlan: vacío no coincide, desplazado 50 no coincide, el plano real sí', () => {
  assert.equal(matchesPlan([]), false);
  assert.equal(matchesPlan(rects(316, 50)), false);
  assert.equal(matchesPlan(rects(316)), true);
  assert.equal(matchesPlan(rects(315)), false);
});

test('sofá con giro −π/2 en (554, 300): el respaldo queda al +x del asiento', () => {
  // Local: respaldo en (0, −7.5), 34 x 5. three.js con giro −π/2 manda (dx, dz) a (−dz, dx):
  // (0, −7.5) -> (+7.5, 0), y el tamaño se intercambia: 5 en x, 34 en z.
  // Centro esperado: x = 554 + 7.5 = 561.5, z = 300, y = 15.
  const respaldo = SALA_GENERAL.boxes.find((b) => b.x === 561.5 && b.z === 300 && b.y === 15);
  assert.ok(respaldo);
  assert.deepEqual([respaldo.w, respaldo.h, respaldo.d], [5, 12, 34]);
});
