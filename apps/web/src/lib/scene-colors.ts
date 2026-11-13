// Colores de la vista 3D, compartidos por la sala y por el mueble del panel.
// Three.js necesita números, así que no se leen de las variables CSS; los
// tonos fuertes repiten --bjff-rojo y --tec-turquesa de index.css.

// Marca de un mueble: el mueble entero en el tono suave y el anaquel en el
// fuerte, de la misma familia, para que el anaquel resalte dentro del mueble.
export interface MarkColors {
  unit: number; // estructura del mueble marcado
  books: number; // libros de sus otros anaqueles
  shelf: number; // el anaquel buscado
}

// found: el resultado de la búsqueda. El rojo fuerte solo se usa para «su
// libro está aquí», igual que en el plano 2D.
export const FOUND: MarkColors = { unit: 0xe58d92, books: 0xf3cdd0, shelf: 0xc8202a };
// neighbor: mueble vecino cuando el código cae en un hueco entre dos rangos.
export const NEIGHBOR: MarkColors = { unit: 0x8fd3d6, books: 0xd3eeef, shelf: 0x00a2a8 };

// Muebles sin marcar: madera apagada y libros en azules, sin rojos ni
// turquesas, para que nada compita con la marca.
export const WOOD = 0xc7a57a;
// Lomos en tonos de azul, de más apagado a más vivo.
export const BOOKS = [0x7d8ca3, 0x9aa7b9, 0x66768f, 0xb3bdcb, 0x4f6f9a, 0x6f93c0, 0x34507a, 0x8fb0d8];
export const BACKGROUND = 0xeef2f0;
export const ROUTE = 0x002855; // --tec-azul
export const ROUTE_TRACK = 0x8fa8c9;
