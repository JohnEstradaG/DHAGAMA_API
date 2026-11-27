import { Router } from 'express';
import { checkAuth, checkRole, ROLE } from '../middleware/auth';
import realtimeService from '../services/realtime.service';
import {
    clientsController,
    destinationsController,
    lookupsController,
    operatorsController,
    ownersController,
    ratesController,
    unitsController,
} from '../controllers/catalogs.controller';
import travelsController from '../controllers/travels.controller';
import billsController from '../controllers/bills.controller';
import { payrollController, reportsController, settingsController } from '../controllers/payroll.controller';

/**
 * Permisos por rol:
 *   Administrador  todo.
 *   Coordinador    catálogos, viajes, facturas y reportes. Sin usuarios, nómina ni parámetros.
 *   Auxiliar       captura viajes y gastos y consulta viajes y catálogos.
 */
const { Admin, Coordinator, Assistant } = ROLE;
const anyRole = checkRole(Admin, Coordinator, Assistant);
const management = checkRole(Admin, Coordinator);
const adminOnly = checkRole(Admin);

type CatalogHandlers = {
    getAll: any; getOne: any; create: any; update: any; updateStatus: any;
};

/** Cualquier usuario consulta un catálogo; solo Administrador y Coordinador lo modifican. */
const catalogRoutes = (handlers: CatalogHandlers): Router => {
    const router = Router();
    router.use(checkAuth);
    router.get('/', anyRole, handlers.getAll);
    router.get('/:id', anyRole, handlers.getOne);
    router.post('/', management, realtimeService.onChange('catalogs'), handlers.create);
    router.put('/:id', management, realtimeService.onChange('catalogs'), handlers.update);
    router.put('/:id/status', management, realtimeService.onChange('catalogs'), handlers.updateStatus);
    return router;
};

export const clientsRoutes = catalogRoutes(clientsController);
export const destinationsRoutes = catalogRoutes(destinationsController);
export const ownersRoutes = catalogRoutes(ownersController);
export const operatorsRoutes = catalogRoutes(operatorsController);
export const unitsRoutes = catalogRoutes(unitsController);
export const ratesRoutes = catalogRoutes(ratesController);

export const lookupsRoutes = Router();
lookupsRoutes.get('/', checkAuth, anyRole, lookupsController.getAll);

// ---------------------------------------------------------------- viajes
export const travelsRoutes = Router();
travelsRoutes.use(checkAuth);
travelsRoutes.get('/', anyRole, travelsController.getAll);
travelsRoutes.get('/totals', anyRole, travelsController.getTotals);
travelsRoutes.get('/:id', anyRole, travelsController.getOne);
travelsRoutes.get('/:id/expenses', anyRole, travelsController.getExpenses);
travelsRoutes.post('/', anyRole, realtimeService.onChange('travels'), travelsController.create);
travelsRoutes.put('/:id', anyRole, realtimeService.onChange('travels'), travelsController.update);
travelsRoutes.post('/:id/expenses', anyRole, realtimeService.onChange('travels'), travelsController.addExpense);
travelsRoutes.put('/:id/folio', management, realtimeService.onChange('travels'), travelsController.setFolio);
travelsRoutes.delete('/:id', management, realtimeService.onChange('travels'), travelsController.remove);

// ---------------------------------------------------------------- facturas (Administrador y Coordinador)
export const billsRoutes = Router();
billsRoutes.use(checkAuth, management);
billsRoutes.get('/', billsController.getAll);
billsRoutes.get('/totals', billsController.getTotals);
billsRoutes.get('/:id', billsController.getOne);
billsRoutes.get('/:id/available-travels', billsController.getAvailableTravels);
billsRoutes.post('/', realtimeService.onChange('bills'), billsController.create);
billsRoutes.put('/:id', realtimeService.onChange('bills'), billsController.update);
billsRoutes.put('/:id/mark-due', realtimeService.onChange('bills'), billsController.markDue);
billsRoutes.put('/:id/cancel', realtimeService.onChange('bills', 'travels'), billsController.cancel);
billsRoutes.post('/:id/travels', realtimeService.onChange('bills', 'travels'), billsController.addTravel);
billsRoutes.delete('/:id/travels/:idTravel', realtimeService.onChange('bills', 'travels'), billsController.removeTravel);
billsRoutes.post('/:id/payments', realtimeService.onChange('bills'), billsController.addPayment);

// ---------------------------------------------------------------- nómina (solo Administrador)
export const payrollRoutes = Router();
payrollRoutes.use(checkAuth, adminOnly);
payrollRoutes.get('/payments', payrollController.getPayments);
payrollRoutes.get('/payments/totals', payrollController.getPaymentsTotals);
payrollRoutes.get('/payments/:id/travels', payrollController.getPaymentTravels);
payrollRoutes.get('/:type/pending', payrollController.getPending);
payrollRoutes.get('/:type/:idPerson/travels', payrollController.getPersonTravels);
payrollRoutes.post('/:type/:idPerson/pay', realtimeService.onChange('payroll', 'travels'), payrollController.pay);

// ---------------------------------------------------------------- parámetros (solo Administrador)
export const settingsRoutes = Router();
settingsRoutes.use(checkAuth, adminOnly);
settingsRoutes.get('/', settingsController.getAll);
settingsRoutes.put('/:code', realtimeService.onChange('catalogs'), settingsController.update);

// ---------------------------------------------------------------- reportes de clientes (Administrador y Coordinador)
export const reportsRoutes = Router();
reportsRoutes.use(checkAuth, management);
reportsRoutes.get('/clients-balance', reportsController.clientsBalance);
reportsRoutes.get('/clients/:id/bills', reportsController.clientBills);
