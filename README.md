# BJFF Book Locator

Localizador de libros de la Biblioteca José Figueres Ferrer (Tecnológico de Costa Rica). Los lectores escriben el código de clasificación de un libro y ven en el plano en qué mueble y anaquel está; el personal administra la estructura de la sala, los rangos y el plano.

## Estructura

| Carpeta | Contenido |
|---|---|
| `apps/api` | API en Express 5 + TypeScript. Referencia: [`docs/api.md`](docs/api.md). |
| `apps/web` | Web en React + Vite: búsqueda pública (`/`, con el plano en 3D con three.js y el 2D de respaldo), acceso (`/acceso`) y panel (`/admin`). |
| `packages/classification` | Paquete `@bjff/classification`: normaliza y ordena códigos ([`docs/normalization.md`](docs/normalization.md)). Lo usan la API y la web. |
| `database` | Migraciones de PostgreSQL, que `docker-compose.yaml` aplica al crear la base. |
| `docker` | Configuración de nginx para la imagen de producción de la web ([`Dockerfile`](Dockerfile)). |
| `docs` | Referencia de la API, reglas de los códigos, guía para dibujar planos y decisiones. |

Es un monorepo con [pnpm workspaces](https://pnpm.io/workspaces) (`pnpm-workspace.yaml`): hay un solo `pnpm-lock.yaml`, en la raíz. La versión de pnpm está fijada en `packageManager` (`package.json`); `corepack enable` la instala.

## Desarrollo

Requisitos: Node 24 (con `corepack enable` para pnpm) y Docker.

```sh
pnpm install                     # en la raíz; también compila @bjff/classification
docker compose up -d             # PostgreSQL 16 con las migraciones
cp apps/api/.env.example apps/api/.env   # DB_PASSWORD: la de docker-compose.yaml
pnpm --filter api create-user --username ana --email ana@example.com --name "Ana Pérez"
pnpm --filter api seed-demo --activate   # opcional: esquema de demostración (database/demo)
```

Después, en dos terminales:

```sh
pnpm dev:api                     # API en http://localhost:3000
pnpm dev:web                     # web en http://localhost:5173
```

La web llama a la API en `/api` y Vite reenvía esas peticiones a `localhost:3000` (`API_URL` cambia el destino). Al ser el mismo origen, la cookie de sesión funciona sin configurar CORS.

En desarrollo, la API y la web usan el código fuente de `@bjff/classification` (condición `source` en sus `package.json` y `vite.config.ts`): un cambio en el paquete se ve sin recompilarlo. La compilación de producción usa su `dist/`.

La búsqueda pública muestra el plano en 3D si se puede (decisión [0009](docs/decisions/0009-plano-en-3d.md)). `VITE_VISTA_3D=off`, al correr `pnpm build` o `pnpm dev:web`, la deja siempre en 2D; `?vista=2d` en la dirección abre el 2D.

## Pruebas y compilación

```sh
pnpm test                        # paquete, API y web (la API necesita la base levantada)
pnpm --filter bjff-book-locator-web lint
pnpm build                       # paquete, API (apps/api/dist) y web (apps/web/dist)
```

## Despliegue

Hay dos formas, con el mismo código:

- **Servicios gratuitos**: web en Vercel, API en Render y base en Neon ([`docs/despliegue.md`](docs/despliegue.md)).
- **Servidor propio con Docker**: base, API y web en contenedores, con [`docker-compose.prod.yaml`](docker-compose.prod.yaml) ([`docs/instalacion-docker.md`](docs/instalacion-docker.md)).

Los requisitos para alojarlo (servidor, red, seguridad y operación) están en el [informe de alojamiento](docs/informe-alojamiento.md), y los requerimientos del sistema en [`docs/requirements.md`](docs/requirements.md).

```sh
cp .env.example .env             # POSTGRES_PASSWORD y WEB_PORT
docker compose -f docker-compose.prod.yaml up -d --build
```
