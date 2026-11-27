export class ResponseModel {
    date: string = new Date().toISOString();
    message: 'ok' | 'error' = 'ok';
    description: string = '';
    response: unknown = '';
}
