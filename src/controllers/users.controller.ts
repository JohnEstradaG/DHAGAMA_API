import { Request, Response } from 'express';
import { ZodType } from 'zod';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { getAuth } from '../middleware/auth';
import { issueAccessLink } from '../services/access-link.service';
import realtimeService from '../services/realtime.service';
import {
    createUserSchema,
    idParamSchema,
    listUsersSchema,
    updateStatusSchema,
    updateUserSchema,
} from '../validation/schemas';

const utils = new Utils();

interface UserRow {
    id: number;
    email: string;
    name: string;
    id_role: number;
    id_status: number;
    pending_setup: number;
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

const fail = (res: Response, description: string, err: unknown): void => {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY') {
        res.status(409).json(utils.response(description, 'Ya existe un usuario con ese correo', true));
        return;
    }
    if (code === 'ER_NO_REFERENCED_ROW_2') {
        res.status(400).json(utils.response(description, 'El rol indicado no existe', true));
        return;
    }
    console.error(err);
    res.status(500).json(utils.response(description, 'Error interno del servidor', true));
};

/** Escapa los comodines de LIKE para que la búsqueda sea literal. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const findUser = async (id: number): Promise<UserRow | undefined> =>
    (await dataBaseService.call<UserRow>('stp_PC_user_detail', [id]))[0];

class UsersController {
    public async getAll(req: Request, res: Response): Promise<void> {
        const description = 'users[getAll]';
        const query = parse(res, description, listUsersSchema, req.query);
        if (!query) return;

        try {
            const search = escapeLike(query.search);
            const [items, count] = await Promise.all([
                dataBaseService.call('stp_GC_users_by_page_search', [query.page, query.size, search, query.status]),
                dataBaseService.call<{ total: number }>('stp_GC_users_count', [search, query.status]),
            ]);
            res.json(utils.response(description, { items, total: Number(count[0]?.total ?? 0) }, false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    public async getOne(req: Request, res: Response): Promise<void> {
        const description = 'users[getOne]';
        const params = parse(res, description, idParamSchema, req.params);
        if (!params) return;

        try {
            const user = await findUser(params.id);
            if (!user) {
                res.status(404).json(utils.response(description, 'Usuario no encontrado', true));
                return;
            }
            res.json(utils.response(description, user, false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    /** Crea el usuario sin contraseña y le envía la invitación por correo. */
    public async create(req: Request, res: Response): Promise<void> {
        const description = 'users[create]';
        const body = parse(res, description, createUserSchema, req.body ?? {});
        if (!body) return;

        try {
            const created = await dataBaseService.call<{ id: number }>('stp_C_user', [
                body.email, body.name, body.firstName, body.lastName, body.idRole,
            ]);
            const user = (await findUser(created[0].id))!;
            const accessLink = await issueAccessLink(user, 'invite');
            res.status(201).json(utils.response(description, { user, accessLink }, false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    public async update(req: Request, res: Response): Promise<void> {
        const description = 'users[update]';
        const params = parse(res, description, idParamSchema, req.params);
        const body = params && parse(res, description, updateUserSchema, req.body ?? {});
        if (!params || !body) return;

        try {
            const current = await findUser(params.id);
            if (!current) {
                res.status(404).json(utils.response(description, 'Usuario no encontrado', true));
                return;
            }
            if (params.id === getAuth(res).user.id && body.idRole !== current.id_role) {
                res.status(400).json(utils.response(description, 'No puedes cambiar tu propio rol', true));
                return;
            }

            await dataBaseService.call('stp_U_user', [
                params.id, body.email, body.name, body.firstName, body.lastName, body.idRole,
            ]);
            // Si cambió su rol, sus pantallas abiertas actualizan el menú.
            realtimeService.checkSessions(params.id);
            res.json(utils.response(description, await findUser(params.id), false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    public async updateStatus(req: Request, res: Response): Promise<void> {
        const description = 'users[updateStatus]';
        const params = parse(res, description, idParamSchema, req.params);
        const body = params && parse(res, description, updateStatusSchema, req.body ?? {});
        if (!params || !body) return;

        if (params.id === getAuth(res).user.id) {
            res.status(400).json(utils.response(description, 'No puedes desactivar tu propia cuenta', true));
            return;
        }

        try {
            if (!(await findUser(params.id))) {
                res.status(404).json(utils.response(description, 'Usuario no encontrado', true));
                return;
            }
            await dataBaseService.call('stp_U_user_status', [params.id, body.idStatus]);
            if (body.idStatus === 2) {
                await dataBaseService.call('stp_D_sessions_by_user', [params.id, 0]);
            }
            realtimeService.checkSessions(params.id);
            res.json(utils.response(description, await findUser(params.id), false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    /**
     * Envía un enlace de acceso: invitación si el usuario aún no tiene contraseña,
     * o restablecimiento si ya la tiene. El enlace anterior deja de funcionar.
     */
    public async sendAccessLink(req: Request, res: Response): Promise<void> {
        const description = 'users[sendAccessLink]';
        const params = parse(res, description, idParamSchema, req.params);
        if (!params) return;

        try {
            const user = await findUser(params.id);
            if (!user) {
                res.status(404).json(utils.response(description, 'Usuario no encontrado', true));
                return;
            }
            if (user.id_status !== 1) {
                res.status(400).json(utils.response(description, 'El usuario está inactivo. Actívalo primero.', true));
                return;
            }
            const kind = Number(user.pending_setup) === 1 ? 'invite' : 'reset';
            const accessLink = await issueAccessLink(user, kind);
            res.json(utils.response(description, { kind, accessLink }, false));
        } catch (err) {
            fail(res, description, err);
        }
    }

    public async getRoles(_req: Request, res: Response): Promise<void> {
        const description = 'roles[getAll]';
        try {
            res.json(utils.response(description, await dataBaseService.call('stp_GC_roles'), false));
        } catch (err) {
            fail(res, description, err);
        }
    }
}

const usersController = new UsersController();
export default usersController;
