import { Response } from 'express';
import { ZodType } from 'zod';
import { Utils } from '../utils';

const utils = new Utils();

/** Valida un objeto; si falla responde 400 con el primer mensaje y devuelve null. */
export const parse = <T>(res: Response, description: string, schema: ZodType<T>, data: unknown): T | null => {
    const result = schema.safeParse(data);
    if (!result.success) {
        res.status(400).json(utils.response(description, result.error.issues[0].message, true));
        return null;
    }
    return result.data;
};

/** Mensaje para cada clave única de la base de datos (nombre del índice que informa MariaDB). */
const DUPLICATE_MESSAGES: Record<string, string> = {
    email: 'Ya existe un registro con ese correo',
    plates: 'Ya existe una unidad con esas placas',
};

interface DbError {
    code?: string;
    errno?: number;
    sqlState?: string;
    sqlMessage?: string;
}

/**
 * Traduce los errores de la base a respuestas para el usuario:
 * duplicados (409), referencias inexistentes o en uso (400/409), valores fuera de rango (400)
 * y errores de negocio de los procedimientos (SQLSTATE 45000, cuyo mensaje se muestra tal cual).
 */
export const handleDbError = (res: Response, description: string, err: unknown): void => {
    const e = err as DbError;
    if (e?.code === 'ER_DUP_ENTRY') {
        const key = Object.keys(DUPLICATE_MESSAGES).find((k) => e.sqlMessage?.includes(`for key '${k}'`) || e.sqlMessage?.includes(`.${k}'`));
        res.status(409).json(utils.response(description, key ? DUPLICATE_MESSAGES[key] : 'Ya existe un registro con esos datos', true));
        return;
    }
    if (e?.code === 'ER_NO_REFERENCED_ROW_2') {
        res.status(400).json(utils.response(description, 'Uno de los datos seleccionados no existe', true));
        return;
    }
    if (e?.code === 'ER_ROW_IS_REFERENCED_2') {
        res.status(409).json(utils.response(description, 'No se puede eliminar: otros registros lo usan', true));
        return;
    }
    // 4025: se incumplió un CHECK (por ejemplo, una comisión mayor a 100).
    if (e?.errno === 4025 || e?.code === 'ER_CONSTRAINT_FAILED') {
        res.status(400).json(utils.response(description, 'Alguno de los valores está fuera del rango permitido', true));
        return;
    }
    if (e?.sqlState === '45000' && e.sqlMessage) {
        res.status(400).json(utils.response(description, e.sqlMessage, true));
        return;
    }
    console.error(err);
    res.status(500).json(utils.response(description, 'Error interno del servidor', true));
};

/** Escapa los comodines de LIKE para que la búsqueda sea literal. */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);
