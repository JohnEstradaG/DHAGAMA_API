import mysql from 'mysql2/promise';
import { environment } from '../config/environment';

class DataBaseService {
    public pool!: mysql.Pool;

    async createConnections(): Promise<void> {
        this.pool = mysql.createPool({
            ...environment.database,
            waitForConnections: true,
            connectionLimit: 10,
            charset: 'utf8mb4',
            // Precios y costos (DECIMAL) como número, no como texto.
            decimalNumbers: true,
            // Columnas DATE como 'YYYY-MM-DD', para que la zona horaria no cambie el día.
            dateStrings: ['DATE'],
        });
        const connection = await this.pool.getConnection();
        connection.release();
        console.log('Conexion exitosa.');
    }

    /**
     * Ejecuta un procedimiento almacenado y devuelve las filas de su primer resultado.
     */
    async call<T = Record<string, unknown>>(procedure: string, params: unknown[] = []): Promise<T[]> {
        const placeholders = params.map(() => '?').join(', ');
        const [result] = await this.pool.query(`CALL ${procedure}(${placeholders})`, params);
        // CALL devuelve [filas, ResultSetHeader]
        return (Array.isArray(result) ? result[0] : []) as T[];
    }
}

const dataBaseService = new DataBaseService();
export default dataBaseService;
