// Prueba de la cadencia del seguimiento (28-nov-2026). No usa red, ni modelo, ni datos reales: simula 150 días con decidir().
// Reglas que comprueba: (1) nadie pasa más de 7 días sin contacto; (2) nadie recibe más de 2 contactos en cualquier ventana
// de 7 días; (3) con tarea pendiente o entrevista hay segundo contacto; (4) quien salió del programa no recibe nada;
// (5) quien consiguió empleo no recibe seguimiento semanal (solo las mediciones a los 3 y 6 meses);
// (6) quien salió y vuelve al programa recibe seguimiento otra vez, con fecha nueva y las mismas reglas;
// (7) veda de 3 meses: quien sale no puede volver antes de 90 días (día 30 se rechaza, día 91 se acepta), tampoco si borró sus datos
//     (la veda sobrevive al borrado con una huella cifrada del teléfono o correo y las fechas, sin nada más) y se borra sola al vencer.
// Correr: node pruebas/cadencia.mjs
import { decidir, aplicarReingreso, quiereVolver, respuestaReingreso, respuestaSalida, evaluarVuelta, textoVedaContacto, textoSalio, MAX_SIN_CONTACTO, MAX_POR_SEMANA } from '../api/_lib/acompanar.js';
import * as veda from '../api/_lib/veda.js';

const DIA = 864e5;
const suma = (f, n) => new Date(Date.parse(f) + n * DIA).toISOString().slice(0, 10);
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DIA);
const INICIO = '2026-12-01';
let fallos = 0;
const ok = (cond, msg) => { if (!cond) { fallos++; console.log('  FALLA:', msg); } };

// perfil: {tarea, creadoHaceDias, falla(n)->bool, respuestas:[{dia, valor}], empleoDia, salioDia}
function simular(nombre, perfil, total = 150) {
  const creado = suma(INICIO, -(perfil.creadoHaceDias || 0));
  const ficha = { id: nombre, creado, actualizado: creado, permisos: { seguimiento: true }, empleo: { estado: 'buscando' },
    siguiente_paso: perfil.tarea === false ? '' : 'terminar el curso de redes', vacantes: perfil.tarea === false ? [{ ruta: [] }] : [{ ruta: [{ curso: 'x' }] }] };
  const e = { contactos: [], respuestas: [], baja: null };
  const enviados = []; let intentos = 0, ultimaFalla = -9;
  for (let d = 0; d < total; d++) {
    const hoy = suma(INICIO, d);
    for (const r of (perfil.respuestas || [])) if (r.dia === d) e.respuestas.push({ fecha: hoy + 'T10:00:00.000Z', valor: r.valor, canal: 'whatsapp' });
    if (perfil.empleoDia === d) { ficha.empleo = { estado: 'empleado', desde: hoy }; }
    if (perfil.reingresoDia === d) aplicarReingreso(ficha, e, hoy + 'T10:00:00.000Z');
    if (perfil.salioDia === d) { e.baja = { fecha: hoy, canal: 'whatsapp' }; ficha.programa = { estado: 'salio' }; }
    const dec = decidir(ficha, e, hoy);
    if (!dec) continue;
    intentos++;
    const falla = perfil.falla && perfil.falla(intentos) && d - ultimaFalla > 1; // nunca dos días seguidos
    if (falla) { ultimaFalla = d; e.contactos.push({ fecha: hoy + 'T14:00:00.000Z', tipo: dec.tipo, extra: dec.extra, enviado: false, real: true }); continue; }
    e.contactos.push({ fecha: hoy + 'T14:00:00.000Z', tipo: dec.tipo, extra: dec.extra, enviado: true, real: true });
    enviados.push({ d, hoy, tipo: dec.tipo, extra: Boolean(dec.extra) });
  }
  return { ficha, enviados, creado };
}

function revisar(nombre, r, { desde = 0, hasta = 150, esperaSegundo = null } = {}) {
  const lista = r.enviados.filter(c => c.d >= desde && c.d < hasta && c.tipo !== 'tres_meses');
  let maxGap = 0, maxVentana = 0;
  for (let i = 1; i < lista.length; i++) maxGap = Math.max(maxGap, lista[i].d - lista[i - 1].d);
  for (const c of lista) maxVentana = Math.max(maxVentana, lista.filter(x => x.d <= c.d && c.d - x.d <= 6).length);
  const extras = lista.filter(c => c.extra).length;
  const porSemana = lista.length / ((hasta - desde) / 7);
  console.log(`${nombre.padEnd(30)} contactos=${String(lista.length).padStart(3)} · promedio ${porSemana.toFixed(2)}/sem · máx. hueco ${maxGap} d · máx. en 7 d ${maxVentana} · segundos contactos ${extras}`);
  ok(maxGap <= MAX_SIN_CONTACTO, `${nombre}: un hueco de ${maxGap} días (máximo ${MAX_SIN_CONTACTO})`);
  ok(maxVentana <= MAX_POR_SEMANA, `${nombre}: ${maxVentana} contactos en 7 días (máximo ${MAX_POR_SEMANA})`);
  ok(lista.length > 0, `${nombre}: ningún contacto`);
  if (esperaSegundo === true) ok(extras > 0, `${nombre}: debía haber segundo contacto`);
  if (esperaSegundo === false) ok(extras === 0, `${nombre}: no debía haber segundo contacto`);
  return lista;
}

console.log('Cadencia del seguimiento (150 días simulados)');
revisar('con tarea pendiente', simular('a', {}), { esperaSegundo: true });
revisar('sin tarea pendiente', simular('b', { tarea: false }), { esperaSegundo: false });
revisar('con tarea, caso de hace 40 días', simular('c', { creadoHaceDias: 40 }), { esperaSegundo: true });
revisar('con tarea, 1 de cada 3 envíos falla', simular('d', { falla: n => n % 3 === 0 }), { esperaSegundo: true });
revisar('sin tarea, 1 de cada 2 envíos falla', simular('e', { tarea: false, falla: n => n % 2 === 0 }));
const ent = simular('f', { respuestas: [{ dia: 10, valor: 'entrevista' }] });
revisar('cuenta que tiene entrevista', ent, { esperaSegundo: true });
const pregunta = ent.enviados.find(c => c.tipo === 'como_te_fue');
ok(pregunta && pregunta.d - 10 <= 4, `la entrevista se pregunta a más tardar 4 días después (fue ${pregunta ? pregunta.d - 10 : 'nunca'})`);
revisar('cuenta que ya postuló', simular('g', { respuestas: [{ dia: 5, valor: 'postule' }] }));

// Salió del programa el día 20: nada después.
const sal = simular('h', { salioDia: 20 });
revisar('sale del programa (días 0-19)', sal, { hasta: 20 });
ok(sal.enviados.every(c => c.d < 20), 'salió del programa y le siguieron escribiendo');
console.log(`${'sale del programa día 20'.padEnd(30)} contactos después de salir: ${sal.enviados.filter(c => c.d >= 20).length}`);

// Consiguió empleo el día 20: termina el seguimiento semanal; quedan las mediciones a los 3 meses (día 110) y a los 6 meses (día 200).
const emp = simular('i', { empleoDia: 20 }, 260);
revisar('consigue empleo (días 0-19)', emp, { hasta: 20 });
const despues = emp.enviados.filter(c => c.d >= 20);
ok(despues.length === 2 && despues[0].tipo === 'tres_meses' && despues[0].d === 110 && despues[1].tipo === 'seis_meses' && despues[1].d === 200, `tras el empleo solo debían salir las mediciones a los 3 y 6 meses (salió: ${despues.map(c => c.tipo + '@' + c.d)})`);
console.log(`${'consigue empleo día 20'.padEnd(30)} después: ${despues.map(c => `${c.tipo} (día ${c.d})`).join(', ') || 'nada'}`);

// Se enciende tarde: empleada hace 300 días y nunca se le preguntó → solo la medición de 6 meses.
const tarde = decidir({ id: 't', creado: INICIO, permisos: { seguimiento: true }, empleo: { estado: 'empleado', desde: suma(INICIO, -300) } }, { contactos: [], respuestas: [] }, INICIO);
ok(tarde?.tipo === 'seis_meses', 'empleada hace 300 días debía recibir solo la medición de 6 meses');

// Volver al programa: salió el día 20, vuelve el día 111 (pasada la veda de 90 días) con fecha nueva; después, las mismas reglas.
const vol = simular('j', { salioDia: 20, reingresoDia: 111 }, 260);
ok(vol.enviados.filter(c => c.d >= 20 && c.d < 111).length === 0, 'fuera del programa (días 20-110) no debía salir nada');
ok(vol.enviados.some(c => c.d >= 111 && c.d <= 113), 'tras volver, el seguimiento debía reanudarse en 2 días como máximo');
revisar('vuelve al programa (días 111-259)', vol, { desde: 111, hasta: 260, esperaSegundo: true });
ok(vol.ficha.programa.estado === 'inscrito' && vol.ficha.programa.reingreso === true && vol.ficha.programa.desde.startsWith(suma(INICIO, 111)), 'la ficha debía quedar inscrita con fecha nueva');

// Frases: volver al programa y salir/aceptar (sin red).
for (const t of ['quiero volver al programa', 'Quiero volver al seguimiento', 'me gustaría retomar el programa', 'quiero reingresar al programa']) ok(quiereVolver(t), `debía entender que quiere volver: «${t}»`);
for (const t of ['no más', 'hola', 'quiero volver a casa', 'cuál es mi paso']) ok(!quiereVolver(t), `no debía entender que quiere volver: «${t}»`);
ok(respuestaReingreso('Sí, acepto') === 'acepta' && respuestaReingreso('si') === 'acepta' && respuestaReingreso('No, gracias') === 'no' && respuestaReingreso('no sé si acepto') === 'no' && respuestaReingreso('claro que no') === null && respuestaReingreso('ok') === null, 'respuestaReingreso');
ok(respuestaSalida('Sí, quiero salir') === 'salir' && respuestaSalida('no más') === 'salir' && respuestaSalida('No, sigo') === 'seguir' && respuestaSalida('claro que no quiero salir') === null && respuestaSalida('Sí, sigo') === null, 'respuestaSalida');

// ---------- Veda de 3 meses (sin red: el almacén es un Map en memoria) ----------
const memoria = new Map();
veda.almacen.leer = async r => (memoria.has(r) ? JSON.parse(memoria.get(r)) : null);
veda.almacen.guardar = async (r, o) => { memoria.set(r, JSON.stringify(o)); };
veda.almacen.borrar = async r => { memoria.delete(r); };
veda.almacen.listar = async p => [...memoria.keys()].filter(k => k.startsWith(p));
const T0 = Date.parse('2026-12-01T15:00:00.000Z');
const enDias = n => T0 + n * DIA;

// Salir → volver el día 30 (rechaza) → volver el día 91 (acepta).
const salida = { id: 'v1', telefono: '6000-0001', correo: 'Ana@Ejemplo.com', programa: { estado: 'salio', fecha: new Date(T0).toISOString() }, permisos: { seguimiento: true } };
const reg = await veda.registrarVeda(salida, T0);
ok(reg && Date.parse(reg.hasta) === enDias(90), 'la veda debía durar 90 días desde la salida');
const d30 = await evaluarVuelta(salida, enDias(30));
ok(d30.puede === false && Date.parse(d30.hasta) === enDias(90), 'día 30: debía rechazar y decir hasta cuándo');
ok((await evaluarVuelta(salida, enDias(89))).puede === false, 'día 89: todavía en veda');
ok((await evaluarVuelta(salida, enDias(91))).puede === true, 'día 91: debía aceptar');
console.log(`veda: salir -> día 30 rechaza (hasta ${veda.fechaLarga(d30.hasta)}) -> día 91 acepta`);
console.log('  texto de salida:', textoSalio('Ana', d30.hasta));

// El registro no guarda datos: solo salida y hasta; la clave es una huella de 64 caracteres sin el teléfono ni el correo.
const claves = [...memoria.keys()];
ok(claves.length === 2 && claves.every(k => /^veda\/[0-9a-f]{64}\.json$/.test(k)), 'debía haber 2 registros (teléfono y correo) con nombre de huella');
ok([...memoria.values()].every(v => Object.keys(JSON.parse(v)).sort().join() === 'hasta,salida'), 'el registro solo debía tener salida y hasta');
ok(![...memoria.keys(), ...memoria.values()].some(x => /60000001|ana|ejemplo/i.test(x)), 'el registro no debía contener el teléfono ni el correo');
ok(veda.huellaDe('+507 6000-0001') === veda.huellaDe('60000001') && veda.huellaDe('ANA@ejemplo.com ') === veda.huellaDe('ana@ejemplo.com'), 'el mismo contacto en otro formato debía dar la misma huella');
ok(veda.huellaDe('60000001', 'otra-clave') !== veda.huellaDe('60000001'), 'otra clave debía dar otra huella');
ok(veda.huellaDe('60000001', '') === null, 'sin secreto no se puede calcular la huella');

// «bórrame» estando inscrita → la ficha desaparece, la veda queda → volver con el mismo teléfono el día 30 (rechaza), el 91 (acepta).
memoria.clear();
const inscrita = { id: 'v2', telefono: '+507 6000-0002', permisos: { seguimiento: true }, programa: { estado: 'inscrito' } };
await veda.registrarVeda(inscrita, T0); // lo que hace borrarTodo antes de borrar
for (const k of Object.keys(inscrita)) delete inscrita[k]; // la ficha ya no existe
const nueva = { telefono: '60000002' };
const b30 = await veda.consultarVeda(nueva, enDias(30));
ok(b30 && Date.parse(b30.hasta) === enDias(90), 'después de «bórrame», el día 30 con el mismo teléfono debía rechazar');
ok(/a partir del/.test(textoVedaContacto(b30.hasta)) && textoVedaContacto(b30.hasta).includes(veda.fechaLarga(b30.hasta)), 'el rechazo debía decir desde qué fecha');
ok(await veda.consultarVeda(nueva, enDias(91)) === null, 'después de «bórrame», el día 91 debía aceptar');
ok(await veda.consultarVeda({ telefono: '60000099' }, enDias(30)) === null, 'otro teléfono no debía estar en veda');
// No se alarga si vuelve a salir dentro de la veda.
await veda.registrarVeda(nueva, enDias(10));
ok(Date.parse((await veda.consultarVeda(nueva, enDias(30))).hasta) === enDias(90), 'una segunda salida dentro de la veda no debía alargarla');

// Se borra sola al vencer (revisión diaria).
const p89 = await veda.purgarVeda({ ahora: enDias(89) });
ok(p89.vencidos === 0 && memoria.size === 1, 'día 89: no debía borrar todavía');
const p91 = await veda.purgarVeda({ ahora: enDias(91) });
ok(p91.vencidos === 1 && memoria.size === 0, 'día 91: debía borrar el registro vencido');
console.log('veda: «bórrame» -> mismo teléfono día 30 rechaza, día 91 acepta; el registro vencido se borra solo');

// Sin el compromiso (permisos.seguimiento falso) no hay seguimiento.
ok(decidir({ id: 'x', creado: INICIO, permisos: {} }, { contactos: [], respuestas: [] }, suma(INICIO, 5)) === null, 'sin compromiso de seguimiento no debe salir nada');

console.log(fallos ? `\n${fallos} FALLA(S)` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
