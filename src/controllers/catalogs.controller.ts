import { Request, Response } from 'express';
import { ZodType } from 'zod';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { escapeLike, handleDbError, parse } from '../validation/parse';
import {
    clientBody, clientList,
    destinationBody, destinationList,
    idParams,
    operatorBody, operatorList,
    ownerBody, ownerList,
    rateBody, rateList,
    statusBody,
    unitBody, unitList,
} from '../validation/business.schemas';

const utils = new Utils();

/** Cómo se llama cada pieza de un catálogo en la base y cómo se arman sus parámetros. */
interface CatalogConfig<Body, Query> {
    /** Nombre en singular para los mensajes ("Cliente"). */
    label: string;
    /** Prefijo de las descripciones de respuesta ("clients"). */
    key: string;
    procedures: { list: string; detail: string; create: string; update: string; status: string };
    bodySchema: ZodType<Body>;
    listSchema: ZodType<Query>;
    /** Parámetros del procedimiento de lista: texto de búsqueda (ya escapado), estado y filtros propios. */
    listParams: (query: Query, search: string) => unknown[];
    /** Parámetros de crear/editar, en el orden del procedimiento. */
    bodyParams: (body: Body) => unknown[];
}

/**
 * Crea los controladores de un catálogo (lista, detalle, alta, edición y cambio de estado).
 * Todos los catálogos se comportan igual: solo cambian los campos.
 */
const catalogController = <Body, Query extends { search: string; status: number }>(config: CatalogConfig<Body, Query>) => {
    const { label, key, procedures } = config;
    const detail = async (id: number) => (await dataBaseService.call(procedures.detail, [id]))[0];

    return {
        async getAll(req: Request, res: Response): Promise<void> {
            const description = `${key}[getAll]`;
            const query = parse(res, description, config.listSchema, req.query);
            if (!query) return;
            try {
                const rows = await dataBaseService.call(procedures.list, config.listParams(query, escapeLike(query.search)));
                res.json(utils.response(description, rows, false));
            } catch (err) {
                handleDbError(res, description, err);
            }
        },

        async getOne(req: Request, res: Response): Promise<void> {
            const description = `${key}[getOne]`;
            const params = parse(res, description, idParams, req.params);
            if (!params) return;
            try {
                const row = await detail(params.id);
                if (!row) {
                    res.status(404).json(utils.response(description, `${label} no encontrado`, true));
                    return;
                }
                res.json(utils.response(description, row, false));
            } catch (err) {
                handleDbError(res, description, err);
            }
        },

        async create(req: Request, res: Response): Promise<void> {
            const description = `${key}[create]`;
            const body = parse(res, description, config.bodySchema, req.body ?? {});
            if (!body) return;
            try {
                const created = await dataBaseService.call<{ id: number }>(procedures.create, config.bodyParams(body));
                res.status(201).json(utils.response(description, await detail(created[0].id), false));
            } catch (err) {
                handleDbError(res, description, err);
            }
        },

        async update(req: Request, res: Response): Promise<void> {
            const description = `${key}[update]`;
            const params = parse(res, description, idParams, req.params);
            const body = params && parse(res, description, config.bodySchema, req.body ?? {});
            if (!params || !body) return;
            try {
                if (!(await detail(params.id))) {
                    res.status(404).json(utils.response(description, `${label} no encontrado`, true));
                    return;
                }
                await dataBaseService.call(procedures.update, [params.id, ...config.bodyParams(body)]);
                res.json(utils.response(description, await detail(params.id), false));
            } catch (err) {
                handleDbError(res, description, err);
            }
        },

        /** Activar (1), desactivar (2) o eliminar (3). Un registro eliminado deja de aparecer. */
        async updateStatus(req: Request, res: Response): Promise<void> {
            const description = `${key}[updateStatus]`;
            const params = parse(res, description, idParams, req.params);
            const body = params && parse(res, description, statusBody, req.body ?? {});
            if (!params || !body) return;
            try {
                if (!(await detail(params.id))) {
                    res.status(404).json(utils.response(description, `${label} no encontrado`, true));
                    return;
                }
                await dataBaseService.call(procedures.status, [params.id, body.idStatus]);
                res.json(utils.response(description, body.idStatus === 3 ? { id: params.id, deleted: true } : await detail(params.id), false));
            } catch (err) {
                handleDbError(res, description, err);
            }
        },
    };
};

export const clientsController = catalogController({
    label: 'Cliente', key: 'clients',
    procedures: { list: 'stp_GC_clients', detail: 'stp_PC_client', create: 'stp_C_client', update: 'stp_U_client', status: 'stp_U_client_status' },
    bodySchema: clientBody, listSchema: clientList,
    listParams: (q, search) => [search, q.status],
    bodyParams: (b) => [b.name, b.contactName, b.phone, b.creditDays],
});

export const destinationsController = catalogController({
    label: 'Destino', key: 'destinations',
    procedures: { list: 'stp_GC_destinations', detail: 'stp_PC_destination', create: 'stp_C_destination', update: 'stp_U_destination', status: 'stp_U_destination_status' },
    bodySchema: destinationBody, listSchema: destinationList,
    listParams: (q, search) => [search, q.status, q.type],
    bodyParams: (b) => [b.shortName, b.address, b.type],
});

export const ownersController = catalogController({
    label: 'Propietario', key: 'owners',
    procedures: { list: 'stp_GC_owners', detail: 'stp_PC_owner', create: 'stp_C_owner', update: 'stp_U_owner', status: 'stp_U_owner_status' },
    bodySchema: ownerBody, listSchema: ownerList,
    listParams: (q, search) => [search, q.status],
    bodyParams: (b) => [b.name, b.phone, b.commission, b.type],
});

export const operatorsController = catalogController({
    label: 'Operador', key: 'operators',
    procedures: { list: 'stp_GC_operators', detail: 'stp_PC_operator', create: 'stp_C_operator', update: 'stp_U_operator', status: 'stp_U_operator_status' },
    bodySchema: operatorBody, listSchema: operatorList,
    listParams: (q, search) => [search, q.status],
    bodyParams: (b) => [b.name, b.middleName, b.lastName, b.email, b.licenseNumber, b.phone, b.photoPath],
});

export const unitsController = catalogController({
    label: 'Unidad', key: 'units',
    procedures: { list: 'stp_GC_units', detail: 'stp_PC_unit', create: 'stp_C_unit', update: 'stp_U_unit', status: 'stp_U_unit_status' },
    bodySchema: unitBody, listSchema: unitList,
    listParams: (q, search) => [search, q.status, q.idOwner],
    bodyParams: (b) => [b.plates, b.brand, b.model, b.loadCapacity, b.color, b.year, b.description, b.idUnitType, b.idOwner],
});

export const ratesController = catalogController({
    label: 'Tarifa', key: 'rates',
    procedures: { list: 'stp_GC_rates', detail: 'stp_PC_rate', create: 'stp_C_rate', update: 'stp_U_rate', status: 'stp_U_rate_status' },
    bodySchema: rateBody, listSchema: rateList,
    listParams: (q, search) => [search, q.status, q.idClient],
    bodyParams: (b) => [b.name, b.idClient, b.idDeliveryDestination, b.idUnitType, b.amount, b.driverPayment],
});

/** Listas fijas para los selectores de la web. */
export const lookupsController = {
    async getAll(_req: Request, res: Response): Promise<void> {
        const description = 'lookups[getAll]';
        try {
            const [unitTypes, expenseTypes, travelStatuses, billStatuses, roles] = await Promise.all([
                dataBaseService.call('stp_GC_unit_types'),
                dataBaseService.call('stp_GC_expense_types'),
                dataBaseService.call('stp_GC_travel_statuses'),
                dataBaseService.call('stp_GC_bill_statuses'),
                dataBaseService.call('stp_GC_roles'),
            ]);
            res.json(utils.response(description, { unitTypes, expenseTypes, travelStatuses, billStatuses, roles }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    },
};
