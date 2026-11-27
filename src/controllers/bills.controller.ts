import { Request, Response } from 'express';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { getAuth } from '../middleware/auth';
import { escapeLike, handleDbError, parse } from '../validation/parse';
import {
    billBody,
    billFiltersOnly,
    billList,
    billPaymentBody,
    billTravelBody,
    billUpdateBody,
    idParams,
} from '../validation/business.schemas';

const utils = new Utils();

const findBill = async (id: number) => (await dataBaseService.call('stp_PC_bill', [id]))[0];

class BillsController {
    /** Lista paginada con totales. También es la base del reporte de facturas. */
    public async getAll(req: Request, res: Response): Promise<void> {
        const description = 'bills[getAll]';
        const q = parse(res, description, billList, req.query);
        if (!q) return;
        try {
            const filters = [escapeLike(q.search), q.idClient, q.idStatus, q.week, q.from, q.to];
            const [items, count] = await Promise.all([
                dataBaseService.call('stp_GC_bills_by_page', [q.page, q.size, ...filters]),
                dataBaseService.call<{ total: number; sum_total: number; sum_paid: number; sum_balance: number }>('stp_GC_bills_count', filters),
            ]);
            const c = count[0];
            res.json(utils.response(description, {
                items,
                total: Number(c?.total ?? 0),
                sums: { total: c?.sum_total ?? 0, paid: c?.sum_paid ?? 0, balance: c?.sum_balance ?? 0 },
            }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async getTotals(req: Request, res: Response): Promise<void> {
        const description = 'bills[getTotals]';
        const q = parse(res, description, billFiltersOnly, req.query);
        if (!q) return;
        try {
            const count = await dataBaseService.call('stp_GC_bills_count', [escapeLike(q.search), q.idClient, q.idStatus, q.week, q.from, q.to]);
            res.json(utils.response(description, count[0], false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async getOne(req: Request, res: Response): Promise<void> {
        const description = 'bills[getOne]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            const bill = await findBill(params.id);
            if (!bill) {
                res.status(404).json(utils.response(description, 'Factura no encontrada', true));
                return;
            }
            const [travels, payments] = await Promise.all([
                dataBaseService.call('stp_GC_bill_travels', [params.id]),
                dataBaseService.call('stp_GC_bill_payments', [params.id]),
            ]);
            res.json(utils.response(description, { ...bill, travels, payments }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async create(req: Request, res: Response): Promise<void> {
        const description = 'bills[create]';
        const body = parse(res, description, billBody, req.body ?? {});
        if (!body) return;
        try {
            const created = await dataBaseService.call<{ id: number }>('stp_C_bill', [
                body.invoiceNumber, body.billingType, body.idClient, body.invoiceDate, body.counterReceiptDate, body.week, getAuth(res).user.id,
            ]);
            res.status(201).json(utils.response(description, await findBill(created[0].id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async update(req: Request, res: Response): Promise<void> {
        const description = 'bills[update]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, billUpdateBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_U_bill', [params.id, body.billingType, body.invoiceDate, body.counterReceiptDate, body.week]);
            res.json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** De Creada a Por vencer. Después ya no se agregan ni se quitan viajes. */
    public async markDue(req: Request, res: Response): Promise<void> {
        const description = 'bills[markDue]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            await dataBaseService.call('stp_U_bill_mark_due', [params.id]);
            res.json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async cancel(req: Request, res: Response): Promise<void> {
        const description = 'bills[cancel]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            await dataBaseService.call('stp_U_bill_cancel', [params.id, getAuth(res).user.id]);
            res.json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Viajes foliados del mismo cliente que se pueden asignar a la factura. */
    public async getAvailableTravels(req: Request, res: Response): Promise<void> {
        const description = 'bills[getAvailableTravels]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_travels_to_bill', [params.id]), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async addTravel(req: Request, res: Response): Promise<void> {
        const description = 'bills[addTravel]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, billTravelBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_U_bill_add_travel', [params.id, body.idTravel]);
            res.json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async removeTravel(req: Request, res: Response): Promise<void> {
        const description = 'bills[removeTravel]';
        const params = parse(res, description, idParams, req.params);
        const travel = params && parse(res, description, idParams, { id: req.params.idTravel });
        if (!params || !travel) return;
        try {
            await dataBaseService.call('stp_U_bill_remove_travel', [travel.id]);
            res.json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async addPayment(req: Request, res: Response): Promise<void> {
        const description = 'bills[addPayment]';
        const params = parse(res, description, idParams, req.params);
        const body = params && parse(res, description, billPaymentBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_C_bill_payment', [params.id, body.amount, getAuth(res).user.id]);
            res.status(201).json(utils.response(description, await findBill(params.id), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }
}

const billsController = new BillsController();
export default billsController;
