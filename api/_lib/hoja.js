// Hoja de vida: Luz la lee (PDF, Word o foto), extrae lo que sirve para buscar empleo y propone mejoras.
// Y, para quien no tiene, le arma una con lo que conversaron (Word .docx para descargar y editar).
// El archivo NO se guarda aquí: solo se lee en memoria. Guardarlo es aparte y solo con consentimiento (api/hoja.js).
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { llamar, MODELO_RAPIDO, PRINCIPIOS } from './motor.js';

export const TAMANO_MAXIMO = 3 * 1024 * 1024; // 3 MB (el cuerpo de una función de Vercel admite 4.5 MB en base64)
export const TIPOS = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// El tipo se decide por los primeros bytes del archivo, no por el nombre ni por lo que diga el navegador.
export function tipoReal(buf) {
  if (buf.length < 8) return '';
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return 'pdf'; // %PDF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  if (buf[0] === 0x50 && buf[1] === 0x4b) { // zip: solo vale si es un Word de verdad
    try { const z = unzipSync(new Uint8Array(buf), { filter: f => f.name === 'word/document.xml' }); if (z['word/document.xml']) return 'docx'; } catch {}
  }
  return '';
}

const desescapar = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export function textoDocx(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: f => f.name === 'word/document.xml' });
  const xml = strFromU8(z['word/document.xml']);
  return desescapar(xml
    .replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n')
    .replace(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g, '\u0001$1\u0002')
    .replace(/<[^>]+>/g, '').replace(/\u0001|\u0002/g, ''))
    .replace(/\n{3,}/g, '\n\n').trim();
}

export async function textoPdf(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text, totalPages } = await extractText(pdf, { mergePages: true });
  return { texto: String(text || '').replace(/[ \t]+/g, ' ').trim(), paginas: totalPages };
}

const SISTEMA_HOJA = `${PRINCIPIOS}

Recibes la hoja de vida de una persona joven de Panamá que busca empleo (texto, foto o PDF). Léela con cuidado y devuelve SOLO JSON:
{"es_hoja_de_vida": true|false,
 "nombre": "solo el primer nombre, si aparece",
 "resumen": "una frase sobre la persona en segunda persona (tú)",
 "experiencia": ["cargo — empresa o lugar — tiempo (como aparece; máx. 8)"],
 "estudios": "el estudio más alto y dónde, en una línea",
 "habilidades": ["máx. 12, concretas"],
 "idiomas": ["idioma (nivel si lo dice)"],
 "certificaciones": ["cursos o certificados que mencione"],
 "zona": "corregimiento, distrito o provincia donde vive, si aparece",
 "confirmacion": "mensaje tuyo para la persona, en lenguaje llano y cálido, de 3 a 5 líneas cortas: qué entendiste (estudios, experiencia, habilidades fuertes, idiomas, zona) y la pregunta «¿Lo entendí bien?»",
 "mejoras": ["3 a 5 mejoras CONCRETAS para ESTA hoja de vida, cada una de 1 o 2 frases, empezando con un verbo: qué cambiar y cómo, con un ejemplo tomado de su propia hoja cuando se pueda"]}
Reglas:
- No inventes nada que no esté en el documento. Si algo no aparece, deja la cadena o la lista vacía.
- No copies cédula, número de seguro social, fecha de nacimiento, dirección exacta, teléfono ni correo en ningún campo.
- Las mejoras deben ser útiles para el mercado de Panamá: por ejemplo, poner un correo profesional, un perfil corto arriba, logros con números, ordenar la experiencia de la más reciente a la más antigua, quitar datos que no hacen falta (foto, estado civil, cédula), sumar cursos gratuitos que ya hizo, ajustar la hoja a la vacante. Elige solo las que de verdad aplican a ESTA hoja.
- Si el documento no es una hoja de vida (o está ilegible), marca "es_hoja_de_vida": false y en "confirmacion" pídele con amabilidad otra foto más clara o el archivo en PDF o Word.`;

// buf: Buffer del archivo; tipo: pdf | docx | jpg | png | webp. Devuelve {lectura, via, caracteres}.
export async function leerHoja(buf, tipo) {
  let via = '', partes;
  if (tipo === 'docx') {
    const t = textoDocx(buf);
    via = 'texto-docx';
    partes = [{ type: 'text', text: `Hoja de vida (texto de un archivo Word):\n${t.slice(0, 12000)}` }];
    if (t.length < 40) return { lectura: { es_hoja_de_vida: false, confirmacion: 'Abrí tu archivo de Word pero casi no tiene texto. ¿Me lo mandas en PDF o una foto clara?' }, via, caracteres: t.length };
  } else if (tipo === 'pdf') {
    const { texto } = await textoPdf(buf).catch(() => ({ texto: '' }));
    if (texto.length >= 200) {
      via = 'texto-pdf';
      partes = [{ type: 'text', text: `Hoja de vida (texto de un PDF):\n${texto.slice(0, 12000)}` }];
    } else {
      // PDF escaneado (es una imagen): lo lee el modelo directamente.
      via = 'vision-pdf';
      partes = [{ type: 'text', text: 'Hoja de vida en PDF escaneado:' }, { type: 'file', file: { filename: 'hoja-de-vida.pdf', file_data: `data:application/pdf;base64,${buf.toString('base64')}` } }];
    }
  } else {
    via = 'vision-foto';
    partes = [{ type: 'text', text: 'Foto de una hoja de vida:' }, { type: 'image_url', image_url: { url: `data:${TIPOS[tipo]};base64,${buf.toString('base64')}` } }];
  }
  const lectura = await llamar(MODELO_RAPIDO, SISTEMA_HOJA, partes, 1400);
  const lista = (x, n, m = 160) => (Array.isArray(x) ? x : []).map(v => String(v).slice(0, m)).filter(Boolean).slice(0, n);
  return {
    via,
    lectura: {
      es_hoja_de_vida: lectura.es_hoja_de_vida !== false,
      nombre: String(lectura.nombre || '').split(' ')[0].slice(0, 30),
      resumen: String(lectura.resumen || '').slice(0, 300),
      experiencia: lista(lectura.experiencia, 8), estudios: String(lectura.estudios || '').slice(0, 200),
      habilidades: lista(lectura.habilidades, 12, 80), idiomas: lista(lectura.idiomas, 5, 60), certificaciones: lista(lectura.certificaciones, 8),
      zona: String(lectura.zona || '').slice(0, 60),
      confirmacion: String(lectura.confirmacion || '').slice(0, 900),
      mejoras: lista(lectura.mejoras, 5, 400),
    },
  };
}

// ---------- Hoja de vida armada por Luz (para quien no tiene) ----------
const SISTEMA_ARMAR = `${PRINCIPIOS}

La persona no tiene hoja de vida y te pidió que le armes una con lo que te contó. Recibes la conversación y lo que entendiste de ella.
Escribe una hoja de vida sencilla, honesta y lista para Panamá, en primera persona implícita (sin «yo»), SIN INVENTAR nada: ni empresas, ni fechas, ni títulos, ni cursos que no mencionó. Donde falte un dato que la persona debe completar, escribe un marcador entre corchetes, por ejemplo [mes y año].
Devuelve SOLO JSON:
{"perfil": "2 o 3 líneas: quién es, qué sabe hacer y qué busca",
 "experiencia": [{"cargo": "...", "lugar": "...", "tiempo": "... o [completar]", "logros": ["1 a 3 tareas o logros que contó"]}],
 "estudios": [{"titulo": "...", "lugar": "... o [completar]", "anio": "... o [completar]"}],
 "habilidades": ["máx. 10"], "idiomas": ["..."], "cursos": ["solo los que dijo que hizo o está haciendo"],
 "consejo": "una frase para la persona sobre qué completar antes de enviarla"}`;

export async function armarHoja(conversacion, lectura = {}) {
  const r = await llamar(MODELO_RAPIDO, SISTEMA_ARMAR, JSON.stringify({ conversacion: String(conversacion).slice(0, 5000), lo_que_entendiste: lectura }), 1400);
  const lista = (x, n) => (Array.isArray(x) ? x : []).slice(0, n);
  return {
    perfil: String(r.perfil || '').slice(0, 500),
    experiencia: lista(r.experiencia, 6).map(e => ({ cargo: String(e.cargo || '').slice(0, 80), lugar: String(e.lugar || '').slice(0, 80), tiempo: String(e.tiempo || '').slice(0, 60), logros: lista(e.logros, 3).map(x => String(x).slice(0, 200)) })),
    estudios: lista(r.estudios, 4).map(e => ({ titulo: String(e.titulo || '').slice(0, 120), lugar: String(e.lugar || '').slice(0, 100), anio: String(e.anio || '').slice(0, 30) })),
    habilidades: lista(r.habilidades, 10).map(x => String(x).slice(0, 60)),
    idiomas: lista(r.idiomas, 4).map(x => String(x).slice(0, 60)),
    cursos: lista(r.cursos, 6).map(x => String(x).slice(0, 120)),
    consejo: String(r.consejo || '').slice(0, 300),
  };
}

// Word mínimo (.docx) hecho a mano: un zip con tres archivos XML. Sin dependencias pesadas.
const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (t, { b = false, tam = 22, color = '' } = {}) => `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${b ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${tam}"/></w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const par = (runs, { antes = 0, despues = 80, viñeta = false } = {}) => `<w:p><w:pPr><w:spacing w:before="${antes}" w:after="${despues}"/>${viñeta ? '<w:ind w:left="360" w:hanging="220"/>' : ''}</w:pPr>${viñeta ? run('•  ') : ''}${runs}</w:p>`;
const titulo = t => par(run(t.toUpperCase(), { b: true, tam: 24, color: '005293' }), { antes: 240, despues: 80 });

export function hojaDocx(h, datos = {}) {
  const c = [];
  c.push(par(run(datos.nombre || '[Tu nombre completo]', { b: true, tam: 36 }), { despues: 40 }));
  c.push(par(run([datos.correo || '[tu correo]', datos.telefono || '[tu celular]', datos.zona || '[tu corregimiento o distrito]'].join('  ·  '), { tam: 20, color: '5A6478' }), { despues: 160 }));
  if (h.perfil) { c.push(titulo('Perfil')); c.push(par(run(h.perfil))); }
  if (h.experiencia?.length) {
    c.push(titulo('Experiencia'));
    for (const e of h.experiencia) {
      c.push(par(run(e.cargo, { b: true }) + run(e.lugar ? ` — ${e.lugar}` : '') + run(e.tiempo ? `  (${e.tiempo})` : '', { color: '5A6478' }), { antes: 60, despues: 40 }));
      for (const l of e.logros || []) c.push(par(run(l), { viñeta: true, despues: 20 }));
    }
  }
  if (h.estudios?.length) { c.push(titulo('Estudios')); for (const e of h.estudios) c.push(par(run(e.titulo, { b: true }) + run(e.lugar ? ` — ${e.lugar}` : '') + run(e.anio ? `  (${e.anio})` : '', { color: '5A6478' }))); }
  if (h.cursos?.length) { c.push(titulo('Cursos')); for (const k of h.cursos) c.push(par(run(k), { viñeta: true, despues: 20 })); }
  if (h.habilidades?.length) { c.push(titulo('Habilidades')); c.push(par(run(h.habilidades.join('  ·  ')))); }
  if (h.idiomas?.length) { c.push(titulo('Idiomas')); c.push(par(run(h.idiomas.join('  ·  ')))); }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${c.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const tipos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  return Buffer.from(zipSync({ '[Content_Types].xml': strToU8(tipos), '_rels/.rels': strToU8(rels), 'word/document.xml': strToU8(doc) }));
}
