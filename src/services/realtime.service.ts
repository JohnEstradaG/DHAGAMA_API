import { NextFunction, Request, Response } from 'express';
import { io, Socket } from 'socket.io-client';
import { environment } from '../config/environment';

/**
 * Qué cambió. El aviso no lleva datos (ni montos ni nómina): cada pantalla vuelve a pedir
 * lo suyo a la API, que aplica los permisos de siempre.
 *   travels   viajes y sus gastos
 *   bills     facturas y abonos
 *   payroll   pagos de nómina
 *   catalogs  clientes, destinos, propietarios, operadores, unidades, tarifas y parámetros
 *   users     usuarios y bitácora de accesos (inicios y cierres de sesión)
 */
export type Topic = 'travels' | 'bills' | 'payroll' | 'catalogs' | 'users';
export interface ChangeEvent {
    topics: Topic[];
    /** Registro que cambió, si aplica (la pantalla lo recarga si es el que está abierto). */
    recordId?: number;
    /** Quién hizo el cambio, para mostrarlo ("la cerró Ana"). */
    userName?: string;
}

/**
 * Cliente del servidor de tiempo real (dhagama_socket), como en SEYVA: la API se conecta con
 * SOCKET_API_KEY y le avisa qué cambió; el socket lo reenvía a los usuarios conectados.
 * Sin SOCKET_URL la API funciona igual, solo que sin avisos en vivo.
 */
class RealtimeService {
    private socket: Socket | null = null;

    connect(): void {
        const config = environment.socket;
        if (!config) {
            console.warn('Sin SOCKET_URL: la API funciona sin tiempo real.');
            return;
        }
        this.socket = io(config.url, { path: '/socket.io', auth: { apiKey: config.apiKey }, transports: ['websocket'] });
        this.socket.on('connect', () => console.log('API conectada al servidor de tiempo real:', this.socket?.id));
        this.socket.on('disconnect', (reason) => console.warn('API desconectada del servidor de tiempo real:', reason));
        this.socket.on('connect_error', (err) => console.warn('No se pudo conectar al servidor de tiempo real:', err.message));
    }

    /**
     * Avisa a todos los usuarios. exceptSocketId es la pestaña que hizo el cambio: ella ya tiene los
     * datos nuevos y no necesita recargarlos. Si el socket no está conectado, el aviso se pierde
     * (las pantallas se recargan solas al reconectarse).
     */
    notify(event: ChangeEvent, exceptSocketId?: string): void {
        if (!this.socket?.connected) return;
        this.socket.emit('changed', event, exceptSocketId);
    }

    /**
     * Pide a las pantallas abiertas de ese usuario que revisen su sesión: si lo desactivaron o cerraron
     * sus sesiones, salen al login; si cambió su rol, se actualiza el menú.
     */
    checkSessions(userId: number): void {
        if (!this.socket?.connected) return;
        this.socket.emit('session-check', userId);
    }

    /**
     * Middleware de rutas: cuando un cambio (POST, PUT, DELETE) termina bien, avisa los temas indicados.
     * La web manda en X-Socket-Id el id de su socket para no avisarse a sí misma.
     */
    onChange(...topics: Topic[]) {
        return (req: Request, res: Response, next: NextFunction): void => {
            if (req.method !== 'GET') {
                res.on('finish', () => {
                    if (res.statusCode >= 400) return;
                    // Se lee de la URL completa: al terminar la respuesta, req.params ya no es confiable.
                    const match = req.originalUrl.match(/\/api\/[a-z-]+\/(\d+)/);
                    const recordId = match ? Number(match[1]) : undefined;
                    const userName = (res.locals.auth as { user?: { name?: string } } | undefined)?.user?.name;
                    this.notify({ topics, recordId, userName }, req.header('x-socket-id') || undefined);
                });
            }
            next();
        };
    }
}

const realtimeService = new RealtimeService();
export default realtimeService;
