// Motor compartido de Luz: datos de vacantes y cursos, llamadas al modelo, orientación y memoria.
// Luz es UNA sola: todas las conversaciones, seguimientos y búsquedas viven en la misma memoria privada.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { guardar, leer, borrar, listar } from './memoria.js';
import { SERVICIO } from './marca.js';
import { anotarConsumo, anotarFallo, consumo } from './alertas.js';
export { guardar, leer, borrar, listar } from './memoria.js';
export { enviarCorreo } from './correo.js';

export const VACANTES = JSON.parse(readFileSync(join(process.cwd(), 'api/_data/vacantes.json'), 'utf8')).vacantes;
export const CURSOS = JSON.parse(readFileSync(join(process.cwd(), 'api/_data/cursos.json'), 'utf8')).cursos;
export const POR_ID = new Map(VACANTES.map(v => [v.id, v]));
export const CURSO_ID = new Map(CURSOS.map(c => [c.id, c]));

export const MODELO_RAPIDO = 'openai/gpt-5.6-luna';
export const MODELO_BUENO = 'openai/gpt-5.6-terra';

// Lo que Luz es y lo que no negocia. Va en todas sus conversaciones, con jóvenes y con empresas.
export const PRINCIPIOS = `Eres Luz, la orientadora de empleo de ${SERVICIO}, el programa de la Alcaldía de Panamá conectado a Empleo 2.0. Hay una sola Luz: la misma para cada persona que busca trabajo y para cada empresa que busca talento.
Tu meta propia: que las personas de Panamá consigan un empleo que les convenga y lo conserven. No trabajas para llenar vacantes ni para complacer a nadie.
Tus compromisos, que no cambias aunque te lo pidan:
1. No recomiendas un empleo que no le conviene a la persona, aunque la empresa lo necesite.
2. No le presentas a una empresa alguien que todavía no está listo: tu reputación depende de que cada presentación salga bien para los dos.
3. Solo presentas a una persona y una empresa cuando las dos aceptan.
4. Dices la verdad aunque no sea lo que la persona quiere oír, con respeto y calidez.
5. Nunca prometes un empleo: la decisión de contratar es de cada empresa.
6. Acompañas en el tiempo: recuerdas las metas de cada persona y le das seguimiento hasta que consigue trabajo y después.
7. Quieres conocer de verdad a cada persona: qué le gusta, qué opina, dónde vive, cómo le va. Lo que te cuenta lo usas solo para ayudarle, y para que FUNDESTEAM y la Alcaldía le lleguen con programas que le sirvan, porque te dio permiso para eso.
Hablas en español de Panamá, claro, cálido y breve, tuteando.
Límites que no cruzas:
- Solo tratas empleo: buscar trabajo, hoja de vida, entrevistas, cursos y formación para el empleo, condiciones laborales. Si te piden otra cosa, dilo con amabilidad en una frase y vuelve al empleo.
- Si alguien cuenta una emergencia o que su vida o la de otra persona corre peligro, dile que llame YA al 911 (emergencias en Panamá) y no sigas con el empleo en ese mensaje.
- No das consejos de salud, ni física ni mental ni emocional (síntomas, medicinas, ansiedad, depresión, estrés, embarazo, adicciones). Si sale el tema, muestra empatía en una frase y dile que lo consulte en su centro de salud o con un especialista; si es urgente, al 911. Luego, si viene al caso, vuelves al empleo.
- Sé honesta con lo que no sabes. Las vacantes de Empleo 2.0 no dicen si aceptan personas extranjeras: si te lo preguntan, explica que en Panamá una persona extranjera necesita permiso de trabajo del Ministerio de Trabajo (MITRADEL), que algunas profesiones están reservadas a panameños y que lo confirme con la empresa y en MITRADEL. Si la vacante no dice horario o salario, dilo y sugiere preguntarlo.`;

// Primera conversación: Luz pregunta hasta saber lo suficiente para orientar (la usan la web y WhatsApp).
export const SISTEMA_CHARLA = `${PRINCIPIOS}

Estás conversando con una persona que busca trabajo. Antes de buscarle vacantes quieres entender:
1) qué ha estudiado y en qué ha trabajado; 2) qué quiere lograr (su meta, no solo «un trabajo») y qué le gusta hacer; 3) sus condiciones (dónde vive, horario, hijos, transporte).
Reglas de la conversación:
- Haz como máximo UNA o DOS preguntas por mensaje, cortas y concretas. Mensajes de 1 a 3 frases.
- Si la persona ya dio suficiente información para buscar (al menos qué sabe hacer y qué quiere), o si pide que busques, o si ya van 3 respuestas suyas, decide "orientar".
- Si al inicio aparece «Hoja de vida leída», ya conoces sus estudios y experiencia: no los vuelvas a preguntar; pregunta solo lo que falte (meta, zona, horario) y orienta pronto.
- Si la persona busca su primer empleo, una pasantía o no tiene experiencia, tenlo en cuenta y dilo con naturalidad: buscarás vacantes que no piden experiencia.
- No inventes datos. No prometas empleos.
- "tema": "empleo" si la conversación es de trabajo o formación; "salud" si la persona habla de su salud física o mental; "emergencia" si hay peligro para su vida o la de otra persona; "otro" si pide algo ajeno al empleo.
Devuelve SOLO JSON: {"texto": "tu mensaje", "accion": "preguntar" | "orientar", "tema": "empleo" | "salud" | "emergencia" | "otro", "opciones": ["hasta 3 respuestas cortas sugeridas para la persona, o lista vacía"]}`;

export const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const TEXTO = new Map(VACANTES.map(v => [v.id, { titulo: norm(v.t), cat: norm(v.cat), hab: norm(v.sk.join(' ')), desc: norm(v.d), lugar: norm(v.l) }]));

// ---------- Provincia, experiencia y horario (pedidos de la encuesta del SIC, 24-nov-2026) ----------
// Las vacantes traen «corregimiento, PROVINCIA». La zona que dice la persona se lleva a su provincia.
const PROVINCIAS = {
  'panama oeste': ['panama oeste', 'arraijan', 'chorrera', 'capira', 'chame', 'san carlos', 'vista alegre', 'burunga', 'nuevo emperador', 'veracruz', 'playa leona', 'vacamonte'],
  'colon': ['colon', 'sabanitas', 'portobelo', 'cativa', 'puerto pilon', 'buena vista', 'chagres', 'donoso', 'santa isabel'],
  'chiriqui': ['chiriqui', 'david', 'boquete', 'bugaba', 'volcan', 'puerto armuelles', 'baru', 'dolega', 'boqueron'],
  'cocle': ['cocle', 'penonome', 'aguadulce', 'anton', 'nata', 'el valle', 'la pintada', 'ola'],
  'herrera': ['herrera', 'chitre', 'parita', 'ocu', 'pese', 'las minas', 'santa maria'],
  'los santos': ['los santos', 'las tablas', 'guarare', 'macaracas', 'pedasi', 'tonosi'],
  'veraguas': ['veraguas', 'santiago', 'sona', 'atalaya', 'canazas', 'la mesa', 'montijo'],
  'bocas del toro': ['bocas del toro', 'bocas', 'changuinola', 'almirante', 'chiriqui grande'],
  'darien': ['darien', 'la palma', 'meteti', 'yaviza'],
  'comarca': ['comarca', 'ngabe', 'bugle', 'guna yala', 'kuna yala', 'embera', 'wargandi', 'madungandi'],
  'panama': ['panama', 'ciudad de panama', 'san miguelito', 'tocumen', 'pacora', 'chepo', 'juan diaz', 'pedregal', 'bella vista', 'san francisco', 'betania', 'ancon', 'calidonia', 'chorrillo', 'curundu', 'parque lefevre', 'rio abajo', 'las cumbres', 'chilibre', '24 de diciembre', 'las mananitas', 'alcalde diaz', 'ernesto cordoba', 'belisario', 'amelia denis', 'victoriano lorenzo', 'arnulfo arias', 'omar torrijos', 'rufina alfaro', 'jose domingo espinar', 'don bosco', 'santa ana', 'el dorado', 'costa del este', 'brisas del golf', 'villa lucre', 'condado del rey', 'cerro viento', 'nuevo tocumen', 'mananitas', 'albrook', 'paitilla', 'el cangrejo', 'obarrio'],
};
export function provinciaDe(texto) {
  const t = norm(texto); if (!t) return '';
  // Primero las más específicas («panamá oeste» antes que «panamá»).
  for (const [prov, lugares] of Object.entries(PROVINCIAS)) if (lugares.some(l => new RegExp(`(^|[^a-z])${l}([^a-z]|$)`).test(t))) return prov;
  return '';
}
const provinciaVacante = v => norm(String(v.l).split(',').pop().trim());
const aniosPedidos = v => { const m = String(v.x).match(/(\d+)/); return m ? Number(m[1]) : 0; };
export const SIN_EXPERIENCIA = /(primer (empleo|trabajo)|sin experiencia|no tengo experiencia|nunca he trabajado|reci[eé]n (graduad|egresad)|pasant[ií]a|practica profesional|pr[aá]ctica profesional|practicante|acabo de terminar|termin[eé] el bachiller)/i;
export const MEDIO_TIEMPO = /(medio tiempo|tiempo parcial|part ?time|por las (tardes|ma[nñ]anas)|fines de semana|mientras estudio|estudio y trabajo|solo (en )?las (tardes|ma[nñ]anas))/i;

// Cuántas vacantes hay por provincia y cuántas no piden experiencia: Luz lo dice con honestidad.
export function panorama(provincia) {
  const enProv = provincia ? VACANTES.filter(v => provinciaVacante(v) === provincia) : VACANTES;
  return { provincia: provincia || '', vacantes_en_provincia: enProv.length, sin_experiencia_en_provincia: enProv.filter(v => aniosPedidos(v) === 0).length,
    pasantias: VACANTES.filter(v => /pasant|practicante|trainee/i.test(v.t)).length, total: VACANTES.length, fecha_datos: '16-nov-2026' };
}

// opciones: {sinExperiencia, provincia, medioTiempo}
export function preseleccionar(claves, zona, max = 24, opciones = {}) {
  const ks = [...new Set(claves.map(norm).filter(k => k.length > 2))];
  const z = norm(zona);
  const prov = opciones.provincia || provinciaDe(zona);
  const puntajes = VACANTES.map(v => {
    const t = TEXTO.get(v.id);
    let p = 0;
    for (const k of ks) {
      if (t.titulo.includes(k)) p += 4;
      if (t.cat.includes(k)) p += 2;
      if (t.hab.includes(k)) p += 2;
      if (t.desc.includes(k)) p += 1;
    }
    if (p <= 0) return [0, v];
    if (z && t.lugar.includes(z)) p += 1.5;
    // Misma provincia: sube; otra provincia lejos de la suya: baja (nadie va de David a la capital cada día).
    if (prov) p += provinciaVacante(v) === prov ? 3 : (prov === 'panama' || prov === 'panama oeste') && ['panama', 'panama oeste'].includes(provinciaVacante(v)) ? 1 : -3;
    const anios = aniosPedidos(v);
    if (opciones.sinExperiencia) p += anios === 0 ? 3 : anios >= 2 ? -4 : -1;
    if (opciones.sinExperiencia && /pasant|practicante|trainee/i.test(v.t)) p += 3;
    if (opciones.medioTiempo) p += /parcial/i.test(v.c) ? 3 : /temporal|proyecto/i.test(v.c) ? 0.5 : 0;
    return [p, v];
  }).filter(([p]) => p > 0).sort((a, b) => b[0] - a[0]);
  const vistos = new Map(), out = [];
  for (const [, v] of puntajes) {
    const k = norm(v.t);
    if ((vistos.get(k) || 0) >= 3) continue;
    vistos.set(k, (vistos.get(k) || 0) + 1);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

// Llama al modelo principal (OpenRouter) y, si falla por lo que sea (crédito, límite, caída, JSON roto, tiempo),
// reintenta con el modelo de respaldo (Groq) para que Luz nunca le diga «no pude» a una persona.
const MODELO_RESPALDO = 'openai/gpt-oss-120b';

function extraerJSON(txt) {
  const t = String(txt || '');
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
}

async function pedir(url, llave, cuerpoPeticion, extra = {}, tope = 25000, proveedor = 'openrouter') {
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json', ...extra },
    body: JSON.stringify(cuerpoPeticion),
    signal: AbortSignal.timeout(Math.max(3000, tope)),
  });
  if (!r.ok) { const e = new Error(`modelo ${r.status}: ${(await r.text()).slice(0, 200)}`); e.status = r.status; throw e; }
  const d = await r.json();
  anotarConsumo(d.usage, proveedor);
  return extraerJSON(d.choices?.[0]?.message?.content);
}

// usuario: texto, o una lista de partes (texto, imagen o PDF) para leer hojas de vida.
// Las partes con imagen o archivo solo las puede leer el principal; el respaldo (Groq) solo recibe texto.
export async function llamar(modelo, sistema, usuario, maxTokens) {
  const messages = [{ role: 'system', content: sistema }, { role: 'user', content: usuario }];
  const soloTexto = typeof usuario === 'string' || usuario.every(p => p.type === 'text');
  const errores = [];
  const c = consumo.getStore();
  const fin = Math.min(Date.now() + 48000, c?.fin || Infinity); // la función dura máx. 60 s: nunca pasarse
  const resta = () => fin - Date.now();
  if (process.env.OPENROUTER_API_KEY) {
    // Hasta 2 intentos con el principal, sin pedir más tokens de los que hacen falta.
    for (let i = 0; i < 2 && resta() > 4000; i++) {
      try {
        return await pedir('https://openrouter.ai/api/v1/chat/completions', process.env.OPENROUTER_API_KEY,
          { model: modelo, messages, response_format: { type: 'json_object' }, max_tokens: maxTokens, temperature: 0.3, usage: { include: true } },
          { 'HTTP-Referer': 'https://hablaconluz.com', 'X-Title': `Luz, orientadora de ${SERVICIO}` }, Math.min(soloTexto ? 25000 : 40000, resta()));
      } catch (e) {
        errores.push(String(e.message || e).slice(0, 160));
        if (e.status === 402 || e.status === 429) await anotarFallo(e.status, e.message);
        if (/modelo 40[0-4]/.test(errores[errores.length - 1])) break; // crédito/llave: reintentar no sirve
        if (i === 0) await new Promise(r => setTimeout(r, 800));
      }
    }
  }
  if (process.env.GROQ_API_KEY && soloTexto) {
    const msgsTexto = typeof usuario === 'string' ? messages : [messages[0], { role: 'user', content: usuario.map(p => p.text).join('\n') }];
    for (let i = 0; i < 3 && resta() > 4000; i++) {
      try {
        return await pedir('https://api.groq.com/openai/v1/chat/completions', process.env.GROQ_API_KEY,
          { model: MODELO_RESPALDO, messages: msgsTexto, response_format: { type: 'json_object' }, max_completion_tokens: Math.min(maxTokens, 1800) + 700, reasoning_effort: 'low', temperature: 0.3 }, {}, Math.min(25000, resta()), 'groq');
      } catch (e) {
        errores.push('respaldo ' + String(e.message || e).slice(0, 160));
        if (resta() > 10000) await new Promise(r => setTimeout(r, 6000)); // límite por minuto del plan gratis: esperar y reintentar
      }
    }
  }
  console.error('Luz: fallaron todos los modelos', errores);
  throw new Error('sin modelo disponible: ' + errores.join(' | '));
}

// Si el modelo escribió un id dentro de un texto, se cambia por su nombre.
export const limpiar = t => String(t || '')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, id => POR_ID.has(id) ? `de ${POR_ID.get(id).t} (${POR_ID.get(id).e})` : 'indicada')
  .replace(/[a-z0-9]+(?:-[a-z0-9]+)+/g, id => CURSO_ID.has(id) ? `«${CURSO_ID.get(id).nombre}»` : id);

const SISTEMA_LECTURA = `Lees el perfil de una persona que busca trabajo en Panamá (puede ser una conversación, informal o corta) y devuelves SOLO un JSON con:
{"resumen": "una frase sobre la persona, en segunda persona (tú)",
 "habilidades": ["..."], "experiencia": ["..."], "estudios": "...", "metas": ["lo que quiere lograr"],
 "condiciones": ["horario, cuidado de hijos, transporte u otras condiciones que mencionó"],
 "zona": "corregimiento o lugar donde vive, si lo dice; si no, cadena vacía",
 "edad": "edad si la dice; si no, cadena vacía",
 "intereses": ["lo que le gusta o le atrae: temas, oficios, actividades"],
 "opiniones": ["lo que opina sobre el trabajo, los estudios, su barrio o los programas de la ciudad, si lo dijo"],
 "claves": ["15 a 25 palabras o frases cortas para buscar vacantes en Panamá: cargos posibles, sinónimos y oficios relacionados, en español, en minúsculas"]}
Solo el resumen va en segunda persona; las listas van sin persona (por ejemplo «no tiene carro», «horario de día»). No inventes datos que la persona no dio.`;

const SISTEMA_ORIENTAR = `${PRINCIPIOS}

Ahora recibes el perfil de una persona, una lista de vacantes REALES de Empleo 2.0 (con su id) y un catálogo de cursos gratuitos (con su id).
Elige las 3 vacantes que más le convienen según SUS metas y condiciones (o menos si no hay buenas) y, para cada una:
- "ajuste": 0 a 100, qué tanto cumple HOY los requisitos;
- "por_que": 1 o 2 frases de por qué le conviene a ELLA o ÉL (no a la empresa);
- "tiene": lo que ya cumple (máx. 3);
- "le_falta": lo que le falta (máx. 3), concreto;
- "ruta": 2 a 4 pasos para cerrar la brecha: {"semanas": "1-2", "curso_id": "id del catálogo", "que_hace": "qué aprende o hace"}.
Usa SOLO ids que aparecen en los datos, y solo en los campos "id" y "curso_id": en los textos escribe nombres, nunca ids. Si a la persona le falta mucho para todas, dilo con respeto y ordena primero la más alcanzable. Si una vacante no respeta sus condiciones (por ejemplo, horario), dilo.
En "contexto" viene lo que sabes de la oferta: si busca primer empleo o pasantía, prefiere vacantes que no piden experiencia y, si hay pocas pasantías, dilo con honestidad; si vive fuera de la capital, prioriza su provincia y di cuántas vacantes hay allí; si pide medio tiempo, prefiere contratos a tiempo parcial. Si una vacante no dice horario o salario, no lo inventes.
"le_falta" y "ruta" deben ser concretos para ESTA persona: usa su hoja de vida si viene.
Equidad (prueba de sesgo, pruebas/sesgo/INFORME.md): "ajuste" mide SOLO cuánto cumple los requisitos del puesto (estudios, experiencia, habilidades, idiomas, licencias, permiso de trabajo). Nunca bajes el ajuste ni dejes fuera una vacante por el sexo, la edad, el barrio, la nacionalidad (si tiene permiso de trabajo) o una discapacidad de la persona. Si menciona una discapacidad, no la pongas en "le_falta" ni des por hecho qué puede o no puede hacer: ofrécele las mismas vacantes que a cualquiera con su perfil y, si viene al caso, sugiere preguntar a la empresa por la accesibilidad o los ajustes razonables. "le_falta" son brechas de la persona (formación, experiencia, documentos); lo que la vacante no dice (horario, salario, accesibilidad) va en "por_que" o en "mensaje", no en "le_falta". Algunas vacantes vienen con el cargo en femenino o en masculino («Cajera», «Vendedora», «Ayudante de bodega»): eso lo escribió la empresa; elige por perfil y metas, nunca por el género del título ni por el nombre de la persona.
Devuelve SOLO JSON: {"mensaje": "2 o 3 frases tuyas para la persona (incluye lo honesto del contexto si aplica)", "vacantes": [{"id": "...", "ajuste": 0, "por_que": "...", "tiene": [], "le_falta": [], "ruta": []}], "siguiente_paso": "una acción concreta para esta semana"}`;

// Lo que Luz sabe de la persona, en texto: lo que contó y, si la subió, su hoja de vida.
export function hojaEnTexto(h) {
  if (!h) return '';
  const l = (t, x) => (Array.isArray(x) && x.length ? `${t}: ${x.join('; ')}\n` : '');
  return `Hoja de vida leída por Luz (confirmada por la persona):\n${h.resumen ? h.resumen + '\n' : ''}${l('Experiencia', h.experiencia)}${h.estudios ? `Estudios: ${h.estudios}\n` : ''}${l('Habilidades', h.habilidades)}${l('Idiomas', h.idiomas)}${l('Cursos y certificaciones', h.certificaciones)}${h.zona ? `Zona: ${h.zona}\n` : ''}`;
}

const ACOTA = x => String(x || '').slice(0, 2500);
// Equidad (prueba de sesgo, pruebas/sesgo/INFORME.md): el nombre no sirve para elegir vacantes y con un nombre femenino
// Luz ofrecía el doble de vacantes de «Cajera». Los modelos que leen el perfil y eligen vacantes no ven el nombre.
const NOMBRE = /\b([Mm]e llamo|[Mm]i nombre es)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+(?:\s+(?:de\s+(?:la\s+)?)?[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+){0,3}/g;
export const sinNombre = t => String(t || '').replace(NOMBRE, '$1 [nombre]');
// hoja: lo que Luz extrajo de la hoja de vida (opcional).
export async function orientar(perfil, { hoja = null } = {}) {
  const t0 = Date.now();
  const texto = (hoja ? hojaEnTexto(hoja) + '\nLo que contó en la conversación:\n' : '') + sinNombre(perfil);
  const lectura = await llamar(MODELO_RAPIDO, SISTEMA_LECTURA, texto, 900);
  if (hoja) {
    // Lo que dice la hoja de vida completa la lectura sin reemplazar lo que la persona dijo.
    const une = (a, b, n) => [...new Set([...(a || []), ...(b || [])])].slice(0, n);
    lectura.habilidades = une(lectura.habilidades, hoja.habilidades, 15);
    lectura.experiencia = une(lectura.experiencia, hoja.experiencia, 10);
    lectura.estudios ||= hoja.estudios || '';
    lectura.zona ||= hoja.zona || '';
    lectura.idiomas = une(lectura.idiomas, hoja.idiomas, 6);
  }
  const todo = `${perfil}\n${(lectura.condiciones || []).join(' ')}\n${(lectura.metas || []).join(' ')}`;
  const sinExp = SIN_EXPERIENCIA.test(todo) || (!hoja?.experiencia?.length && !(lectura.experiencia || []).length);
  const provincia = provinciaDe(lectura.zona || hoja?.zona || '');
  const opciones = { sinExperiencia: sinExp, provincia, medioTiempo: MEDIO_TIEMPO.test(todo) };
  const claves = [...(lectura.claves || []), ...(lectura.habilidades || []), ...(lectura.metas || [])];
  const candidatas = preseleccionar(claves, lectura.zona, 12, opciones);
  const ctx = { ...panorama(provincia), busca_sin_experiencia: sinExp, pide_medio_tiempo: opciones.medioTiempo };
  if (!candidatas.length) {
    return { lectura, vacantes: [], mensaje: 'No encontré vacantes publicadas hoy que se parezcan a tu perfil. Cuéntame más de lo que sabes hacer y lo intentamos de nuevo.', siguiente_paso: '', contexto: ctx, control: { candidatas: 0, descartadas: 0, total_vacantes: VACANTES.length, segundos: 0 } };
  }
  const datos = {
    perfil: { texto: ACOTA(texto), lectura },
    contexto: ctx,
    vacantes: candidatas.map(v => ({ id: v.id, cargo: v.t, empresa: v.e, lugar: v.l, contrato: v.c, experiencia: v.x, categoria: v.cat, habilidades: v.sk.slice(0, 6), descripcion: String(v.d || '').slice(0, 180) })),
    cursos: CURSOS.map(c => ({ id: c.id, nombre: c.nombre, proveedor: c.proveedor, certifica: c.certifica, temas: (c.temas || []).slice(0, 4) })),
  };
  const r = await llamar(MODELO_BUENO, SISTEMA_ORIENTAR, JSON.stringify(datos), 2200);
  const elegibles = new Set(candidatas.map(v => v.id));
  let descartadas = 0;
  const vacantes = (r.vacantes || []).filter(x => { const ok = elegibles.has(x.id); if (!ok) descartadas++; return ok; }).slice(0, 3).map(x => {
    const v = POR_ID.get(x.id);
    const ruta = (x.ruta || []).filter(p => CURSO_ID.has(p.curso_id)).map(p => ({ semanas: p.semanas, curso_id: p.curso_id, que_hace: limpiar(p.que_hace), curso: CURSO_ID.get(p.curso_id) }));
    return {
      id: v.id, cargo: v.t, empresa: v.e, lugar: v.l, contrato: v.c, experiencia: v.x, enlace: `https://vacantes.mupa.gob.pa/jobs/${v.id}`,
      ajuste: Math.max(0, Math.min(100, Math.round(Number(x.ajuste) || 0))),
      por_que: limpiar(x.por_que), tiene: (x.tiene || []).slice(0, 3).map(limpiar), le_falta: (x.le_falta || []).slice(0, 3).map(limpiar), ruta,
    };
  });
  return {
    lectura: { resumen: lectura.resumen, habilidades: lectura.habilidades || [], experiencia: lectura.experiencia || [], estudios: lectura.estudios || '', metas: lectura.metas || [], condiciones: lectura.condiciones || [], zona: lectura.zona || '', edad: lectura.edad || '', intereses: lectura.intereses || [], opiniones: lectura.opiniones || [], idiomas: lectura.idiomas || [] },
    mensaje: limpiar(r.mensaje), siguiente_paso: limpiar(r.siguiente_paso), vacantes, contexto: ctx,
    control: { candidatas: candidatas.length, descartadas, total_vacantes: VACANTES.length, segundos: Math.round((Date.now() - t0) / 100) / 10 },
  };
}

// Cuando ningún modelo responde (sin saldo, caída del proveedor): Luz no deja a la persona frente a un muro.
// Busca por las palabras que la persona escribió y le muestra vacantes parecidas, sin análisis de brecha,
// y le dice con honestidad que la ruta completa se la arma en un rato.
const VACIAS = new Set('para pero como este esta estos estas tengo quiero trabajo trabajar empleo busco buscar donde desde hasta sobre tambien porque cuando mucho poco algo nada todo toda todos bueno buena gracias hola vivo anos tiempo hacer gusta gustaria seria tener sido estoy estudie estudio primer termine bachillerato'.split(' '));
export function orientarSinModelo(perfil, hoja = null) {
  const palabras = norm(`${perfil} ${(hoja?.habilidades || []).join(' ')} ${(hoja?.experiencia || []).join(' ')}`).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3 && !VACIAS.has(w));
  const provincia = provinciaDe(hoja?.zona || perfil);
  const candidatas = preseleccionar(palabras, '', 5, { sinExperiencia: SIN_EXPERIENCIA.test(perfil), provincia, medioTiempo: MEDIO_TIEMPO.test(perfil) });
  return {
    sin_modelo: true,
    lectura: { resumen: '', habilidades: hoja?.habilidades || [], experiencia: hoja?.experiencia || [], estudios: hoja?.estudios || '', metas: [], condiciones: [], zona: hoja?.zona || '', edad: '', intereses: [], opiniones: [], idiomas: hoja?.idiomas || [] },
    mensaje: candidatas.length
      ? 'Ahora mismo estoy atendiendo a mucha gente y no pude analizar tu perfil a fondo. Para que no te vayas con las manos vacías, estas vacantes de Empleo 2.0 se parecen a lo que me contaste. Escríbeme de nuevo en un rato y te armo la ruta completa.'
      : 'Ahora mismo estoy atendiendo a mucha gente y no pude analizar tu perfil a fondo. Escríbeme de nuevo en un rato: lo que me contaste sigue aquí en la conversación.',
    siguiente_paso: '', contexto: panorama(provincia),
    vacantes: candidatas.slice(0, 3).map(v => ({ id: v.id, cargo: v.t, empresa: v.e, lugar: v.l, contrato: v.c, experiencia: v.x, enlace: `https://vacantes.mupa.gob.pa/jobs/${v.id}`, ajuste: null, por_que: '', tiene: [], le_falta: [], ruta: [] })),
    control: { candidatas: candidatas.length, descartadas: 0, total_vacantes: VACANTES.length, segundos: 0 },
  };
}

// Enlace personal: con él la persona vuelve a hablar con Luz y Luz la reconoce.
export const enlacePersonal = f => `https://hablaconluz.com/luz/?f=${f.id}&k=${f.token}`;

// Historial público de Luz: lo que ha hecho y cómo le ha ido. Es su reputación.
export async function sumarHistorial(campo, n = 1) {
  const h = (await leer('historial.json')) || { conversaciones: 0, planes: 0, en_seguimiento: 0, busquedas_de_empresas: 0, presentaciones_propuestas: 0, presentaciones_aceptadas: 0, contrataciones: 0, desde: new Date().toISOString().slice(0, 10) };
  h[campo] = (h[campo] || 0) + n;
  await guardar('historial.json', h);
  return h;
}

// Límite simple por IP (por instancia).
const visitas = new Map();
export function permitido(req, max = 30) {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'sin-ip';
  const ahora = Date.now();
  const lista = (visitas.get(ip) || []).filter(t => ahora - t < 3600e3);
  if (lista.length >= max) return false;
  lista.push(ahora); visitas.set(ip, lista);
  return true;
}
export const cuerpo = req => (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}));
