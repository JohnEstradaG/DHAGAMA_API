import { Request, Response, NextFunction } from 'express';
import dataBaseService from '../services/data-base.service';
import { extractToken, hashToken } from '../services/session.service';

export const ROLE = { Admin: 1, Coordinator: 2, Assistant: 3 } as const;

export interface SessionUser {
    id_session: number;
    id: number;
    email: string;
    name: string;
    first_name: string | null;
    last_name: string | null;
    id_role: number;
    role: string;
    id_status: number;
    [key: string]: unknown;
}

export interface AuthContext {
    sessionId: number;
    user: SessionUser;
}

export const getAuth = (res: Response): AuthContext => res.locals.auth as AuthContext;

/**
 * Valida la sesión en la base de datos en cada petición. Así el cierre de sesión,
 * la desactivación de un usuario y los cambios de rol surten efecto al instante.
 */
export const checkAuth = async (req: Request, res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) {
        return res.status(401).json({ message: 'No se encontró token de sesión' });
    }

    try {
        const rows = await dataBaseService.call<SessionUser>('stp_PC_session', [hashToken(token)]);
        const user = rows[0];
        if (!user) {
            return res.status(401).json({ message: 'Sesión expirada o no autorizada' });
        }
        res.locals.auth = { sessionId: Number(user.id_session), user } satisfies AuthContext;
        next();
    } catch (err) {
        console.error(err);
        return res.status(500).json({ message: 'Error interno del servidor' });
    }
};

/** Permite el acceso solo a los roles indicados. */
export const checkRole = (...roleIds: number[]) => (_req: Request, res: Response, next: NextFunction) => {
    if (!roleIds.includes(getAuth(res).user.id_role)) {
        return res.status(403).json({ message: 'No tienes permisos para esta acción' });
    }
    next();
};
