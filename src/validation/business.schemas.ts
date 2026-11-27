import { z } from 'zod';

// ---------------------------------------------------------------- piezas comunes

const idValue = z.coerce.number({ error: 'Identificador no válido' }).int('Identificador no válido').positive('Identificador no válido');
/** Filtro por id: 0 (o vacío) significa "todos". */
const idFilter = z.preprocess((v) => (v === '' || v === undefined ? 0 : v), z.coerce.number().int().min(0)).default(0);
const page = z.coerce.number().int().min(0).default(0);
const size = (max = 100, def = 10) => z.coerce.number().int().min(1).max(max).default(def);
const search = z.string().trim().max(100).default('');

const requiredText = (label: string, max = 150) =>
    z.string({ error: `${label} es obligatorio` }).trim().min(1, `${label} es obligatorio`).max(max, `${label} es demasiado largo`);
const optionalText = (max = 255) =>
    z.string().trim().max(max, 'El texto es demasiado largo').nullish().transform((v) => (v ? v : null));
const optionalPhone = z
    .string()
    .trim()
    .max(20, 'El teléfono es demasiado largo')
    .regex(/^[0-9+() -]*$/, 'El teléfono solo admite números, espacios y los signos + ( ) -')
    .nullish()
    .transform((v) => (v ? v : null));
/** Importe en pesos: no negativo y con máximo dos decimales. */
const money = (label: string) =>
    z.coerce
        .number({ error: `${label} no es válido` })
        .min(0, `${label} no puede ser negativo`)
        .max(9_999_999_999.99, `${label} es demasiado grande`)
        .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, `${label} admite máximo dos decimales`);
const positiveMoney = (label: string) => money(label).refine((v) => v > 0, `${label} debe ser mayor a 0`);

/** Fecha 'YYYY-MM-DD' que exista en el calendario. */
const dateText = z
    .string({ error: 'La fecha es obligatoria' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato AAAA-MM-DD')
    .refine((v) => {
        const d = new Date(`${v}T00:00:00Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, 'La fecha no existe');
/** Filtro de fecha opcional: vacío o ausente = sin filtro. */
const dateFilter = z.preprocess((v) => (v === '' ? undefined : v), dateText.optional()).transform((v) => v ?? null);

const dateRangeOk = (v: { from: string | null; to: string | null }) => !v.from || !v.to || v.from <= v.to;
const RANGE_MESSAGE = 'La fecha inicial no puede ser posterior a la final';

export const idParams = z.object({ id: idValue });
export const statusBody = z.object({ idStatus: z.union([z.literal(1), z.literal(2), z.literal(3)], { error: 'Estado no válido' }) });

// ---------------------------------------------------------------- catálogos

const baseList = { search, status: z.coerce.number().int().min(0).max(2).default(0) };

export const clientBody = z.object({
    name: requiredText('El nombre'),
    contactName: optionalText(150),
    phone: optionalPhone,
    creditDays: z.coerce.number({ error: 'Los días de crédito no son válidos' }).int('Los días de crédito deben ser enteros').min(0).max(365, 'Máximo 365 días de crédito'),
});
export const clientList = z.object(baseList);

export const destinationBody = z.object({
    shortName: requiredText('El nombre corto', 100),
    address: optionalText(255),
    type: z.enum(['delivery', 'load'], { error: 'El tipo debe ser entrega o carga' }),
});
export const destinationList = z.object({ ...baseList, type: z.union([z.literal(''), z.enum(['delivery', 'load'])]).default('') });

export const ownerBody = z.object({
    name: requiredText('El nombre'),
    phone: optionalPhone,
    commission: z.coerce.number({ error: 'La comisión no es válida' }).min(0, 'La comisión no puede ser negativa').max(100, 'La comisión no puede ser mayor a 100'),
    type: z.enum(['internal', 'third', 'external'], { error: 'El tipo debe ser interno, tercero o externo' }),
});
export const ownerList = z.object(baseList);

export const operatorBody = z.object({
    name: requiredText('El nombre', 100),
    middleName: optionalText(100),
    lastName: optionalText(100),
    email: z.string().trim().toLowerCase().max(255).pipe(z.union([z.literal(''), z.email('Correo no válido')])).nullish().transform((v) => (v ? v : null)),
    licenseNumber: optionalText(50),
    phone: optionalPhone,
    photoPath: optionalText(255),
});
export const operatorList = z.object(baseList);

const currentYearPlusOne = new Date().getFullYear() + 1;
const optionalYear = z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().int('El año no es válido').min(1980, 'El año no es válido').max(currentYearPlusOne, 'El año no es válido').nullable(),
).optional().transform((v) => v ?? null);

export const unitBody = z.object({
    plates: z.string({ error: 'Las placas son obligatorias' }).trim().toUpperCase().min(1, 'Las placas son obligatorias').max(20, 'Las placas son demasiado largas'),
    brand: optionalText(100),
    model: optionalText(50),
    loadCapacity: optionalText(50),
    color: optionalText(50),
    year: optionalYear,
    description: optionalText(255),
    idUnitType: idValue,
    idOwner: idValue,
});
export const unitList = z.object({ ...baseList, idOwner: idFilter });

export const rateBody = z.object({
    name: requiredText('El nombre'),
    idClient: idValue,
    idDeliveryDestination: idValue,
    idUnitType: idValue,
    amount: money('El monto'),
    driverPayment: money('El pago al operador'),
});
export const rateList = z.object({ ...baseList, idClient: idFilter });

// ---------------------------------------------------------------- viajes

export const travelBody = z
    .object({
        tripType: z.enum(['local', 'foreign'], { error: 'El tipo de viaje debe ser local o foráneo' }),
        idRate: idValue,
        idUnit: idValue,
        idLoadDestination: idValue,
        idOperator: idValue,
        uploadDate: dateText,
        deliveryDate: dateText,
        /** Si no se indica, es el mes de la fecha de entrega. */
        periodMonth: z.coerce.number().int().min(1, 'El periodo debe ser un mes de 1 a 12').max(12, 'El periodo debe ser un mes de 1 a 12').optional(),
    })
    .refine((v) => v.deliveryDate >= v.uploadDate, { message: 'La fecha de entrega no puede ser anterior a la fecha de carga', path: ['deliveryDate'] })
    .transform((v) => ({ ...v, periodMonth: v.periodMonth ?? Number(v.deliveryDate.slice(5, 7)) }));

export const travelFolioBody = z.object({
    folio: requiredText('El folio', 50),
});

export const travelExpenseBody = z.object({
    idExpenseType: idValue,
    amount: positiveMoney('El monto del gasto'),
    comment: optionalText(255),
});

const travelFilters = {
    search,
    idTravelStatus: z.coerce.number().int().min(0).max(4).default(0),
    idClient: idFilter,
    idUnit: idFilter,
    idDeliveryDestination: idFilter,
    idOperator: idFilter,
    periodMonth: z.coerce.number().int().min(0).max(12).default(0),
    from: dateFilter,
    to: dateFilter,
};
export const travelList = z.object({ page, size: size(500), ...travelFilters }).refine(dateRangeOk, RANGE_MESSAGE);
export const travelFiltersOnly = z.object(travelFilters).refine(dateRangeOk, RANGE_MESSAGE);

// ---------------------------------------------------------------- facturas

const billingType = z.enum(['billable', 'non_billable'], { error: 'El tipo de factura debe ser Facturable o No se factura' });
const optionalDate = z.preprocess((v) => (v === '' ? null : v), dateText.nullish()).transform((v) => v ?? null);

export const billBody = z.object({
    invoiceNumber: requiredText('El número de factura', 50),
    billingType,
    idClient: idValue,
    invoiceDate: dateText,
    counterReceiptDate: optionalDate,
    week: optionalText(30),
});
export const billUpdateBody = z.object({
    billingType,
    invoiceDate: dateText,
    counterReceiptDate: optionalDate,
    week: optionalText(30),
});
export const billPaymentBody = z.object({ amount: positiveMoney('El abono') });
export const billTravelBody = z.object({ idTravel: idValue });

const billFilters = {
    search,
    idClient: idFilter,
    idStatus: z.coerce.number().int().min(0).max(5).default(0),
    week: z.string().trim().max(30).default(''),
    from: dateFilter,
    to: dateFilter,
};
export const billList = z.object({ page, size: size(500), ...billFilters }).refine(dateRangeOk, RANGE_MESSAGE);
export const billFiltersOnly = z.object(billFilters).refine(dateRangeOk, RANGE_MESSAGE);

// ---------------------------------------------------------------- nómina

const payrollType = z.enum(['driver', 'owner'], { error: 'El tipo de nómina debe ser operador o propietario' });
export const payrollTypeParams = z.object({ type: payrollType });
export const payrollPersonParams = z.object({ type: payrollType, idPerson: idValue });
export const payrollPaymentBody = z.object({ amount: positiveMoney('El monto del pago') });
export const payrollPersonQuery = z.object({ onlyPending: z.enum(['0', '1']).default('1') });

const paymentFilters = {
    type: z.union([z.literal(''), payrollType]).default(''),
    idPerson: idFilter,
    from: dateFilter,
    to: dateFilter,
};
export const payrollPaymentList = z.object({ page, size: size(500), ...paymentFilters }).refine(dateRangeOk, RANGE_MESSAGE);
export const payrollPaymentFilters = z.object(paymentFilters).refine(dateRangeOk, RANGE_MESSAGE);

// ---------------------------------------------------------------- parámetros

export const settingParams = z.object({ code: z.string().trim().min(1).max(50) });
export const settingBody = z.object({
    value: z.coerce.number({ error: 'El valor no es válido' }).min(0, 'El valor no puede ser negativo').max(99_999_999, 'El valor es demasiado grande'),
});
