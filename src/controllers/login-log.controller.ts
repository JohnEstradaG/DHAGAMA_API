import { Request, Response } from 'express';
import { Utils } from '../utils';
import dataBaseService from '../services/data-base.service';
import { listLoginLogSchema } from '../validation/schemas';

const utils = new Utils();

/** Escapa los comodines de LIKE para que la búsqueda sea literal. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

class LoginLogController {
    public async getAll(req: Request, res: Response): Promise<void> {
        const description = 'loginLog[getAll]';
        const parsed = listLoginLogSchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(400).json(utils.response(description, parsed.error.issues[0].message, true));
            return;
        }
        const { page, size, search, event } = parsed.data;

        try {
            const escaped = escapeLike(search);
            const [items, count] = await Promise.all([
                dataBaseService.call('stp_GC_login_log_by_page', [page, size, escaped, event]),
                dataBaseService.call<{ total: number }>('stp_GC_login_log_count', [escaped, event]),
            ]);
            res.json(utils.response(description, { items, total: Number(count[0]?.total ?? 0) }, false));
        } catch (err) {
            console.error(err);
            res.status(500).json(utils.response(description, 'Error interno del servidor', true));
        }
    }
}

const loginLogController = new LoginLogController();
export default loginLogController;
