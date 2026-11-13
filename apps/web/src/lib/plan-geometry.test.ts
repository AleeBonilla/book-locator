import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { footprintsOf, parsePathPoints } from './plan-geometry.ts';

const DEMO = 'M596.141 243.22L588.547 247.72L570.741 237.168L578.334 232.668L596.141 243.22Z';

test('parsePathPoints: trazo absoluto, sin repetir el punto de cierre', () => {
  assert.deepEqual(parsePathPoints('M0 0L10 0L10 5L0 5L0 0Z'), [[0, 0], [10, 0], [10, 5], [0, 5]]);
});

test('parsePathPoints: relativos, H/V, comas y negativos pegados dan lo mismo que el absoluto', () => {
  assert.deepEqual(parsePathPoints('m0,0 h10 v5 h-10z'), [[0, 0], [10, 0], [10, 5], [0, 5]]);
  assert.deepEqual(parsePathPoints('M1 2l3-1 2 4z'), [[1, 2], [4, 1], [6, 5]]);
});

test('parsePathPoints: curvas, arcos y varios subtrazados devuelven null', () => {
  assert.equal(parsePathPoints('M0 0C1 1 2 2 3 3L5 5Z'), null);
  assert.equal(parsePathPoints('M0 0L10 0L10 5ZM20 20L30 20L30 25Z'), null);
});

test('footprintsOf: figura loc-6-1-10 del plano de demostración', () => {
  const points = parsePathPoints(DEMO)!;
  const [f] = footprintsOf([{ code: '6-1-10', points }])!;
  assert.equal(f.code, '6-1-10');
  assert.ok(Math.abs(f.x - 567) < 0.6, `x=${f.x}`);
  assert.ok(Math.abs(f.z - -101) < 0.6, `z=${f.z}`);
  assert.ok(Math.abs(f.w - 21) < 0.6, `w=${f.w}`);
  assert.ok(Math.abs(f.d - 9) < 0.6, `d=${f.d}`);
});

test('footprintsOf: una figura que no es isométrica anula todo', () => {
  const rect: [number, number][] = [[0, 0], [10, 0], [10, 5], [0, 5]];
  assert.equal(footprintsOf([{ code: '1-1', points: rect }]), null);
});

test('footprintsOf: código repetido, código contenedor y lista vacía anulan todo', () => {
  const points = parsePathPoints(DEMO)!;
  assert.equal(footprintsOf([{ code: '3-2-1', points }, { code: '3-2-1', points }]), null);
  assert.equal(footprintsOf([{ code: '3-2', points }, { code: '3-2-1', points }]), null);
  assert.equal(footprintsOf([]), null);
  // Control: dos códigos distintos que solo comparten prefijo de texto sí valen.
  assert.equal(footprintsOf([{ code: '3-2', points }, { code: '3-20', points }])?.length, 2);
});

test('plano real: las 316 figuras del plano de demostración son rectángulos', () => {
  const svg = readFileSync(new URL('../../../../database/demo/plano-sala-general.svg', import.meta.url), 'utf8');
  const figures = [...svg.matchAll(/<path id="loc-([^"]+)" d="([^"]+)"/g)].map((m) => ({
    code: m[1],
    points: parsePathPoints(m[2])!,
  }));
  assert.equal(figures.length, 316);
  const out = footprintsOf(figures);
  assert.equal(out?.length, 316);
  for (const f of out!) {
    assert.ok(f.w >= 18 && f.w <= 24, `${f.code} w=${f.w}`);
    assert.ok(f.d >= 7 && f.d <= 11, `${f.code} d=${f.d}`);
  }
});
