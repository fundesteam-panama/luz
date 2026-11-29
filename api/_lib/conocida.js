// Conversación de Luz con alguien que ya acompaña: la usan el enlace personal (novedades.js) y WhatsApp.
// Luz la reconoce, conversa y actualiza lo que sabe; si la persona lo pide, borra su ficha (y con ella sale del programa).
// Quien está en el programa no puede apagar el seguimiento sin salir: «no más» → Luz explica y pide confirmación.
import { PRINCIPIOS, MODELO_RAPIDO, llamar, guardar, leer, sumarHistorial } from './motor.js';
import { borrarTodo } from './privacidad.js';

// «bórrame»: se cumple al instante, sin depender de que el modelo lo entienda.
export const BORRAME = /^\s*(b[oó]rrame|borra(r)? (todo|mis datos|lo que sabes de m[ií])|elimina(r)? (mis datos|todo)|quiero que me borres)\s*[.!]*\s*$/i;
import { revisarAntes, revisarDespues } from './salvaguardas.js';
import { NO_MAS, anotarRespuesta, rutaEstado, respuestaSalida, salidaPendiente, pedirSalida, cancelarSalida, salirDelPrograma, textoPreguntaSalir, textoSalio, textoSigue,
  quiereVolver, respuestaReingreso, reingresoPendiente, pedirReingreso, cancelarReingreso, volverAlPrograma, textoCompromiso, textoReingreso, textoSigueFuera, evaluarVuelta, textoVeda } from './acompanar.js';
import { fechaLarga } from './veda.js';

const SISTEMA_NOVEDADES = `${PRINCIPIOS}

Una persona que ya acompañas vuelve a hablar contigo. Recibes lo que sabes de ella (su ficha) y la conversación de hoy.
Conversa como alguien que la conoce: menciona su meta o su ruta cuando venga al caso, pregúntale cómo le va, qué le ha gustado, qué opina. Máximo 1 o 2 preguntas por mensaje, de 1 a 3 frases.
Si cuenta que consiguió trabajo, felicítala y pregúntale dónde, en qué cargo y si la ruta le sirvió. Si lo perdió o no le gusta, acompáñala y ofrece buscar de nuevo.
Si pide que la borres (borrar sus datos), confírmalo con respeto y marca "borrar": true; borrar sus datos también la saca del programa.
El programa funciona porque la acompañas cada semana: entrar al programa es aceptar ese seguimiento, y quien lo apaga sale del programa. Quien sale no puede volver a entrar durante 3 meses (sigues orientándola si te escribe). Si dice que ya no quiere mensajes, que pares, pauses o bajes el seguimiento, o que le escribes mucho, NO lo aceptes ni digas «listo»: marca "parar": true y deja "texto" vacío (el sistema le explica con calidez qué significa y le pide confirmación).
Anota SOLO lo nuevo que dijo hoy, sin inventar.
Devuelve SOLO JSON: {"texto": "tu mensaje",
 "opciones": ["hasta 3 respuestas cortas sugeridas, o lista vacía"],
 "actualizar": {"empleo": null | {"estado": "buscando" | "empleado" | "estudiando", "donde": "empresa o lugar", "cargo": "...", "desde": "fecha AAAA-MM-DD calculada con la fecha de hoy, o cadena vacía"},
   "zona": "", "intereses": [], "opiniones": [], "metas": [], "condiciones": [], "habilidades": []},
 "tema": "empleo" | "salud" | "emergencia" | "otro",
 "borrar": false, "parar": false}`;

// hasta: fecha desde la que puede volver a entrar al programa (veda de 3 meses; solo queda una huella cifrada de su contacto, sin datos).
const TEXTO_BORRADO = (n, hasta) => `Listo, ${n}. Borré todo lo que sabía de ti: tu caso, tu hoja de vida si la habías guardado y tu seguimiento. Al borrar tus datos sales del programa${hasta ? ` y podrás volver a entrar a partir del ${fechaLarga(hasta)}` : ''}; mientras tanto puedes seguir hablando con Luz cuando quieras, y yo te sigo orientando.`;
const unir =(a = [], b = [], n = 12) => [...new Set([...a, ...(Array.isArray(b) ? b : []).map(x => String(x).slice(0, 200))])].slice(-n);


// mensajes: [{de: 'luz'|'yo', texto}]. Devuelve {texto, opciones, borrado}.
export async function conversarConocida(ficha, ruta, mensajes, canal = 'web') {
  const nombre = ficha.nombre.split(' ')[0];
  const conocida = { nombre: ficha.nombre, resumen: ficha.resumen, zona: ficha.zona, metas: ficha.metas, intereses: ficha.intereses, condiciones: ficha.condiciones, empleo: ficha.empleo, ruta: ficha.vacantes?.[0]?.ruta, siguiente_paso: ficha.siguiente_paso };
  const transcripcion = mensajes.map(m => `${m.de === 'luz' ? 'Luz' : nombre}: ${m.texto}`).join('\n');
  const ultimo = [...mensajes].reverse().find(m => m.de === 'yo')?.texto || '';
  // El estado del seguimiento vive aparte de la ficha. «Está en el programa» = aceptó el compromiso semanal y no ha salido.
  const estado = await leer(rutaEstado(ficha.id));
  const enPrograma = Boolean(ficha.permisos?.seguimiento) && ficha.programa?.estado !== 'salio' && !estado?.baja;
  // Volver al programa: quien salió y dice que quiere volver ve otra vez el mismo compromiso; si acepta, queda inscrita con fecha nueva.
  const salio = ficha.programa?.estado === 'salio' || Boolean(estado?.baja);
  if (salio && reingresoPendiente(estado)) {
    const resp = respuestaReingreso(ultimo);
    if (resp === 'acepta') {
      const v = await evaluarVuelta(ficha);
      if (!v.puede) { await cancelarReingreso(ficha); return { texto: textoVeda(nombre, v.hasta), opciones: [] }; }
      await volverAlPrograma(ficha, canal); return { texto: textoReingreso(nombre), opciones: [] };
    }
    await cancelarReingreso(ficha);
    if (resp === 'no') return { texto: textoSigueFuera(nombre), opciones: [] };
  }
  if (salio && quiereVolver(ultimo)) {
    // Antes de los 90 días de la salida: Luz explica con cariño desde cuándo puede volver y la sigue orientando.
    const v = await evaluarVuelta(ficha);
    if (!v.puede) return { texto: textoVeda(nombre, v.hasta), opciones: [] };
    await pedirReingreso(ficha);
    return { texto: textoCompromiso(nombre), opciones: ['Sí, acepto', 'No, gracias'] };
  }
  // Pidió salir en un mensaje anterior y falta su confirmación: solo un «sí» claro la saca; ante cualquier duda sigue en el programa.
  if (enPrograma && salidaPendiente(estado)) {
    const resp = respuestaSalida(ultimo);
    if (resp === 'salir') { const e2 = await salirDelPrograma(ficha, canal); return { texto: textoSalio(nombre, e2.veda_hasta), opciones: [], baja: true }; }
    await cancelarSalida(ficha);
    if (resp === 'seguir') return { texto: textoSigue(nombre), opciones: [] };
  }
  // «Quiero parar» («no más», «stop»…): para quien está en el programa NO se cumple al instante. Luz explica con calidez que eso
  // es salir del programa y pide confirmación. Borrar sus datos («bórrame», abajo) sí es inmediato y también la saca del programa.
  if (NO_MAS.test(ultimo)) {
    if (!enPrograma) return { texto: `Listo, ${nombre}: ya no estás en el programa y no te escribo. Puedes seguir hablando con Luz cuando quieras. Si prefieres que borre todo lo que sé de ti, dime «bórrame».`, opciones: [], baja: true };
    await pedirSalida(ficha);
    return { texto: textoPreguntaSalir(nombre), opciones: ['Sí, quiero salir', 'No, sigo'] };
  }
  if (BORRAME.test(ultimo)) {
    const r = await borrarTodo(ficha, canal === 'whatsapp' ? 'persona-whatsapp' : 'persona-web');
    await sumarHistorial('en_seguimiento', -1).catch(() => {});
    return { texto: TEXTO_BORRADO(nombre, r.veda_hasta || (await evaluarVuelta(ficha)).hasta), opciones: [], borrado: true };
  }
  const alto = revisarAntes(ultimo);
  if (alto) return { texto: alto.texto, opciones: [] };
  const r0 = await llamar(MODELO_RAPIDO, SISTEMA_NOVEDADES, JSON.stringify({ hoy: new Date().toISOString().slice(0, 10), ficha: conocida, conversacion_de_hoy: transcripcion }), 700);
  const r = revisarDespues(ultimo, r0);

  if (r.borrar === true) {
    const r2 = await borrarTodo(ficha, canal === 'whatsapp' ? 'persona-whatsapp' : 'persona-web');
    await sumarHistorial('en_seguimiento', -1).catch(() => {});
    return { texto: TEXTO_BORRADO(nombre, r2.veda_hasta || (await evaluarVuelta(ficha)).hasta), opciones: [], borrado: true };
  }
  // El modelo entendió que quiere parar el seguimiento con otras palabras: misma explicación y misma confirmación.
  if (r.parar === true && enPrograma) {
    await pedirSalida(ficha);
    return { texto: textoPreguntaSalir(nombre), opciones: ['Sí, quiero salir', 'No, sigo'] };
  }

  const u = r.actualizar || {}, ahora = new Date().toISOString();
  if (u.empleo?.estado && ['buscando', 'empleado', 'estudiando'].includes(u.empleo.estado)) {
    const antes = ficha.empleo?.estado;
    ficha.empleo = { ...ficha.empleo, ...Object.fromEntries(Object.entries(u.empleo).map(([k, v]) => [k, String(v || '').slice(0, 120)])), actualizado: ahora };
    if (u.empleo.estado === 'empleado' && antes !== 'empleado') {
      await sumarHistorial('contrataciones').catch(() => {});
      await anotarRespuesta(ficha.id, 'empleado', canal).catch(() => {});
    }
  }
  if (u.zona) ficha.zona = String(u.zona).slice(0, 60);
  ficha.intereses = unir(ficha.intereses, u.intereses, 12);
  ficha.metas = unir(ficha.metas, u.metas, 8);
  ficha.condiciones = unir(ficha.condiciones, u.condiciones, 8);
  ficha.habilidades = unir(ficha.habilidades, u.habilidades, 15);
  ficha.opiniones = [...(ficha.opiniones || []), ...(u.opiniones || []).map(t => ({ fecha: ahora, texto: String(t).slice(0, 300) }))].slice(-20);
  // Se guarda la charla del día: la última versión reemplaza a la de la misma fecha.
  const dia = ahora.slice(0, 10);
  ficha.charlas = [...(ficha.charlas || []).filter(c => c.fecha !== dia), { fecha: dia, texto: `${transcripcion}\nLuz: ${r.texto}`.slice(-4000) }].slice(-10);
  ficha.actualizado = ahora;
  await guardar(ruta, ficha);
  return { texto: r.texto, opciones: (r.opciones || []).slice(0, 3) };
}
