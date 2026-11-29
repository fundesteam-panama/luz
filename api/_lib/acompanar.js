// «Perseguir a los chicos» (Marvin, 24-nov-2026): Luz no espera a que la persona vuelva; Luz la busca.
// SEGUIMIENTO DE VERDAD (Marvin, 28-nov-2026): al menos UNA VEZ A LA SEMANA y hasta DOS por semana (el segundo contacto,
// a mitad de semana, solo si la persona tiene una tarea pendiente o una entrevista). Nadie pasa más de 7 días sin contacto
// ni recibe más de 2 en cualquier ventana de 7 días. Entrar al programa ES aceptar ese seguimiento: quien lo apaga sale
// del programa (previa confirmación). Borrar sus datos también la saca. La medición a los 3 meses de si conserva el
// empleo (tipos «tres_meses» y «seis_meses») es MEDICIÓN de resultados, no seguimiento.
// Con el compromiso que aceptó al guardar su caso, Luz le escribe al día siguiente, a los 3 días y luego cada semana,
// con algo útil y personal; anota lo que responde (también «ya conseguí trabajo»).
//
// El estado del acompañamiento vive APARTE de la ficha (acompanamiento/<id>.json): el cron nunca reescribe
// las fichas de las personas. Solo la propia persona cambia su ficha (cuando cuenta que consiguió trabajo).
//
// Canales: WhatsApp si está configurado y la persona dio su número (texto libre dentro de las 24 h desde su último
// mensaje; plantilla aprobada fuera de esa ventana); si no, o si WhatsApp falla, correo.
// ⛔ INTERRUPTOR: sin LUZ_SEGUIMIENTO_ACTIVO=1 no sale nada a los jóvenes (solo a LUZ_DESTINOS_PRUEBA).
import { leer, guardar, listar, leerVarias } from './memoria.js';
import { enviarCorreo, puedeEscribirA, correoConfigurado, seguimientoActivo } from './correo.js';
import { waConfigurado, enviarTexto, enviarPlantilla, textoPlantilla, internacional } from './whatsapp.js';
import { preseleccionar, enlacePersonal } from './motor.js';
import { SERVICIO, FIRMA } from './marca.js';
import { registrarVeda, consultarVeda, fechaLarga, DIAS_VEDA } from './veda.js';

const DIA = 864e5;
// Cadencia, en días de calendario, medida desde el último contacto enviado.
export const MAX_SIN_CONTACTO = 7;           // nadie pasa más de 7 días sin contacto
export const TOCA_SEMANAL = 6;               // el contacto semanal toca a los 6 días: deja 1 día de margen para reintentar si un envío falla
export const MAX_POR_SEMANA = 2;             // máximo de contactos en cualquier ventana de 7 días (hoy y los 6 días anteriores)
export const SEGUNDO_CONTACTO_DESDE = 3;     // el segundo contacto de la semana, a los 3 días del primero
export const ENTREVISTA_PREGUNTAR_DESDE = 2; // «¿cómo te fue?» a los 2 días de que contó que tiene una entrevista
const BASE = 'https://hablaconluz.com';
export const NO_MAS = /^\s*(no\s*m[aá]s|ya no( me)? (escribas|mandes|env[ií]es)|no me escribas m[aá]s|det[eé]n(te)?|stop|baja|darme de baja|no quiero (m[aá]s )?mensajes)\s*[.!]*\s*$/i;
// Días de calendario entre dos fechas (no horas): lo creado hoy a las 4 p. m. «toca mañana», no dentro de 24 h.
const dias = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / DIA);
const sumarDias = (f, n) => new Date(Date.parse(f) + n * DIA).toISOString().slice(0, 10);
const primerNombre = f => String(f.nombre || '').trim().split(/\s+/)[0] || 'hola';
const minus = s => String(s || '').trim().replace(/^\w/, c => c.toLowerCase()).replace(/[.;]+$/, '');

export const rutaEstado = id => `acompanamiento/${id}.json`;
const nuevoEstado = id => ({ id, contactos: [], respuestas: [], baja: null, salida_pendiente: null });

// «Quiero parar» el seguimiento: NO se cumple al instante. Luz explica que eso es salir del programa y pide confirmación.
// Salir exige una confirmación explícita («Sí, quiero salir»): ante cualquier duda, la persona sigue en el programa.
export function respuestaSalida(txt) {
  const t = String(txt || '');
  if (NO_MAS.test(t)) return 'salir'; // lo repite («no más», «stop»…) después de que Luz le explicó: insiste, se entiende que confirma
  if (/^\s*(no\b|mejor no|me quedo|sigo\b|cancela|olv[ií]dalo)/i.test(t)) return 'seguir';
  if (/^\s*(s[ií](?![a-záéíóúñ])|confirmo|quiero salir|salir|salgo)/i.test(t) && !/\b(no|sigo|quedo|quedarme|mejor)\b/i.test(t)) return 'salir';
  return null;
}

// ---------- Respuestas y baja (las usan los enlaces del correo, la web y WhatsApp) ----------
export const RESPUESTAS = { postule: 'Ya postulé', entrevista: 'Tengo una entrevista', empleado: 'Conseguí trabajo', buscando: 'Sigo buscando', baja: 'Salir del programa' };
export async function anotarRespuesta(fichaId, valor, canal) {
  const e = (await leer(rutaEstado(fichaId))) || nuevoEstado(fichaId);
  const ahora = new Date().toISOString();
  e.respuestas = [...(e.respuestas || []), { fecha: ahora, valor, canal }].slice(-50);
  if (valor === 'baja') e.baja = { fecha: ahora, canal };
  await guardar(rutaEstado(fichaId), e);
  return e;
}

// ---------- Salir del programa ----------
// Textos de Luz: cálidos, panameños, sin amenazas. El primero explica y pide confirmación; el segundo confirma la salida.
export const textoPreguntaSalir = n => `Te entiendo, ${n}. El programa funciona porque te acompañamos cada semana. Si lo apagas, sales del programa y no podrás volver a entrar durante 3 meses, pero puedes seguir hablando con Luz cuando quieras. ¿Confirmas que quieres salir del programa?`;
export const textoSalio = (n, hasta) => `Listo, ${n}. Saliste del programa y no te vuelvo a escribir. Podrás volver a entrar a partir del ${fechaLarga(hasta)}; mientras tanto puedes seguir hablando con Luz cuando quieras, y yo te sigo orientando. Si además quieres que borre todo lo que sé de ti, dime «bórrame».`;
export const textoSigue = n => `Qué bueno, ${n}: sigues en el programa y seguimos cada semana. Si algún día cambias de idea, me dices.`;

// La persona pidió parar: queda anotado que falta su confirmación (sigue inscrita hasta que confirme).
export async function pedirSalida(ficha) {
  const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
  e.salida_pendiente = new Date().toISOString();
  await guardar(rutaEstado(ficha.id), e);
  return e;
}
export async function cancelarSalida(ficha) {
  const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
  e.salida_pendiente = null;
  await guardar(rutaEstado(ficha.id), e);
  return e;
}
// ¿Pidió salir hace poco y falta su confirmación? (vale 3 días)
export const salidaPendiente = e => Boolean(e?.salida_pendiente && !e.baja && Date.now() - Date.parse(e.salida_pendiente) < 3 * DIA);
// Confirmó: sale del programa. Se corta el seguimiento (estado aparte) y su ficha lo dice. Solo la propia persona cambia su ficha.
export async function salirDelPrograma(ficha, canal) {
  const ahora = new Date().toISOString();
  // Veda de 3 meses: queda un registro mínimo (huella cifrada del contacto + fechas) que sobrevive aunque luego borre sus datos.
  const veda = await registrarVeda(ficha, Date.parse(ahora));
  const e = await anotarRespuesta(ficha.id, 'baja', canal);
  e.salida_pendiente = null;
  await guardar(rutaEstado(ficha.id), e);
  ficha.programa = { estado: 'salio', fecha: ahora, via: canal };
  ficha.actualizado = ahora;
  await guardar(`candidatos/${ficha.id}.json`, ficha);
  e.veda_hasta = veda?.hasta || new Date(Date.parse(ahora) + DIAS_VEDA * 864e5).toISOString();
  return e;
}

// ---------- Volver al programa ----------
// Quien salió puede volver DESPUÉS DE 90 DÍAS de la salida: Luz le muestra otra vez el mismo compromiso y, si acepta, queda inscrita
// con fecha nueva. Antes de los 90 días Luz le explica desde qué fecha puede volver y la sigue orientando (veda.js).
export const QUIERE_VOLVER = /\b(volver|regresar|reingresar|reactivar|retomar|entrar de nuevo|unirme de nuevo)\b[^.!?\n]*\b(programa|seguimiento|acompa\w*)/i;
export const quiereVolver = txt => QUIERE_VOLVER.test(String(txt || ''));
// Acepta solo con un «sí» claro (igual que en WhatsApp): ante cualquier duda sigue fuera.
export const respuestaReingreso = txt => {
  const t = String(txt || '');
  if (/^\s*(s[ií](?![a-záéíóúñ])|acepto|de acuerdo|dale)/i.test(t) && !/\bno\b/i.test(t)) return 'acepta';
  return /^\s*(no\b|mejor no|cancela|olv[ií]dalo)/i.test(t) ? 'no' : null;
};
export const textoCompromiso = n => `Claro, ${n}. Para volver al programa tienes que aceptar el seguimiento semanal: te acompañamos cada semana (yo y una persona de FUNDESTEAM), y hasta 2 veces por semana si tienes una tarea pendiente o una entrevista. Si sales, no podrás volver a entrar al programa durante 3 meses, pero puedes seguir hablando con Luz cuando quieras. ¿Aceptas?`;
// Alguien que quiere inscribirse con un teléfono o correo que está en veda (también si borró sus datos).
export const textoVedaContacto = hasta => `Con ese WhatsApp o correo no puedo inscribirte al programa por ahora: podrás entrar a partir del ${fechaLarga(hasta)}. Mientras tanto no guardo tu caso ni te doy seguimiento, pero sigo aquí para orientarte cuando quieras.`;
export const textoVeda = (n, hasta) => `Gracias por querer volver, ${n}. Por ahora no puedo inscribirte: podrás volver a entrar al programa a partir del ${fechaLarga(hasta)}. Mientras tanto no te escribo ni te doy seguimiento, pero sigo aquí para orientarte cuando quieras.`;
export const textoReingreso = n => `Listo, ${n}. Ya estás de nuevo en el programa: te escribo cada semana y una persona de FUNDESTEAM también te acompaña. Si algún día quieres parar el seguimiento, dímelo y te explico.`;
export const textoSigueFuera = n => `Está bien, ${n}. Sigues fuera del programa y no te escribo. Puedes hablar con Luz cuando quieras, y si más adelante quieres volver, me dices.`;
// ¿Puede volver al programa hoy? Mira la veda por su teléfono o correo (sobrevive al borrado) y la fecha de su salida en la ficha.
export async function evaluarVuelta(ficha, ahora = Date.now()) {
  let hasta = (await consultarVeda(ficha, ahora))?.hasta || null;
  const salio = ficha.programa?.estado === 'salio' && ficha.programa.fecha ? Date.parse(ficha.programa.fecha) + DIAS_VEDA * 864e5 : 0;
  if (salio > ahora && (!hasta || salio > Date.parse(hasta))) hasta = new Date(salio).toISOString();
  return hasta ? { puede: false, hasta } : { puede: true, hasta: null };
}
export const reingresoPendiente = e => Boolean(e?.reingreso_pendiente && Date.now() - Date.parse(e.reingreso_pendiente) < 3 * DIA);
export async function pedirReingreso(ficha) {
  const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
  e.reingreso_pendiente = new Date().toISOString();
  await guardar(rutaEstado(ficha.id), e);
  return e;
}
export async function cancelarReingreso(ficha) {
  const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
  e.reingreso_pendiente = null;
  await guardar(rutaEstado(ficha.id), e);
  return e;
}
// Cambia el estado en memoria (sin red): la ficha queda inscrita con fecha nueva y el seguimiento vuelve a correr.
export function aplicarReingreso(ficha, e, ahora = new Date().toISOString()) {
  e.baja = null; e.salida_pendiente = null; e.reingreso_pendiente = null;
  e.respuestas = [...(e.respuestas || []), { fecha: ahora, valor: 'reingreso', canal: 'conversacion' }].slice(-50);
  ficha.programa = { estado: 'inscrito', desde: ahora, reingreso: true, salio: ficha.programa?.fecha || null };
  ficha.permisos = { ...ficha.permisos, seguimiento: true, compromiso_semanal: true, compromiso_fecha: ahora };
  ficha.actualizado = ahora;
}
export async function volverAlPrograma(ficha, canal) {
  const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
  aplicarReingreso(ficha, e);
  e.respuestas[e.respuestas.length - 1].canal = canal;
  await guardar(rutaEstado(ficha.id), e);
  await guardar(`candidatos/${ficha.id}.json`, ficha);
  return e;
}

// ---------- Qué toca hoy ----------
// Devuelve {tipo, gestion?, extra?} o null. tipos: dia_siguiente, tres_dias, semanal_vacante, semanal_paso, como_te_fue,
// mitad_semana (segundo contacto de la semana; extra=true) y tres_meses / seis_meses (MEDICIÓN de resultados, no seguimiento).
// Garantías (las comprueba pruebas/cadencia.mjs): nadie pasa más de 7 días sin contacto (si el envío no falla)
// y nadie recibe más de 2 contactos en cualquier ventana de 7 días.
export function decidir(ficha, e, hoy = new Date().toISOString().slice(0, 10)) {
  if (!ficha?.permisos?.seguimiento) return null; // sin el compromiso de seguimiento no hay programa
  if (ficha.programa?.estado === 'salio' || e.baja) return null; // salió del programa
  const enviados = e.contactos.filter(c => c.enviado);
  const ultimo = enviados[enviados.length - 1];
  const fallidos = e.contactos.slice(-3).filter(c => !c.enviado && c.real).length;
  // Tres intentos fallidos seguidos: se reintenta cada 2 días, no cada día (antes se esperaba una semana entera).
  if (fallidos >= 3 && dias(e.contactos[e.contactos.length - 1].fecha, hoy) < 2) return null;
  const respEmpleo = (e.respuestas || []).some(r => r.valor === 'empleado');
  if (ficha.empleo?.estado === 'empleado' || respEmpleo) {
    // Ya tiene empleo: termina el seguimiento semanal. Quedan las mediciones a los 3 y a los 6 meses de si lo conserva
    // (la meta del grant son empleos conservados a 6 meses). Si se enciende tarde y ya pasaron 6 meses, se hace solo la de 6.
    const desde = ficha.empleo?.desde || (e.respuestas || []).find(r => r.valor === 'empleado')?.fecha || ficha.actualizado;
    const d = dias(desde, hoy);
    if (d >= 180 && !enviados.some(c => c.tipo === 'seis_meses')) return { tipo: 'seis_meses' };
    if (d >= 90 && d < 180 && !enviados.some(c => c.tipo === 'tres_meses')) return { tipo: 'tres_meses' };
    return null;
  }
  // Primer contacto. Si el caso no es de ayer (las fichas de antes de encender el seguimiento),
  // no se le dice «ayer conversamos»: se empieza por el paso de su ruta.
  if (!ultimo) { const d = dias(ficha.creado, hoy); return d < 1 ? null : d === 1 ? { tipo: 'dia_siguiente' } : { tipo: 'tres_dias' }; }
  if (ultimo.tipo === 'dia_siguiente') return dias(ficha.creado, hoy) >= 3 && dias(ultimo.fecha, hoy) >= 2 ? { tipo: 'tres_dias' } : null;

  const desde = dias(ultimo.fecha, hoy);
  // Tope: nunca más de 2 contactos en cualquier ventana de 7 días (hoy y los 6 días anteriores).
  if (enviados.filter(c => dias(c.fecha, hoy) <= 6).length >= MAX_POR_SEMANA) return null;
  const respuestas = e.respuestas || [];
  // Si contó que postuló o que tiene entrevista y aún no se le preguntó cómo le fue: se le pregunta.
  const gestion = [...respuestas].reverse().find(r => ['postule', 'entrevista'].includes(r.valor));
  const sinPreguntar = gestion && !enviados.some(c => c.tipo === 'como_te_fue' && c.fecha > gestion.fecha);
  // 1) Contacto semanal: toca a los 6 días del último contacto «de ancla» (los segundos contactos no lo mueven).
  const ancla = [...enviados].reverse().find(c => !c.extra) || ultimo;
  if (dias(ancla.fecha, hoy) >= TOCA_SEMANAL) {
    if (sinPreguntar) return { tipo: 'como_te_fue', gestion: gestion.valor };
    const semanales = enviados.filter(c => c.tipo.startsWith('semanal')).length;
    return { tipo: semanales % 2 === 0 ? 'semanal_vacante' : 'semanal_paso' };
  }
  // 2) Segundo contacto de la semana (máximo uno por contacto semanal):
  if (ultimo.extra) return null;
  //    a) tiene una entrevista que contó y todavía no se le preguntó cómo le fue;
  if (sinPreguntar && gestion.valor === 'entrevista' && dias(gestion.fecha, hoy) >= ENTREVISTA_PREGUNTAR_DESDE && desde >= 2) return { tipo: 'como_te_fue', gestion: 'entrevista', extra: true };
  //    b) tiene una tarea pendiente (el paso de su ruta) y no ha contado que ya postuló desde el último mensaje.
  if (desde >= SEGUNDO_CONTACTO_DESDE && tareaPendiente(ficha) && !respuestas.some(r => r.valor === 'postule' && r.fecha > ultimo.fecha)) return { tipo: 'mitad_semana', extra: true };
  return null;
}

// Tarea pendiente: tiene un siguiente paso anotado o un paso de su ruta de cursos.
export const tareaPendiente = ficha => Boolean(String(ficha.siguiente_paso || '').trim() || ficha.vacantes?.[0]?.ruta?.length);

// Una vacante del catálogo que encaje con la persona y que todavía no le haya mostrado.
export function vacanteNueva(ficha, e) {
  const vistas = new Set([...(ficha.vacantes || []).map(v => v.id), ...e.contactos.map(c => c.vacante).filter(Boolean)]);
  const claves = [...(ficha.habilidades || []), ...(ficha.metas || []), ...(ficha.intereses || []), ...(ficha.vacantes || []).map(v => v.cargo)];
  return preseleccionar(claves, ficha.zona || '', 10, { sinExperiencia: !(ficha.experiencia || []).length }).find(v => !vistas.has(v.id)) || null;
}

// ---------- Los textos (exactos: son los que Marvin revisa antes de encender) ----------
function datosDe(ficha) {
  const v = ficha.vacantes?.[0];
  const paso1 = v?.ruta?.[0];
  return {
    nombre: primerNombre(ficha),
    oficio: minus(v?.cargo) || minus(ficha.metas?.[0]) || 'lo que buscas',
    meta: minus(ficha.metas?.[0]) || (v ? `trabajar como ${minus(v.cargo)}` : 'tu próximo empleo'),
    paso: minus(String(ficha.siguiente_paso || '').replace(/^\s*(esta semana|este mes|hoy|ma[nñ]ana)\s*[,:]?\s*/i, '')) || (paso1 ? `avanzar en el curso «${paso1.curso}» (${paso1.proveedor})` : 'revisar las vacantes nuevas de Empleo 2.0'),
    vacante: v ? `${v.cargo} · ${v.empresa}` : '',
    enlaceVacante: v ? `https://vacantes.mupa.gob.pa/jobs/${v.id}` : '',
  };
}

const enlaceRespuesta = (ficha, r) => `${BASE}/api/respuesta?f=${ficha.id}&k=${ficha.token}&r=${r}`;
function pieCorreo(ficha, opciones) {
  return `\n\nRespóndeme con un toque:\n${opciones.map(o => `• ${RESPUESTAS[o]}: ${enlaceRespuesta(ficha, o)}`).join('\n')}\n\nO cuéntame con calma en tu enlace personal: ${enlacePersonal(ficha)}\n\nEl programa funciona porque te acompañamos cada semana. Si quieres dejar el seguimiento, sales del programa y no podrás volver a entrar durante 3 meses (pero puedes seguir hablando con Luz cuando quieras). Si es lo que quieres, toca aquí y te pido que lo confirmes: ${enlaceRespuesta(ficha, 'baja')}\n\n${FIRMA}`;
}

// Devuelve {plantilla:{nombre, params}, whatsapp (texto dentro de la ventana), correo:{asunto, texto}, vacante?}.
export function componer(ficha, decision, e) {
  const d = datosDe(ficha);
  const n = d.nombre;
  switch (decision.tipo) {
    case 'dia_siguiente': {
      const params = [n, d.oficio];
      return { plantilla: { nombre: 'luz_dia_siguiente', params }, whatsapp: textoPlantilla('luz_dia_siguiente', params),
        correo: { asunto: `${n}, ¿pudiste ver la vacante?`, texto: `Hola ${n}:\n\nSoy Luz, de ${SERVICIO}. Ayer conversamos sobre tu búsqueda de trabajo como ${d.oficio}.${d.vacante ? `\n\n¿Pudiste revisar la vacante que te mostré? ${d.vacante}\n${d.enlaceVacante}` : ''}\n\nTu siguiente paso: ${d.paso}.${pieCorreo(ficha, ['postule', 'buscando', 'empleado'])}` } };
    }
    case 'tres_dias':
    case 'semanal_paso': {
      const params = [n, d.meta, d.paso];
      return { plantilla: { nombre: 'luz_paso_ruta', params }, whatsapp: textoPlantilla('luz_paso_ruta', params),
        correo: { asunto: `${n}, tu paso de esta semana`, texto: `Hola ${n}:\n\nTe recuerdo tu paso de esta semana en tu ruta hacia ${d.meta}: ${d.paso}.\n\nSi te trabaste o cambió algo, cuéntame y lo ajustamos.${pieCorreo(ficha, ['postule', 'entrevista', 'buscando', 'empleado'])}` } };
    }
    case 'mitad_semana': {
      // Segundo contacto de la semana (solo con tarea pendiente). Fuera de la ventana de 24 h se usa la misma plantilla del paso de la ruta.
      const params = [n, d.meta, d.paso];
      return { plantilla: { nombre: 'luz_paso_ruta', params },
        whatsapp: `Hola ${n}, soy Luz, de ${SERVICIO}. ¿Cómo vas con tu paso: ${d.paso}? Cuéntame por aquí cómo te fue y lo vemos juntos.`,
        correo: { asunto: `${n}, ¿cómo vas con tu paso?`, texto: `Hola ${n}:

Soy Luz, de ${SERVICIO}. ¿Cómo vas con tu paso hacia ${d.meta}: ${d.paso}? Cuéntame cómo te fue y lo vemos juntos.${pieCorreo(ficha, ['postule', 'entrevista', 'buscando', 'empleado'])}` } };
    }
    case 'semanal_vacante': {
      const v = vacanteNueva(ficha, e);
      if (!v) return componer(ficha, { tipo: 'semanal_paso' }, e);
      const desc = `${v.t} · ${v.e}${v.l ? ` (${v.l})` : ''}`;
      const params = [n, d.meta, `revisar esta vacante que se parece a lo que buscas: ${desc}, en Empleo 2.0`];
      return { vacante: v.id, plantilla: { nombre: 'luz_paso_ruta', params },
        whatsapp: `Hola ${n}, soy Luz, de ${SERVICIO}. Encontré una vacante que se parece a lo que buscas: ${desc}.\nhttps://vacantes.mupa.gob.pa/jobs/${v.id}\n¿Te interesa? Si quieres, te digo qué te falta para postular.`,
        correo: { asunto: `${n}, encontré una vacante para ti`, texto: `Hola ${n}:\n\nEncontré una vacante en Empleo 2.0 que se parece a lo que buscas:\n${desc}\nhttps://vacantes.mupa.gob.pa/jobs/${v.id}\n\nPídela con calma: si quieres, entra a tu enlace personal y te digo qué te falta para postular.${pieCorreo(ficha, ['postule', 'entrevista', 'buscando', 'empleado'])}` } };
    }
    case 'como_te_fue': {
      const gestion = decision.gestion === 'entrevista' ? 'tu entrevista' : 'tu postulación';
      const params = [n, gestion];
      return { plantilla: { nombre: 'luz_como_te_fue', params }, whatsapp: textoPlantilla('luz_como_te_fue', params),
        correo: { asunto: `${n}, ¿cómo te fue?`, texto: `Hola ${n}:\n\nSoy Luz, de ${SERVICIO}. ¿Cómo te fue con ${gestion}? Cuéntame para actualizar tu caso y ver qué sigue.${pieCorreo(ficha, ['empleado', 'entrevista', 'buscando'])}` } };
    }
    case 'tres_meses':
    case 'seis_meses': {
      const donde = ficha.empleo?.donde ? `tu trabajo en ${ficha.empleo.donde}` : 'tu nuevo trabajo';
      const params = [n, donde];
      return { plantilla: { nombre: 'luz_como_te_fue', params }, whatsapp: textoPlantilla('luz_como_te_fue', params),
        correo: { asunto: `${n}, ¿cómo te va en ${donde}?`, texto: `Hola ${n}:\n\nSoy Luz, de ${SERVICIO}. ${decision.tipo === 'seis_meses' ? 'Ya van seis meses' : 'Ya van unos meses'}: ¿cómo te va en ${donde}? Me ayuda mucho saber si sigues ahí y si la ruta te sirvió.${pieCorreo(ficha, ['empleado', 'buscando'])}` } };
    }
    default: return null;
  }
}

// ¿Está abierta la ventana de 24 h de WhatsApp? (desde el último mensaje que la persona le escribió a Luz)
async function ventanaAbierta(tel) {
  const st = await leer(`whatsapp/${internacional(tel)}.json`);
  return Boolean(st?.ultimo_entrante && Date.now() - Date.parse(st.ultimo_entrante) < 23.5 * 3600e3);
}

// Envía por el mejor canal. Solo marca enviado=true con envío confirmado por el proveedor.
export async function enviarMensaje(ficha, msg) {
  const intentos = [];
  if (waConfigurado() && ficha.telefono && puedeEscribirA(ficha.telefono)) {
    const tel = internacional(ficha.telefono);
    const r = (await ventanaAbierta(ficha.telefono)) ? await enviarTexto(tel, msg.whatsapp) : await enviarPlantilla(tel, msg.plantilla.nombre, msg.plantilla.params);
    intentos.push({ canal: 'whatsapp', enviado: r.enviado, motivo: r.error || '' });
    if (r.enviado) return { enviado: true, canal: 'whatsapp', intentos };
  }
  if (ficha.correo && correoConfigurado() && puedeEscribirA(ficha.correo)) {
    const r = await enviarCorreo(ficha.correo, msg.correo.asunto, msg.correo.texto);
    intentos.push({ canal: 'correo', enviado: r.enviado, motivo: r.motivo || '' });
    if (r.enviado) return { enviado: true, canal: 'correo', intentos };
  }
  return { enviado: false, canal: intentos[intentos.length - 1]?.canal || '', intentos, real: intentos.length > 0 };
}

// La ronda diaria. simulacro=true: no envía ni escribe nada; devuelve lo que enviaría (para revisar los textos).
export async function ronda({ simulacro = false, hoy = new Date().toISOString().slice(0, 10), limite = 1000 } = {}) {
  const rutas = (await listar('candidatos/')).filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r)).slice(-limite);
  const fichas = await leerVarias(rutas);
  const informe = { hoy, fichas: fichas.filter(Boolean).length, activo: seguimientoActivo(), whatsapp: waConfigurado() ? 'configurado' : 'whatsapp-sin-configurar', correo: correoConfigurado() ? 'configurado' : 'correo-sin-configurar', tocan: 0, enviados: 0, fallidos: 0, apagados: 0, detalle: [] };
  for (const ficha of fichas) {
    if (!ficha?.id) continue;
    const e = (await leer(rutaEstado(ficha.id))) || nuevoEstado(ficha.id);
    const dec = decidir(ficha, e, hoy);
    if (!dec) continue;
    const msg = componer(ficha, dec, e);
    if (!msg) continue;
    informe.tocan++;
    const fila = { ref: ficha.id.slice(0, 8), tipo: dec.tipo, extra: dec.extra || undefined, canales: [ficha.telefono ? 'whatsapp' : '', ficha.correo ? 'correo' : ''].filter(Boolean) };
    if (simulacro) { informe.detalle.push({ ...fila, plantilla: msg.plantilla, whatsapp: msg.whatsapp, correo: msg.correo }); continue; }
    const destinoPermitido = (ficha.correo && puedeEscribirA(ficha.correo)) || (ficha.telefono && puedeEscribirA(ficha.telefono));
    if (!destinoPermitido) { informe.apagados++; informe.detalle.push({ ...fila, resultado: 'interruptor-apagado' }); continue; }
    const r = await enviarMensaje(ficha, msg);
    // Solo se avanza con envío confirmado; si falló, mañana se reintenta el mismo mensaje.
    e.contactos = [...e.contactos, { fecha: new Date().toISOString(), tipo: dec.tipo, extra: dec.extra || undefined, canal: r.canal, enviado: r.enviado, real: r.real !== false, vacante: msg.vacante || undefined, intentos: r.intentos }].slice(-60);
    await guardar(rutaEstado(ficha.id), e);
    r.enviado ? informe.enviados++ : informe.fallidos++;
    informe.detalle.push({ ...fila, resultado: r.enviado ? `enviado por ${r.canal}` : `falló (${r.intentos.map(i => `${i.canal}: ${i.motivo}`).join('; ') || 'sin canal disponible'})` });
  }
  return informe;
}
