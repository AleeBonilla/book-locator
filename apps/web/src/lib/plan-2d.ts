import type { Footprint } from './plan-geometry.ts';
import { SALA_GENERAL, matchesPlan } from './room-sala-general.ts';
import type { Point } from './route.ts';
import { BACKGROUND, ROUTE, WOOD } from './scene-colors.ts';

// Alto de los muebles en la vista 3D: decide qué se pinta encima de qué.
const SHELF_TOP = 42;
const FLOOR = 0xdbe6e1;
const MARGIN = 40;

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const n = (value: number) => Math.round(value * 10) / 10;

// Plano 2D de la sala con los colores de la vista 3D: la misma sala vista
// desde arriba. Cada mueble lleva id="loc-<código>", como en el plano
// original, así MapCanvas lo marca y lo encuadra sin cambios.
// Con `route`, dibuja encima el camino punteado desde la entrada, con una
// flecha al final que apunta al mueble.
export function flatPlanSvg(footprints: Footprint[], route?: Point[] | null): string {
  const room = matchesPlan(footprints) ? SALA_GENERAL : null;
  const shapes: { top: number; svg: string }[] = footprints.map((f) => ({
    top: SHELF_TOP,
    svg: `<rect id="loc-${f.code}" x="${n(f.x)}" y="${n(f.z)}" width="${n(f.w)}" height="${n(f.d)}" fill="${css(WOOD)}" stroke="#9a7b52" stroke-width="0.5"/>`,
  }));
  for (const b of room?.boxes ?? []) {
    const paint = `fill="${css(b.color)}"${b.opacity === undefined ? '' : ` fill-opacity="${b.opacity}"`}`;
    shapes.push({
      top: b.y + b.h / 2,
      svg:
        b.shape === 'sphere'
          ? `<ellipse cx="${n(b.x)}" cy="${n(b.z)}" rx="${n(b.w / 2)}" ry="${n(b.d / 2)}" ${paint}/>`
          : `<rect x="${n(b.x - b.w / 2)}" y="${n(b.z - b.d / 2)}" width="${n(b.w)}" height="${n(b.d)}" ${paint}/>`,
    });
  }
  // Como desde arriba: lo más alto tapa a lo más bajo.
  shapes.sort((a, b) => a.top - b.top);

  const rects = room ? room.floor : footprints.map((f) => ({ x: f.x - MARGIN, z: f.z - MARGIN, w: f.w + 2 * MARGIN, d: f.d + 2 * MARGIN }));
  const x = Math.min(...rects.map((r) => r.x));
  const z = Math.min(...rects.map((r) => r.z));
  const w = Math.max(...rects.map((r) => r.x + r.w)) - x;
  const d = Math.max(...rects.map((r) => r.z + r.d)) - z;
  // Sin el archivo de la sala, el piso es una sola losa bajo los muebles.
  const floor = room ? '' : `<rect x="${n(x)}" y="${n(z)}" width="${n(w)}" height="${n(d)}" fill="${css(FLOOR)}"/>`;
  return (
    // data-sala: MapCanvas encuadra el plano completo, no solo los muebles.
    `<svg xmlns="http://www.w3.org/2000/svg" data-sala viewBox="${n(x)} ${n(z)} ${n(w)} ${n(d)}">` +
    // Fondo más allá del piso, para cuando el plano se aleja o se desplaza.
    `<rect x="${n(x - 5000)}" y="${n(z - 5000)}" width="${n(w + 10000)}" height="${n(d + 10000)}" fill="${css(BACKGROUND)}"/>` +
    floor +
    shapes.map((s) => s.svg).join('') +
    (route ? routeSvg(route, footprints) : '') +
    '</svg>'
  );
}

function routeSvg(route: Point[], footprints: Footprint[]): string {
  const [ex, ez] = route[route.length - 1];
  // El mueble más cercano al final del camino es el destino.
  const goal = footprints.reduce((a, b) => (Math.hypot(b.x + b.w / 2 - ex, b.z + b.d / 2 - ez) < Math.hypot(a.x + a.w / 2 - ex, a.z + a.d / 2 - ez) ? b : a));
  const angle = (Math.atan2(goal.z + goal.d / 2 - ez, goal.x + goal.w / 2 - ex) * 180) / Math.PI;
  const [sx, sz] = route[0];
  return (
    // La clase anima el punteado para que avance hacia el mueble (MapCanvas.css).
    `<polyline class="plano-camino" points="${route.map(([x, z]) => `${n(x)},${n(z)}`).join(' ')}" fill="none" stroke="${css(ROUTE)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="0.1 6.9"/>` +
    `<circle cx="${n(sx)}" cy="${n(sz)}" r="4" fill="${css(ROUTE)}" stroke="#fff" stroke-width="1.2"/>` +
    `<path d="M7 0L-4 -5.5L-4 5.5Z" transform="translate(${n(ex)} ${n(ez)}) rotate(${n(angle)})" fill="${css(ROUTE)}"/>`
  );
}
