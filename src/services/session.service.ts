import crypto from 'crypto';
import { Request } from 'express';

export type ClientType = 'web' | 'mobile';

/** Token aleatorio de 256 bits que recibe el cliente. */
export const generateToken = (): string => crypto.randomBytes(32).toString('base64url');

/** En la base solo se guarda el hash: un volcado de la tabla no sirve para iniciar sesión. */
export const hashToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

/** La app móvil se identifica con la cabecera X-Client-Type: mobile. */
export const getClientType = (req: Request): ClientType =>
    req.header('x-client-type') === 'mobile' ? 'mobile' : 'web';

/** Lee el token del encabezado Authorization (app) o de la cookie (web). */
export const extractToken = (req: Request): string | null => {
    const header = req.header('authorization');
    if (header?.startsWith('Bearer ')) {
        const token = header.slice(7).trim();
        if (token) return token;
    }
    return req.cookies?.auth_token || null;
};
