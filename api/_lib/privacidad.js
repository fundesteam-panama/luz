// Lo que la política de privacidad (public/privacidad/) promete y el código cumple:
// 1) Versión de la política: cada permiso guardado anota qué versión aceptó la persona y cuándo.
// 2) Borrado completo (también significa salir del programa de seguimiento semanal, Ley 81 de 2019): borrar a una persona quita su ficha, su hoja de vida guardada, su estado de seguimiento,
//    su conversación de WhatsApp y las menciones en búsquedas de empresas; queda solo un acta sin datos personales.
// 3) Copia de sus datos (acceso y portabilidad, Ley 81 de 2019, art. 15): todo lo que hay de la persona en JSON.
// 4) Caducidad: casos sin actividad por 24 meses se borran; conversaciones de WhatsApp sin caso guardado, a los 30 días;
//    registros de veda (huella cifrada + fechas, veda.js) cuando vencen, a los 90 días de la salida.
// 5) Edad: Luz solo guarda casos de personas de 18 años o más.
import { createHash } from 'node:crypto';
import { get } from '@vercel/blob';
import { leer, guardar, borrar, listar, leerVarias, PREFIJO } from './memoria.js';
import { internacional, soloDigitos } from './whatsapp.js';
import { registrarVeda, purgarVeda } from './veda.js';

export const POLITICA_VERSION = '2026-11-28b';
export const POLITICA_URL = 'https://hablaconluz.com/privacidad/';
export const MESES_CADUCIDAD = 24;
export const DIAS_WHATSAPP_SIN_CASO = 30;

// Edad que la persona escribió o que Luz entendió («19», «tengo 17 años»). null si no se sabe.
export function edadNumero(x) {
  const m = String(x ?? '').match(/\b(\d{1,2})\b/);
  return m ? Number(m[1]) : null;
}
export const esMenor = edad => { const n = edadNumero(edad); return n !== null && n < 18; };

const huella = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 12);

// Todo lo que hay de una persona. ficha: la de candidatos/. Devuelve un objeto listo para descargar.
export async function datosDe(ficha) {
  const { token, ...sinToken } = ficha;
  const acompanamiento = await leer(`acompanamiento/${ficha.id}.json`);
  const whatsapp = ficha.telefono ? await leer(`whatsapp/${internacional(ficha.telefono)}.json`) : null;
  let hoja = null;
  if (ficha.hoja?.ruta) {
    try {
      const r = await get(PREFIJO + ficha.hoja.ruta, { access: 'private', useCache: false });
      if (r?.statusCode === 200) hoja = { tipo: ficha.hoja.tipo, base64: Buffer.from(await new Response(r.stream).arrayBuffer()).toString('base64') };
    } catch {}
  }
  return {
    generado: new Date().toISOString(), responsable: 'FUNDESTEAM', politica: POLITICA_URL,
    nota: 'Esta es toda la información que Luz tiene guardada sobre ti. El registro anónimo de sesiones no tiene tu nombre ni el texto de tus mensajes.',
    ficha: sinToken, acompanamiento, whatsapp, hoja_de_vida: hoja,
  };
}

// Borra todo lo de una persona. via: 'persona-web' | 'persona-whatsapp' | 'pedido-correo' | 'caducidad'.
export async function borrarTodo(ficha, via) {
  const borrados = [];
  // Veda de 3 meses: quien pide borrar (por sí misma) estando inscrita sale del programa y no puede volver durante 90 días.
  // Antes de borrar se anota SOLO una huella cifrada de su contacto + fechas (veda.js); no queda nombre ni ningún otro dato.
  // La caducidad por inactividad y los pedidos por correo del equipo no cuentan como «salir».
  let veda = null;
  if (['persona-web', 'persona-whatsapp'].includes(via) && ficha.permisos?.seguimiento && ficha.programa?.estado !== 'salio') veda = await registrarVeda(ficha).catch(() => null);
  const quitar = async ruta => { try { await borrar(ruta); borrados.push(ruta.split('/')[0]); } catch {} };
  if (ficha.hoja?.ruta) await quitar(ficha.hoja.ruta);
  await quitar(`acompanamiento/${ficha.id}.json`);
  if (ficha.telefono) await quitar(`whatsapp/${internacional(ficha.telefono)}.json`);
  // Menciones en búsquedas de empresas (solo guardan el id y una razón, pero también se quitan).
  try {
    for (const ruta of await listar('busquedas/')) {
      const b = await leer(ruta);
      if (!b?.alertas?.some(a => a.candidato === ficha.id)) continue;
      b.alertas = b.alertas.filter(a => a.candidato !== ficha.id);
      await guardar(ruta, b);
      borrados.push('busquedas');
    }
  } catch {}
  await quitar(`candidatos/${ficha.id}.json`);
  // Acta sin datos personales: cuándo y por qué vía se borró (huella del id, no el id).
  const ahora = new Date().toISOString();
  await guardar(`borrados/${ahora.slice(0, 10)}-${huella(ficha.id)}.json`, { fecha: ahora, via, huella: huella(ficha.id), partes: [...new Set(borrados)], salio_del_programa: Boolean(ficha.permisos?.seguimiento), veda: Boolean(veda) }).catch(() => {});
  return { borrado: true, partes: [...new Set(borrados)], ...(veda ? { veda_hasta: veda.hasta } : {}) };
}

// Busca la ficha por id, correo o celular (para pedidos que llegan por correo).
export async function buscarFicha({ id, correo, telefono }) {
  if (id) return leer(`candidatos/${String(id).replace(/[^0-9a-f-]/gi, '')}.json`);
  const rutas = (await listar('candidatos/')).filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r));
  const fichas = (await leerVarias(rutas)).filter(Boolean);
  const c = String(correo || '').trim().toLowerCase(), d = soloDigitos(telefono).slice(-8);
  return fichas.filter(f => (c && f.correo === c) || (d.length === 8 && soloDigitos(f.telefono).slice(-8) === d));
}

// Caducidad. simulacro=true: solo cuenta. Devuelve {casos, whatsapp, vistos}.
export async function caducar({ simulacro = false, ahora = Date.now() } = {}) {
  const limiteCaso = ahora - MESES_CADUCIDAD * 30.44 * 864e5;
  const limiteWa = ahora - DIAS_WHATSAPP_SIN_CASO * 864e5;
  const informe = { simulacro, casos: 0, whatsapp_sin_caso: 0, mensajes_vistos: 0, veda: await purgarVeda({ simulacro, ahora }).catch(e => ({ error: e.message })) };
  const rutas = (await listar('candidatos/')).filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r));
  for (const f of (await leerVarias(rutas)).filter(Boolean)) {
    const acomp = await leer(`acompanamiento/${f.id}.json`);
    const ultima = Math.max(Date.parse(f.actualizado || f.creado) || 0, ...((acomp?.respuestas || []).map(r => Date.parse(r.fecha) || 0)));
    if (ultima && ultima < limiteCaso) { informe.casos++; if (!simulacro) await borrarTodo(f, 'caducidad'); }
  }
  for (const ruta of (await listar('whatsapp/')).filter(r => /^whatsapp\/\d+\.json$/.test(r))) {
    const st = await leer(ruta);
    if (!st || st.fase === 'conocida') continue; // las de personas con caso se van con su caso
    const ultima = Date.parse(st.ultimo_entrante || '') || 0;
    if (ultima && ultima < limiteWa) { informe.whatsapp_sin_caso++; if (!simulacro) await borrar(ruta).catch(() => {}); }
  }
  for (const ruta of (await listar('whatsapp/vistos/'))) {
    const v = await leer(ruta);
    if (v?.fecha && Date.parse(v.fecha) < limiteWa) { informe.mensajes_vistos++; if (!simulacro) await borrar(ruta).catch(() => {}); }
  }
  return informe;
}
