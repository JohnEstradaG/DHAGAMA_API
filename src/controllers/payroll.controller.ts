import { Request, Response } from 'express';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { getAuth } from '../middleware/auth';
import { handleDbError, parse } from '../validation/parse';
import {
    idParams,
    payrollPaymentBody,
    payrollPaymentFilters,
    payrollPaymentList,
    payrollPersonParams,
    payrollPersonQuery,
    payrollTypeParams,
    settingBody,
    settingParams,
} from '../validation/business.schemas';

const utils = new Utils();

class PayrollController {
    /** Lo pendiente de pago por persona. type: driver (operadores) u owner (propietarios). */
    public async getPending(req: Request, res: Response): Promise<void> {
        const description = 'payroll[getPending]';
        const params = parse(res, description, payrollTypeParams, req.params);
        if (!params) return;
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_payroll_pending', [params.type]), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Viajes de una persona. Con onlyPending=0 trae también los ya pagados. */
    public async getPersonTravels(req: Request, res: Response): Promise<void> {
        const description = 'payroll[getPersonTravels]';
        const params = parse(res, description, payrollPersonParams, req.params);
        const query = params && parse(res, description, payrollPersonQuery, req.query);
        if (!params || !query) return;
        try {
            const rows = await dataBaseService.call('stp_GC_payroll_person_travels', [params.type, params.idPerson, Number(query.onlyPending)]);
            res.json(utils.response(description, rows, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Paga todos los viajes pendientes de una persona. El monto debe ser igual al pendiente. */
    public async pay(req: Request, res: Response): Promise<void> {
        const description = 'payroll[pay]';
        const params = parse(res, description, payrollPersonParams, req.params);
        const body = params && parse(res, description, payrollPaymentBody, req.body ?? {});
        if (!params || !body) return;
        try {
            const created = await dataBaseService.call<{ id: number }>('stp_C_payroll_payment', [
                params.type, params.idPerson, body.amount, getAuth(res).user.id,
            ]);
            res.status(201).json(utils.response(description, { id: created[0].id }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Pagos realizados. También es la base de los reportes de pagos a operadores y propietarios. */
    public async getPayments(req: Request, res: Response): Promise<void> {
        const description = 'payroll[getPayments]';
        const q = parse(res, description, payrollPaymentList, req.query);
        if (!q) return;
        try {
            const filters = [q.type, q.idPerson, q.from, q.to];
            const [items, count] = await Promise.all([
                dataBaseService.call('stp_GC_payroll_payments_by_page', [q.page, q.size, ...filters]),
                dataBaseService.call<{ total: number; sum_amount: number }>('stp_GC_payroll_payments_count', filters),
            ]);
            res.json(utils.response(description, { items, total: Number(count[0]?.total ?? 0), sumAmount: count[0]?.sum_amount ?? 0 }, false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async getPaymentsTotals(req: Request, res: Response): Promise<void> {
        const description = 'payroll[getPaymentsTotals]';
        const q = parse(res, description, payrollPaymentFilters, req.query);
        if (!q) return;
        try {
            res.json(utils.response(description, (await dataBaseService.call('stp_GC_payroll_payments_count', [q.type, q.idPerson, q.from, q.to]))[0], false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    /** Viajes que cubrió un pago. */
    public async getPaymentTravels(req: Request, res: Response): Promise<void> {
        const description = 'payroll[getPaymentTravels]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_payroll_payment_travels', [params.id]), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }
}

class SettingsController {
    public async getAll(_req: Request, res: Response): Promise<void> {
        const description = 'settings[getAll]';
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_settings'), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async update(req: Request, res: Response): Promise<void> {
        const description = 'settings[update]';
        const params = parse(res, description, settingParams, req.params);
        const body = params && parse(res, description, settingBody, req.body ?? {});
        if (!params || !body) return;
        try {
            await dataBaseService.call('stp_U_setting', [params.code, body.value]);
            const all = await dataBaseService.call<{ code: string }>('stp_GC_settings');
            res.json(utils.response(description, all.find((s) => s.code === params.code), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }
}

class ReportsController {
    /** Saldo pendiente por cliente (facturas Por vencer y Vencidas). */
    public async clientsBalance(_req: Request, res: Response): Promise<void> {
        const description = 'reports[clientsBalance]';
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_report_clients_balance'), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }

    public async clientBills(req: Request, res: Response): Promise<void> {
        const description = 'reports[clientBills]';
        const params = parse(res, description, idParams, req.params);
        if (!params) return;
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_client_bills', [params.id]), false));
        } catch (err) {
            handleDbError(res, description, err);
        }
    }
}

export const payrollController = new PayrollController();
export const settingsController = new SettingsController();
export const reportsController = new ReportsController();
