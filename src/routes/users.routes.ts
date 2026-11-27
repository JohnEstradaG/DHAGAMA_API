import { Router } from 'express';
import usersController from '../controllers/users.controller';
import realtimeService from '../services/realtime.service';
import { checkAuth, checkRole, ROLE } from '../middleware/auth';

class UsersRoutes {
    public router: Router = Router();

    constructor() {
        this.config();
    }

    config(): void {
        // Toda la gestión de usuarios es exclusiva del administrador.
        this.router.use(checkAuth, checkRole(ROLE.Admin), realtimeService.onChange('users'));

        this.router.get('/roles', usersController.getRoles);
        this.router.get('/', usersController.getAll);
        this.router.get('/:id', usersController.getOne);
        this.router.post('/', usersController.create);
        this.router.put('/:id', usersController.update);
        this.router.put('/:id/status', usersController.updateStatus);
        this.router.post('/:id/access-link', usersController.sendAccessLink);
    }
}

const usersRoutes = new UsersRoutes();
export default usersRoutes.router;
