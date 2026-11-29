// Memoria privada de Luz (Vercel Blob, acceso privado).
// LUZ_PREFIJO separa los datos de prueba (vista previa, pruebas locales) de los reales: con LUZ_PREFIJO=prueba/
// todo se lee y escribe bajo prueba/… y nunca toca las fichas reales. En producción va vacío.
// Las lecturas van SIN caché: con caché, dos escrituras seguidas leían una versión vieja y se perdían cuentas
// (el contador de «en seguimiento» marcaba 9 con 20 fichas guardadas).
import { put, get, list, del } from '@vercel/blob';

// Protección: fuera de producción (vista previa, pruebas en la PC) NUNCA se escribe sin prefijo, aunque falte la variable.
export const PREFIJO = String(process.env.LUZ_PREFIJO || (process.env.VERCEL_ENV === 'production' ? '' : 'prueba-local/')).replace(/^\/+/, '');
const conPrefijo = r => PREFIJO + String(r).replace(/^\/+/, '');

export async function guardar(ruta, obj) {
  await put(conPrefijo(ruta), JSON.stringify(obj), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
}
export async function guardarArchivo(ruta, datos, tipo) {
  await put(conPrefijo(ruta), datos, { access: 'private', contentType: tipo, addRandomSuffix: false, allowOverwrite: true });
}
export async function leer(ruta) {
  try {
    const r = await get(conPrefijo(ruta), { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch { return null; }
}
export async function borrar(ruta) { await del(conPrefijo(ruta)); }
// Devuelve las rutas SIN el prefijo, para que el resto del código no tenga que saber de él.
export async function listar(prefijo) {
  const out = []; let cursor;
  do {
    const r = await list({ prefix: conPrefijo(prefijo), cursor, limit: 1000 });
    out.push(...r.blobs.map(b => b.pathname.slice(PREFIJO.length))); cursor = r.cursor;
  } while (cursor);
  return out;
}
// Lee muchas rutas en tandas (para no abrir cientos de conexiones a la vez).
export async function leerVarias(rutas, tanda = 25) {
  const out = [];
  for (let i = 0; i < rutas.length; i += tanda) out.push(...await Promise.all(rutas.slice(i, i + tanda).map(leer)));
  return out;
}
