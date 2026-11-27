// Carga datos ficticios de demostración, entrando por la API como lo haría la web (mismas reglas,
// mismas validaciones). Todo lleva el sufijo " (demo)" para poder identificarlo y borrarlo después.
//
//   node scripts/demo-data.mjs load   --email admin@dhagama.com --password "Admin1234!"
//   node scripts/demo-data.mjs remove --email admin@dhagama.com --password "Admin1234!"
//
// La API debe estar corriendo (npm start) en otra terminal antes de ejecutar este script.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const args = process.argv.slice(2);
const command = args[0];
const option = (name) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? undefined : args[i + 1];
};

const BASE = process.env.DEMO_API_URL ?? 'http://localhost:3001/api';
const EMAIL = option('email');
const PASSWORD = option('password');

if (!['load', 'remove'].includes(command) || !EMAIL || !PASSWORD) {
    console.error('\n  Uso: node scripts/demo-data.mjs <load|remove> --email <correo> --password <contraseña>\n');
    process.exit(1);
}

let cookie = '';

const request = async (method, path, body) => {
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${json?.response ?? json?.message ?? 'error'}`);
    return json?.response;
};

const login = async () => {
    const user = await request('POST', '/auth/log-in', { email: EMAIL, password: PASSWORD });
    console.log(`  Sesión iniciada como ${user.name} (${user.role})`);
};

const SUFFIX = ' (demo)';
const tag = (text) => `${text}${SUFFIX}`;
const isDemo = (text) => typeof text === 'string' && text.endsWith(SUFFIX);

// ---------------------------------------------------------------- datos a crear

const CLIENTS = [
    { name: tag('Grupo Industrial Alfa'), contactName: 'Laura Mendoza', phone: '5511112222', creditDays: 30 },
    { name: tag('Comercializadora Rivas'), contactName: 'Jorge Rivas', phone: '5522223333', creditDays: 15 },
    { name: tag('Distribuidora del Centro'), contactName: 'Ana Torres', phone: '5533334444', creditDays: 45 },
];

const DESTINATIONS = [
    { shortName: tag('CDMX Norte'), address: 'Av. Industrias 100, CDMX', type: 'delivery' },
    { shortName: tag('Monterrey Planta'), address: 'Blvd. Industrial 200, Monterrey', type: 'delivery' },
    { shortName: tag('Guadalajara Bodega'), address: 'Calz. del Ejército 300, Guadalajara', type: 'load' },
    { shortName: tag('Puebla Terminal'), address: 'Carretera Federal 400, Puebla', type: 'load' },
];

const OWNERS = [
    { name: tag('Transportes Hernández'), phone: '5544445555', commission: 10, type: 'third' },
    { name: tag('Roberto Salazar'), phone: '5555556666', commission: 8, type: 'external' },
];

const OPERATORS = [
    { name: 'Miguel', middleName: 'Ángel', lastName: tag('López'), licenseNumber: 'LIC-1001', phone: '5566667777' },
    { name: 'Sergio', middleName: 'Iván', lastName: tag('Ramírez'), licenseNumber: 'LIC-1002', phone: '5577778888' },
];

// Placas únicas por ejecución: una vez dadas de baja, las placas anteriores ya no se pueden reutilizar
// (la restricción única no distingue estado), así que cada corrida usa un sufijo de tiempo distinto.
const RUN_SUFFIX = Date.now().toString().slice(-4);
const UNITS = [
    { plates: `DHG-${RUN_SUFFIX}1`, brand: 'Kenworth', loadCapacity: '30 ton', description: tag('Unidad de demostración'), idUnitType: 1 },
    { plates: `DHG-${RUN_SUFFIX}2`, brand: 'Freightliner', loadCapacity: '20 ton', description: tag('Unidad de demostración'), idUnitType: 2 },
];

// ---------------------------------------------------------------- carga

const createAll = async (path, items) => {
    const created = [];
    for (const item of items) {
        const row = await request('POST', `/${path}`, item);
        created.push(row);
        console.log(`    + ${path}: ${row.name ?? row.short_name ?? row.plates}`);
    }
    return created;
};

const load = async () => {
    console.log('\n  Creando catálogos de demostración...');
    const clients = await createAll('clients', CLIENTS);
    const destinations = await createAll('destinations', DESTINATIONS);
    const owners = await createAll('owners', OWNERS);
    const operators = await createAll('operators', OPERATORS);

    const deliveryDestinations = destinations.filter((d) => d.type === 'delivery');
    const loadDestinations = destinations.filter((d) => d.type === 'load');

    const units = await createAll(
        'units',
        UNITS.map((u, i) => ({ ...u, idOwner: owners[i % owners.length].id })),
    );

    const rates = await createAll(
        'rates',
        clients.flatMap((client, i) =>
            deliveryDestinations.map((destination, j) => ({
                name: tag(`Tarifa ${client.name.replace(SUFFIX, '')} · ${destination.short_name.replace(SUFFIX, '')}`),
                idClient: client.id,
                idDeliveryDestination: destination.id,
                idUnitType: ((i + j) % 2) + 1,
                amount: 8000 + ((i + j) % 3) * 1500,
                driverPayment: 900 + ((i + j) % 3) * 150,
            })),
        ),
    );

    console.log('\n  Capturando viajes de demostración...');
    const today = new Date();
    const travels = [];
    for (let i = 0; i < 10; i++) {
        const rate = rates[i % rates.length];
        const unit = units[i % units.length];
        const operator = operators[i % operators.length];
        const loadDestination = loadDestinations[i % loadDestinations.length];
        const upload = new Date(today);
        upload.setDate(upload.getDate() - (10 - i) * 2);
        const delivery = new Date(upload);
        delivery.setDate(delivery.getDate() + 2);
        const travel = await request('POST', '/travels', {
            tripType: i % 3 === 0 ? 'foreign' : 'local',
            idRate: rate.id,
            idUnit: unit.id,
            idLoadDestination: loadDestination.id,
            idOperator: operator.id,
            uploadDate: upload.toISOString().slice(0, 10),
            deliveryDate: delivery.toISOString().slice(0, 10),
        });
        travels.push(travel);
        console.log(`    + viaje #${travel.id} (${travel.trip_type})`);
        // Un par de gastos de ejemplo en los primeros viajes.
        if (i % 2 === 0) {
            await request('POST', `/travels/${travel.id}/expenses`, { idExpenseType: 1, amount: 350 });
        }
    }

    console.log('\n  Foliando y facturando algunos viajes...');
    for (let i = 0; i < 6; i++) {
        await request('PUT', `/travels/${travels[i].id}/folio`, { folio: tag(`F-${1000 + i}`) });
    }
    const bill = await request('POST', '/bills', {
        invoiceNumber: tag('FAC-DEMO-1'),
        billingType: 'billable',
        idClient: clients[0].id,
        invoiceDate: today.toISOString().slice(0, 10),
        week: tag('Semana demo'),
    });
    console.log(`    + factura ${bill.invoice_number}`);
    const available = await request('GET', `/bills/${bill.id}/available-travels`);
    for (const travel of available.filter((t) => t.id_client === clients[0].id).slice(0, 2)) {
        await request('POST', `/bills/${bill.id}/travels`, { idTravel: travel.id });
        console.log(`      viaje ${travel.id} agregado a la factura`);
    }

    console.log('\n  Datos de demostración listos. Todo lleva "(demo)" en el nombre.\n');
};

// ---------------------------------------------------------------- borrado

/** Da de baja (estado 3, eliminado) todo lo que termine en " (demo)". Las facturas y viajes no se eliminan
 *  (no hay endpoint para borrarlos una vez tocados), pero quedan identificables por su nombre. */
const remove = async () => {
    console.log('\n  Dando de baja los catálogos de demostración...');
    for (const path of ['rates', 'units', 'operators', 'owners', 'destinations', 'clients']) {
        const rows = await request('GET', `/${path}?status=0`);
        const demoRows = rows.filter((r) => isDemo(r.name) || isDemo(r.short_name) || isDemo(r.description) || isDemo(r.last_name));
        for (const row of demoRows) {
            await request('PUT', `/${path}/${row.id}/status`, { idStatus: 3 });
            console.log(`    - ${path} #${row.id}`);
        }
    }
    console.log('\n  Catálogos de demostración eliminados. Los viajes y facturas de prueba quedan con "(demo)" en folio/factura: bórralos a mano desde la web si lo necesitas.\n');
};

try {
    await login();
    if (command === 'load') await load();
    else await remove();
} catch (err) {
    console.error(`\n  ERROR: ${err.message}\n`);
    process.exit(1);
}
