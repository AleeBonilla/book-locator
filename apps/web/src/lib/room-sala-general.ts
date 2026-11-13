// Mobiliario y paredes de la sala general, modelados a mano (fotos y video):
// no salen del plano. Los estantes sí salen del plano y viven en otro módulo.
// Unidades de suelo derivadas del SVG del plano (X = y + x/√3, Z = y − x/√3),
// las mismas que usa el módulo de estantes: no reescalar ni recentrar.

// Rectángulo en el piso, alineado a los ejes: ocupa x..x+w y z..z+d.
interface Rect { x: number; z: number; w: number; d: number }

export interface RoomBox {
  x: number; y: number; z: number; // centro
  w: number; h: number; d: number; // tamaño en x, alto, tamaño en z
  color: number; // 0xRRGGBB
  opacity?: number; // vidrio; sin valor = sólido
  shape?: 'sphere'; // sin valor = caja
  walkable?: true; // no bloquea el paso: alfombra, losa, lo que queda sobre la cabeza
}

export interface Room {
  floor: Rect[]; // las losas como rectángulos (también van en boxes para dibujarlas)
  entrance: [number, number]; // [x, z] donde arranca la ruta
  entranceLabel: [number, number, number];
  boxes: RoomBox[];
}

const CREMA = 0xf4f1ea, ROJIZO = 0xbf5a5f, EXHIBIDOR = 0x7b2f24;
const PARED = 0xf1ece4, AMARILLO = 0xe6d458, ALUMINIO = 0xaab2bb;
const VIDRIO = 0x8fd0d4, VIDRIO_OPACIDAD = 0.28;
// Por debajo de esta altura (unidades) la parte de abajo de una pieza ya estorba al caminar.
const ALTURA_CABEZA = 40;

const boxes: RoomBox[] = [];

// Igual que `bloque` del prototipo: caja de tamaño w x h x d con centro (x, y, z).
const bloque = (w: number, h: number, d: number, x: number, y: number, z: number, color: number): void => {
  const box: RoomBox = { x, y, z, w, h, d, color };
  if (y - h / 2 >= ALTURA_CABEZA) box.walkable = true;
  boxes.push(box);
};

const vidrio = (w: number, alto: number, d: number, x: number, y: number, z: number): void => {
  boxes.push({ x, y, z, w, h: alto, d, color: VIDRIO, opacity: VIDRIO_OPACIDAD });
};

// Panel de vidrio de 50 de alto con su marco de aluminio encima.
const cristal = (w: number, d: number, x: number, z: number): void => {
  vidrio(w, 50, d, x, 25, z);
  bloque(w + 0.5, 1.5, d + 0.5, x, 50, z, ALUMINIO);
};

// Sofá de cuatro cajas (asiento, respaldo, dos brazos). El prototipo lo rota en un
// grupo alrededor de la vertical; aquí se calcula la rotación (solo 0 o ±π/2)
// para guardar cajas alineadas a los ejes. Con giro 0 el respaldo queda en −z.
const sofa = (x: number, z: number, giro: number, color: number, w: number): void => {
  const partes: [number, number, number, number, number, number][] = [
    // [ancho, alto, fondo, dx, y, dz] en el marco local del sofá
    [w, 9, 20, 0, 5.5, 0],
    [w, 12, 5, 0, 15, -7.5],
    [4, 14, 20, -w / 2 + 2, 8, 0],
    [4, 14, 20, w / 2 - 2, 8, 0],
  ];
  for (const [pw, h, pd, dx, y, dz] of partes) {
    if (giro === 0) bloque(pw, h, pd, x + dx, y, z + dz, color);
    // three.js, giro +π/2: (dx, dz) -> (dz, −dx)
    else if (giro > 0) bloque(pd, h, pw, x + dz, y, z - dx, color);
    // giro −π/2: (dx, dz) -> (−dz, dx)
    else bloque(pd, h, pw, x - dz, y, z + dx, color);
  }
};

// Losa del piso de la sala (la posición sale del plano) y extensión bajo las revistas.
const LOSA_PRINCIPAL: Rect = { x: 321, z: -372, w: 521, d: 740 };
const LOSA_REVISTAS: Rect = { x: 650, z: 367, w: 191, d: 58 };
const losa = (r: Rect): void => {
  boxes.push({ x: r.x + r.w / 2, y: -0.5, z: r.z + r.d / 2, w: r.w, h: 1, d: r.d, color: 0xdbe6e1, walkable: true });
};
losa(LOSA_PRINCIPAL);
losa(LOSA_REVISTAS);

// Zona de sillones: los sofás forman una U abierta hacia la pared de la entrada.
// Rojos del lado de los estantes, blancos en los extremos enfrentados, y la
// alfombra con su hilera de exhibidores bajos en el centro.
boxes.push({ x: 500, y: 0.4, z: 287, w: 46, h: 0.6, d: 66, color: 0x5f9d45, walkable: true });
for (const z of [266, 287, 308]) bloque(9, 24, 20, 500, 12, z, EXHIBIDOR);
sofa(478, 240, 0, ROJIZO, 34); sofa(516, 240, 0, ROJIZO, 34);
sofa(448, 268, Math.PI / 2, CREMA, 34); sofa(448, 306, Math.PI / 2, CREMA, 34);
sofa(554, 300, -Math.PI / 2, CREMA, 34); sofa(556, 250, -Math.PI / 2, CREMA, 30);
bloque(18, 24, 9, 554, 12, 324, EXHIBIDOR);
// Puf: esfera de radio 9 aplastada a 0.7 de alto.
boxes.push({ x: 556, y: 6, z: 274, w: 18, h: 12.6, d: 18, color: ROJIZO, shape: 'sphere' });

// Zona de escritorios: tres bancos dobles a lo largo de la sala, contados de las
// fotos. Un módulo de mesa sienta a dos personas por lado. Los bancos junto a las
// revistas y al medio tienen cuatro módulos; el más cercano a los estantes tiene
// tres, un módulo menos del lado de la columna.
const MODULO = 37, FIN = 806;
for (const [z, modulos] of [[252, 3], [286, 4], [320, 4]] as const) {
  const largo = modulos * MODULO, cx = FIN - largo / 2;
  bloque(largo, 1.6, 22, cx, 17, z, 0xf7f7f5);
  bloque(largo, 7, 0.8, cx, 21, z, 0xffffff);
  for (let m = 0; m <= modulos; m++) bloque(1.5, 16, 20, FIN - m * MODULO, 8, z, 0xb8bcc2);
  for (let s = 0; s < modulos * 2; s++) {
    for (const lado of [-1, 1]) {
      if (s > 0) bloque(0.8, 7, 8, FIN - s * MODULO / 2, 21, z + lado * 6, 0xffffff);
      const x = FIN - (s + 0.5) * MODULO / 2, silla = (s * 3 + lado + z) % 5 === 0 ? 0x8a9099 : 0xa8c43c;
      bloque(7, 1.5, 6, x, 10, z + lado * 14, silla);
      bloque(7, 8, 1.2, x, 14, z + lado * 16.6, silla);
    }
  }
}

// Revistas: seis hileras de estantería de madera oscura detrás de los escritorios,
// vistas de frente desde ellos. Cada hilera se aleja hacia la pared del fondo (aquí
// tres tramos; las fotos muestran los seis extremos pero no el largo de cada hilera).
for (const x of [680, 706, 732, 758, 784, 810]) {
  for (let b = 0; b < 3; b++) {
    const z = 363 + b * 22;
    bloque(14, 42, 1, x, 21, z - 11, EXHIBIDOR);
    if (b === 2) bloque(14, 42, 1, x, 21, z + 11, EXHIBIDOR);
    for (let y = 0; y <= 40; y += 8) bloque(14, 0.8, 22, x, y + 1, z, EXHIBIDOR);
    for (let y = 0; y < 40; y += 8) bloque(12, 5, 20, x, y + 4, z, 0x9aa7b9);
  }
}
// Detrás de las revistas: la pared queda del lado de la cámara, así que solo se
// dibuja su pie. Junto al recinto de la entrada, el muñón con extintor y un estante chico.
bloque(191, 5, 2, 745.5, 2.5, 424, AMARILLO);
bloque(18, 34, 2, 661, 17, 424, AMARILLO);
bloque(7, 8, 2.5, 661, 22, 421.8, 0xcc2b2b);
bloque(8, 16, 8, 658, 8, 408, EXHIBIDOR);

// Columna entre las dos zonas, con sus gabinetes de madera y dos reposeras.
bloque(12, 62, 12, 606, 31, 292, 0xc9c935);
for (const z of [279, 305]) bloque(12, 46, 14, 606, 23, z, 0x9a5a2c);
// Las reposeras son bloques macizos con el lomo ondulado: una loma alta del
// lado de la columna, un hueco para sentarse y una loma más baja para las
// rodillas. La sala solo tiene cajas, así que la onda se arma con rebanadas.
for (const x of [600, 612]) {
  // Rebanadas finas (medio paso cada una) para que el lomo se vea liso y no en escalones.
  const REBANADAS = 52;
  for (let i = 0; i < REBANADAS; i++) {
    const t = (i + 0.5) / REBANADAS; // 0 = junto a la columna, 1 = los pies
    const alto = 5 + 11 * Math.exp(-(((t - 0.12) / 0.16) ** 2)) + 6 * Math.exp(-(((t - 0.68) / 0.14) ** 2));
    bloque(9, alto, 0.5, x, alto / 2, 269.75 - 0.5 * i, 0xd9c199);
  }
}

// Entrada: recinto de vidrio del lado de la pared, junto a la columna. Su puerta
// da al pasillo entre las dos zonas; el vidrio da la vuelta hacia las revistas.
// La puerta es el hueco entre x 570 y 600 (centro 585) con el dintel encima.
cristal(140, 1, 500, 346); cristal(50, 1, 625, 346); cristal(1, 78, 650, 385);
for (const x of [430, 477, 524, 570, 600, 650]) bloque(1.5, 50, 1.5, x, 25, 346, ALUMINIO);
bloque(30, 2.5, 2, 585, 51, 346, 0x002855);

// Pared del fondo y pared izquierda (izquierda vista desde la entrada), modeladas
// de un video del recorrido. Son paredes lejanas para la cámara por defecto, así
// que cierran la sala sin tapar los estantes.
// Pared del fondo: gabinetes metálicos, dos pares de puertas con persiana, extintor y cortina.
// Queda a un pasillo de distancia de la última hilera (el plano dibuja el piso
// más corto): sin ese pasillo no se podría llegar a la cara de atrás de esa hilera.
bloque(519, 50, 2, 581.5, 25, -371, PARED);
for (const x of [378, 398]) {
  bloque(18, 38, 9, x, 19, -365.5, 0x2b2f36);
  bloque(16, 35, 0.6, x, 19, -360.8, 0xd4d7db);
}
for (const x of [440, 462, 500, 522]) {
  bloque(20, 42, 1, x, 21, -369.5, 0xc5cad0);
  for (let y = 4; y < 42; y += 4) bloque(18, 0.6, 1.4, x, y, -369.4, 0x9aa1a9);
}
bloque(6, 7, 2.5, 548, 22, -368.8, 0xcc2b2b);
bloque(16, 44, 1.5, 572, 22, -369.2, 0x1c2740);

// Lado izquierdo, cerca de la entrada: una pared corta que sobresale con el
// extintor, luego un área cuadrada junto a los sofás, cerrada por una pared crema
// con libreros y por el lado del vestíbulo (puerta de vidrio, media pared blanca
// con ventana, columna blanca).
// La pared corta que sobresale, con el extintor en su propia esquina.
bloque(16, 50, 2, 330, 25, 174, AMARILLO);
bloque(7, 8, 2.6, 331, 22, 176.2, 0xcc2b2b);
// Área cuadrada junto a los sofás: pared crema con un librero alto y uno bajo.
bloque(2, 50, 172, 322, 25, 260, PARED);
for (const [z, alto] of [[226, 30], [207, 30], [188, 15]]) {
  bloque(8, alto, 17, 327.5, alto / 2, z, 0x8a5a33);
  bloque(0.6, alto - 4, 14, 331.8, alto / 2, z, 0x6f8f96);
}
// Vestíbulo: puerta de vidrio en la esquina, media pared blanca con ventana, columna blanca.
bloque(22, 44, 1.5, 334, 22, 346, 0xbfe3e6);
bloque(1.5, 44, 1.8, 334, 22, 346, ALUMINIO);
bloque(71, 18, 2, 380.5, 9, 346, 0xffffff);
vidrio(71, 31, 1, 380.5, 33.5, 346);
bloque(71, 1.5, 1.5, 380.5, 49.5, 346, ALUMINIO);
bloque(12, 62, 12, 422, 31, 344, 0xf4f4f2);

// Dos columnas amarillas en el pasillo entre las hileras 4 y 5 (rótulos 16|13 y
// 20|17), cada una pegada a un extremo del mueble izquierdo de la hilera 5,
// fuera de su frente para no tapar el primer ni el último estante.
for (const x of [367, 594]) bloque(12, 62, 12, x, 31, -30, 0xc9c935);

// El mostrador detrás del vidrio de la entrada.
bloque(64, 16, 11, 500, 8, 359, 0xf7f7f5);

export const SALA_GENERAL: Room = {
  floor: [LOSA_PRINCIPAL, LOSA_REVISTAS],
  entrance: [585, 346],
  entranceLabel: [585, 62, 346],
  boxes,
};

// Esta sala es la única que se modela a mano: el mobiliario se dibuja solo si el
// plano es el de la sala general (316 estantes, límites conocidos), para no pintarlo
// sobre el plano de otra biblioteca. Con una segunda biblioteca hay que mover la
// sala a los datos del esquema en vez de dejarla fija en este archivo.
export function matchesPlan(footprints: Rect[]): boolean {
  if (footprints.length !== 316) return false;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const f of footprints) {
    x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x + f.w);
    z0 = Math.min(z0, f.z); z1 = Math.max(z1, f.z + f.d);
  }
  const cerca = (a: number, b: number) => Math.abs(a - b) <= 6;
  return cerca(x0, 366) && cerca(x1, 775) && cerca(z0, -334) && cerca(z1, 182);
}

// Huella de cada caja que bloquea el paso (para la ruta). Una esfera usa su cuadrado.
export function roomObstacles(room: Room): Rect[] {
  return room.boxes
    .filter((b) => !b.walkable)
    .map((b) => ({ x: b.x - b.w / 2, z: b.z - b.d / 2, w: b.w, d: b.d }));
}
