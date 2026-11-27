import rateLimit from 'express-rate-limit';

/** Límite por IP con su propio contador, para que un tipo de petición no agote a los demás. */
const limiter = (minutes: number, limit: number, message: string) =>
    rateLimit({
        windowMs: minutes * 60 * 1000,
        limit,
        message: { message },
        standardHeaders: true,
        legacyHeaders: false,
    });

/** Inicio de sesión y cambio de contraseña. */
export const loginLimiter = limiter(5, 10, 'Demasiados intentos de inicio de sesión. Intenta de nuevo en 5 minutos.');

/** Solicitudes que envían correo ("olvidé mi contraseña"). */
export const mailLimiter = limiter(15, 5, 'Demasiadas solicitudes de correo. Intenta de nuevo en 15 minutos.');

/** Validación del enlace del correo y definición de contraseña. */
export const accessLinkLimiter = limiter(5, 20, 'Demasiados intentos con el enlace. Intenta de nuevo en 5 minutos.');
