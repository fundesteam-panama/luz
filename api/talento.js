// Una empresa o un headhunter le cuenta a Luz qué perfil busca. Luz busca entre las personas que le dieron
// permiso de ser presentadas y solo propone a quien cree que está listo. Nunca entrega nombres ni correos:
// primero le pide permiso a cada persona.
import { randomUUID } from 'node:crypto';
import { PRINCIPIOS, MODELO_BUENO, llamar, guardar, leer, listar, sumarHistorial, permitido, cuerpo } from './_lib/motor.js';

const SISTEMA_TALENTO = `${PRINCIPIOS}

Una empresa o un reclutador te pide talento. Recibes su búsqueda y la lista de personas que te dieron permiso de ser presentadas (sin nombres).
Elige como máximo 3 que encajen de verdad. Sé exigente: si nadie está listo, dilo con franqueza y explica qué tendría que pasar. Para cada persona elegida indica si está lista hoy o en cuántas semanas (según su ruta).
Devuelve SOLO JSON: {"mensaje": "2 o 3 frases tuyas para la empresa", "propuestas": [{"ref": "ref de la persona", "perfil": "una frase sin datos personales", "listo": "hoy" | "en N semanas", "por_que": "por qué encaja", "cuidado": "lo que la empresa debe saber o respetar (condiciones de la persona), o cadena vacía"}]}`;

const correoValido = c => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 10)) return res.status(429).json({ error: 'Demasiadas búsquedas. Intenta más tarde.' });
  const b = cuerpo(req);
  const empresa = String(b.empresa || '').trim().slice(0, 100);
  const contacto = String(b.contacto || '').trim().slice(0, 80);
  const correo = String(b.correo || '').trim().toLowerCase().slice(0, 120);
  const necesidad = String(b.necesidad || '').trim().slice(0, 2000);
  if (!empresa || !correoValido(correo) || necesidad.length < 20) return res.status(400).json({ error: 'Escribe el nombre de la empresa, un correo válido y qué perfil buscas.' });

  try {
    const personas = [];
    for (const ruta of (await listar('candidatos/')).slice(-200)) {
      const c = await leer(ruta);
      if (!c?.permisos?.presentaciones) continue;
      personas.push({ ref: c.id.slice(0, 8), resumen: c.resumen, habilidades: c.habilidades, metas: c.metas, condiciones: c.condiciones, zona: c.zona, ruta_actual: c.vacantes[0]?.ruta || [], le_falta: c.vacantes[0]?.le_falta || [] });
    }
    const busqueda = { id: randomUUID(), creado: new Date().toISOString(), empresa, contacto, correo, necesidad, estado: 'abierta', alertas: [] };
    let r = { mensaje: 'Todavía no tengo a nadie con permiso para presentarte que encaje. Dejo tu búsqueda abierta: te aviso apenas alguien esté listo.', propuestas: [] };
    if (personas.length) r = await llamar(MODELO_BUENO, SISTEMA_TALENTO, JSON.stringify({ busqueda: { empresa, necesidad }, personas }), 1400);
    const refs = new Set(personas.map(p => p.ref));
    const propuestas = (r.propuestas || []).filter(p => refs.has(p.ref)).slice(0, 3);
    busqueda.propuestas = propuestas;
    await guardar(`busquedas/${busqueda.id}.json`, busqueda);
    await sumarHistorial('busquedas_de_empresas');
    if (propuestas.length) await sumarHistorial('presentaciones_propuestas', propuestas.length);
    return res.status(200).json({ mensaje: r.mensaje, propuestas, personas_con_permiso: personas.length });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'Luz no pudo revisar tu búsqueda ahora. Intenta de nuevo en un minuto.' });
  }
}
