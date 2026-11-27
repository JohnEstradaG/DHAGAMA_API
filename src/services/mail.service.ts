import nodemailer, { Transporter } from 'nodemailer';
import { environment } from '../config/environment';

const mail = environment.mail;

const transporter: Transporter | null = mail
    ? nodemailer.createTransport({
          host: mail.host,
          port: mail.port,
          secure: mail.secure,
          auth: mail.user ? { user: mail.user, pass: mail.pass } : undefined,
      })
    : null;

export const isMailConfigured = (): boolean => transporter !== null;

export interface MailMessage {
    to: string;
    subject: string;
    html: string;
    text: string;
}

/**
 * Envía un correo. Devuelve false si no se envió (SMTP sin configurar o error),
 * sin lanzar excepción: quien llama decide cómo avisar al usuario.
 */
export const sendMail = async (message: MailMessage): Promise<boolean> => {
    if (!transporter || !mail) {
        console.warn(`[mail] SMTP sin configurar. No se envió "${message.subject}" a ${message.to}.`);
        return false;
    }
    try {
        await transporter.sendMail({ from: mail.from, ...message });
        console.log(`[mail] Enviado "${message.subject}" a ${message.to}`);
        return true;
    } catch (err) {
        console.error(`[mail] Error al enviar "${message.subject}" a ${message.to}:`, err);
        return false;
    }
};
