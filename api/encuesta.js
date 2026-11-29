// Encuesta de la prueba de Luz con egresados del SIC (Cities Deliver).
// POST: guarda una respuesta anónima en encuestas/. GET con x-clave del panel: devuelve todas y el resumen.
import { randomUUID } from 'node:crypto';
import { guardar, leer, listar, permitido, cuerpo } from './_lib/motor.js';
import { limpiarOrigen } from './_lib/medicion.js';

const OPCIONES = {
  sexo: ['Mujer', 'Hombre', 'Prefiero no decir'],
  edad: ['18 a 24', '25 a 29', '30 o más'],
  cohorte: ['2021', '2022', '2023', '2024', '2025', '2026'],
  situacion: ['Busco empleo', 'Trabajo y quiero algo mejor', 'Estudio', 'Trabajo por mi cuenta'],
  vacante: ['Sí', 'Más o menos', 'No'],
  seguiria: ['Sí', 'Tal vez', 'No'],
  whatsapp: ['Sí', 'No'],
  error: ['No', 'Sí'],
};
const ESCALAS = { entendi: [1, 5], ruta: [1, 5], recomienda: [0, 10] };

function quien(req) {
  const clave = String(req.headers['x-clave'] || '');
  if (clave.length < 16) return null;
  for (const par of String(process.env.PANEL_CLAVES || '').split(';')) {
    const i = par.lastIndexOf(':');
    if (i > 0 && par.slice(i + 1) === clave) return par.slice(0, i).trim();
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method === 'POST') {
    if (!permitido(req, 10)) return res.status(429).json({ error: 'Demasiados envíos. Intenta más tarde.' });
    const b = cuerpo(req);
    if (b.consiento !== true) return res.status(400).json({ error: 'Falta el consentimiento.' });
    const r = { id: randomUUID(), fecha: new Date().toISOString() };
    for (const [k, ops] of Object.entries(OPCIONES)) {
      if (!ops.includes(b[k])) return res.status(400).json({ error: `Falta responder: ${k}.` });
      r[k] = b[k];
    }
    for (const [k, [min, max]] of Object.entries(ESCALAS)) {
      const n = Number(b[k]);
      if (!Number.isInteger(n) || n < min || n > max) return res.status(400).json({ error: `Falta responder: ${k}.` });
      r[k] = n;
    }
    r.cual_error = String(b.cual_error || '').slice(0, 600);
    r.comentario = String(b.comentario || '').slice(0, 1500);
    r.origen = limpiarOrigen(b.origen);
    if (b.sesion) r.sesion = String(b.sesion).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 8);
    await guardar(`encuestas/${r.fecha.slice(0, 10)}-${r.id}.json`, r);
    return res.status(200).json({ ok: true });
  }

  if (!quien(req)) return res.status(401).json({ error: 'Clave incorrecta.' });
  const rutas = await listar('encuestas/');
  const todas = (await Promise.all(rutas.map(leer))).filter(Boolean);
  const resumen = { respuestas: todas.length };
  for (const k of Object.keys(OPCIONES)) {
    resumen[k] = {};
    for (const t of todas) resumen[k][t[k]] = (resumen[k][t[k]] || 0) + 1;
  }
  for (const k of Object.keys(ESCALAS)) {
    resumen[k] = todas.length ? +(todas.reduce((s, t) => s + t[k], 0) / todas.length).toFixed(2) : null;
  }
  const nps = todas.length ? Math.round(100 * (todas.filter(t => t.recomienda >= 9).length - todas.filter(t => t.recomienda <= 6).length) / todas.length) : null;
  resumen.nps = nps;
  return res.status(200).json({ resumen, todas });
}
