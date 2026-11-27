import { Router } from 'express';
import loginLogController from '../controllers/login-log.controller';
import { checkAuth, checkRole, ROLE } from '../middleware/auth';

class LoginLogRoutes {
    public router: Router = Router();

    constructor() {
        this.config();
    }

    config(): void {
        // La bitácora de accesos solo la consulta el administrador.
        this.router.get('/', checkAuth, checkRole(ROLE.Admin), loginLogController.getAll);
    }
}

const loginLogRoutes = new LoginLogRoutes();
export default loginLogRoutes.router;
