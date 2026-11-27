import dataBaseService from './data-base.service';
import { sendMail } from './mail.service';
import { generateToken, hashToken } from './session.service';
import { environment } from '../config/environment';
import { accessLinkTemplate } from '../templates/access-link.template';

/** invite: el usuario aún no tiene contraseña. reset: ya la tiene y la quiere restablecer. */
export type AccessLinkKind = 'invite' | 'reset';

export interface AccessLinkResult {
    /** true si el correo salió. */
    sent: boolean;
    /** Solo fuera de producción y si el correo no salió: el enlace, para compartirlo a mano. */
    link?: string;
}

const describeMinutes = (minutes: number): string =>
    minutes % 60 === 0 ? `${minutes / 60} ${minutes === 60 ? 'hora' : 'horas'}` : `${minutes} minutos`;

/**
 * Genera un enlace nuevo para definir la contraseña (reemplaza al anterior) y lo envía por correo.
 * En la base solo queda el hash del token.
 */
export const issueAccessLink = async (
    user: { id: number; email: string; name: string },
    kind: AccessLinkKind,
): Promise<AccessLinkResult> => {
    const minutes = kind === 'invite' ? environment.auth.inviteMinutes : environment.auth.resetMinutes;
    const token = generateToken();
    await dataBaseService.call('stp_U_user_setup_token', [user.id, hashToken(token), minutes]);

    const link = `${environment.site}/set-password/${token}`;
    const sent = await sendMail({ to: user.email, ...accessLinkTemplate(kind, user.name, link, describeMinutes(minutes)) });

    if (sent || environment.production) {
        return { sent };
    }
    // Sin SMTP en desarrollo: el enlace se muestra en la consola y se devuelve a quien lo pidió.
    console.log(`[mail] Enlace (${kind}) para ${user.email}: ${link}`);
    return { sent, link };
};
