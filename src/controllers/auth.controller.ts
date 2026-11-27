import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { ZodType } from 'zod';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { environment } from '../config/environment';
import { getAuth } from '../middleware/auth';
import { extractToken, generateToken, getClientType, hashToken } from '../services/session.service';
import { logLoginEvent } from '../services/login-log.service';
import { issueAccessLink } from '../services/access-link.service';
import realtimeService from '../services/realtime.service';
import {
    accessTokenParamSchema,
    changePasswordSchema,
    forgotPasswordSchema,
    loginSchema,
    setPasswordSchema,
} from '../validation/schemas';

const utils = new Utils();

const authCookieOptions = {
    httpOnly: true,
    secure: environment.production,
    sameSite: 'strict' as const,
    path: '/',
};

const { bcryptCost, maxFailedAttempts, lockMinutes, sessionMinutes } = environment.auth;

// Hash de una contraseña inexistente. Se compara cuando el correo no existe o la cuenta
// no tiene contraseña, para que la respuesta tarde lo mismo y no revele qué cuentas existen.
const DUMMY_HASH = bcrypt.hashSync('contraseña-inexistente', bcryptCost);

interface LoginRow {
    id: number;
    email: string;
    name: string;
    user_hash: string | null;
    is_locked: number | string;
    [key: string]: unknown;
}

/** Valida un objeto; si falla responde 400 con el primer mensaje y devuelve null. */
const parse = <T>(res: Response, description: string, schema: ZodType<T>, data: unknown): T | null => {
    const result = schema.safeParse(data);
    if (!result.success) {
        res.status(400).json(utils.response(description, result.error.issues[0].message, true));
        return null;
    }
    return result.data;
};

const serverError = (res: Response, description: string, err: unknown): void => {
    console.error(err);
    res.status(500).json(utils.response(description, 'Error interno del servidor', true));
};

class AuthController {
    public async LogIn(req: Request, res: Response): Promise<void> {
        const description = 'User[LogIn]';
        const parsed = loginSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            res.status(400).json(utils.response(description, 'Correo y contraseña son obligatorios', true));
            return;
        }
        const { email, password } = parsed.data;

        try {
            const users = await dataBaseService.call<LoginRow>('stp_get_user_for_login', [email]);
            const found = users[0];

            if (found && Number(found.is_locked) === 1) {
                await logLoginEvent(req, 'locked', email, found.id);
                res.status(429).json(utils.response(
                    description,
                    `Cuenta bloqueada temporalmente por intentos fallidos. Intenta de nuevo en ${lockMinutes} minutos.`,
                    true,
                ));
                return;
            }

            const validPassword = await bcrypt.compare(password, found?.user_hash ?? DUMMY_HASH);
            if (!found || !found.user_hash || !validPassword) {
                if (found?.user_hash) {
                    await dataBaseService.call('stp_U_user_login_failed', [found.id, maxFailedAttempts, lockMinutes]);
                }
                const event = !found ? 'unknown_user' : !found.user_hash ? 'not_activated' : 'wrong_password';
                await logLoginEvent(req, event, email, found?.id ?? null);
                res.status(403).json(utils.response(description, 'Datos Incorrectos', true));
                return;
            }

            const { user_hash, is_locked, ...safeUser } = found;
            await dataBaseService.call('stp_U_user_login_success', [found.id]);
            await logLoginEvent(req, 'success', email, found.id);

            const client = getClientType(req);
            const token = generateToken();
            await dataBaseService.call('stp_C_session', [
                hashToken(token),
                found.id,
                client,
                req.ip ?? null,
                (req.header('user-agent') ?? '').slice(0, 255),
                sessionMinutes[client],
            ]);

            const body = utils.response(description, safeUser, false);
            if (client === 'mobile') {
                // La app no usa cookies: guarda el token en almacenamiento seguro.
                res.json({ ...body, token });
            } else {
                res.cookie('auth_token', token, { ...authCookieOptions, maxAge: sessionMinutes.web * 60 * 1000 });
                res.json(body);
            }
        } catch (err) {
            serverError(res, description, err);
        }
    }

    public async getMe(req: Request, res: Response): Promise<void> {
        const { id_session, ...user } = getAuth(res).user;
        res.json(utils.response('User[getMe]', user, false));
    }

    /** Cambio voluntario desde el perfil: exige la contraseña actual. */
    public async changePassword(req: Request, res: Response): Promise<void> {
        const description = 'User[changePassword]';
        const body = parse(res, description, changePasswordSchema, req.body ?? {});
        if (!body) return;
        const { sessionId, user } = getAuth(res);

        try {
            const rows = await dataBaseService.call<{ user_hash: string | null }>('stp_PC_user_password', [user.id]);
            const hash = rows[0]?.user_hash;
            if (!hash || !(await bcrypt.compare(body.currentPassword, hash))) {
                res.status(403).json(utils.response(description, 'La contraseña actual es incorrecta', true));
                return;
            }
            if (await bcrypt.compare(body.newPassword, hash)) {
                res.status(400).json(utils.response(description, 'La nueva contraseña debe ser distinta de la actual', true));
                return;
            }

            await dataBaseService.call('stp_U_user_password', [user.id, await bcrypt.hash(body.newPassword, bcryptCost)]);
            // Se cierran las demás sesiones del usuario; esta se conserva.
            await dataBaseService.call('stp_D_sessions_by_user', [user.id, sessionId]);
            realtimeService.checkSessions(user.id);
            res.json(utils.response(description, 'Contraseña actualizada', false));
        } catch (err) {
            serverError(res, description, err);
        }
    }

    /**
     * Envía el enlace para restablecer la contraseña. Responde siempre lo mismo,
     * exista o no el correo, para no revelar qué cuentas están registradas.
     */
    public async forgotPassword(req: Request, res: Response): Promise<void> {
        const description = 'User[forgotPassword]';
        const body = parse(res, description, forgotPasswordSchema, req.body ?? {});
        if (!body) return;

        try {
            const users = await dataBaseService.call<LoginRow>('stp_get_user_for_login', [body.email]);
            const found = users[0];
            if (found) {
                await issueAccessLink(found, found.user_hash ? 'reset' : 'invite');
            }
            res.json(utils.response(description, 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.', false));
        } catch (err) {
            serverError(res, description, err);
        }
    }

    /** Verifica un enlace del correo antes de mostrar el formulario. */
    public async checkAccessLink(req: Request, res: Response): Promise<void> {
        const description = 'User[checkAccessLink]';
        const params = parse(res, description, accessTokenParamSchema, req.body ?? {});
        if (!params) return;

        try {
            const rows = await dataBaseService.call<{ name: string; email: string; pending_setup: number }>(
                'stp_PC_user_by_setup_token',
                [hashToken(params.token)],
            );
            if (!rows[0]) {
                res.status(404).json(utils.response(description, 'El enlace no es válido o ya venció', true));
                return;
            }
            const { name, email, pending_setup } = rows[0];
            res.json(utils.response(description, { name, email, pendingSetup: Number(pending_setup) === 1 }, false));
        } catch (err) {
            serverError(res, description, err);
        }
    }

    /** Define la contraseña con el enlace del correo (invitación o restablecimiento). */
    public async setPassword(req: Request, res: Response): Promise<void> {
        const description = 'User[setPassword]';
        const body = parse(res, description, setPasswordSchema, req.body ?? {});
        if (!body) return;

        try {
            const hash = await bcrypt.hash(body.password, bcryptCost);
            const rows = await dataBaseService.call<{ id: number | null }>('stp_U_user_password_by_token', [hashToken(body.token), hash]);
            const userId = rows[0]?.id;
            if (!userId) {
                res.status(400).json(utils.response(description, 'El enlace no es válido o ya venció', true));
                return;
            }
            // La contraseña cambió: se cierran todas las sesiones abiertas de ese usuario.
            await dataBaseService.call('stp_D_sessions_by_user', [userId, 0]);
            realtimeService.checkSessions(userId);
            res.json(utils.response(description, 'Contraseña guardada', false));
        } catch (err) {
            serverError(res, description, err);
        }
    }

    public async logOut(req: Request, res: Response): Promise<void> {
        const token = extractToken(req);
        try {
            if (token) {
                const closed = await dataBaseService.call<{ id_user: number; email: string }>('stp_D_session', [hashToken(token)]);
                if (closed[0]) {
                    await logLoginEvent(req, 'logout', closed[0].email, closed[0].id_user);
                }
            }
        } catch (err) {
            console.error(err);
        }
        res.clearCookie('auth_token', authCookieOptions);
        res.json({ message: 'Logged out successfully' });
    }
}

const authController = new AuthController();
export default authController;
