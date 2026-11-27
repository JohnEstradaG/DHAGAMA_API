# Reglas de negocio de Dhagama Transportes

Fuente: rama `origin/dev/Reports/John` de `DhagamaTransportesWEB` (Angular 11 + Firestore, sin backend).
Esa rama contiene las ramas de Facturación, Catálogos y Nóminas. Este documento describe el comportamiento actual
y marca con **[DECIDIR]** los puntos donde el sistema viejo es ambiguo o tiene errores.

## 1. Catálogos

| Catálogo | Campos | Valores fijos |
|---|---|---|
| Usuarios | nombre, apellidos, email, teléfono (10 dígitos), rol | Administrador, Cordinador, Auxiliar |
| Clientes | contacto, nombre, días de crédito, teléfono | |
| Destinos | dirección, nombre corto, tipo | Entrega, Carga |
| Operadores | nombre, apellidos, email, licencia, teléfono, foto | |
| Propietarios | nombre, teléfono, comisión (%), tipo | Interno, Tercero, Externo |
| Unidades | marca, capacidad de carga, descripción, placas, tipo, propietario | Trailer, Torton, 3 1/2 |
| Tarifas | nombre, cliente, destino de entrega, tipo de unidad, monto, pago al operador por viaje | Trailer, Torton, 3 1/2 |

- Una unidad pertenece a un propietario. El propietario de un viaje se toma de la unidad.
- Una tarifa define cliente, destino de entrega y monto. Al elegir tarifa en un viaje, cliente y destino de entrega se fijan por ella.
- Al crear un usuario u operador se genera una contraseña aleatoria de 8 caracteres y se muestra una sola vez en un diálogo.
  **[DECIDIR]** En el sistema nuevo se propone el flujo de KING_MOON (enlace de acceso por correo) en lugar de mostrar la contraseña.
- El rol se muestra en la barra superior, pero el sistema viejo no restringe pantallas por rol. **[DECIDIR]** Qué puede hacer cada rol.

## 2. Viajes

Campos de captura: tipo (Local o Foráneo), unidad, destino de carga, operador, tarifa, fecha de carga, fecha de entrega, periodo (mes).
Se identifican con `tripId` (10 dígitos tomados del reloj). **[DECIDIR]** Usar un folio consecutivo en lugar del reloj.

Cálculo al capturar:

- `totalTrip` = monto de la tarifa
- `iva` = 16 % de `totalTrip`
- `retención` = 4 % de `totalTrip`
- `total` = `totalTrip` + `iva` − `retención`

Gastos del viaje (se agregan al viaje, tipo y monto obligatorios):

- Tipos: Maniobra, Estadías, Casetas, Extras.
- Cada gasto guarda `iva` = 16 % del monto.
- La retención del gasto es 4 % solo si el tipo es Extras. En los demás tipos es 0.
- El comentario es obligatorio solo en Extras. En los demás se guarda "N/A".
- Cuando el viaje ya no está en estado 0 no se puede cambiar tipo ni monto de los gastos existentes.

Estados del viaje:

| Estado | Significado | Cómo se llega |
|---|---|---|
| 0 | Capturado | Alta del viaje |
| 2 | Foliado | Se asigna un folio de viaje (solo desde estado 0) |
| 3 | Facturado | Se asigna a una factura de tipo "Facturable" |
| 4 | En factura "No se factura" | Se asigna a una factura de tipo "No se factura" |

Quitar un viaje de una factura, o cancelar la factura, lo regresa a estado 2 y limpia su `billId`.

**[DECIDIR] Error en el sistema viejo.** La lista de viajes recalcula totales distinto de la captura:
suma el 4 % de `totalTrip` al total y también a la retención, y no incluye el IVA del viaje. Se propone usar
una sola fórmula en todo el sistema: total del viaje = `totalTrip` + IVA − retención + suma de gastos (monto + IVA − retención).

## 3. Facturas

Campos: número de factura, tipo (Facturable o No se factura), cliente, fecha de factura, fecha de contra-recibo,
fecha de pago, días por vencer, semana.

- `invoice` es un identificador interno de 10 dígitos que enlaza viajes con la factura. El número de factura lo captura el usuario.
- Fecha de pago = fecha de factura + días de crédito del cliente.
- Días por vencer = días entre hoy y la fecha de pago, mínimo 0.
- Al editar no se puede cambiar cliente ni número de factura.
- El monto de la factura (`payment`) es la suma de `total` de los viajes asignados. El saldo pendiente se reinicia a ese monto cada vez que el total cambia.
  **[DECIDIR]** Esto borra el efecto de abonos ya hechos si se agrega o quita un viaje después de abonar. Se propone calcular el saldo como monto menos abonos.
- Solo se asignan viajes en estado 2 (foliados).

Abonos:

- El abono debe ser mayor que 0 y no mayor que el saldo pendiente.
- Se registra fecha y monto, y se resta del saldo.

Estados de la factura:

| Estado | Nombre | Regla |
|---|---|---|
| 0 | Creada | Alta |
| 1 | Por vencer | El usuario la marca manualmente |
| 2 | Vencida | Pasa de 1 a 2 cuando los días por vencer llegan a 0 |
| 3 | Pagada | Saldo = 0 y estado 1 o 2 |
| 4 | Cancelada | Acción del usuario. Pone saldo y monto en 0 y libera sus viajes |

Hoy estos cambios los dispara el navegador al abrir la lista. **[DECIDIR]** En el sistema nuevo los calcula la API (consulta o tarea programada).

## 4. Nóminas

Se consideran viajes con estado entre 2 y 4 (foliados o facturados) que aún no se pagan al operador (`driverPay = false`) o al propietario (`ownerPay = false`).

Pago al operador, por viaje:

- Foráneo: 15 % de `totalTrip`.
- Local: el campo "pago por viaje" de la tarifa.

Pago al propietario, por viaje:

- Foráneo: `totalTrip` − 650 + total de gastos.
- Local: `totalTrip` − (`totalTrip` × comisión % ÷ 100) + total de gastos.

Registro del pago:

- El monto capturado debe ser igual al acumulado del operador o propietario.
- Se guarda un pago con tipo (Operador o Propietario), id, monto, fecha y la lista de viajes cubiertos.
- Los viajes cubiertos se marcan como pagados (`driverPay` o `ownerPay` en verdadero).

**[DECIDIR] Error en el sistema viejo.** Al registrar el pago, el código marca como pagados todos los viajes pendientes
de todos los operadores o propietarios, no solo los de la persona que se paga. El sistema nuevo marcará solo sus viajes.

**[DECIDIR]** El valor 650 de viajes foráneos y el 15 % de operador están fijos en el código. Se propone guardarlos como parámetros configurables.

## 5. Reportes

Todos son de lectura con filtros:

- Viajes: cliente, unidad, destino de entrega, operador, periodo y rango de fechas.
- Facturas: cliente, periodo (semana), estado y rango de fechas.
- Clientes: saldo pendiente por cliente (facturas con estado mayor a 0) y detalle de facturas del cliente.
- Pagos a operadores y a propietarios: filtro por persona y rango de fechas.

**[DECIDIR]** El filtro de fechas del reporte de facturas usa dos veces "mayor que"; el rango debe ser desde/hasta.

## 6. Autenticación

Hoy: Firebase Auth (correo y contraseña) y una colección `admins`/`users` con el perfil. Se reemplaza por el modelo de KING_MOON
(API propia con sesión, `bcrypt`, bitácora de accesos y guards de autenticación y de rol).

## 7. Datos a migrar de Firestore a MariaDB

Colecciones: `users`, `clients`, `destinations`, `operators`, `owners`, `units`, `rates`, `travels` (con `expenses` incrustados),
`bills` (con `paymentsMade` incrustados), `payments` (con la lista de viajes cubiertos).

## 8. Decisiones aplicadas en el sistema nuevo

Las marcas **[DECIDIR]** de este documento se resolvieron así. Cada regla con cifras se verifica con `npm test` en `DHAGAMA_DB` y en `DHAGAMA_API`.

1. **Total del viaje:** monto + IVA - retención + gastos (monto + IVA - retención de cada gasto).
2. **Saldo de factura:** total de sus viajes menos los abonos. Agregar o quitar viajes no borra abonos.
3. **Estados calculados:** Vencida y Pagada se calculan en la base, no los marca el navegador.
4. **Nómina:** al pagar, solo se marcan los viajes de la persona pagada.
5. **Parámetros:** IVA, retención, 15 % del operador foráneo y 650 del propietario foráneo se editan en `tbl_settings`.
6. **Gastos en la nómina del propietario:** se suma el monto del gasto sin IVA. Confirmar con el negocio.
7. **Filtro de fechas:** desde/hasta, inclusivo. Los reportes de viajes filtran por fecha de entrega y los de facturas por fecha de factura.
8. **Restricciones nuevas:** un viaje solo se edita o elimina en estado Capturado; solo entra a una factura de su mismo cliente; una factura con abonos no se cancela; solo se agregan o quitan viajes en estado Creada.
9. **Estados renumerados:** viaje 1 a 4 (antes 0, 2, 3, 4) y factura 1 a 5 (antes 0 a 4).
10. **Roles:** Administrador todo; Coordinador catálogos, viajes, facturas y reportes de clientes; Auxiliar captura viajes y gastos y consulta.