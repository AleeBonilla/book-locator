// Rectángulo en el piso, alineado a los ejes: ocupa x..x+w y z..z+d.
export interface Footprint { code: string; x: number; z: number; w: number; d: number }
type Figure = { code: string; points: [number, number][] };

// Seno máximo de la desviación de una arista respecto a un eje. El plano de
// demostración se desvía hasta ~0,75° (sin ≈ 0,013); esto deja margen sin
// aceptar un paralelogramo que de verdad no sea un rectángulo.
const AXIS_TOLERANCE = 0.035;

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)/g;

// Solo M L H V Z (absolutos y relativos): lo que dibujan Figma e Inkscape para
// un polígono. Curvas, arcos o varios subtrazados devuelven null.
export function parsePathPoints(d: string): [number, number][] | null {
  const points: [number, number][] = [];
  let x = 0;
  let y = 0;
  let closed = false;
  const segments = [...d.trim().matchAll(/([A-Za-z])([^A-Za-z]*)/g)];
  // Si hay texto antes del primer comando, los segmentos no cubren todo el trazo.
  if (segments.length === 0 || !/^[A-Za-z]/.test(d.trim())) return null;

  for (const [, cmd, args] of segments) {
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    if (!'MLHVZ'.includes(upper) || closed) return null;
    if (args.replace(NUMBER, '').replace(/[\s,]/g, '') !== '') return null;
    const n = (args.match(NUMBER) ?? []).map(Number);

    if (upper === 'Z') {
      if (n.length) return null;
      closed = true;
    } else if (upper === 'H' || upper === 'V') {
      if (!n.length) return null;
      for (const v of n) {
        if (upper === 'H') x = rel ? x + v : v;
        else y = rel ? y + v : v;
        points.push([x, y]);
      }
    } else {
      // M/L llevan pares; los pares extra de un M cuentan como L.
      if (!n.length || n.length % 2) return null;
      // Un M que no abre el trazo es un segundo subtrazado.
      if (upper === 'M' && points.length) return null;
      for (let i = 0; i < n.length; i += 2) {
        // El primer M relativo se toma como absoluto (así lo define SVG).
        x = rel && points.length ? x + n[i] : n[i];
        y = rel && points.length ? y + n[i + 1] : n[i + 1];
        points.push([x, y]);
      }
    }
  }

  const first = points[0];
  const last = points[points.length - 1];
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();
  return points.length >= 3 ? points : null;
}

// Proyección inversa de la isométrica del plano (y apunta hacia abajo).
const toFloor = (x: number, y: number): [number, number] => [y + x / Math.sqrt(3), y - x / Math.sqrt(3)];

// Todo o nada: si una figura no es un rectángulo, o los códigos se pisan, el
// llamador se queda en 2D antes que mostrar un resultado sin figura.
export function footprintsOf(figures: Figure[]): Footprint[] | null {
  if (!figures.length) return null;
  const codes = figures.map((f) => f.code);
  if (new Set(codes).size !== codes.length) return null;
  // Una figura dibujada alrededor de sus hijas taparía a las hijas.
  if (codes.some((c) => codes.some((o) => o.startsWith(c + '-')))) return null;

  const out: Footprint[] = [];
  for (const { code, points } of figures) {
    if (points.length !== 4) return null;
    const q = points.map(([x, y]) => toFloor(x, y));
    for (let i = 0; i < 4; i++) {
      const [ax, az] = q[i];
      const [bx, bz] = q[(i + 1) % 4];
      const len = Math.hypot(bx - ax, bz - az);
      if (len === 0 || Math.min(Math.abs(bx - ax), Math.abs(bz - az)) / len > AXIS_TOLERANCE) return null;
    }
    const xs = q.map((p) => p[0]);
    const zs = q.map((p) => p[1]);
    const x = Math.min(...xs);
    const z = Math.min(...zs);
    out.push({ code, x, z, w: Math.max(...xs) - x, d: Math.max(...zs) - z });
  }
  return out;
}

// Recibe el SVG ya limpiado por DOMPurify y serializado como HTML, por eso se
// lee con el parser HTML y no con el XML.
export function readFigures(svg: string): Figure[] | null {
  const root = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg');
  if (!root) return null;
  const figures: Figure[] = [];
  for (const el of root.querySelectorAll('[id^="loc-"]')) {
    const tag = el.tagName.toLowerCase();
    // Con transform (atributo o style), un svg anidado, un symbol o un use, la
    // posición dibujada ya no es la de los puntos.
    for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) {
      if (n.hasAttribute('transform') || /transform/i.test(n.getAttribute('style') ?? '')) return null;
      if (n !== el && n !== root && ['svg', 'symbol', 'use'].includes(n.tagName.toLowerCase())) return null;
    }
    let points: [number, number][] | null;
    if (tag === 'path') points = parsePathPoints(el.getAttribute('d') ?? '');
    else if (tag === 'polygon') points = parsePathPoints('M' + (el.getAttribute('points') ?? '') + 'Z');
    else return null;
    if (!points) return null;
    figures.push({ code: el.id.slice(4), points });
  }
  return figures;
}

export function planGeometry(svg: string): Footprint[] | null {
  const figures = readFigures(svg);
  return figures && footprintsOf(figures);
}
