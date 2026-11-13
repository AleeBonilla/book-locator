import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { footprintsOf, parsePathPoints } from './plan-geometry.ts';
import { SALA_GENERAL, matchesPlan, roomObstacles } from './room-sala-general.ts';
import { approachPoints, findRoute, type Rect } from './route.ts';

// Las tres piezas juntas sobre el plano real: la sala modelada a mano tiene
// que calzar con el plano y dejar llegar a todos los muebles. Esta prueba
// encontró una pared del fondo pegada a la última hilera y dos columnas
// delante de un estante.
test('desde la entrada se llega a los 316 muebles del plano de demostración', () => {
  const svg = readFileSync(new URL('../../../../database/demo/plano-sala-general.svg', import.meta.url), 'utf8');
  const figures = [...svg.matchAll(/<path id="loc-([\d-]+)" d="([^"]+)"/g)].map((m) => ({ code: m[1], points: parsePathPoints(m[2])! }));
  const footprints = footprintsOf(figures);
  assert.ok(footprints);
  assert.equal(matchesPlan(footprints), true);

  const obstacles: Rect[] = [...footprints, ...roomObstacles(SALA_GENERAL)];
  const x = Math.min(...SALA_GENERAL.floor.map((r) => r.x));
  const z = Math.min(...SALA_GENERAL.floor.map((r) => r.z));
  const bounds: Rect = {
    x,
    z,
    w: Math.max(...SALA_GENERAL.floor.map((r) => r.x + r.w)) - x,
    d: Math.max(...SALA_GENERAL.floor.map((r) => r.z + r.d)) - z,
  };
  const unreachable = footprints
    .filter((unit) => !approachPoints(unit, obstacles).some((to) => findRoute({ obstacles, bounds, from: SALA_GENERAL.entrance, to })))
    .map((unit) => unit.code);
  assert.deepEqual(unreachable, []);
});
