// Correo de Luz. Transaccional: solo a quien le dio permiso de seguimiento, y avisos internos al equipo.
// Proveedor, el primero que esté configurado:
//   1) SMTP: LUZ_SMTP_URL (p. ej. smtps://usuario%40fundesteam.org:clave-de-aplicacion@smtp.gmail.com:465)
//   2) Resend: RESEND_API_KEY (dominio verificado)
// Remitente: LUZ_REMITENTE, p. ej. «Luz · El Faro <luz@fundesteam.org>» (el nombre del servicio vive en marca.js).
//
// ⛔ INTERRUPTOR: a los jóvenes NO sale ningún correo mientras LUZ_SEGUIMIENTO_ACTIVO no sea «1».
// Con el interruptor apagado solo salen correos a las direcciones de LUZ_DESTINOS_PRUEBA (lista separada por comas)
// y los avisos internos (LUZ_ALERTAS_CORREO).
import nodemailer from 'nodemailer';

const lista = v => String(v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
export const seguimientoActivo = () => process.env.LUZ_SEGUIMIENTO_ACTIVO === '1';
export const destinosPrueba = () => lista(process.env.LUZ_DESTINOS_PRUEBA);

// ¿Se le puede escribir de verdad a este destino (correo o celular)?
export function puedeEscribirA(destino) {
  if (seguimientoActivo()) return true;
  const d = String(destino || '').toLowerCase(), dig = d.replace(/\D/g, '');
  return destinosPrueba().some(p => p === d || (dig.length >= 7 && p.replace(/\D/g, '').slice(-8) === dig.slice(-8)));
}

export const correoConfigurado = () => Boolean((process.env.LUZ_SMTP_URL || process.env.RESEND_API_KEY) && process.env.LUZ_REMITENTE);

let transporte = null;
async function porSmtp(para, asunto, texto, html) {
  transporte ||= nodemailer.createTransport(process.env.LUZ_SMTP_URL);
  const info = await transporte.sendMail({ from: process.env.LUZ_REMITENTE, to: para, subject: asunto, text: texto, html, replyTo: process.env.LUZ_RESPONDER_A || undefined });
  return { enviado: true, id: info.messageId, vista: nodemailer.getTestMessageUrl?.(info) || '' };
}
async function porResend(para, asunto, texto, html) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.LUZ_REMITENTE, to: [para], subject: asunto, text: texto, html, reply_to: process.env.LUZ_RESPONDER_A || undefined }),
  });
  const j = await r.json().catch(() => ({}));
  return { enviado: r.ok, id: j.id || '', motivo: r.ok ? '' : `error ${r.status} ${j.message || ''}`.trim() };
}

// interno=true: aviso al equipo (no pasa por el interruptor de jóvenes).
export async function enviarCorreo(para, asunto, texto, { html, interno = false } = {}) {
  if (!correoConfigurado()) return { enviado: false, motivo: 'correo-sin-configurar' };
  if (!interno && !puedeEscribirA(para)) return { enviado: false, motivo: 'interruptor-apagado' };
  try {
    return process.env.LUZ_SMTP_URL ? await porSmtp(para, asunto, texto, html) : await porResend(para, asunto, texto, html);
  } catch (e) {
    console.error('Luz correo', String(e.message || e).slice(0, 200));
    return { enviado: false, motivo: 'error ' + String(e.message || e).slice(0, 120) };
  }
}
