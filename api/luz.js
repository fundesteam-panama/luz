// Conversación con Luz. El navegador manda la conversación completa; Luz decide si sigue preguntando
// o si ya sabe lo suficiente para buscar vacantes y armar la ruta.
// Si la persona subió su hoja de vida, llega ya leída y confirmada en «hoja» (nunca el archivo).
// Nunca un muro: si el modelo falla, Luz pregunta lo siguiente con un texto fijo o muestra vacantes parecidas sin IA.
import { waitUntil } from '@vercel/functions';
import { SISTEMA_CHARLA, MODELO_RAPIDO, llamar, orientar, orientarSinModelo, hojaEnTexto, permitido, cuerpo, sumarHistorial } from './_lib/motor.js';
import { revisarAntes, revisarDespues } from './_lib/salvaguardas.js';
import { medir, revisarSaldo } from './_lib/alertas.js';
import { registrarSesion } from './_lib/medicion.js';

// Preguntas de reserva, por si el modelo no responde durante la charla.
const RESERVA = [
  '¿Qué has estudiado y en qué has trabajado, aunque sea por poco tiempo o por tu cuenta?',
  '¿Qué te gustaría lograr en tu próximo trabajo y qué te gusta hacer?',
  '¿En qué corregimiento o distrito vives y qué horario puedes trabajar?',
];

const lista = (x, n, m = 160) => (Array.isArray(x) ? x : []).map(v => String(v).slice(0, m)).filter(Boolean).slice(0, n);
function hojaLimpia(h) {
  if (!h || typeof h !== 'object') return null;
  return { resumen: String(h.resumen || '').slice(0, 300), experiencia: lista(h.experiencia, 8), estudios: String(h.estudios || '').slice(0, 200),
    habilidades: lista(h.habilidades, 12, 80), idiomas: lista(h.idiomas, 5, 60), certificaciones: lista(h.certificaciones, 8), zona: String(h.zona || '').slice(0, 60) };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 120)) return res.status(429).json({ error: 'Llegaste al límite de mensajes por hora. Intenta más tarde.' });
  const b = cuerpo(req);
  const mensajes = (b.mensajes || []).slice(-16)
    .map(m => ({ de: m.de === 'luz' ? 'luz' : 'yo', texto: String(m.texto || '').slice(0, 1500) }))
    .filter(m => m.texto.trim());
  const suyos = mensajes.filter(m => m.de === 'yo');
  if (!suyos.length) return res.status(400).json({ error: 'Escríbele algo a Luz.' });
  const hoja = hojaLimpia(b.hoja);
  const sesion = b.sesion || {};
  if (process.env.OPENROUTER_API_KEY) waitUntil(revisarSaldo().catch(() => {}));

  return medir(async () => {
    const fin = async (status, json, evento, extra) => {
      if (evento) await registrarSesion(sesion, 'mensaje', { mensajes: suyos.length, sinConsumo: evento !== 'mensaje' }).catch(() => {});
      if (evento && evento !== 'mensaje') await registrarSesion(sesion, evento, extra).catch(() => {});
      return res.status(status).json(json);
    };
    // Emergencia: respuesta fija, sin pasar por el modelo.
    const alto = revisarAntes(suyos[suyos.length - 1].texto);
    if (alto) return fin(200, { texto: alto.texto, accion: 'preguntar', opciones: [], tema: alto.tema }, 'mensaje');

    const transcripcion = (hoja ? hojaEnTexto(hoja) + '\n' : '') + mensajes.map(m => `${m.de === 'luz' ? 'Luz' : 'Persona'}: ${m.texto}`).join('\n');
    if (suyos.length === 1) await sumarHistorial('conversaciones').catch(() => {});
    // Con hoja de vida ya leída, Luz necesita menos preguntas.
    const tope = hoja ? 3 : 4;
    let paso = { accion: 'orientar' };
    if (suyos.length < tope) {
      try {
        paso = revisarDespues(suyos[suyos.length - 1].texto, await llamar(MODELO_RAPIDO, SISTEMA_CHARLA, transcripcion, 500));
      } catch (e) {
        console.error('Luz charla sin modelo', e.message);
        // Sin modelo: pregunta lo siguiente con un texto fijo; si ya contó bastante, pasa a mostrar vacantes.
        paso = suyos.length < 3 ? { accion: 'preguntar', texto: `Gracias por contarme. ${RESERVA[Math.min(suyos.length, 2)]}`, opciones: [] } : { accion: 'orientar' };
      }
    }
    if (paso.accion !== 'orientar' || paso.tema === 'emergencia' || paso.tema === 'salud' || paso.tema === 'otro') {
      return fin(200, { texto: paso.texto, accion: 'preguntar', opciones: (paso.opciones || []).slice(0, 3), tema: paso.tema || 'empleo' }, 'mensaje');
    }
    const perfil = suyos.map(m => m.texto).join('\n');
    let r;
    try { r = await orientar(perfil, { hoja }); }
    catch (e) { console.error('Luz orientar sin modelo', e.message); r = orientarSinModelo(perfil, hoja); }
    await sumarHistorial('planes').catch(() => {});
    return fin(200, {
      accion: 'orientar',
      texto: paso.texto && paso.accion === 'orientar' ? paso.texto : 'Gracias por contarme. Esto es lo que encontré para ti en Empleo 2.0:',
      ...r,
    }, 'plan', { sin_modelo: r.sin_modelo });
  }).catch(e => {
    console.error(e);
    return res.status(502).json({ error: 'Se me complicó algo de mi lado. Lo que escribiste sigue en la caja: intenta enviarlo de nuevo en un momento.' });
  });
}
