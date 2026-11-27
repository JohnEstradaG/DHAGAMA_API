import * as dotenv from 'dotenv';

dotenv.config({ quiet: true });

const required = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Falta la variable de entorno ${name}`);
    }
    return value;
};

/** El correo es opcional: sin SMTP_HOST la API funciona y muestra los enlaces en la consola. */
const mail = process.env.SMTP_HOST
    ? {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT ?? 587),
          secure: process.env.SMTP_SECURE === 'true',
          user: process.env.SMTP_USER ?? '',
          pass: process.env.SMTP_PASS ?? '',
          from: required('SMTP_FROM'),
      }
    : null;

/**
 * TRUST_PROXY: a quién creerle la IP real (X-Forwarded-For).
 * - Sin definir: nadie (la API recibe las conexiones directamente).
 * - 'loopback': el túnel o proxy corre en la misma máquina (Tailscale, Cloudflare Tunnel).
 * - Un número: cuántos proxies hay delante.
 */
const parseTrustProxy = (value: string | undefined): boolean | number | string => {
    if (!value) return false;
    return /^\d+$/.test(value) ? Number(value) : value;
};

export const environment = {
    production: process.env.NODE_ENV === 'production',
    port: Number(process.env.PORT ?? 3001),
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    /** Carpeta de la web compilada. Si está definida, la API también sirve la web. */
    webDist: process.env.WEB_DIST ? process.env.WEB_DIST.trim() : null,
    // Origen de la web: se usa para CORS y para armar los enlaces de los correos.
    site: required('SITE_URL').replace(/\/$/, ''),
    database: {
        host: required('DB_HOST'),
        port: Number(process.env.DB_PORT ?? 3306),
        user: required('DB_USER'),
        password: required('DB_PASSWORD'),
        database: required('DB_DATABASE'),
    },
    mail,
    /** Servidor de tiempo real (dhagama_socket). Opcional: sin SOCKET_URL no hay avisos en vivo. */
    socket: process.env.SOCKET_URL
        ? { url: process.env.SOCKET_URL.replace(/\/$/, ''), apiKey: required('SOCKET_API_KEY') }
        : null,
    auth: {
        // Duración de la sesión según el cliente. La app móvil conserva la sesión más tiempo.
        sessionMinutes: { web: 12 * 60, mobile: 30 * 24 * 60 },
        maxFailedAttempts: 5,
        lockMinutes: 15,
        bcryptCost: 12,
        // Vigencia de los enlaces del correo.
        inviteMinutes: 48 * 60,
        resetMinutes: 60,
    },
};
