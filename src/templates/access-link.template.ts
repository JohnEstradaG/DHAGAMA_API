import { AccessLinkKind } from '../services/access-link.service';

const escapeHtml = (text: string): string =>
    text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const COPY: Record<AccessLinkKind, { subject: string; title: string; body: string; button: string }> = {
    invite: {
        subject: '[Dhagama] Bienvenido',
        title: 'Bienvenido a Dhagama Transportes',
        body: 'Se creó una cuenta para ti. Para empezar, define tu contraseña con el siguiente botón.',
        button: 'Definir mi contraseña',
    },
    reset: {
        subject: '[Dhagama] Restablecer contraseña',
        title: 'Restablecer contraseña',
        body: 'Recibimos una solicitud para restablecer tu contraseña. Si no fuiste tú, ignora este correo: tu contraseña actual sigue funcionando.',
        button: 'Restablecer contraseña',
    },
};

export const accessLinkTemplate = (kind: AccessLinkKind, name: string, link: string, validFor: string) => {
    const copy = COPY[kind];
    const safeName = escapeHtml(name);
    const safeLink = escapeHtml(link);

    const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f6f8fc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr><td align="center">
        <table role="presentation" width="520" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:12px;">
          <tr><td style="padding:24px 32px;background:#1b2a49;border-radius:12px 12px 0 0;color:#ffffff;font-size:18px;font-weight:bold;letter-spacing:1px;">Dhagama Transportes</td></tr>
          <tr><td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:22px;">${copy.title}</h1>
            <p style="margin:0 0 8px;">Hola, ${safeName}.</p>
            <p style="margin:0 0 24px;line-height:1.5;">${copy.body}</p>
            <p style="margin:0 0 24px;">
              <a href="${safeLink}" style="display:inline-block;padding:12px 24px;background:#1b2a49;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:bold;">${copy.button}</a>
            </p>
            <p style="margin:0 0 8px;font-size:13px;color:#64748b;">El enlace vence en ${validFor} y solo se puede usar una vez.</p>
            <p style="margin:0;font-size:13px;color:#64748b;">Si el botón no funciona, copia esta dirección en tu navegador:<br><span style="word-break:break-all;">${safeLink}</span></p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

    const text = `${copy.title}\n\nHola, ${name}.\n\n${copy.body}\n\n${link}\n\nEl enlace vence en ${validFor} y solo se puede usar una vez.`;

    return { subject: copy.subject, html, text };
};
