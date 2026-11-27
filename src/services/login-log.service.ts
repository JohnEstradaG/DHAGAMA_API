import { Request } from 'express';
import dataBaseService from './data-base.service';
import { getClientType } from './session.service';

export const LOGIN_EVENTS = ['success', 'wrong_password', 'unknown_user', 'not_activated', 'locked', 'logout'] as const;
export type LoginEvent = (typeof LOGIN_EVENTS)[number];

/**
 * Registra un evento en la bitácora de accesos.
 * Un fallo al escribir la bitácora nunca debe impedir iniciar o cerrar sesión.
 */
export const logLoginEvent = async (
    req: Request,
    event: LoginEvent,
    email: string,
    idUser: number | null,
): Promise<void> => {
    try {
        await dataBaseService.call('stp_C_login_log', [
            idUser,
            email.slice(0, 255),
            event,
            getClientType(req),
            req.ip ?? null,
            (req.header('user-agent') ?? '').slice(0, 255),
        ]);
    } catch (err) {
        console.error('No se pudo registrar en la bitácora de accesos:', err);
    }
};
