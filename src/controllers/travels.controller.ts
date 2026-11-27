import { Request, Response } from 'express';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { getAuth } from '../middleware/auth';
import { escapeLike, handleDbError, parse } from '../validation/parse';
import {
    idParams,
    travelBody,
    travelExpenseBody,
    travelFiltersOnly,
    travelFolioBody,
    travelList,
} from '../validation/business.schemas';

const utils = new Utils();

const findTravel = async (id: number) => (await dataBaseService.call('stp_PC_travel', [id]))[0];

class TravelsController {
    /** Lista paginada con totales. También es la base del reporte de viajes. */
    public async getAll(req: Request, res: Response): Promise<void> {
        const description = 'travels[getAll]';
        const q = parse(res, description, travelList, req.query);
        if (!q) return;
        try {
            const filters = [
                escapeLike(q.search), q.idTravelStatus, q.idClient, q.idUnit, q.idDeliveryDestination, q.idOperator, q.periodMonth, q.from, q.to,
            ];
            const [items, count] = await Promise.all([
                dataBaseService.call('stp_GC_travels_by_page', [q.page, q.size, ...filters]),
                dataBaseService.call<{ total: number; sum_trip_total: number; sum_expenses_total: number; sum_total: number }>('stp_GC_travels_count', filters),
            ]);
            const c = count[0];
            res.json(utils.response(description, {
                items,
                total: Number(c?.total ?? 0),
                sums: { tripTotal: c?.sum_trip_total ?? 0, expensesTotal: c?.sum_expenses_total ?? 0, total: c?.sum_total ?? 0 },
            }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Solo los totales de un filtro, sin las filas (para el encabezado del reporte). */
    public async getTotals(req: Request, res: Response): Promise<void> {
        const description = 'travels[getTotals]';
        const q = parse(res, description, travelFiltersOnly, req.query);
        if (!q) return;
        try {
            const count = await dataBaseService.call('stp_GC_travels_count', [
                escapeLike(q.search), q.idTravelStatus, q.idClient, q.idUnit, q.idDeliveryDestination, q.idOperator, q.periodMonth, q.from, q.to,
            ]);
            res.json(utils.response(description, count[0], false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async getOne(req: Request, res: Response): Promise<void> {
        const description = 'travels[getOne]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            const travel = await findTravel(params.id);
            if (!travel) {
                res.status(404).json(utils.response(description, 'Viaje no encontrado', true));
                return;
            }
            const expenses = await dataBaseService.call('stp_GC_travel_expenses', [params.id]);
            res.json(utils.response(description, { ...travel, expenses }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async create(req: Request, res: Response): Promise<void> {
        const description = 'travels[create]';
        const body = parse(res, description, travelBody, req.body ?? {});
        if (!body) return;
        try {
            const created = await dataBaseService.call<{ id: number }>('stp_C_travel', [
                body.tripType, body.idRate, body.idUnit, body.idLoadDestination, body.idOperator,
                body.uploadDate, body.deliveryDate, body.periodMonth, getAuth(res).user.id,
            ]);
            res.status(201).json(utils.response(description, await findTravel(created[0].id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async update(req: Request, res: Response): Promise<void> {
        const description = 'travels[update]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, travelBody, req.body ?? {});
        if (!params || !body) return;
        try {
            if (!(await findTravel(params.id))) {
                res.status(404).json(utils.response(description, 'Viaje no encontrado', true));
                return;
            }
            await dataBaseService.call('stp_U_travel', [
                params.id, body.tripType, body.idRate, body.idUnit, body.idLoadDestination, body.idOperator,
                body.uploadDate, body.deliveryDate, body.periodMonth,
            ]);
            res.json(utils.response(description, await findTravel(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async remove(req: Request, res: Response): Promise<void> {
        const description = 'travels[remove]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            await dataBaseService.call('stp_D_travel', [params.id]);
            res.json(utils.response(description, { id: params.id, deleted: true }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Asigna el folio al viaje: de Capturado a Foliado. */
    public async setFolio(req: Request, res: Response): Promise<void> {
        const description = 'travels[setFolio]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, travelFolioBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_U_travel_folio', [params.id, body.folio]);
            res.json(utils.response(description, await findTravel(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async getExpenses(req: Request, res: Response): Promise<void> {
        const description = 'travels[getExpenses]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_travel_expenses', [params.id]), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async addExpense(req: Request, res: Response): Promise<void> {
        const description = 'travels[addExpense]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, travelExpenseBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_C_travel_expense', [
                params.id, body.idExpenseType, body.amount, body.comment, getAuth(res).user.id,
            ]);
            const travel = await findTravel(params.id);
            const expenses = await dataBaseService.call('stp_GC_travel_expenses', [params.id]);
            res.status(201).json(utils.response(description, { ...travel, expenses }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }
}

const travelsController = new TravelsController();
export default travelsController;
