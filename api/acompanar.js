// Ronda diaria de Luz (cron de Vercel, 14:00 UTC = 9 a. m. en Panamá). Cabecera Authorization: Bearer CRON_SECRET.
// 1) Seguimiento proactivo: decide a quién escribirle hoy y por qué canal (api/_lib/acompanar.js).
//    ⛔ Sin LUZ_SEGUIMIENTO_ACTIVO=1 no sale nada a los jóvenes; con ?simulacro=1 devuelve los textos sin enviar ni escribir.
// 2) Revisa el saldo de OpenRouter y avisa si está bajo.
// 3) Cuadra el historial público con lo que de verdad hay guardado (el contador perdía cuentas).
// 4) Caducidad (política de privacidad): casos sin actividad por 24 meses y chats de WhatsApp sin caso de más de 30 días
//    se borran (api/_lib/privacidad.js). Con ?simulacro=1 solo se cuentan.
import { ronda } from './_lib/acompanar.js';
import { revisarSaldo } from './_lib/alertas.js';
import { leer, guardar, listar } from './_lib/memoria.js';
import { waConfigurado } from './_lib/whatsapp.js';
import { caducar } from './_lib/privacidad.js';

async function cuadrarHistorial() {
  const fichas = (await listar('candidatos/')).filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r)).length;
  const h = (await leer('historial.json')) || {};
  const antes = h.en_seguimiento;
  h.en_seguimiento = fichas;
  h.cuadrado = new Date().toISOString();
  await guardar('historial.json', h);
  return { en_seguimiento_antes: antes ?? null, en_seguimiento: fichas };
}

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  const q = req.query || {};
  const simulacro = q.simulacro === '1';
  try {
    const informe = await ronda({ simulacro, hoy: /^\d{4}-\d{2}-\d{2}$/.test(q.hoy || '') && simulacro ? q.hoy : undefined });
    if (!simulacro) {
      informe.saldo = await revisarSaldo(true).catch(e => ({ error: e.message }));
      informe.historial = await cuadrarHistorial().catch(e => ({ error: e.message }));
    }
    informe.caducidad = await caducar({ simulacro }).catch(e => ({ error: e.message }));
    // Compatibilidad con el aviso anterior del cron de WhatsApp.
    if (!waConfigurado()) informe.motivo = 'whatsapp-sin-configurar';
    return res.status(200).json(informe);
  } catch (e) {
    console.error('Luz ronda', e);
    return res.status(500).json({ error: e.message });
  }
}
