// Que Luz no se vuelva a caer en silencio (21-nov-2026: OpenRouter sin saldo, 402, dos días sin que nadie se enterara).
// 1) Cada fallo 402 (sin saldo) o 429 (límite) del proveedor queda anotado; si se repiten, aviso por correo.
// 2) El saldo de OpenRouter se revisa como mucho cada 30 minutos; si baja del umbral, aviso por correo.
// Avisos a LUZ_ALERTAS_CORREO (por defecto mcastillo@fundesteam.org), máximo uno por hora por motivo.
// Además se mide el consumo real (tokens y dólares) de cada petición, para saber cuánto cuesta una orientación.
import { AsyncLocalStorage } from 'node:async_hooks';
import { guardar, leer } from './memoria.js';
import { enviarCorreo } from './correo.js';

const destino = () => process.env.LUZ_ALERTAS_CORREO || 'mcastillo@fundesteam.org';
const UMBRAL = () => Number(process.env.LUZ_SALDO_MINIMO || 25);
const RUTA = 'alertas/estado.json';

// ---------- Consumo por petición ----------
export const consumo = new AsyncLocalStorage();
export const medir = fn => consumo.run({ fin: Date.now() + 54000, llamadas: 0, tokens_entrada: 0, tokens_salida: 0, costo_usd: 0, respaldo: 0 }, fn);
export function anotarConsumo(uso = {}, proveedor = 'openrouter') {
  const c = consumo.getStore(); if (!c) return;
  const ent = Number(uso.prompt_tokens) || 0, sal = Number(uso.completion_tokens) || 0;
  c.llamadas++; c.tokens_entrada += ent; c.tokens_salida += sal;
  // OpenRouter trae el costo exacto; Groq (gpt-oss-120b) se calcula con su tarifa pública: 0.15 / 0.60 por millón.
  c.costo_usd += proveedor === 'groq' ? (ent * 0.15 + sal * 0.6) / 1e6 : Number(uso.cost) || 0;
  if (proveedor === 'groq') c.respaldo++;
}
export const consumoActual = () => { const c = consumo.getStore(); return c ? { ...c, fin: undefined, costo_usd: Math.round(c.costo_usd * 1e6) / 1e6 } : null; };

// ---------- Avisos ----------
async function avisar(estado, motivo, asunto, texto) {
  const ahora = Date.now();
  estado.avisos ||= {};
  if (estado.avisos[motivo] && ahora - Date.parse(estado.avisos[motivo]) < 3600e3) return false;
  const r = await enviarCorreo(destino(), asunto, texto, { interno: true });
  console.error('Luz ALERTA', motivo, asunto, r.enviado ? 'aviso enviado' : `aviso NO enviado (${r.motivo})`);
  estado.avisos[motivo] = new Date().toISOString();
  estado.historial = [...(estado.historial || []), { fecha: estado.avisos[motivo], motivo, asunto, enviado: r.enviado, detalle: r.motivo || '' }].slice(-50);
  return true;
}

// Se llama cuando el proveedor principal devuelve 402 o 429.
export async function anotarFallo(status, detalle = '') {
  try {
    const e = (await leer(RUTA)) || {};
    const ahora = Date.now();
    e.fallos = [...(e.fallos || []).filter(f => ahora - Date.parse(f.fecha) < 3600e3), { fecha: new Date().toISOString(), status, detalle: String(detalle).slice(0, 120) }].slice(-100);
    const recientes = e.fallos.filter(f => ahora - Date.parse(f.fecha) < 15 * 60e3);
    // 402 = sin saldo: basta uno. 429 = límite: 3 en 15 minutos.
    if (status === 402 || recientes.filter(f => f.status === status).length >= 3) {
      await avisar(e, `fallo-${status}`, status === 402 ? 'Luz: OpenRouter SIN SALDO (402). Luz está usando el respaldo' : 'Luz: OpenRouter con límite de ritmo (429) repetido',
        `Luz recibió ${recientes.length} error(es) ${status} de OpenRouter en los últimos 15 minutos.\nÚltimo detalle: ${detalle}\n\n` +
        (status === 402 ? 'Recarga el saldo en https://openrouter.ai/settings/credits . Mientras tanto Luz responde con el respaldo (Groq), que es más lento y tiene límite por minuto.\n' : 'Si sigue, revisa el plan o el límite de la llave en OpenRouter.\n'));
    }
    await guardar(RUTA, e);
  } catch (err) { console.error('Luz alertas', err.message); }
}

// Revisa el saldo de OpenRouter (como mucho cada 30 min, salvo forzar=true). Devuelve {saldo, umbral, aviso}.
export async function revisarSaldo(forzar = false) {
  const llave = process.env.OPENROUTER_API_KEY; if (!llave) return { saldo: null };
  const e = (await leer(RUTA)) || {};
  if (!forzar && e.saldo_revisado && Date.now() - Date.parse(e.saldo_revisado) < 30 * 60e3) return { saldo: e.saldo, umbral: UMBRAL(), aviso: false, cache: true };
  try {
    const r = await fetch('https://openrouter.ai/api/v1/credits', { headers: { Authorization: `Bearer ${llave}` }, signal: AbortSignal.timeout(8000) });
    const d = (await r.json()).data || {};
    const saldo = Math.round(((Number(d.total_credits) || 0) - (Number(d.total_usage) || 0)) * 100) / 100;
    e.saldo = saldo; e.saldo_revisado = new Date().toISOString();
    let aviso = false;
    if (saldo < UMBRAL()) aviso = await avisar(e, 'saldo-bajo', `Luz: saldo de OpenRouter bajo (US$${saldo})`,
      `El saldo de OpenRouter que usa Luz bajó a US$${saldo} (umbral US$${UMBRAL()}).\nRecarga en https://openrouter.ai/settings/credits antes de que llegue a cero: con saldo cero Luz pasa al respaldo lento.\n`);
    await guardar(RUTA, e);
    return { saldo, umbral: UMBRAL(), aviso };
  } catch (err) { return { saldo: null, error: err.message }; }
}
