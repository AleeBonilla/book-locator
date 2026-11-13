import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { flatPlanSvg } from './plan-2d.ts';
import { footprintsOf, parsePathPoints } from './plan-geometry.ts';

test('el plano 2D dibuja cada mueble con su id, encima del piso y debajo de lo más alto', () => {
  const source = readFileSync(new URL('../../../../database/demo/plano-sala-general.svg', import.meta.url), 'utf8');
  const figures = [...source.matchAll(/<path id="loc-([\d-]+)" d="([^"]+)"/g)].map((m) => ({ code: m[1], points: parsePathPoints(m[2])! }));
  const svg = flatPlanSvg(footprintsOf(figures)!);

  // MapCanvas busca las figuras por este id para marcarlas.
  assert.equal([...svg.matchAll(/id="loc-[\d-]+"/g)].length, 316);
  assert.match(svg, /id="loc-6-1-10" x="566\.6" y="-101\.2"/);
  // La losa (y = −0,5) va antes que los muebles; las columnas (62 de alto), después.
  const slab = svg.indexOf('fill="#dbe6e1"');
  const shelf = svg.indexOf('id="loc-');
  const column = svg.lastIndexOf('fill="#c9c935"');
  assert.ok(slab !== -1 && slab < shelf && shelf < column);
});

test('con otro plano no se dibuja el mobiliario de la sala general', () => {
  const svg = flatPlanSvg([{ code: '1-1', x: 0, z: 0, w: 20, d: 9 }]);
  assert.equal([...svg.matchAll(/<rect/g)].length, 3); // fondo, piso y el mueble
  assert.match(svg, /viewBox="-40 -40 100 89"/);
});
