import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Footprint } from '../lib/plan-geometry.ts';
import { SALA_GENERAL, matchesPlan, roomObstacles } from '../lib/room-sala-general.ts';
import { approachPoints, findRoute, type Point, type Rect } from '../lib/route.ts';
import { BACKGROUND, BOOKS, FOUND, NEIGHBOR, ROUTE, ROUTE_TRACK, WOOD } from '../lib/scene-colors.ts';
import { CONTROLS_HEIGHT, type Insets, type MapHighlight } from './MapCanvas.tsx';
import './MapCanvas.css';

interface Props {
  footprints: Footprint[];
  // Anaqueles por figura (/search/structure); 0 o ausente = bloque cerrado.
  shelfCounts: Record<string, number>;
  highlights: MapHighlight[];
  getInsets: () => Insets;
  // Cambia con cada búsqueda: dispara el encuadre del resultado.
  focusKey: number;
  // No se pudo iniciar WebGL o se perdió el contexto: la página muestra el 2D.
  onFallback: () => void;
  // Vista 2D: la misma sala sin perspectiva, como el plano isométrico, que se
  // arrastra para desplazarla y se gira de a cuartos de vuelta.
  flat?: boolean;
  // Botones extra al final de los controles (el cambio 2D/3D).
  children?: ReactNode;
}

type View = 'todo' | 'camino' | 'resultado';

// El plano no trae alturas: todos los muebles miden lo mismo.
const ALTO = 42;
// Cada cuánto cambia el libro encendido del anaquel buscado.
const SHUFFLE_MS = 450;

// Generador pseudoaleatorio con semilla (mulberry32): los libros de un mueble
// salen iguales en cada visita.
function seeded(text: string): () => number {
  let a = 0;
  for (const ch of text) a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const GROSOR = 0.7;
const FOV = 30;
const ANIMATION_MS = 600;
const MARGEN_PISO = 40;
const MIN_DISTANCE = 90;
const MAX_DISTANCE = 1900;
// Camino: puntitos en el aire, a media altura de los muebles, y una flecha
// cada cinco piezas. PASO_CAMINO es la separación entre piezas.
const PASO_CAMINO = 6;
const ALTURA_CAMINO = ALTO / 2;
// Alrededor de la figura no se dibujan piezas del camino, para que no la atraviesen.
const HUECO_FIGURA = 14;
// Recorrido: velocidad de la figura (unidades de piso por segundo) y dónde va
// la cámara que la sigue, detrás y arriba, para verla por encima de los muebles.
const TOUR_SPEED = 55;
const CHASE_BACK = 170;
const CHASE_UP = 190;
// (1, 1, 1): el punto de vista desde el que se dibujó el plano isométrico.
const ISO = new THREE.Vector3(1, 1, 1).normalize();

// Reposera de la sala, de perfil: respaldo alto y redondeado, el hueco del
// asiento, una loma más baja para las rodillas y la punta que baja a los pies.
// Cabe en un cubo de lado 1, con el respaldo hacia +z.
function loungerGeometry(): THREE.BufferGeometry {
  // (a lo largo, alto), de 0 a 1.
  const back: [number, number][] = [[0.04, 0.93], [0.13, 1], [0.23, 0.92], [0.34, 0.66], [0.46, 0.43], [0.57, 0.47], [0.68, 0.61], [0.78, 0.63], [0.89, 0.5], [0.97, 0.3], [1, 0.12]];
  const profile = new THREE.Shape();
  profile.moveTo(-0.5, -0.5);
  profile.lineTo(-0.5, 0.28);
  profile.splineThru(back.map(([t, y]) => new THREE.Vector2(t - 0.5, y - 0.5)));
  profile.lineTo(0.5, -0.5);
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: 1, bevelEnabled: false, curveSegments: 14 });
  // El perfil queda a lo largo de z (respaldo en +z) y el ancho en x.
  return geometry.translate(0, 0, -0.5).rotateY(Math.PI / 2);
}

function boundsOf(rects: Rect[]): Rect {
  const x0 = Math.min(...rects.map((r) => r.x));
  const z0 = Math.min(...rects.map((r) => r.z));
  return {
    x: x0,
    z: z0,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x0,
    d: Math.max(...rects.map((r) => r.z + r.d)) - z0,
  };
}

const lengthOf = (route: Point[]) => route.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - route[i - 1][0], p[1] - route[i - 1][1]) : 0), 0);

// Camino desde la entrada hasta el primer resultado encontrado: el más corto
// de los que llegan a algún lado largo del mueble.
function routeTo(footprints: Footprint[], floor: Rect, highlights: MapHighlight[]): Point[] | null {
  const target = highlights.find((h) => h.kind === 'found');
  const unit = target && footprints.find((f) => f.code === target.code);
  if (!unit) return null;
  const obstacles: Rect[] = [...footprints, ...roomObstacles(SALA_GENERAL)];
  let best: Point[] | null = null;
  for (const to of approachPoints(unit, obstacles)) {
    const route = findRoute({ obstacles, bounds: floor, from: SALA_GENERAL.entrance, to });
    if (route && (!best || lengthOf(route) < lengthOf(best))) best = route;
  }
  if (!best) return null;
  // Los codos de los extremos pueden dejar tramos de largo casi cero.
  const clean = best.filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) >= 1.5);
  return clean.length >= 2 ? clean : null;
}

// Controles que expone la escena al resto del componente.
interface SceneApi {
  mark: (highlights: MapHighlight[], route: Point[] | null) => void;
  frame: (view: View, animate: boolean) => void;
  tour: () => void;
  zoomBy: (factor: number, clientX?: number, clientY?: number) => void;
  panBy: (right: number, forward: number) => void;
  rotateBy: (angle: number) => void;
}

// Plano en 3D: los muebles del plano levantados, la sala modelada a mano y el
// camino desde la entrada. Se dibuja solo cuando algo cambia (controles,
// tamaño, animación), no en un ciclo permanente.
export function Map3D({ footprints, shelfCounts, highlights, getInsets, focusKey, onFallback, flat = false, children }: Props) {
  const wrapper = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneApi | null>(null);
  const arrowEls = useRef<(HTMLDivElement | null)[]>([]);
  const entranceEl = useRef<HTMLDivElement>(null);
  // Puntos que cada flecha señala; los llena la escena al marcar.
  const arrowTargets = useRef<(THREE.Vector3 | null)[]>([]);
  const getInsetsRef = useRef(getInsets);
  const onFallbackRef = useRef(onFallback);
  useLayoutEffect(() => {
    getInsetsRef.current = getInsets;
    onFallbackRef.current = onFallback;
  }, [getInsets, onFallback]);

  const matches = useMemo(() => matchesPlan(footprints), [footprints]);
  // Sin la sala modelada, el piso es una losa bajo los muebles con un margen.
  const floor = useMemo<Rect>(() => {
    if (matches) return boundsOf(SALA_GENERAL.floor);
    const b = boundsOf(footprints);
    return { x: b.x - MARGEN_PISO, z: b.z - MARGEN_PISO, w: b.w + 2 * MARGEN_PISO, d: b.d + 2 * MARGEN_PISO };
  }, [footprints, matches]);
  const route = useMemo(() => (matches ? routeTo(footprints, floor, highlights) : null), [matches, footprints, floor, highlights]);

  // Construye la escena una vez por plano.
  useEffect(() => {
    const el = wrapper.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, failIfMajorPerformanceCaveat: true });
    } catch {
      onFallbackRef.current();
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const canvas = renderer.domElement;
    host.current!.appendChild(canvas);
    const onContextLost = (event: Event) => {
      event.preventDefault();
      onFallbackRef.current();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const three = new THREE.Scene();
    three.background = new THREE.Color(BACKGROUND);
    // Intensidades ajustadas a ojo sobre la sala real: con más luz, los sofás
    // blancos se pierden contra el piso.
    three.add(new THREE.HemisphereLight(0xffffff, 0xaab4c2, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(300, 700, 150);
    three.add(sun);

    const unit = new THREE.BoxGeometry(1, 1, 1);
    const lambert = (color: number, opacity?: number) =>
      new THREE.MeshLambertMaterial(opacity === undefined ? { color } : { color, transparent: true, opacity, depthWrite: false });
    const m4 = new THREE.Matrix4();
    const tint = new THREE.Color();

    // Muebles: cada travesaño, parante y libro es una instancia de la misma
    // caja, así toda la sala es una sola llamada de dibujo.
    interface Unit {
      cx: number;
      cz: number;
      rect: Rect;
      alongX: boolean; // el lado largo va en x (si no, en z)
      long: number;
      across: number;
      n: number; // anaqueles; 0 = bloque cerrado
      height: number;
      first: number; // primera instancia del marco
      frameCount: number;
      // Por anaquel, de abajo hacia arriba: primera instancia de sus libros y cuántos son.
      shelves: [number, number][];
    }
    const counts = footprints.map((f) => shelfCounts[f.code] ?? 0);
    // Primero se arma la lista de cajas (la cantidad de libros es aleatoria) y
    // después la malla con el total.
    const pieces: number[][] = [];
    const base: number[] = [];
    const units = new Map<string, Unit>();
    footprints.forEach((f, index) => {
      const n = counts[index];
      const alongX = f.w >= f.d;
      const long = alongX ? f.w : f.d;
      const across = alongX ? f.d : f.w;
      // En la sala, los muebles de seis anaqueles son un poco más bajos que
      // los de cinco: un cuarto de anaquel menos.
      const height = n >= 6 ? ALTO * 0.95 : ALTO;
      const u: Unit = { rect: f, cx: f.x + f.w / 2, cz: f.z + f.d / 2, alongX, long, across, n, height, first: base.length, frameCount: n > 0 ? n + 3 : 1, shelves: [] };
      units.set(f.code, u);
      // (a lo largo, alto, a lo ancho) -> x, y, z.
      const put = (along: number, y: number, cross: number, sl: number, sh: number, sa: number, color: number) => {
        const [x, z, w, d] = alongX ? [u.cx + along, u.cz + cross, sl, sa] : [u.cx + cross, u.cz + along, sa, sl];
        pieces.push([x, y, z, w, sh, d]);
        base.push(color);
      };
      if (n === 0) {
        put(0, height / 2, 0, long, height, across, WOOD);
        return;
      }
      const step = height / n;
      put(-long / 2 + GROSOR / 2, height / 2, 0, GROSOR, height, across, WOOD);
      put(long / 2 - GROSOR / 2, height / 2, 0, GROSOR, height, across, WOOD);
      for (let i = 0; i <= n; i++) put(0, i * step + GROSOR / 2, 0, long, GROSOR, across, WOOD);
      // Libros de grosor y alto distintos que llenan el anaquel de lado a
      // lado. La semilla sale del código para que un mueble se vea igual en
      // cada visita.
      const random = seeded(f.code);
      const room = long - 2 * GROSOR - 0.6;
      const gap = step - GROSOR;
      for (let i = 0; i < n; i++) {
        const start = base.length;
        for (let at = 0; at < room - 0.6; ) {
          // El último libro toma lo que quede, para no dejar un hueco al final.
          const thick = Math.min(1 + random() * 1.4, room - at);
          const tall = gap * (0.55 + random() * 0.37);
          put(-room / 2 + at + thick / 2, i * step + GROSOR + tall / 2, 0, thick, tall, across * (0.55 + random() * 0.2), BOOKS[Math.floor(random() * BOOKS.length)]);
          at += thick + 0.15;
        }
        u.shelves.push([start, base.length - start]);
      }
    });
    const shelving = new THREE.InstancedMesh(unit, lambert(0xffffff), pieces.length);
    pieces.forEach(([x, y, z, w, sh, d], index) => shelving.setMatrixAt(index, m4.makeScale(w, sh, d).setPosition(x, y, z)));
    const paint = (index: number, color: number) => shelving.setColorAt(index, tint.setHex(color));
    base.forEach((color, index) => paint(index, color));
    three.add(shelving);

    // Sala: muebles y paredes modelados a mano, agrupados por material.
    if (matches) {
      const groups = new Map<string, typeof SALA_GENERAL.boxes>();
      for (const box of SALA_GENERAL.boxes) {
        const key = `${box.shape ?? 'box'}|${box.color}|${box.opacity ?? 1}`;
        groups.set(key, [...(groups.get(key) ?? []), box]);
      }
      // Cada forma es una geometría de tamaño 1 que se escala a la caja del mueble.
      const shapes = { box: unit, sphere: new THREE.SphereGeometry(0.5, 16, 12), reposera: loungerGeometry() };
      for (const boxes of groups.values()) {
        const { color, opacity, shape } = boxes[0];
        const material = lambert(color, opacity);
        const mesh = new THREE.InstancedMesh(shapes[shape ?? 'box'], material, boxes.length);
        boxes.forEach((b, i) => mesh.setMatrixAt(i, m4.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z)));
        three.add(mesh);
      }
    } else {
      const slab = new THREE.Mesh(unit, lambert(0xdbe6e1));
      slab.scale.set(floor.w, 1, floor.d);
      slab.position.set(floor.x + floor.w / 2, -0.5, floor.z + floor.d / 2);
      three.add(slab);
    }

    // Anaqueles buscados: una caja translúcida que pulsa y se dibuja sobre todo.
    const haloMaterials = [FOUND, NEIGHBOR].map(
      (c) => new THREE.MeshBasicMaterial({ color: c.shelf, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false }),
    );
    let halos: THREE.Mesh[] = [];
    let dirty: number[] = [];
    // Libros de los anaqueles buscados. El libro puede ser cualquiera de ellos:
    // en vez de pintarlos todos igual, se enciende uno a la vez por anaquel,
    // y cada tanto cambia cuál.
    let candidates: { start: number; count: number; kind: 0 | 1 }[] = [];
    let lastShuffle = 0;
    const strong = [FOUND.shelf, NEIGHBOR.shelf];
    const soft = [FOUND, NEIGHBOR].map((c) => new THREE.Color(c.books).lerp(new THREE.Color(c.shelf), 0.45).getHex());
    const shuffle = () => {
      for (const { start, count, kind } of candidates) {
        const lit = Math.floor(Math.random() * count);
        for (let k = 0; k < count; k++) paint(start + k, k === lit ? strong[kind] : soft[kind]);
      }
      shelving.instanceColor!.needsUpdate = true;
    };

    // Camino: una fila de puntitos en el aire, con una flecha (cono) cada cinco
    // piezas, que avanza hasta el mueble.
    const trackMaterial = new THREE.MeshLambertMaterial({ color: ROUTE_TRACK });
    const arrowMaterial = new THREE.MeshLambertMaterial({ color: ROUTE });
    const dotGeometry = new THREE.SphereGeometry(1.3, 12, 8);
    const arrowGeometry = new THREE.ConeGeometry(2.8, 7.5, 20);
    arrowGeometry.rotateX(-Math.PI / 2); // la punta hacia −z, que es «adelante» en place()
    const routeGroup = new THREE.Group();
    three.add(routeGroup);
    interface Leg {
      x0: number;
      z0: number;
      dx: number;
      dz: number;
      start: number;
      length: number;
    }
    let legs: Leg[] = [];
    let routeLength = 0;
    let flowing: THREE.Mesh[] = [];
    const legAt = (s: number) => legs.find((l) => s <= l.start + l.length) ?? legs[legs.length - 1];
    // Punto del piso a la distancia s del camino. Antes del inicio sigue la
    // recta del primer tramo hacia atrás (ahí va la cámara al empezar el recorrido).
    const pointAt = (s: number, out: THREE.Vector3) => {
      const leg = s < 0 ? legs[0] : legAt(s);
      const along = Math.min(s, routeLength) - leg.start;
      return out.set(leg.x0 + leg.dx * along, 0, leg.z0 + leg.dz * along);
    };
    // Pone una pieza a la distancia s del camino, apuntando hacia adelante.
    const place = (piece: THREE.Mesh, s: number) => {
      const leg = legAt(s);
      pointAt(s, piece.position).y = ALTURA_CAMINO;
      piece.rotation.y = Math.atan2(-leg.dx, -leg.dz);
    };

    // Recorrido: una figura camina por el camino, de la entrada al mueble, y
    // la cámara la sigue en tercera persona.
    const avatar = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(4.2, 16, 6, 16), new THREE.MeshLambertMaterial({ color: ROUTE }));
    body.position.y = 12.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(4.6, 20, 14), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
    head.position.y = 29.5;
    avatar.add(body, head);
    avatar.visible = false;
    three.add(avatar);
    let tour: { start: number; duration: number } | null = null;
    let tourEnd: THREE.Vector3 | null = null; // centro del mueble al que lleva el camino
    const walker = new THREE.Vector3();
    const chase = new THREE.Vector3();
    const look = new THREE.Vector3();
    const finalCam = new THREE.Vector3();
    // Coloca la figura y la cámara para la distancia s del camino.
    const stepTour = (s: number, now: number) => {
      pointAt(s, walker);
      const leg = legAt(s);
      const arrived = s >= routeLength;
      avatar.position.set(walker.x, arrived ? 0 : Math.abs(Math.sin(now / 110)) * 1.2, walker.z);
      // Camina mirando hacia adelante; al llegar, se vuelve hacia el mueble.
      avatar.rotation.y = arrived && tourEnd ? Math.atan2(tourEnd.x - walker.x, tourEnd.z - walker.z) : Math.atan2(leg.dx, leg.dz);
      pointAt(s - CHASE_BACK, chase).y = CHASE_UP;
      pointAt(Math.min(s + 20, routeLength), look).y = 18;
      // En el último trecho la cámara se acerca, siempre desde atrás y por
      // encima de los muebles y las columnas, y pasa a mirar el mueble.
      const k = Math.min(Math.max((s - (routeLength - 70)) / 70, 0), 1);
      if (k > 0 && tourEnd) {
        pointAt(routeLength - 110, finalCam).y = 125;
        const e = k * k * (3 - 2 * k);
        chase.lerp(finalCam, e);
        look.lerp(tourEnd, e);
      }
      camera.position.copy(chase);
      controls.target.copy(look);
      camera.lookAt(look);
    };
    const endTour = () => {
      tour = null;
      controls.enabled = true;
    };
    // Acomoda las piezas del camino, corridas `shift` unidades hacia adelante,
    // y esconde las que quedarían sobre la figura.
    let routeEnd: THREE.Mesh | null = null;
    const layRoute = (shift: number) => {
      const span = routeLength - PASO_CAMINO;
      const hidden = (piece: THREE.Mesh) => avatar.visible && Math.hypot(piece.position.x - avatar.position.x, piece.position.z - avatar.position.z) < HUECO_FIGURA;
      flowing.forEach((piece, n) => {
        place(piece, (n * PASO_CAMINO + shift) % span);
        piece.visible = !hidden(piece);
      });
      if (routeEnd) routeEnd.visible = !hidden(routeEnd);
    };

    // Vista 2D: un campo de visión muy angosto desde lejos casi no tiene
    // perspectiva, y se ve como el plano isométrico. Las distancias crecen en
    // la misma proporción para que todo se vea del mismo tamaño.
    const fov = flat ? 4 : FOV;
    const reach = Math.tan((FOV * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360);
    const closest = MIN_DISTANCE * reach;
    const farthest = MAX_DISTANCE * reach;
    const camera = new THREE.PerspectiveCamera(fov, 1, flat ? 300 : 5, 6000 * reach);
    const controls = new OrbitControls(camera, canvas);
    controls.maxPolarAngle = 1.45;
    controls.minDistance = closest;
    controls.maxDistance = farthest;
    if (flat) {
      // Como en un plano: arrastrar desplaza; se gira con el botón.
      controls.enableRotate = false;
      controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    }
    controls.zoomToCursor = true;
    // El arrastre derecho mueve por el piso, no hacia arriba.
    controls.screenSpacePanning = false;

    let raf = 0;
    let move: { from: { target: THREE.Vector3; position: THREE.Vector3; fx: number; fy: number }; to: { target: THREE.Vector3; position: THREE.Vector3; fx: number; fy: number }; start: number } | null = null;
    // Dónde queda, como fracción del lienzo, el centro de lo que se mira.
    let center = { fx: 0.5, fy: 0.5 };
    let resultBox: Rect | null = null;
    // Último encuadre pedido y los márgenes con que se calculó: si cambian los
    // márgenes (p. ej. al girar una tableta), el encuadre viejo queda descentrado.
    let lastView: View = 'todo';
    let framedInsets = getInsetsRef.current();
    const point = new THREE.Vector3();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');

    const place2D = (target: THREE.Vector3 | null, node: HTMLElement | null, w: number, h: number, shown?: { x: number; y: number }[]) => {
      if (!node) return;
      if (!target) {
        node.style.visibility = 'hidden';
        return;
      }
      point.copy(target).project(camera);
      const x = ((point.x + 1) / 2) * w;
      const y = ((1 - point.y) / 2) * h;
      // Dos flechas a menos de 30 px darían una encimada: se muestra una.
      const overlapping = shown?.some((p) => Math.hypot(p.x - x, p.y - y) < 30);
      const visible = point.z < 1 && !overlapping;
      node.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) {
        shown?.push({ x, y });
        node.style.transform = `translate(${x}px, ${y}px)${shown ? '' : ' translate(-50%, -50%)'}`;
      }
    };
    const entrance = new THREE.Vector3(...SALA_GENERAL.entranceLabel);

    const render = () => {
      renderer.render(three, camera);
      const w = el.clientWidth;
      const h = el.clientHeight;
      const shown: { x: number; y: number }[] = [];
      arrowEls.current.forEach((node, i) => place2D(arrowTargets.current[i] ?? null, node, w, h, shown));
      if (matches) place2D(entrance, entranceEl.current, w, h);
    };

    const applyOffset = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      camera.setViewOffset(w, h, -(center.fx - 0.5) * w, -(center.fy - 0.5) * h, w, h);
    };

    const clampTarget = (target: THREE.Vector3, position?: THREE.Vector3) => {
      const x = Math.min(Math.max(target.x, floor.x), floor.x + floor.w);
      const z = Math.min(Math.max(target.z, floor.z), floor.z + floor.d);
      position?.add(point.set(x - target.x, 0, z - target.z));
      target.set(x, target.y, z);
    };

    const frameLoop = (now: number) => {
      raf = 0;
      if (move) {
        const t = Math.min((now - move.start) / ANIMATION_MS, 1);
        const e = 1 - (1 - t) ** 3;
        controls.target.lerpVectors(move.from.target, move.to.target, e);
        camera.position.lerpVectors(move.from.position, move.to.position, e);
        center = { fx: move.from.fx + (move.to.fx - move.from.fx) * e, fy: move.from.fy + (move.to.fy - move.from.fy) * e };
        applyOffset();
        controls.update();
        if (t === 1) move = null;
      }
      if (tour) {
        const t = Math.min((now - tour.start) / tour.duration, 1);
        // Arranca y frena suave.
        stepTour((t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)) * routeLength, now);
        if (t === 1) endTour();
      }
      if (!reduced.matches) {
        if (halos.length) haloMaterials.forEach((m) => (m.opacity = 0.2 + 0.12 * Math.sin(now / 280)));
        if (candidates.length && now - lastShuffle > SHUFFLE_MS) {
          lastShuffle = now;
          shuffle();
        }
        if (flowing.length) layRoute(now * 0.02);
      }
      render();
      requestFrame();
    };
    // Solo se sigue dibujando mientras algo se anima.
    const requestFrame = () => {
      if (raf) return;
      if (move || tour || (!reduced.matches && (halos.length || flowing.length))) raf = requestAnimationFrame(frameLoop);
    };
    // Un cuadro suelto, para cuando algo cambia sin animación.
    const redraw = () => {
      if (raf) return;
      raf = requestAnimationFrame(frameLoop);
    };

    controls.addEventListener('start', () => {
      move = null;
    });
    controls.addEventListener('change', () => {
      clampTarget(controls.target, camera.position);
      redraw();
    });

    const goTo = (to: { target: THREE.Vector3; position: THREE.Vector3; fx: number; fy: number }, animate: boolean) => {
      // Cualquier otro encuadre interrumpe el recorrido.
      if (tour) endTour();
      clampTarget(to.target, to.position);
      // La distancia queda dentro de los límites de los controles.
      const offset = to.position.clone().sub(to.target);
      const distance = Math.min(Math.max(offset.length(), closest), farthest);
      to.position.copy(to.target).addScaledVector(offset.normalize(), distance);
      if (animate && !reduced.matches) {
        move = { from: { target: controls.target.clone(), position: camera.position.clone(), ...center }, to, start: performance.now() };
        redraw();
        return;
      }
      move = null;
      controls.target.copy(to.target);
      camera.position.copy(to.position);
      center = { fx: to.fx, fy: to.fy };
      applyOffset();
      controls.update();
      redraw();
    };

    // Zona del lienzo que no tapa el panel, y dónde cae su centro.
    const freeArea = () => {
      const { left, bottom } = getInsetsRef.current();
      framedInsets = { left, bottom };
      const w = el.clientWidth;
      const h = el.clientHeight;
      const freeW = Math.max(w - left, w * 0.4);
      const freeH = Math.max(h - bottom - CONTROLS_HEIGHT, h * 0.3);
      return { w, h, freeW, freeH, fx: (w - freeW / 2) / w, fy: freeH / 2 / h };
    };

    // Vista que mete la caja (en el piso, con el alto de los muebles) en la
    // zona libre: se acerca la cámara hasta que todas sus esquinas caben.
    const probe = new THREE.PerspectiveCamera(fov, 1, flat ? 300 : 5, 6000 * reach);
    const fit = (box: Rect, minDistance: number) => {
      const { w, h, freeW, freeH, fx, fy } = freeArea();
      const target = new THREE.Vector3(box.x + box.w / 2, 0, box.z + box.d / 2);
      const corners = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, ALTO].map((y) => new THREE.Vector3(box.x + i * box.w, y, box.z + j * box.d))));
      probe.aspect = w / h;
      probe.updateProjectionMatrix();
      let lo = closest;
      let hi = farthest;
      for (let i = 0; i < 24; i++) {
        const distance = (lo + hi) / 2;
        probe.position.copy(target).addScaledVector(ISO, distance);
        probe.lookAt(target);
        probe.updateMatrixWorld();
        const fits = corners.every((c) => {
          point.copy(c).project(probe);
          return Math.abs(point.x) <= (freeW / w) * 0.94 && Math.abs(point.y) <= (freeH / h) * 0.94;
        });
        if (fits) hi = distance;
        else lo = distance;
      }
      return { target, position: target.clone().addScaledVector(ISO, Math.max(hi, minDistance)), fx, fy };
    };

    const pad = (r: Rect, by: number): Rect => ({ x: r.x - by, z: r.z - by, w: r.w + 2 * by, d: r.d + 2 * by });

    const api: SceneApi = {
      mark(list, path) {
        for (const i of dirty) paint(i, base[i]);
        dirty = [];
        halos.forEach((h) => three.remove(h));
        halos = [];
        candidates = [];
        const mark = (i: number, color: number) => {
          paint(i, color);
          dirty.push(i);
        };
        const found: Rect[] = [];
        arrowTargets.current = list.map((h) => {
          const u = units.get(h.code);
          if (!u) return null;
          const colors = h.kind === 'neighbor' ? NEIGHBOR : FOUND;
          for (let i = 0; i < u.frameCount; i++) mark(u.first + i, colors.unit);
          const books = (shelf: number, color: number) => {
            const [start, count] = u.shelves[shelf];
            for (let k = 0; k < count; k++) mark(start + k, color);
          };
          for (let i = 0; i < u.n; i++) books(i, colors.books);
          // La posición 1 es el anaquel de arriba; las instancias van de abajo hacia arriba.
          for (const position of h.shelves ?? []) {
            const i = u.n - position;
            if (i < 0 || i >= u.n) continue;
            books(i, colors.shelf);
            candidates.push({ start: u.shelves[i][0], count: u.shelves[i][1], kind: h.kind === 'neighbor' ? 1 : 0 });
            const step = u.height / u.n;
            const halo = new THREE.Mesh(unit, haloMaterials[h.kind === 'neighbor' ? 1 : 0]);
            halo.scale.set(u.alongX ? u.long + 1.2 : u.across + 1.6, step, u.alongX ? u.across + 1.6 : u.long + 1.2);
            halo.position.set(u.cx, i * step + step / 2 + GROSOR / 2, u.cz);
            halo.renderOrder = 10;
            three.add(halo);
            halos.push(halo);
          }
          found.push(u.rect);
          return new THREE.Vector3(u.cx, u.height + 2, u.cz);
        });
        resultBox = found.length ? boundsOf(found) : null;
        shelving.instanceColor!.needsUpdate = true;

        // El camino se rehace con cada búsqueda.
        routeGroup.clear();
        legs = [];
        routeLength = 0;
        flowing = [];
        routeEnd = null;
        if (tour) endTour();
        avatar.visible = false;
        tourEnd = null;
        if (path) {
          for (let i = 1; i < path.length; i++) {
            const [x0, z0] = path[i - 1];
            const [x1, z1] = path[i];
            const length = Math.hypot(x1 - x0, z1 - z0);
            legs.push({ x0, z0, dx: (x1 - x0) / length, dz: (z1 - z0) / length, start: routeLength, length });
            routeLength += length;
          }
          if (routeLength > 4 * PASO_CAMINO) {
            for (let n = 0; n * PASO_CAMINO < routeLength - PASO_CAMINO; n++) {
              const piece = n % 5 === 4 ? new THREE.Mesh(arrowGeometry, arrowMaterial) : new THREE.Mesh(dotGeometry, trackMaterial);
              routeGroup.add(piece);
              flowing.push(piece);
            }
          }
          // La flecha del final, más grande, queda fija junto al mueble.
          routeEnd = new THREE.Mesh(arrowGeometry, arrowMaterial);
          routeEnd.scale.setScalar(1.7);
          place(routeEnd, routeLength);
          routeGroup.add(routeEnd);
          // La figura espera en la entrada, mirando hacia el camino.
          const goal = list.map((item) => (item.kind === 'found' ? units.get(item.code) : undefined)).find((u) => u !== undefined);
          if (goal) {
            tourEnd = new THREE.Vector3(goal.cx, goal.height / 2, goal.cz);
            // La flecha del final apunta al mueble, no hacia donde venía el
            // camino: el último tramo corre por el pasillo, paralelo al mueble.
            routeEnd.rotation.y = Math.atan2(routeEnd.position.x - goal.cx, routeEnd.position.z - goal.cz);
            pointAt(0, avatar.position);
            avatar.rotation.y = Math.atan2(legs[0].dx, legs[0].dz);
            avatar.visible = true;
          }
          layRoute(0);
        }
        requestFrame();
        redraw();
      },

      // La figura camina de la entrada al mueble y la cámara la sigue. Con
      // «reducir movimiento» se salta directo a la llegada.
      tour() {
        if (!legs.length || !tourEnd) return;
        move = null;
        controls.enabled = false;
        avatar.visible = true;
        if (reduced.matches) {
          stepTour(routeLength, 0);
          endTour();
          layRoute(0);
        } else {
          tour = { start: performance.now(), duration: (routeLength / TOUR_SPEED) * 1000 };
        }
        redraw();
      },

      frame(view, animate) {
        lastView = view;
        if (view === 'camino' && legs.length) {
          const xs = [legs[0].x0, ...legs.map((l) => l.x0 + l.dx * l.length)];
          const zs = [legs[0].z0, ...legs.map((l) => l.z0 + l.dz * l.length)];
          const x = Math.min(...xs);
          const z = Math.min(...zs);
          // Con varios muebles marcados, el encuadre incluye a todos, no solo el camino.
          const routeBox = pad({ x, z, w: Math.max(...xs) - x, d: Math.max(...zs) - z }, 30);
          goTo(fit(resultBox ? boundsOf([routeBox, pad(resultBox, 15)]) : routeBox, closest), animate);
        } else if (view === 'resultado' && resultBox) {
          // El mueble con un poco de entorno, lo bastante cerca para leer los anaqueles.
          goTo(fit(pad(resultBox, 15), 110 * reach), animate);
        } else {
          goTo(fit(floor, closest), animate);
        }
      },

      // Acerca (factor > 1) o aleja manteniendo fijo el punto del piso bajo el cursor.
      zoomBy(factor, clientX, clientY) {
        const hit = new THREE.Vector3().copy(controls.target);
        if (clientX !== undefined && clientY !== undefined) {
          const r = el.getBoundingClientRect();
          const ray = new THREE.Raycaster();
          ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
          if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) hit.copy(controls.target);
        }
        goTo(
          {
            target: hit.clone().add(controls.target.clone().sub(hit).divideScalar(factor)),
            position: hit.clone().add(camera.position.clone().sub(hit).divideScalar(factor)),
            ...center,
          },
          true,
        );
      },

      // Mueve la vista por el piso: derecha y adelante, en múltiplos de píxeles.
      panBy(right, forward) {
        const unitsPerPixel = (2 * camera.position.distanceTo(controls.target) * Math.tan((fov * Math.PI) / 360)) / el.clientHeight;
        const ahead = controls.target.clone().sub(camera.position).setY(0).normalize();
        const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
        const delta = side.multiplyScalar(right * unitsPerPixel).addScaledVector(ahead, forward * unitsPerPixel);
        goTo({ target: controls.target.clone().add(delta), position: camera.position.clone().add(delta), ...center }, true);
      },

      rotateBy(angle) {
        const offset = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        goTo({ target: controls.target.clone(), position: controls.target.clone().add(offset), ...center }, true);
      },
    };
    scene.current = api;

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      const insets = getInsetsRef.current();
      if (insets.left !== framedInsets.left || insets.bottom !== framedInsets.bottom) api.frame(lastView, false);
      else applyOffset();
      redraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    api.frame('todo', false);

    return () => {
      scene.current = null;
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      // Primero se quita el aviso: la pérdida forzada no debe activar el 2D.
      canvas.removeEventListener('webglcontextlost', onContextLost);
      // Las piezas del camino pueden no estar en la escena en este momento.
      arrowGeometry.dispose();
      dotGeometry.dispose();
      trackMaterial.dispose();
      arrowMaterial.dispose();
      three.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) material.dispose();
        if (object instanceof THREE.InstancedMesh) object.dispose();
      });
      // dispose() no suelta el contexto; el navegador solo admite ~16 vivos.
      renderer.forceContextLoss();
      renderer.dispose();
      canvas.remove();
    };
  }, [footprints, shelfCounts, matches, floor, flat]);

  // Cambiar el resultado solo repinta instancias y mueve los halos.
  useEffect(() => {
    scene.current?.mark(highlights, route);
  }, [highlights, route, footprints, shelfCounts, matches, floor, flat]);

  // Con cada búsqueda se encuadra el camino, o el mueble si no hay camino.
  const lastFocus = useRef<number | null>(null);
  useEffect(() => {
    const animate = lastFocus.current !== null && lastFocus.current !== focusKey;
    lastFocus.current = focusKey;
    if (focusKey > 0) scene.current?.frame(route ? 'camino' : 'resultado', animate);
    // Solo importa el instante de la búsqueda; el camino ya está al día.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const api = scene.current;
    if (!api) return;
    const step = 60;
    // En 2D se gira de a cuartos de vuelta, para quedar siempre en un ángulo del plano.
    const turn = flat ? Math.PI / 2 : Math.PI / 12;
    const actions: Record<string, () => void> = {
      '+': () => api.zoomBy(1.4),
      '=': () => api.zoomBy(1.4),
      '-': () => api.zoomBy(1 / 1.4),
      '0': () => api.frame('todo', true),
      ArrowLeft: () => (event.shiftKey ? api.rotateBy(turn) : api.panBy(-step, 0)),
      ArrowRight: () => (event.shiftKey ? api.rotateBy(-turn) : api.panBy(step, 0)),
      ArrowUp: () => api.panBy(0, step),
      ArrowDown: () => api.panBy(0, -step),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  return (
    <div
      ref={wrapper}
      className="lienzo lienzo-3d"
      tabIndex={0}
      role="application"
      aria-roledescription="plano"
      aria-label="Plano 3D de la sala. Arrastre para girar; use + y − para acercar o alejar, 0 para ver todo, las flechas para desplazarse y Mayús con las flechas izquierda o derecha para girar."
      onKeyDown={onKeyDown}
      onDoubleClick={(event) => {
        if (!(event.target as Element).closest('button')) scene.current?.zoomBy(1.8, event.clientX, event.clientY);
      }}
    >
      <div ref={host} className="lienzo-3d-escena" />

      {highlights.map((highlight, index) => (
        <div
          key={highlight.code}
          ref={(node) => {
            arrowEls.current[index] = node;
          }}
          className={`lienzo-flecha lienzo-flecha-${highlight.kind === 'neighbor' ? 'vecina' : 'encontrada'}`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 32 44">
            <path d="M16 41 3 24.5h8.5V3h9v21.5H29Z" />
          </svg>
        </div>
      ))}
      {matches && (
        <div ref={entranceEl} className="lienzo-rotulo" aria-hidden="true">
          Entrada
        </div>
      )}

      <div className="lienzo-controles" role="toolbar" aria-label="Controles del plano">
        {route && (
          <button type="button" className="lienzo-boton lienzo-boton-texto" aria-label="Ver el camino" onClick={() => scene.current?.frame('camino', true)}>
            <span className="largo">Ver el camino</span>
            <span className="corto">Camino</span>
          </button>
        )}
        {flat && (
          <button type="button" className="lienzo-boton lienzo-boton-texto" aria-label="Girar el plano" onClick={() => scene.current?.rotateBy(Math.PI / 2)}>
            Girar
          </button>
        )}
        {route && !flat && (
          <button type="button" className="lienzo-boton lienzo-boton-texto" aria-label="Recorrido desde la entrada" onClick={() => scene.current?.tour()}>
            <span className="largo">Recorrido</span>
            <span className="corto">Recorrer</span>
          </button>
        )}
        {highlights.length > 0 && (
          <button type="button" className="lienzo-boton lienzo-boton-texto" aria-label="Ir al resultado" onClick={() => scene.current?.frame('resultado', true)}>
            <span className="largo">Ir al resultado</span>
            <span className="corto">Resultado</span>
          </button>
        )}
        <button type="button" className="lienzo-boton lienzo-boton-texto" aria-label="Ver todo el plano" onClick={() => scene.current?.frame('todo', true)}>
          <span className="largo">Ver todo el plano</span>
          <span className="corto">Todo</span>
        </button>
        <button type="button" className="lienzo-boton lienzo-boton-zoom" aria-label="Acercar" onClick={() => scene.current?.zoomBy(1.4)}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
        <button type="button" className="lienzo-boton lienzo-boton-zoom" aria-label="Alejar" onClick={() => scene.current?.zoomBy(1 / 1.4)}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 10h12" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}
