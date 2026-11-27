import fs from 'fs';
import path from 'path';
import express, { Application, Router } from 'express';
import morgan from 'morgan';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { environment } from './config/environment';
import dataBaseService from './services/data-base.service';
import realtimeService from './services/realtime.service';
import authRoutes from './routes/auth.routes';
import usersRoutes from './routes/users.routes';
import loginLogRoutes from './routes/login-log.routes';
import {
    billsRoutes,
    clientsRoutes,
    destinationsRoutes,
    lookupsRoutes,
    operatorsRoutes,
    ownersRoutes,
    payrollRoutes,
    ratesRoutes,
    reportsRoutes,
    settingsRoutes,
    travelsRoutes,
    unitsRoutes,
} from './routes/business.routes';

export class Api {
    public app: Application;

    constructor() {
        this.app = express();
        this.config();
        this.routes();
        this.web();
    }

    config(): void {
        this.app.set('port', environment.port);

        // Detrás de un túnel o proxy la IP real viene en X-Forwarded-For.
        if (environment.trustProxy !== false) {
            this.app.set('trust proxy', environment.trustProxy);
        }

        this.app.use(helmet());
        if (process.env.NODE_ENV !== 'test') this.app.use(morgan('dev'));

        // Solo hace falta si la web se sirve desde otro origen. En producción la web y la API
        // comparten dirección; en desarrollo `ng serve` reenvía /api a esta API.
        this.app.use(cors({
            origin: environment.site,
            credentials: true,
            methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Client-Type', 'X-Socket-Id'],
        }));
        this.app.use(express.json({ limit: '1mb' }));
        this.app.use(express.urlencoded({ extended: true, limit: '1mb' }));
        this.app.use(cookieParser());
    }

    /** Todas las rutas de la API van bajo /api, para no chocar con las pantallas de la web. */
    routes(): void {
        const api = Router();
        api.get('/health', (_req, res) => { res.json({ status: 'ok' }); });

        api.use('/auth', authRoutes);
        api.use('/users', usersRoutes);
        api.use('/login-log', loginLogRoutes);
        api.use('/lookups', lookupsRoutes);

        api.use('/clients', clientsRoutes);
        api.use('/destinations', destinationsRoutes);
        api.use('/owners', ownersRoutes);
        api.use('/operators', operatorsRoutes);
        api.use('/units', unitsRoutes);
        api.use('/rates', ratesRoutes);

        api.use('/travels', travelsRoutes);
        api.use('/bills', billsRoutes);
        api.use('/payroll', payrollRoutes);
        api.use('/settings', settingsRoutes);
        api.use('/reports', reportsRoutes);

        // Ruta de la API que no existe: 404 en JSON (no la página de la web).
        api.use((_req, res) => { res.status(404).json({ message: 'Ruta no encontrada' }); });

        this.app.use('/api', api);
    }

    /**
     * Si WEB_DIST apunta a la web compilada (dist/dhagama_web/browser), la API también la sirve.
     * Así la web y la API comparten una sola dirección: sin CORS y con la cookie de sesión del mismo sitio.
     */
    web(): void {
        const dist = environment.webDist;
        if (!dist) return;
        const index = path.join(dist, 'index.html');
        if (!fs.existsSync(index)) {
            console.warn(`WEB_DIST no contiene index.html (${dist}). La web no se servirá.`);
            return;
        }
        this.app.use(express.static(dist, {
            index: false,
            setHeaders: (res, file) => {
                const name = path.basename(file);
                // Los archivos con hash en el nombre no cambian nunca; el resto se revisa en cada visita.
                if (/-[A-Z0-9]{8,}\.(js|css)$/.test(name)) {
                    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                } else {
                    res.setHeader('Cache-Control', 'no-cache');
                }
            },
        }));
        // Cualquier otra ruta es una pantalla de la web (Angular resuelve la navegación).
        this.app.get(/^\/(?!api(\/|$)).*/, (_req, res) => {
            res.setHeader('Cache-Control', 'no-cache');
            res.sendFile(index);
        });
        console.log(`Sirviendo la web desde ${dist}`);
    }

    async start(): Promise<void> {
        await dataBaseService.createConnections();
        // Tiempo real: la API avisa los cambios al servidor dhagama_socket (opcional).
        realtimeService.connect();
        this.app.listen(this.app.get('port'), () => {
            console.log(`API DHAGAMA escuchando en el puerto ${this.app.get('port')}`);
        });
    }
}

// Solo arranca el servidor cuando se ejecuta directamente (las pruebas importan la clase).
if (require.main === module) {
    new Api().start().catch((err) => {
        console.error('No se pudo iniciar la API:', err);
        process.exit(1);
    });
}
