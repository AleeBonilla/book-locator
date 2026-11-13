# Historias de usuario

Historias principales implementadas en BJFF Book Locator, agrupadas por quién las usa. Cada una indica qué la cumple y dónde está definida o implementada.

**Estado de cada parte**

- **Backend:** API en `apps/api`, en `main`, con pruebas automáticas.
- **Frontend:** web en `apps/web`, en `main`, conectada a la API.

Los requerimientos que se derivan de estas historias, con su trazabilidad, están en [`docs/requirements.md`](docs/requirements.md).

## Lectores (búsqueda pública)

### 1. Encontrar dónde está un libro

**Como** lector, **quiero** escribir el código de clasificación de un libro **para** saber en qué mueble de la biblioteca buscarlo.

- La búsqueda no requiere iniciar sesión.
- El plano marca el mueble en rojo y una flecha animada lo señala, con cualquier nivel de zoom.
- La respuesta no usa terminología interna (filas, caras, códigos de ubicación ni rangos): dice «Está en el mueble marcado en el plano».
- El código se puede escribir como aparece en el catálogo, con o sin espacios, guiones, superíndices o puntos de más (`001.42 H557m4`, `001.42H557m^4`).
- La búsqueda viaja en la dirección (`?codigo=…`), así se puede recargar o compartir.

*Backend:* `GET /search` (decisión 0007). *Frontend:* `apps/web/src/pages/SearchPage.tsx`.

### 2. Saber en qué anaquel buscar

**Como** lector, **quiero** que me indiquen el anaquel **para** no revisar el mueble entero.

- Si hay rangos cargados por anaquel, se indica cuál, contando desde arriba («Tercer anaquel, contando desde arriba, de 5»), con un dibujo del mueble.
- Si el libro puede estar en dos anaqueles cuyos rangos se superponen, se indican los dos.
- Si los rangos solo están cargados por mueble, se indica el mueble y no se menciona ningún anaquel.

*Backend:* campos `below_highlight` y `path` de `GET /search`. *Frontend:* `components/SearchResults.tsx`.

### 3. Orientarme cuando el código no tiene un lugar asignado

**Como** lector, **quiero** saber dónde debería estar un libro aunque su código caiga entre dos rangos **para** poder buscarlo igual.

- Se marcan en turquesa las ubicaciones vecinas: la que termina justo antes y la que empieza justo después.
- En los extremos de la colección se indica solo la vecina que existe.

*Backend:* `relation: before | after` en `GET /search` (decisión 0001 §2).

### 4. Entender por qué no se encontró un código

**Como** lector, **quiero** que me expliquen si escribí mal el código **para** poder corregirlo.

- Un código que no se puede interpretar responde con un mensaje claro y un ejemplo de cómo escribirlo.

*Backend:* `normalization.md` y respuesta 422 de `GET /search`.

### 5. Recorrer el plano

**Como** lector, **quiero** acercar, alejar y desplazar el plano **para** ubicarme en la sala.

- En el plano 2D funciona con la rueda del mouse, arrastrando, con dos dedos, con doble clic, con el teclado y con botones.
- En el plano 3D, arrastrar con el botón izquierdo (o con un dedo) gira la vista; arrastrar con el botón derecho (o con dos dedos) la desplaza por el piso; la rueda (o el pellizco) acerca y aleja, y el doble clic acerca hacia el punto tocado.
- En el 3D con el teclado: `+` y `-` acercan y alejan, `0` muestra todo el plano, las flechas desplazan y `Mayús` con las flechas izquierda o derecha giran la vista. Los botones «Ver el camino», «Ir al resultado» y «Ver todo el plano» encuadran cada parte, y «Acercar» y «Alejar» hacen lo mismo que en el 2D.
- Al buscar, el plano se acerca solo al resultado, sin quedar tapado por el panel ni por los controles; en 3D encuadra el camino desde la entrada o, si no hay camino, el mueble.
- Con «reducir movimiento» activo en el sistema, los encuadres son inmediatos y la animación se detiene.
- En celular, el plano queda arriba y la respuesta debajo, sin taparlo, en las dos vistas.

*Frontend:* `components/MapCanvas.tsx` (2D) y `components/Map3D.tsx` (3D); la disposición en celular, en `pages/SearchPage.css`.

### 18. Ver la sala en 3D con el anaquel marcado

**Como** lector, **quiero** ver la sala en 3D, con los muebles y sus anaqueles, **para** reconocer el lugar y saber cuál anaquel revisar.

- La búsqueda abre en 3D si el plano se puede convertir y el navegador tiene WebGL2; si no, muestra el plano 2D sin avisos de error.
- Cada mueble se dibuja con sus anaqueles. El mueble encontrado se marca en rojo suave y el anaquel buscado en rojo fuerte, con una flecha sobre el mueble; si el código cae en un hueco, los vecinos se marcan igual en turquesa.
- El panel de resultados muestra ese mueble en 3D con el anaquel marcado, contando desde arriba. Si el 3D no arranca, muestra el diagrama plano.
- En la sala general se dibujan también las paredes, los vidrios, el mostrador, los sofás y las columnas. Sus medidas son estimadas, no tomadas en el lugar.
- Con colores forzados del sistema, el plano se muestra en 2D.

*Backend:* `GET /search/structure` (decisión 0009). *Frontend:* `lib/plan-geometry.ts`, `lib/room-sala-general.ts`, `components/Map3D.tsx`, `components/ShelfUnit3D.tsx`, `pages/SearchPage.tsx`.

### 19. Ver el camino desde la entrada

**Como** lector, **quiero** ver por dónde caminar desde la entrada hasta el mueble **para** llegar sin recorrer toda la sala.

- Una fila de puntos en el aire, a media altura de los muebles, con una flecha en 3D cada cinco piezas, avanza desde la entrada hasta el frente del mueble encontrado, rodeando estantes y mobiliario. Alrededor de la figura no se dibujan, para que no la atraviesen.
- El botón «Ver el camino» encuadra el camino completo; al buscar, la vista ya lo encuadra.
- El botón «Recorrido» hace caminar una figura desde la entrada hasta el mueble, con la cámara siguiéndola desde atrás; al llegar, la figura queda frente al mueble. Con «reducir movimiento» se muestra directamente la llegada.
- En el anaquel buscado se enciende un libro a la vez, al azar: el libro puede ser cualquiera de ese anaquel. Si el resultado abarca dos anaqueles, cada uno lleva el suyo.
- El camino se muestra solo en la sala general y solo cuando hay un mueble encontrado. Si el código cae en un hueco, o el plano es otro, no hay camino y se marca el mueble.

*Frontend:* `lib/route.ts`, `lib/room-sala-general.ts`, `components/Map3D.tsx`.

### 20. Elegir el plano 2D

**Como** lector, **quiero** poder pasar al plano 2D **para** usar la vista que me resulte más clara o más ligera.

- La vista 2D es la misma sala sin perspectiva, como un plano isométrico, con los mismos colores, los anaqueles, la marca y el camino. Se arrastra para desplazarla y el botón «Girar» la gira un cuarto de vuelta, para verla desde sus cuatro ángulos. No tiene el recorrido.
- Si la escena no arranca (sin WebGL2), se muestra la sala dibujada desde arriba, con los mismos colores; si el plano no se puede convertir, o el 3D está apagado, el dibujo original.
- Un botón («2D» / «3D») cambia de vista y conserva el código buscado; `?vista=2d` en la dirección abre el plano 2D, y se puede compartir.
- Quien administra el sistema puede apagar el 3D al compilar la web con `VITE_VISTA_3D=off`; entonces la búsqueda siempre es 2D y no hay botón de cambio.

*Frontend:* `pages/SearchPage.tsx`.

## Personal de la biblioteca (administración)

### 6. Iniciar y cerrar sesión

**Como** integrante del personal, **quiero** iniciar sesión con mi usuario o correo **para** acceder a la administración.

- Las contraseñas se guardan con argon2id; la sesión vive en una cookie `HttpOnly`.
- Un error no revela si el usuario existe.
- Las rutas de administración responden 401 sin sesión.

*Backend:* `/auth/login`, `/auth/logout`, `/auth/me`. *Frontend:* `pages/LoginPage.tsx`.

### 7. Administrar esquemas

**Como** personal, **quiero** crear y listar esquemas de la sala **para** preparar cambios sin afectar lo que ven los lectores.

- La lista muestra el estado en palabras: «En uso», «Faltan rangos», «Sin rangos», «Listo para publicar».

*Backend:* `GET/POST/PATCH /schemes`. *Frontend:* `pages/admin/SchemesPage.tsx`.

### 8. Armar la estructura física

**Como** personal, **quiero** describir la sala como un árbol de ubicaciones (fila, cara, mueble, anaquel…) **para** reflejar cómo está organizada.

- Los códigos de ubicación (`6-1-10`) se generan solos a partir de la posición y se recalculan al mover, reordenar o eliminar.
- Las ramas pueden ser irregulares.
- La estructura queda fija mientras haya rangos asignados.

*Backend:* `/schemes/:id/locations`, `/locations/:id` y `/move`; migraciones 003 y 004 (decisión 0003 §1). *Frontend:* `components/admin/LocationTree.tsx` y `LocationPanel.tsx`.

### 9. Definir el mínimo para publicar

**Como** personal, **quiero** indicar hasta qué nivel deben estar cargados los rangos **para** poder publicar sin tener que cargar cada anaquel.

- El mínimo se marca por nivel («todos los muebles») y se guarda por ubicación.
- Se acepta en ramas irregulares, siempre con una sola marca por camino.

*Backend:* `PUT /schemes/:id/range-required`; columna `range_required` (decisión 0003 §2).

### 10. Cargar los rangos de clasificación

**Como** personal, **quiero** asignar a cada ubicación el primer y el último código que contiene **para** que la búsqueda sepa dónde está cada libro.

- Cada código se valida con las reglas de normalización y muestra el motivo si es inválido.
- El inicio no puede ir después del fin según las reglas de ordenamiento, no como texto.
- Cuando todos los hijos de una ubicación tienen rango, el de la ubicación se calcula solo.
- En el panel, los anaqueles de un mueble se cargan de corrido con Tab y se guardan solos al salir de la fila.

*Backend:* `PUT/DELETE /locations/:id/range` (decisión 0005). *Frontend:* `components/admin/RangeRow.tsx`.

### 11. Saber qué falta para publicar

**Como** personal, **quiero** ver qué le falta a un esquema **para** completarlo sin adivinar.

- El estado (`DRAFT` → `ASSIGNED`) lo calcula el sistema.
- El reporte indica, por código, las ubicaciones sin rango, las ramas sin marca y los problemas del plano.
- En el panel, los cuatro pasos (estructura, rangos, plano, publicación) llevan a lo pendiente, y el árbol muestra «Faltan N» por rama.

*Backend:* `assignment` en `GET /schemes/:id`. *Frontend:* `components/admin/SchemeSteps.tsx`.

### 12. Cargar el plano de la sala

**Como** personal, **quiero** subir el plano en SVG **para** que los lectores vean dónde están los muebles.

- Se puede validar un archivo sin guardarlo.
- El reporte indica las ubicaciones obligatorias sin dibujar, las figuras con códigos inexistentes y las etiquetas mal escritas.
- Un SVG con contenido peligroso se rechaza indicando la línea.
- Se puede descargar la hoja de códigos (CSV) para quien diseña el plano.

*Backend:* `/schemes/:id/map`, `/map/validate`, `/map/report`, `/codes` (decisión 0006). *Frontend:* `components/admin/MapTab.tsx`.

### 13. Publicar y poner en uso un esquema

**Como** personal, **quiero** publicar un esquema completo y activarlo **para** que la búsqueda pública lo use.

- Solo se publica con el mínimo asignado y un plano completo; si falta algo, se explica qué.
- Un esquema publicado no se puede editar.
- Solo hay un esquema en uso a la vez, y no se puede despublicar mientras esté en uso.
- Activar pide confirmación.

*Backend:* `/schemes/:id/publish`, `/unpublish`, `/activate` (decisión 0003 §4).

### 14. Preparar cambios sobre un esquema en uso

**Como** personal, **quiero** copiar un esquema publicado **para** editarlo sin afectar la búsqueda hasta que la copia esté lista.

- La copia conserva la estructura, los códigos, las marcas, los rangos y el plano, y nace sin publicar.
- Al activarla, el esquema anterior deja de estar en uso.

*Backend:* `POST /schemes/:id/copy`.

## Diseño de planos

### 15. Dibujar el plano con cualquier herramienta

**Como** persona que diseña el plano, **quiero** reglas claras para etiquetar las figuras **para** que el plano funcione sin depender de una herramienta.

- Cada figura se etiqueta con el nombre de capa `loc-<código>`, copiado de la hoja de códigos.
- La guía explica qué está permitido y qué no, cómo exportar desde Figma, Inkscape e Illustrator, y qué significa cada mensaje del reporte.
- La guía indica también qué necesita un plano para verse en 3D; si no lo cumple, se ve en 2D.

*Documentación:* `docs/guia-mapas.md`.

## Requisitos del sistema

### 16. Comparar códigos según las reglas de la biblioteca

**Como** biblioteca, **queremos** que los códigos se ordenen según nuestras reglas (prefijo, DDC, Cutter, edición) y no alfabéticamente **para** que la búsqueda sea exacta.

- Cada código se normaliza y se convierte en una clave binaria (`BYTEA`) que PostgreSQL compara directamente.
- `S248 < S25`, `q6 < q10`, `999 < A863`; la Ñ va entre la N y la O.

*Documentación:* `docs/normalization.md`, `docs/classification-ordering.md`, `docs/sort-key.md`. *Código:* `packages/classification` (paquete `@bjff/classification`, compartido por la API y la web).

### 17. Mostrar planos sin riesgos

**Como** biblioteca, **queremos** que un plano subido no pueda ejecutar código en las pantallas de los lectores.

- El backend valida el SVG con una lista blanca (saxes), y el navegador lo vuelve a limpiar con DOMPurify.
- El plano se sirve con una política de contenido que bloquea scripts.

*Documentación:* decisión 0006.

## Pendiente

- Importar los rangos desde el Excel de la colección.
- Limitar la cantidad de búsquedas por IP (decisión 0007, pendiente).
