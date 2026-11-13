# Decisión: plano en 3D en la búsqueda pública

- **Estado:** Aceptada
- **Fecha:** 2026-11-12

## Contexto

La búsqueda pública ([decisión 0007](0007-busqueda-publica.md)) marca un mueble en un plano que está dibujado en proyección isométrica. En ese dibujo los muebles se ven como bloques sin altura ni anaqueles, y al lector le cuesta pasar de «el mueble marcado» a «el anaquel de arriba hacia abajo» y a «cómo llego desde la puerta».

La [decisión 0001 §5](0001-ubicaciones-y-mapas.md#5-un-solo-plano-superior) fija un único plano por esquema y descarta otras vistas. Esta decisión no la cambia: la vista 3D se deriva de ese mismo plano.

## Decisión

### Una escena 3D como vista por defecto, con el plano 2D de respaldo

La página de búsqueda muestra la sala en 3D con [three.js](https://threejs.org/) usado directamente, sin `react-three-fiber`. La escena se dibuja solo cuando algo cambia (controles, tamaño, animación) y reutiliza una misma caja para todos los muebles, así que un envoltorio de React no aporta nada y se evita una dependencia más.

El plano 2D sigue existiendo, de dos formas:

- **Respaldo**, cuando el 3D no se puede usar: el plano no se puede convertir (sección siguiente), el navegador no ofrece WebGL2 (o falla al iniciarlo, o el contexto se pierde después), o el lector usa colores forzados del sistema (`forced-colors: active`).
- **Elección del lector**: `?vista=2d` en la dirección, con un botón que alterna entre `2D` y `3D`. La dirección conserva el código buscado.

La vista 2D que elige el lector es la misma escena sin perspectiva: una cámara de campo muy angosto desde lejos, que se ve como el plano isométrico. Se arrastra para desplazarla y se gira de a cuartos de vuelta, para ver la sala desde sus cuatro ángulos. Muestra los anaqueles, la marca y el camino; no tiene el recorrido, que necesita la cámara en perspectiva. Se probó antes una vista desde arriba dibujada en SVG, pero desde arriba no se distingue el anaquel ni se sigue bien el camino.

Esa vista desde arriba (`apps/web/src/lib/plan-2d.ts`, con los mismos datos y colores) queda como respaldo cuando la escena no arranca. Con el plano sin convertir, o con el 3D apagado, queda el dibujo original.

La vista 3D no cambia la regla de la 0001: no hay un segundo dibujo ni cambios en la base de datos. El 3D sale del mismo SVG de `schemes.map_svg`, más el número de anaqueles de cada figura (ver más abajo).

En el 3D, cada mueble se dibuja con sus anaqueles; el mueble encontrado se marca en rojo y, dentro de él, el anaquel buscado (los vecinos de un hueco, en turquesa, igual que en el 2D). El panel de resultados dibuja también ese mueble en 3D, con los anaqueles marcados, en lugar del diagrama plano; si falla, vuelve al diagrama plano.

### La geometría sale de deshacer la proyección isométrica, todo o nada

`apps/web/src/lib/plan-geometry.ts` lee las figuras `id="loc-<código>"` del plano ya limpiado por DOMPurify y calcula, para cada una, el rectángulo que ocupa en el piso (`X = y + x/√3`, `Z = y − x/√3`). Las aristas de un mueble dibujado a 30° y 150° quedan alineadas con los ejes del piso; se aceptan desviaciones de hasta unos 2°.

Es **todo o nada**: si una sola figura no se puede convertir, la página completa se queda en 2D. Se exige que cada figura:

- sea un `path` o un `polygon`, con cuatro esquinas (un `path` solo con `M L H V Z`, sin curvas ni subtrazados);
- no tenga `transform` ni en ella ni en ninguno de sus grupos;
- tenga aristas alineadas con los ejes del piso;
- no esté dibujada alrededor de otras figuras etiquetadas (una figura cuyo código es prefijo de otro, como `6-1` y `6-1-10`), y no repita un código.

El motivo: un resultado de búsqueda nunca debe señalar una figura que no tiene bloque en la escena. Mostrar la mitad de los muebles en 3D y el resto sin dibujar sería peor que quedarse en el plano que ya funciona. Las reglas para quien dibuja están en la [guía de mapas](../guia-mapas.md#8-planos-que-se-pueden-ver-en-3d).

### Cantidad de anaqueles desde un endpoint de solo lectura

El plano no dice cuántos anaqueles tiene cada mueble. `GET /search/structure` (ver [`api.md`](../api.md#búsqueda-pública)) responde, para cada figura dibujada, cuántas ubicaciones hijas directas tiene (`0` si no tiene). Se arma con la copia en memoria del esquema activo de la 0007 (su árbol de ubicaciones y los códigos dibujados), así que no compara rangos, no cambia el esquema ni agrega migraciones. La respuesta lleva `ETag` y `Cache-Control: no-cache`.

Con `0` el mueble se dibuja como un bloque cerrado, igual que en el plano 2D.

### La sala se modela a mano, para una sola sala

Los estantes salen del plano, pero el resto de la sala (paredes, vidrios, mostrador, sofás, columnas, el piso) no está en él. Se modela a mano, a partir de fotos y de un video, en un solo archivo: `apps/web/src/lib/room-sala-general.ts`.

- Solo se aplica si el plano es el de la sala general: 316 figuras y límites del piso dentro de unas pocas unidades de los esperados. Con otro plano, el 3D muestra los estantes sobre una losa plana, sin mobiliario.
- **Techo de esta decisión:** sirve para una sola biblioteca. Con una segunda hay que mover la sala a los datos del esquema, en lugar de dejarla fija en el código de la web.
- **Las medidas son estimadas**, tomadas de fotos y de un video; no se midieron en el lugar. El 3D orienta, no es un levantamiento.

### El camino se calcula, no se dibuja

El camino desde la entrada hasta el mueble encontrado se calcula con una búsqueda sobre una cuadrícula del piso (`apps/web/src/lib/route.ts`): los estantes y el mobiliario son obstáculos, penaliza los giros para que haya pocas esquinas, y el destino es el frente de uno de los lados largos del mueble, el que dé el camino más corto. Se dibuja como una fila de puntos en el aire, a media altura de los muebles, con una flecha en 3D cada cinco piezas, que avanza hasta el mueble. El botón «Recorrido» hace caminar una figura por ese mismo camino, con la cámara siguiéndola en tercera persona.

Como la entrada es un punto del archivo de la sala, **el camino solo existe cuando ese archivo se aplica**. Tampoco existe si el resultado es solo un mueble vecino de un hueco. Calcularlo evita dibujarlo a mano para cada mueble y se rehace solo si el plano cambia.

### Piso liso, sin la imagen de fondo del plano

En el 3D no se usa la imagen de fondo del plano. Esa imagen ya trae estantes dibujados en perspectiva y se verían como un segundo juego de estantes bajo los reales. El piso es una losa de un solo color.

### three.js se carga aparte, y solo si el 3D se puede usar

three.js es una dependencia grande y solo la usa esta vista. La página lo importa de forma dinámica (`import()`), así que Vite lo separa en su propio archivo con hash, y solo lo pide si el 3D se ofrece (las dos vistas del lector, 3D y 2D, usan la escena). El resto de la web, incluido el panel de administración, no lo descarga. Todo sale del propio sistema: no hay CDN.

Dos interruptores lo apagan:

- **`VITE_VISTA_3D=off`** al compilar la web: la búsqueda pública se queda siempre en 2D y no se ofrece el botón de cambio. En la imagen de Docker se pasa como argumento de construcción (`VITE_VISTA_3D` en el `.env`, ver `.env.example`) y se aplica al reconstruir.
- **`?vista=2d`** en la dirección, para un lector.

### Celular: la respuesta debajo del plano, en las dos vistas

Con menos de 720 px de ancho el plano ocupa la parte de arriba (66 % del alto) y el formulario y la respuesta quedan debajo, sin tapar el plano. Así el plano no queda tapado por la respuesta, y las dos vistas se comportan igual. Los botones del plano pasan a una sola fila con etiquetas cortas.

## Consecuencias

- La búsqueda pública depende de WebGL2 para el 3D. Sin él, el lector ve el plano 2D y no pierde información.
- Un plano que no cumple las reglas de la guía de mapas sigue funcionando, pero solo en 2D. El reporte de validación del plano no avisa de esto (no es un error para publicarlo).
- Para que el plano salga en 3D hay que etiquetar los muebles, no una cara o una fila completas. Etiquetar un grupo o una figura que rodea a otras sigue siendo válido para publicar ([0003](0003-codigos-minimo-y-publicacion.md)), pero ese plano se ve en 2D.
- El mobiliario y el camino son exclusivos de la sala general. Una segunda sala sale en 3D solo con sus estantes, sin camino.
- La API de búsqueda gana una ruta pública, `GET /search/structure`, que solo cuenta ubicaciones hijas; no hay datos de lectores.
- La web pasa a depender de `three` y sus pruebas (`pnpm test` de la raíz las incluye). `apps/web/tsconfig.app.json` excluye los `*.test.ts` de la compilación.

## No incluido

- **Texto para el lector con la estructura interna** (fila, cara, mueble): la respuesta sigue diciendo «el mueble marcado en el plano», como pide la historia 1.
- **Pruebas de la escena.** Hay pruebas de la geometría, el camino y la sala (`lib/*.test.ts`), pero no de `Map3D.tsx` ni de `ShelfUnit3D.tsx`.
- **Verificación en celulares reales.** El diseño para celular no se probó en dispositivos reales.
