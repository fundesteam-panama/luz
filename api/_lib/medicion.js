// Medición limpia de la prueba (24-nov-2026). Registro de sesiones SIN texto de la conversación:
// identificador anónimo (lo genera el navegador), origen del enlace (?o=sic, ?o=feria…), canal, días con actividad,
// número de mensajes, si recibió plan, si subió hoja de vida, si guardó su caso y el consumo de IA (tokens y US$).
// Las sesiones internas (enlace con ?o=interna) quedan marcadas y las métricas las separan.
import { guardar, leer } from './memoria.js';
import { consumoActual } from './alertas.js';

export const limpiarOrigen = o => String(o || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'directo';
const limpiarId = s => String(s || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40);

// s: {id, origen} que manda el navegador. evento: 'mensaje' | 'plan' | 'hoja' | 'hoja-guardada' | 'hoja-armada' | 'ficha' | 'regreso'.
export async function registrarSesion(s, evento, extra = {}) {
  const id = limpiarId(s?.id);
  if (id.length < 8) return null;
  try {
    const ruta = `sesiones/${id}.json`;
    const ahora = new Date().toISOString(), dia = ahora.slice(0, 10);
    const r = (await leer(ruta)) || { id, creado: ahora, origen: limpiarOrigen(s.origen), canal: s.canal || 'web', dias: [], mensajes: 0, eventos: {}, consumo: { llamadas: 0, tokens_entrada: 0, tokens_salida: 0, costo_usd: 0 } };
    r.interna = r.origen === 'interna' || limpiarOrigen(s.origen) === 'interna';
    if (!r.dias.includes(dia)) r.dias.push(dia);
    r.actualizado = ahora;
    if (evento === 'mensaje') r.mensajes = Math.max(r.mensajes + 1, Number(extra.mensajes) || 0);
    else r.eventos[evento] = (r.eventos[evento] || 0) + 1;
    if (extra.ficha) r.ficha = String(extra.ficha).slice(0, 8); // solo los 8 primeros caracteres: sirve para cruzar, no para identificar
    if (extra.hoja_via) r.hoja_via = extra.hoja_via;
    if (extra.sin_modelo) r.eventos.plan_sin_modelo = (r.eventos.plan_sin_modelo || 0) + 1;
    const c = extra.sinConsumo ? null : consumoActual();
    if (c) for (const k of ['llamadas', 'tokens_entrada', 'tokens_salida', 'costo_usd']) r.consumo[k] = Math.round(((r.consumo[k] || 0) + c[k]) * 1e6) / 1e6;
    await guardar(ruta, r);
    return r;
  } catch (e) { console.error('Luz medicion', e.message); return null; }
}
