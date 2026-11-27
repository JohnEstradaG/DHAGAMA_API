import { Router } from 'express';
import authController from '../controllers/auth.controller';
import { accessLinkLimiter, loginLimiter, mailLimiter } from '../services/auth.service';
import { checkAuth } from '../middleware/auth';
import realtimeService from '../services/realtime.service';

class AuthRoutes {
    public router: Router = Router();

    constructor() {
        this.config();
    }

    config(): void {
        // Inicios y cierres de sesión: la bitácora de accesos se actualiza en vivo.
        this.router.post('/log-in', loginLimiter, realtimeService.onChange('users'), authController.LogIn);
        this.router.post('/log-out', realtimeService.onChange('users'), authController.logOut);
        this.router.get('/me', [checkAuth], authController.getMe);
        this.router.post('/change-password', [loginLimiter, checkAuth], authController.changePassword);

        // Flujo del enlace por correo (invitación y "olvidé mi contraseña").
        this.router.post('/forgot-password', mailLimiter, authController.forgotPassword);
        // El token va en el cuerpo y no en la URL, para que no quede en los logs de acceso.
        this.router.post('/access-link', accessLinkLimiter, authController.checkAccessLink);
        this.router.post('/set-password', accessLinkLimiter, authController.setPassword);
    }
}

const authRoutes = new AuthRoutes();
export default authRoutes.router;
