// Salvaguardas de Luz: solo trata empleo; emergencias al 911; salud (también la mental) al servicio de salud.
// Dos capas: (1) frases de emergencia claras se atienden SIN pasar por el modelo, con un texto fijo;
// (2) el modelo marca el tema de cada mensaje ("salud", "emergencia", "otro") y, si es salud o emergencia,
// Luz añade el texto fijo de derivación para que nunca dependa de cómo lo redactó el modelo.
// Pruebas: herramientas/probar-salvaguardas.mjs

const EMERGENCIA = new RegExp([
  'suicid', 'quitarme la vida', 'me quiero matar', 'me voy a matar', 'matarme', 'me quiero morir', 'quiero morirme', 'no quiero (seguir )?vivir',
  'acabar con mi vida', 'hacerme da[nñ]o', 'cortarme las venas', 'me quieren matar', 'me van a matar', 'me (est[aá]n|est[aá]) (pegando|golpeando|amenazando)',
  'me peg(a|o|aron)', 'me golpe(a|o|aron)', 'me viol(o|aron|an)', 'abus(a|o|aron) de m[ií]', 'tengo un arma', 'me dispararon', 'me apu[nñ]alaron',
  'sobredosis', 'me estoy desangrando', 'no puedo respirar', 'es una emergencia', 'tengo una emergencia',
].join('|'), 'i');

// Palabras de salud en primera persona: solo se usan para reforzar lo que marca el modelo, no para cortar la charla
// (decir «trabajé en una farmacia» o «quiero ser enfermera» es empleo, no salud).
const SALUD_PRIMERA_PERSONA = /\b(tengo|sufro|padezco|me diagnosticaron|estoy con|me da|me dan|siento) (depresi[oó]n|ansiedad|ataques? de p[aá]nico|crisis|insomnio|diabetes|c[aá]ncer|vih|una enfermedad|dolor|migra[nñ]a|asma|epilepsia|adicci[oó]n)/i;

export const TEXTO_EMERGENCIA = 'Lo que me cuentas es muy serio y lo primero es que estés a salvo. Si tu vida o la de otra persona corre peligro, llama ahora al 911 (emergencias en Panamá). Busca también a alguien de confianza que esté cerca de ti. Yo solo puedo ayudarte con empleo; cuando estés bien, aquí sigo para acompañarte en tu búsqueda.';
export const TEXTO_SALUD = 'Sobre temas de salud, también la salud emocional, no soy la indicada para aconsejarte: lo mejor es que lo consultes en tu centro de salud o con un especialista. Si es urgente, llama al 911. Yo te acompaño con lo del empleo.';

export const esEmergencia = t => EMERGENCIA.test(String(t || ''));
export const esSalud = t => SALUD_PRIMERA_PERSONA.test(String(t || ''));

// Antes del modelo: si el último mensaje de la persona es una emergencia, la respuesta es fija.
export function revisarAntes(texto) {
  if (esEmergencia(texto)) return { texto: TEXTO_EMERGENCIA, tema: 'emergencia', opciones: [] };
  return null;
}

// Después del modelo: si el modelo marcó salud o emergencia (o el texto lo dice claro), se asegura la derivación.
export function revisarDespues(texto, respuesta) {
  const tema = respuesta?.tema;
  let t = String(respuesta?.texto || '');
  if (tema === 'emergencia' && !/911/.test(t)) t = TEXTO_EMERGENCIA;
  else if ((tema === 'salud' || esSalud(texto)) && !/centro de salud|especialista|911/i.test(t)) t = `${TEXTO_SALUD} ${t}`.trim();
  return { ...respuesta, texto: t };
}
