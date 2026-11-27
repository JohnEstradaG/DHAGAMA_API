# DHAGAMA_API

API de **Dhagama Transportes**: Express 5, TypeScript y MariaDB. Misma estructura y autenticación que `king_moon_api`.
Toda la lógica de datos está en procedimientos almacenados de `DHAGAMA_DB`. La API valida la entrada con `zod`, aplica los permisos por rol y llama a los procedimientos con un usuario de solo `EXECUTE`.

## Requisitos

- Node.js 20 o más nuevo
- La base creada con `DHAGAMA_DB` (`npm run migrate` en ese repositorio)

## Instalación

```bash
npm install
cp .env.example .env     # DB_USER y DB_PASSWORD: el usuario dhagama_app que crea DHAGAMA_DB
npm run compile          # compila a build/
npm start                # http://localhost:3001
```

Desarrollo: `npm run build` (tsc en modo watch) y, en otra terminal, `npm run dev` (nodemon).

## Scripts

| Script | Qué hace |
|---|---|
| `npm run typecheck` | Revisa los tipos sin generar archivos |
| `npm test` | Compila y ejecuta la prueba de integración. Crea la base temporal `dhagama_api_test` con las migraciones de `../DHAGAMA_DB` y la borra al terminar |

## Autenticación

Igual que KING_MOON: token aleatorio en cookie `httpOnly` (web) o `Authorization: Bearer` (app, con `X-Client-Type: mobile`). En la base solo se guarda su hash SHA-256. Contraseñas con `bcrypt`, bloqueo tras 5 intentos fallidos, límite de peticiones por IP, bitácora de accesos y enlaces por correo de un solo uso para definir o restablecer la contraseña.

## Roles

| Rol | Puede |
|---|---|
| Administrador | Todo: usuarios, bitácora, nómina, parámetros y lo de los otros roles |
| Coordinador | Catálogos (consulta y cambios), viajes (incluye foliar y eliminar), facturas y reportes de clientes |
| Auxiliar | Consultar catálogos y viajes, capturar y editar viajes y agregar gastos |

## Rutas (`/api`)

Respuesta estándar: `{ date, message: 'ok' | 'error', description, response }`.

| Ruta | Descripción |
|---|---|
| `POST /auth/log-in`, `/log-out`, `GET /auth/me`, `POST /auth/change-password`, `/forgot-password`, `/access-link`, `/set-password` | Sesión |
| `GET/POST /users`, `GET/PUT /users/:id`, `PUT /users/:id/status`, `POST /users/:id/access-link`, `GET /users/roles` | Usuarios (Administrador) |
| `GET /login-log` | Bitácora de accesos (Administrador) |
| `GET /lookups` | Tipos de unidad y de gasto, estados de viaje y de factura, roles |
| `/clients`, `/destinations`, `/owners`, `/operators`, `/units`, `/rates` | Catálogos: `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `PUT /:id/status` (1 activo, 2 inactivo, 3 eliminado) |
| `GET /travels`, `/travels/totals`, `/travels/:id` | Lista con filtros y totales, y detalle con gastos |
| `POST /travels`, `PUT /travels/:id`, `POST /travels/:id/expenses` | Capturar, editar (solo Capturado) y agregar gasto |
| `PUT /travels/:id/folio`, `DELETE /travels/:id` | Foliar y eliminar (Coordinador o Administrador) |
| `GET /bills`, `/bills/totals`, `/bills/:id`, `/bills/:id/available-travels` | Facturas (Coordinador o Administrador) |
| `POST /bills`, `PUT /bills/:id`, `PUT /bills/:id/mark-due`, `PUT /bills/:id/cancel` | Alta, edición, marcar por vencer y cancelar |
| `POST /bills/:id/travels`, `DELETE /bills/:id/travels/:idTravel`, `POST /bills/:id/payments` | Viajes de la factura y abonos |
| `GET /payroll/:type/pending`, `GET /payroll/:type/:idPerson/travels`, `POST /payroll/:type/:idPerson/pay` | Nómina pendiente y pago (`type`: `driver` o `owner`, solo Administrador) |
| `GET /payroll/payments`, `/payroll/payments/totals`, `/payroll/payments/:id/travels` | Pagos realizados y reportes de pagos |
| `GET /settings`, `PUT /settings/:code` | Parámetros de cálculo (Administrador) |
| `GET /reports/clients-balance`, `/reports/clients/:id/bills` | Reportes de clientes |

Los reportes de viajes, facturas y pagos usan los mismos `GET` de lista con filtros (`idClient`, `idUnit`, `idOperator`, `periodMonth`, `idStatus`, `from`, `to`, entre otros).

Errores de negocio de los procedimientos (por ejemplo, "El abono no puede ser mayor al saldo pendiente") se devuelven con código 400 y el mensaje tal cual. Duplicados dan 409.

## Tiempo real

Opcional. Con `SOCKET_URL` y `SOCKET_API_KEY` la API avisa los cambios (`travels`, `bills`, `payroll`, `catalogs`, `users`) al servidor de `DHAGAMA_SOCKET`, que aún no existe. Sin esas variables la API funciona igual.

## Reglas de negocio

Ver `docs/reglas-de-negocio.md`. Las fórmulas viven en las vistas `v_travels` y `v_bills` de `DHAGAMA_DB`.
