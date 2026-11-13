import { useEffect, useRef, useState } from 'react';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FOUND, NEIGHBOR } from '../lib/scene-colors.ts';
import { ShelfDiagram } from './ShelfDiagram.tsx';
import './ShelfUnit3D.css';

// Medidas del mueble (las mismas del prototipo aprobado): ancho, alto,
// fondo y grosor de tablas y laterales.
const W = 90;
const H = 200;
const D = 30;
const G = 3;

// Mueble con los anaqueles buscados marcados. En un mueble, la posición 1 es
// el anaquel superior (decisión 0001 §3), igual que en ShelfDiagram. Si WebGL
// no arranca o se pierde, muestra el diagrama plano: el lector no pierde la
// información.
export function ShelfUnit3D({
  positions,
  total,
  tone,
}: {
  positions: number[];
  total: number;
  tone: 'encontrado' | 'vecino';
}) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // Una clave estable: positions llega como arreglo nuevo en cada render.
  const key = positions.join(',');

  useEffect(() => {
    if (!host.current) return;
    // Un lienzo nuevo por ejecución: uno cuyo contexto se soltó a la fuerza no sirve de nuevo.
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.current.appendChild(canvas);
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      canvas.remove();
      setFailed(true);
      return;
    }
    const colors = tone === 'encontrado' ? FOUND : NEIGHBOR;
    const marked = new Set(key ? key.split(',').map(Number) : []);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x9aa5b5, 2));
    const light = new DirectionalLight(0xffffff, 1.1);
    light.position.set(120, 260, 200);
    scene.add(light);

    // Una sola geometría unitaria para todas las piezas, escalada por malla.
    const unit = new BoxGeometry(1, 1, 1);
    const white = new Color(0xffffff);
    const frameMaterial = new MeshLambertMaterial({ color: colors.unit });
    const bookMaterials = [0, 0.4, 0.7].map(
      (t) => new MeshLambertMaterial({ color: new Color(colors.books).lerp(white, t * 0.5) }),
    );
    // El libro puede ser cualquiera del anaquel buscado: se enciende uno a la
    // vez por anaquel, en el tono fuerte, y cada tanto cambia cuál.
    const markedMaterials = [
      new MeshLambertMaterial({ color: colors.shelf }),
      new MeshLambertMaterial({ color: new Color(colors.books).lerp(new Color(colors.shelf), 0.45) }),
    ];
    const candidates: Mesh[][] = []; // por anaquel buscado
    const boxMaterial = new MeshBasicMaterial({
      color: colors.shelf,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const piece = (w: number, h: number, d: number, x: number, y: number, z: number, material: MeshLambertMaterial | MeshBasicMaterial) => {
      const mesh = new Mesh(unit, material);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      return mesh;
    };

    piece(G, H, D, -W / 2, H / 2, 0, frameMaterial);
    piece(G, H, D, W / 2, H / 2, 0, frameMaterial);
    piece(W, H, 1.5, 0, H / 2, -D / 2, frameMaterial);
    const step = H / total;
    for (let i = 0; i <= total; i++) piece(W + G, G, D, 0, i * step, 0, frameMaterial);

    // Semilla fija: el mueble se ve igual cada vez.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < total; i++) {
      const base = i * step + G / 2;
      const isMarked = marked.has(total - i); // i = 0 es el anaquel de abajo
      const palette = isMarked ? markedMaterials : bookMaterials;
      const shelfBooks: Mesh[] = [];
      if (isMarked) candidates.push(shelfBooks);
      for (let x = -W / 2 + G; x < W / 2 - G - 7; ) {
        const width = 3.5 + random() * 4;
        const height = (step - G) * (0.62 + random() * 0.3);
        const book = piece(width, height, D * 0.72, x + width / 2, base + height / 2, 1, palette[Math.floor(random() * palette.length)]);
        if (isMarked) shelfBooks.push(book);
        x += width + 0.4;
      }
      if (isMarked) piece(W - G, step - G, D + 2, 0, base + (step - G) / 2, 0, boxMaterial);
    }

    const camera = new PerspectiveCamera(30, 1, 5, 2000);
    camera.position.set(190, 190, 380);
    const controls = new OrbitControls(camera, canvas);
    // OrbitControls pone touch-action: none en línea; así el deslizamiento vertical sigue desplazando el panel.
    canvas.style.touchAction = 'pan-y';
    controls.target.set(0, H / 2, 0);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // sin verlo desde abajo
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 1.6;

    const render = () => renderer.render(scene, camera);
    let frame = 0;
    let lastShuffle = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - lastShuffle > 450) {
        lastShuffle = now;
        for (const shelfBooks of candidates) {
          const lit = Math.floor(Math.random() * shelfBooks.length);
          shelfBooks.forEach((book, k) => (book.material = markedMaterials[k === lit ? 0 : 1]));
        }
      }
      controls.update();
      render();
    };
    // Con movimiento reducido solo se dibuja cuando algo cambia.
    if (reducedMotion) controls.addEventListener('change', render);
    else frame = requestAnimationFrame(loop);

    const observer = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    });
    observer.observe(canvas);

    const onLost = (event: Event) => {
      event.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      controls.dispose();
      unit.dispose();
      for (const material of [frameMaterial, boxMaterial, ...bookMaterials, ...markedMaterials]) material.dispose();
      // dispose() no suelta el contexto; el navegador solo admite ~16 vivos.
      renderer.forceContextLoss();
      renderer.dispose();
      canvas.remove();
    };
  }, [key, total, tone]);

  if (failed) return <ShelfDiagram positions={positions} total={total} />;
  return (
    <div className="mueble-3d" ref={host} />
  );
}
