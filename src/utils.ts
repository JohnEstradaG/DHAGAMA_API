import { ResponseModel } from './models/response.model';

export class Utils {
    /**
     * Arma la respuesta estándar de la API. El log solo guarda un resumen:
     * nunca se escribe el contenido completo de la respuesta.
     */
    response(description: string, response: unknown, error: boolean): ResponseModel {
        const model = new ResponseModel();
        model.description = description;
        model.response = response;
        model.message = error ? 'error' : 'ok';
        console.log(`${model.date} :${description} :${this.summarize(response, error)}`);
        return model;
    }

    private summarize(response: unknown, error: boolean): string {
        if (error) {
            if (response instanceof Error) return `error: ${response.message}`;
            return `error: ${typeof response === 'string' ? response : 'detalle no disponible'}`;
        }
        if (response === null || response === undefined) return 'sin datos';
        if (Array.isArray(response)) return `${response.length} registros`;
        if (typeof response === 'object') return 'objeto';
        return String(response);
    }
}
