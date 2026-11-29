// Veda de 3 meses (Marvin, 28-nov-2026): quien sale del programa (confirma «Sí, quiero salir», o pide «bórrame» estando inscrita)
// no puede volver a entrar durante 90 días desde la fecha de salida. «No es entrar y salir»: Luz tiene un costo para el programa.
// Durante la veda Luz SIGUE orientando; solo no la inscribe ni le da seguimiento.
//
// Para que la veda sobreviva al borrado de datos se guarda SOLO un registro mínimo, sin nombre ni otros datos:
//   veda/<huella>.json = { salida, hasta }
// donde <huella> es un HMAC-SHA256 con un secreto del servidor (LUZ_VEDA_SECRETO) del WhatsApp (últimos 8 dígitos) o del correo
// (minúsculas). Sin el secreto no se puede volver del registro al contacto. Se borra solo cuando vence (revisión diaria, privacidad.js).
// Finalidad y plazo están declarados en la política de privacidad (interés legítimo del programa, Ley 81 de 2019).
import { createHmac } from 'node:crypto';
import { leer, guardar, borrar, listar } from './memoria.js';

export const DIAS_VEDA = 90;
const DIA = 864e5;

// El almacén se puede cambiar en las pruebas (pruebas/cadencia.mjs) para correrlas sin red.
export const almacen = { leer, guardar, borrar, listar };

// Secreto del servidor. En producción NO hay secreto por defecto: sin él la veda no se aplica (y se avisa en el log).
const secreto = () => process.env.LUZ_VEDA_SECRETO || (process.env.VERCEL_ENV === 'production' ? '' : 'secreto-de-prueba-solo-fuera-de-produccion');

// Contacto normalizado: «correo:…» o «tel:» + últimos 8 dígitos (los celulares de Panamá tienen 8). null si no sirve.
export function contactoNormalizado(c) {
  const t = String(c || '').trim().toLowerCase();
  if (!t) return null;
  if (t.includes('@')) return 'correo:' + t;
  const d = t.replace(/\D/g, '');
  return d.length >= 7 ? 'tel:' + d.slice(-8) : null;
}
export function huellaDe(contacto, clave = secreto()) {
  const n = contactoNormalizado(contacto);
  return n && clave ? createHmac('sha256', clave).update(n).digest('hex') : null;
}
const huellas = ({ telefono, correo } = {}, clave) => [...new Set([telefono, correo].map(c => huellaDe(c, clave)).filter(Boolean))];
const ruta = h => `veda/${h}.json`;

// Fecha en palabras para los mensajes: «28 de febrero de 2027».
export const fechaLarga = x => new Date(x).toLocaleDateString('es-PA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Panama' });

// Anota la salida. Si ya hay una veda vigente para ese contacto no se alarga (cuenta la primera salida).
export async function registrarVeda(contactos, desde = Date.now()) {
  const hs = huellas(contactos);
  if (!hs.length) { console.error('Luz veda: sin secreto (LUZ_VEDA_SECRETO) o sin contacto; no se anotó la veda'); return null; }
  const salida = new Date(desde).toISOString(), hasta = new Date(desde + DIAS_VEDA * DIA).toISOString();
  for (const h of hs) {
    const previa = await almacen.leer(ruta(h));
    if (previa?.hasta && Date.parse(previa.hasta) > desde) continue;
    await almacen.guardar(ruta(h), { salida, hasta });
  }
  return { salida, hasta };
}

// ¿Hay una veda vigente para este teléfono o correo? Devuelve {salida, hasta} (la que más dura) o null.
export async function consultarVeda(contactos, ahora = Date.now()) {
  let mejor = null;
  for (const h of huellas(contactos)) {
    const r = await almacen.leer(ruta(h));
    if (r?.hasta && Date.parse(r.hasta) > ahora && (!mejor || r.hasta > mejor.hasta)) mejor = { salida: r.salida, hasta: r.hasta };
  }
  return mejor;
}

// Borra los registros vencidos. simulacro=true: solo cuenta.
export async function purgarVeda({ simulacro = false, ahora = Date.now() } = {}) {
  const informe = { registros: 0, vencidos: 0 };
  for (const r of (await almacen.listar('veda/')).filter(x => /^veda\/[0-9a-f]{64}\.json$/.test(x))) {
    informe.registros++;
    const v = await almacen.leer(r);
    if (!v?.hasta || Date.parse(v.hasta) <= ahora) { informe.vencidos++; if (!simulacro) await almacen.borrar(r).catch(() => {}); }
  }
  return informe;
}
