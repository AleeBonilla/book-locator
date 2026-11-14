import type { Footprint } from './plan-geometry.ts';
import { SALA_GENERAL, matchesPlan, roomObstacles } from './room-sala-general.ts';
import { approachPoints, findRoute, type Point, type Rect } from './route.ts';

const lengthOf = (route: Point[]) => route.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - route[i - 1][0], p[1] - route[i - 1][1]) : 0), 0);

// Camino desde la entrada hasta el mueble indicado: el más corto de los que
// llegan a alguno de sus lados largos. Lo usan la vista 3D y el plano 2D.
// null si el plano no es el de la sala modelada (la entrada sale de ahí).
export function routeFromEntrance(footprints: Footprint[], code: string | undefined): Point[] | null {
  const unit = footprints.find((f) => f.code === code);
  if (!unit || !matchesPlan(footprints)) return null;
  const obstacles: Rect[] = [...footprints, ...roomObstacles(SALA_GENERAL)];
  const x = Math.min(...SALA_GENERAL.floor.map((r) => r.x));
  const z = Math.min(...SALA_GENERAL.floor.map((r) => r.z));
  const bounds: Rect = { x, z, w: Math.max(...SALA_GENERAL.floor.map((r) => r.x + r.w)) - x, d: Math.max(...SALA_GENERAL.floor.map((r) => r.z + r.d)) - z };
  let best: Point[] | null = null;
  for (const to of approachPoints(unit, obstacles)) {
    const route = findRoute({ obstacles, bounds, from: SALA_GENERAL.entrance, to });
    if (route && (!best || lengthOf(route) < lengthOf(best))) best = route;
  }
  if (!best) return null;
  // Los codos de los extremos pueden dejar tramos de largo casi cero.
  const clean = best.filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) >= 1.5);
  return clean.length >= 2 ? clean : null;
}
