// Prueba de integración: levanta la API contra una base temporal (dhagama_api_test) creada con las
// migraciones de DHAGAMA_DB, y recorre los flujos principales con los tres roles.
//   npm test
// Requiere ../DHAGAMA_DB con su .env (usuario con permiso para crear bases y contraseña de dhagama_app).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

// Base propia de esta prueba: la de DHAGAMA_DB (npm test) usa dhagama_test y no deben pisarse.
const TEST_DB = 'dhagama_api_test';
const dbDir = path.resolve(__dirname, '..', '..', '..', 'DHAGAMA_DB');
const dbEnv = dotenv.parse(fs.readFileSync(path.join(dbDir, '.env')));

const PASSWORDS = { admin: 'Admin1234', coordinator: 'Coord1234', assistant: 'Assist1234' };

let server: Server;
let baseUrl = '';
let admin: mysql.Connection;

/** Cliente HTTP mínimo que conserva la cookie de sesión. */
class Client {
    private cookie = '';
    constructor(private readonly clientType: 'web' | 'mobile' = 'web') {}

    async request(method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> {
        const res = await fetch(`${baseUrl}/api${url}`, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Client-Type': this.clientType,
                ...(this.cookie ? { Cookie: this.cookie } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const setCookie = res.headers.getSetCookie?.().find((c) => c.startsWith('auth_token='));
        if (setCookie) this.cookie = setCookie.split(';')[0];
        const text = await res.text();
        return { status: res.status, body: text ? JSON.parse(text) : null };
    }

    get = (url: string) => this.request('GET', url);
    post = (url: string, body?: unknown) => this.request('POST', url, body ?? {});
    put = (url: string, body?: unknown) => this.request('PUT', url, body ?? {});
    del = (url: string) => this.request('DELETE', url);

    async login(email: string, password: string) {
        return this.post('/auth/log-in', { email, password });
    }
}

const data = <T = any>(r: { body: any }): T => r.body.response as T;

before(async () => {
    // Base temporal con las migraciones, vistas y procedimientos reales.
    // NODE_TEST_CONTEXT lo pone el ejecutor de pruebas y haría que el proceso hijo se comporte como otra prueba.
    const childEnv: NodeJS.ProcessEnv = { ...process.env, ...dbEnv, DB_DATABASE: TEST_DB, NODE_ENV: 'test' };
    delete childEnv.NODE_TEST_CONTEXT;
    execFileSync(process.execPath, [path.join(dbDir, 'scripts', 'migrate.mjs'), 'reset', '--yes'], {
        cwd: dbDir,
        env: childEnv,
        stdio: 'pipe',
    });

    admin = await mysql.createConnection({
        host: dbEnv.DB_HOST ?? 'localhost',
        port: Number(dbEnv.DB_PORT ?? 3306),
        user: dbEnv.DB_USER,
        password: dbEnv.DB_PASSWORD,
        database: TEST_DB,
    });
    const hash = (p: string) => bcrypt.hashSync(p, 4);
    await admin.query('UPDATE tbl_users SET password = ? WHERE email = ?', [hash(PASSWORDS.admin), 'admin@dhagama.com']);
    await admin.query(
        `INSERT INTO tbl_users (email, password, name, id_role, id_status) VALUES (?, ?, 'Coordinador', 2, 1), (?, ?, 'Auxiliar', 3, 1)`,
        ['coord@dhagama.com', hash(PASSWORDS.coordinator), 'aux@dhagama.com', hash(PASSWORDS.assistant)],
    );

    // La API usa el usuario de solo EXECUTE, como en producción.
    Object.assign(process.env, {
        NODE_ENV: 'test',
        SITE_URL: 'http://localhost:4200',
        DB_HOST: dbEnv.DB_HOST ?? 'localhost',
        DB_PORT: dbEnv.DB_PORT ?? '3306',
        DB_USER: dbEnv.DB_APP_USER,
        DB_PASSWORD: dbEnv.DB_APP_PASSWORD,
        DB_DATABASE: TEST_DB,
    });
    // require y no import(): las variables de entorno deben estar listas antes de cargar la configuración.
    const { Api } = require('../index') as typeof import('../index');
    const dataBaseService = (require('../services/data-base.service') as typeof import('../services/data-base.service')).default;
    await dataBaseService.createConnections();
    server = new Api().app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
    server?.close();
    const dataBaseService = (require('../services/data-base.service') as typeof import('../services/data-base.service')).default;
    await dataBaseService.pool?.end();
    await admin?.end();
    const root = await mysql.createConnection({
        host: dbEnv.DB_HOST ?? 'localhost',
        port: Number(dbEnv.DB_PORT ?? 3306),
        user: dbEnv.DB_USER,
        password: dbEnv.DB_PASSWORD,
    });
    await root.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
    await root.end();
});

describe('API de Dhagama', () => {
    const adminClient = new Client();
    const coordinator = new Client();
    const assistant = new Client();
    const ids: Record<string, number> = {};

    it('responde el estado y protege las rutas', async () => {
        const anon = new Client();
        assert.equal((await anon.get('/health')).status, 200);
        assert.equal((await anon.get('/travels')).status, 401);
        assert.equal((await anon.get('/clients')).status, 401);
        assert.equal((await anon.get('/no-existe')).status, 404);
    });

    it('inicia sesión y rechaza datos incorrectos', async () => {
        assert.equal((await new Client().login('admin@dhagama.com', 'Incorrecta1')).status, 403);
        assert.equal((await new Client().login('nadie@dhagama.com', 'Incorrecta1')).status, 403);
        assert.equal((await new Client().post('/auth/log-in', { email: 'no-es-correo' })).status, 400);

        const res = await adminClient.login('admin@dhagama.com', PASSWORDS.admin);
        assert.equal(res.status, 200);
        assert.equal(data(res).role, 'Administrador');
        assert.equal(data(res).user_hash, undefined, 'no debe devolver el hash');
        assert.equal((await coordinator.login('coord@dhagama.com', PASSWORDS.coordinator)).status, 200);
        assert.equal((await assistant.login('aux@dhagama.com', PASSWORDS.assistant)).status, 200);
        assert.equal((await adminClient.get('/auth/me')).status, 200);
    });

    it('el administrador crea los catálogos y la API valida los datos', async () => {
        ids.client = data((await adminClient.post('/clients', { name: 'Cliente A', contactName: 'Ana', phone: '5551112222', creditDays: 30 }))).id;
        ids.delivery = data((await adminClient.post('/destinations', { shortName: 'Entrega Norte', address: 'Calle 1', type: 'delivery' }))).id;
        ids.load = data((await adminClient.post('/destinations', { shortName: 'Carga Sur', type: 'load' }))).id;
        ids.owner = data((await adminClient.post('/owners', { name: 'Propietario A', commission: 10, type: 'third' }))).id;
        ids.operator = data((await adminClient.post('/operators', { name: 'Juan', lastName: 'Pérez', email: 'JUAN@example.com' }))).id;
        const unit = await adminClient.post('/units', {
            plates: 'aaa-111', idUnitType: 1, idOwner: ids.owner,
            brand: 'Kenworth', model: 'T800', color: 'Blanco', year: 2020,
        });
        assert.equal(unit.status, 201);
        assert.equal(data(unit).plates, 'AAA-111', 'las placas se guardan en mayúsculas');
        assert.deepEqual([data(unit).model, data(unit).color, data(unit).year], ['T800', 'Blanco', 2020], 'guarda modelo, color y año para informar al cliente');
        ids.unit = data(unit).id;
        assert.equal((await adminClient.post('/units', { plates: 'CCC-999', idUnitType: 4, idOwner: ids.owner })).status, 201, 'tipo Camioneta 3.5');
        assert.equal((await adminClient.post('/units', { plates: 'DDD-888', idUnitType: 5, idOwner: ids.owner })).status, 201, 'tipo Camioneta 1.5');
        assert.equal((await adminClient.post('/units', { plates: 'EEE-777', idUnitType: 1, idOwner: ids.owner, year: 1900 })).status, 400, 'año fuera de rango');
        const rate = await adminClient.post('/rates', {
            name: 'Norte Trailer', idClient: ids.client, idDeliveryDestination: ids.delivery, idUnitType: 1, amount: 10000, driverPayment: 1200,
        });
        assert.equal(rate.status, 201);
        ids.rate = data(rate).id;

        assert.equal((await adminClient.post('/owners', { name: 'X', commission: 150, type: 'third' })).status, 400, 'comisión mayor a 100');
        assert.equal((await adminClient.post('/clients', { name: '', creditDays: 0 })).status, 400, 'nombre vacío');
        assert.equal((await adminClient.post('/units', { plates: 'AAA-111', idUnitType: 1, idOwner: ids.owner })).status, 409, 'placas repetidas');
        assert.equal((await adminClient.post('/rates', { name: 'Mala', idClient: 99999, idDeliveryDestination: ids.delivery, idUnitType: 1, amount: 1, driverPayment: 0 })).status, 400, 'cliente inexistente');
        assert.equal((await adminClient.post('/rates', { name: 'Decimales', idClient: ids.client, idDeliveryDestination: ids.delivery, idUnitType: 1, amount: 10.123, driverPayment: 0 })).status, 400, 'tres decimales');
        assert.equal((await adminClient.get('/clients/abc')).status, 400);
        assert.equal((await adminClient.get('/clients/99999')).status, 404);
    });

    it('cada rol ve lo que le corresponde', async () => {
        assert.equal((await assistant.get('/clients')).status, 200, 'el auxiliar consulta catálogos');
        assert.equal((await assistant.post('/clients', { name: 'No', creditDays: 0 })).status, 403, 'pero no los modifica');
        assert.equal((await coordinator.post('/clients', { name: 'Cliente B', creditDays: 15 })).status, 201, 'el coordinador sí');
        assert.equal((await coordinator.get('/users')).status, 403);
        assert.equal((await assistant.get('/users')).status, 403);
        assert.equal((await adminClient.get('/users')).status, 200);
        assert.equal((await assistant.get('/bills')).status, 403);
        assert.equal((await coordinator.get('/payroll/driver/pending')).status, 403);
        assert.equal((await coordinator.get('/settings')).status, 403);
        assert.equal((await assistant.get('/reports/clients-balance')).status, 403);
        assert.equal((await adminClient.get('/login-log')).status, 200);
        assert.equal((await coordinator.get('/login-log')).status, 403);
    });

    it('el auxiliar captura un viaje y sus gastos con los cálculos correctos', async () => {
        const create = await assistant.post('/travels', {
            tripType: 'local', idRate: ids.rate, idUnit: ids.unit, idLoadDestination: ids.load, idOperator: ids.operator,
            uploadDate: '2026-01-05', deliveryDate: '2026-01-08',
        });
        assert.equal(create.status, 201);
        const travel = data(create);
        ids.travel = travel.id;
        assert.equal(travel.period_month, 1, 'el periodo sale de la fecha de entrega');
        assert.deepEqual([travel.trip_iva, travel.trip_retention, travel.trip_total], [1600, 400, 11200]);
        assert.equal(travel.client_name, 'Cliente A');

        assert.equal((await assistant.post('/travels', { tripType: 'local', idRate: ids.rate, idUnit: ids.unit, idLoadDestination: ids.load, idOperator: ids.operator, uploadDate: '2026-02-05', deliveryDate: '2026-01-08' })).status, 400, 'entrega antes de carga');
        assert.equal((await assistant.post('/travels', { tripType: 'local', idRate: ids.rate, idUnit: ids.unit, idLoadDestination: ids.load, idOperator: ids.operator, uploadDate: '2026-02-31', deliveryDate: '2026-03-08' })).status, 400, 'fecha inexistente');
        assert.equal((await assistant.post('/travels', { tripType: 'local', idRate: ids.rate, idUnit: ids.unit, idLoadDestination: ids.delivery, idOperator: ids.operator, uploadDate: '2026-01-05', deliveryDate: '2026-01-08' })).status, 400, 'destino de entrega como carga');

        assert.equal((await assistant.post(`/travels/${ids.travel}/expenses`, { idExpenseType: 3, amount: 500 })).status, 201);
        assert.equal((await assistant.post(`/travels/${ids.travel}/expenses`, { idExpenseType: 4, amount: 1000 })).status, 400, 'Extras exige comentario');
        const extras = await assistant.post(`/travels/${ids.travel}/expenses`, { idExpenseType: 4, amount: 1000, comment: 'Maniobra extra' });
        assert.equal(extras.status, 201);
        assert.equal(data(extras).total, 12900);
        assert.equal(data(extras).expenses.length, 2);
        assert.equal(data(extras).owner_pay, 10500);
        assert.equal(data(extras).driver_pay, 1200);

        assert.equal((await assistant.put(`/travels/${ids.travel}/folio`, { folio: 'F-100' })).status, 403, 'foliar es del coordinador');
        assert.equal((await assistant.del(`/travels/${ids.travel}`)).status, 403);
    });

    it('lista viajes con filtros, paginación y totales', async () => {
        const all = data((await assistant.get('/travels?size=10')));
        assert.equal(all.total, 1);
        assert.equal(all.sums.total, 12900);
        assert.equal(data(await assistant.get(`/travels?idClient=${ids.client}`)).items.length, 1);
        assert.equal(data(await assistant.get('/travels?periodMonth=2')).items.length, 0);
        assert.equal(data(await assistant.get('/travels?from=2026-01-09')).items.length, 0, 'filtra por fecha de entrega');
        assert.equal(data(await assistant.get('/travels?search=AAA')).items.length, 1);
        assert.equal((await assistant.get('/travels?from=2026-03-01&to=2026-01-01')).status, 400, 'rango invertido');
        assert.equal((await assistant.get('/travels?size=0')).status, 400);
    });

    it('el coordinador folia y factura, y el abono respeta el saldo', async () => {
        assert.equal((await coordinator.put(`/travels/${ids.travel}/folio`, { folio: ' ' })).status, 400);
        assert.equal(data(await coordinator.put(`/travels/${ids.travel}/folio`, { folio: 'F-100' })).id_travel_status, 2);
        assert.equal((await coordinator.put(`/travels/${ids.travel}`, { tripType: 'local', idRate: ids.rate, idUnit: ids.unit, idLoadDestination: ids.load, idOperator: ids.operator, uploadDate: '2026-01-05', deliveryDate: '2026-01-08' })).status, 400, 'un viaje foliado no se edita');

        const bill = await coordinator.post('/bills', { invoiceNumber: 'FAC-1', billingType: 'billable', idClient: ids.client, invoiceDate: '2026-01-10', week: 'S2' });
        assert.equal(bill.status, 201);
        ids.bill = data(bill).id;
        assert.equal(data(bill).payment_date, '2026-02-09', 'fecha de factura + 30 días de crédito');

        const available = data(await coordinator.get(`/bills/${ids.bill}/available-travels`));
        assert.equal(available.length, 1);
        const added = await coordinator.post(`/bills/${ids.bill}/travels`, { idTravel: ids.travel });
        assert.equal(added.status, 200);
        assert.deepEqual([data(added).total, data(added).balance, data(added).travels_count], [12900, 12900, 1]);

        assert.equal((await coordinator.post(`/bills/${ids.bill}/payments`, { amount: 13000 })).status, 400, 'abono mayor al saldo');
        assert.equal((await coordinator.post(`/bills/${ids.bill}/payments`, { amount: -5 })).status, 400);
        const paid = await coordinator.post(`/bills/${ids.bill}/payments`, { amount: 5000 });
        assert.equal(paid.status, 201);
        assert.deepEqual([data(paid).paid, data(paid).balance], [5000, 7900]);
        assert.equal((await coordinator.put(`/bills/${ids.bill}/cancel`)).status, 400, 'con abonos no se cancela');

        const detail = data(await coordinator.get(`/bills/${ids.bill}`));
        assert.equal(detail.travels.length, 1);
        assert.equal(detail.payments.length, 1);

        assert.equal((await coordinator.put(`/bills/${ids.bill}/mark-due`)).status, 200);
        assert.equal(data(await coordinator.post(`/bills/${ids.bill}/payments`, { amount: 7900 })).id_status, 4, 'saldo 0: Pagada');

        const balance = data(await coordinator.get('/reports/clients-balance'));
        assert.equal(balance.length, 0, 'una factura pagada no deja saldo');
        const totals = data(await coordinator.get('/bills/totals'));
        assert.deepEqual([totals.total, totals.sum_paid, totals.sum_balance], [1, 12900, 0]);
    });

    it('el administrador paga la nómina sin tocar a los demás', async () => {
        const pending = data(await adminClient.get('/payroll/driver/pending'));
        assert.deepEqual(pending.map((p: any) => [p.person_name, p.amount]), [['Juan Pérez', 1200]]);

        assert.equal((await adminClient.post(`/payroll/driver/${ids.operator}/pay`, { amount: 999 })).status, 400, 'monto distinto al pendiente');
        assert.equal((await adminClient.post('/payroll/otro/1/pay', { amount: 1 })).status, 400, 'tipo no válido');
        assert.equal((await adminClient.post(`/payroll/driver/${ids.operator}/pay`, { amount: 1200 })).status, 201);
        assert.equal((await adminClient.post(`/payroll/driver/${ids.operator}/pay`, { amount: 1200 })).status, 400, 'no se paga dos veces');
        assert.equal(data(await adminClient.get('/payroll/driver/pending')).length, 0);

        const owner = data(await adminClient.get('/payroll/owner/pending'));
        assert.equal(owner[0].amount, 10500);
        assert.equal((await adminClient.post(`/payroll/owner/${ids.owner}/pay`, { amount: 10500 })).status, 201);

        const payments = data(await adminClient.get('/payroll/payments?type=driver'));
        assert.equal(payments.total, 1);
        assert.equal(payments.items[0].person_name, 'Juan Pérez');
        const covered = data(await adminClient.get(`/payroll/payments/${payments.items[0].id}/travels`));
        assert.equal(covered[0].paid_amount, 1200);
        assert.equal(data(await adminClient.get('/payroll/payments/totals')).sum_amount, 11700);
    });

    it('los parámetros cambian el cálculo y se validan', async () => {
        const settings = data(await adminClient.get('/settings'));
        assert.equal(settings.find((s: any) => s.code === 'iva_rate').value, 0.16);
        assert.equal((await adminClient.put('/settings/iva_rate', { value: 16 })).status, 400, 'tasa mayor a 1');
        assert.equal((await adminClient.put('/settings/no_existe', { value: 1 })).status, 400);
        assert.equal(data(await adminClient.put('/settings/owner_foreign_deduction', { value: 700 })).value, 700);
    });

    it('elimina catálogos con baja lógica', async () => {
        assert.equal((await adminClient.put(`/owners/${ids.owner}/status`, { idStatus: 3 })).status, 200);
        assert.equal(data(await adminClient.get('/owners')).length, 0);
        assert.equal((await adminClient.put(`/owners/${ids.owner}/status`, { idStatus: 9 })).status, 400);
    });

    it('administra usuarios y cierra sesiones', async () => {
        const created = await adminClient.post('/users', { email: 'nuevo@dhagama.com', name: 'Nuevo', idRole: 3 });
        assert.equal(created.status, 201);
        assert.equal(data(created).user.pending_setup, 1);
        assert.equal((await adminClient.post('/users', { email: 'nuevo@dhagama.com', name: 'Otro', idRole: 3 })).status, 409, 'correo repetido');

        assert.equal((await assistant.post('/auth/log-out')).status, 200);
        assert.equal((await assistant.get('/auth/me')).status, 401, 'la sesión cerrada ya no sirve');
        const log = data(await adminClient.get('/login-log?event=logout'));
        assert.equal(log.total >= 1, true);
    });
});
