// Luz por WhatsApp. Meta llama aquí con cada mensaje que una persona le escribe a Luz.
// GET: verificación del webhook. POST: mensajes entrantes.
// Usa el mismo cerebro que la web: primera conversación (SISTEMA_CHARLA + orientar), permiso amplio,
// y después la conversación con alguien conocido (conversarConocida), que actualiza su ficha.
// El estado de cada número vive en whatsapp/<número>.json; la ficha, en candidatos/ como en la web.
import { randomUUID } from 'node:crypto';
import { SISTEMA_CHARLA, MODELO_RAPIDO, llamar, orientar, guardar, leer, borrar, listar, sumarHistorial, enlacePersonal } from './_lib/motor.js';
import { conversarConocida } from './_lib/conocida.js';
import { SERVICIO } from './_lib/marca.js';
import { revisarAntes, revisarDespues } from './_lib/salvaguardas.js';
import { firmaValida, enviarTexto, textoDe, mismoNumero } from './_lib/whatsapp.js';
import { POLITICA_VERSION, POLITICA_URL, esMenor } from './_lib/privacidad.js';
import { consultarVeda } from './_lib/veda.js';
import { textoVedaContacto } from './_lib/acompanar.js';

// Entrar al programa ES aceptar el seguimiento semanal (Marvin, 28-nov-2026). Debe caber en un mensaje con botones (máx. 1024 caracteres).
const PERMISO = `¿Quieres entrar al programa de acompañamiento? Funciona porque te acompañamos cada semana (yo y una persona de FUNDESTEAM), y hasta 2 veces por semana si tienes una tarea pendiente o una entrevista. Entrar significa aceptar ese seguimiento: si lo apagas, sales del programa y no podrás volver a entrar durante 3 meses, pero puedes seguir hablando con Luz.
Para eso necesito tu permiso para:
• guardar lo que me cuentas: dónde vives, qué estudias, qué te gusta, qué opinas y cómo te va en el trabajo;
• escribirte o llamarte para el seguimiento semanal;
• proponerte a empresas que buscan a alguien como tú (tus datos solo se comparten si aceptas cada presentación);
• que FUNDESTEAM y la Alcaldía de Panamá vean tu perfil para invitarte a programas, cursos, ferias y encuestas.
Solo guardo casos de personas de 18 años o más. Si escribes «bórrame» borro todo y sales del programa, con la misma regla de 3 meses.
Tus datos: ${POLITICA_URL}
Si tienes 18 años o más y aceptas, responde «Sí, acepto».`;

// Aceptar es entrar al programa (compromiso de seguimiento semanal): solo un «sí» claro. Ojo: \b no sirve con «í» (el botón «Sí, acepto»
// no coincidía), y «ok», «claro» o «va» sueltos no bastan para un compromiso.
const SI = /^\s*(s[ií](?![a-záéíóúñ])|acepto|de acuerdo|dale)/i;
const ACEPTA = t => SI.test(t) && !/\bno\b/i.test(t);

const leerCrudo = req => new Promise((ok, mal) => { let d = ''; req.on('data', c => { d += c; }); req.on('end', () => ok(d)); req.on('error', mal); });

async function fichaPorNumero(num) {
  for (const ruta of (await listar('candidatos/')).slice(-1000)) {
    const f = await leer(ruta);
    if (f?.telefono && mismoNumero(f.telefono, num)) return f;
  }
  return null;
}

// El plan, en mensajes cortos de WhatsApp.
function planEnTexto(r) {
  if (!r.vacantes?.length) return [r.mensaje];
  const partes = [r.mensaje];
  for (const v of r.vacantes.slice(0, 2)) {
    let t = `*${v.cargo}* · ${v.empresa}${v.lugar ? ` (${v.lugar})` : ''}\nHoy cumples ${v.ajuste} % de lo que piden.`;
    if (v.tiene?.length) t += `\n✅ Ya tienes: ${v.tiene.join('; ')}`;
    if (v.le_falta?.length) t += `\n📌 Te falta: ${v.le_falta.join('; ')}`;
    if (v.ruta?.length) t += `\n🛤️ Tu ruta:\n${v.ruta.map(p => `- Semanas ${p.semanas}: ${p.curso?.nombre} (${p.curso?.proveedor}). ${p.que_hace}`).join('\n')}`;
    t += `\nVacante: ${v.enlace}`;
    partes.push(t);
  }
  if (r.siguiente_paso) partes.push(`Tu paso de esta semana: ${r.siguiente_paso}`);
  return partes;
}

async function atender(num, nombrePerfil, texto) {
  const rutaEstado = `whatsapp/${num}.json`;
  let st = await leer(rutaEstado);
  if (!st) {
    const f = await fichaPorNumero(num);
    st = f ? { num, fase: 'conocida', ficha: f.id, mensajes: [] } : { num, fase: 'charla', mensajes: [] };
  }
  const hoy = new Date().toISOString().slice(0, 10);
  st.ultimo_entrante = new Date().toISOString(); // abre la ventana de 24 h de WhatsApp para mensajes libres
  await guardar(rutaEstado, st).catch(() => {}); // se anota aunque después falle el modelo
  st.mensajes = (st.mensajes || []).filter(m => st.fase !== 'conocida' || m.dia === hoy);
  st.mensajes.push({ de: 'yo', texto: texto.slice(0, 1500), dia: hoy });
  const decir = async (t, ops = []) => { st.mensajes.push({ de: 'luz', texto: t, dia: hoy }); await enviarTexto(num, t, ops); };

  if (st.fase === 'conocida') {
    const ruta = `candidatos/${st.ficha}.json`;
    const ficha = await leer(ruta);
    if (!ficha) { st = { num, fase: 'charla', mensajes: [{ de: 'yo', texto, dia: hoy }] }; }
    else {
      const r = await conversarConocida(ficha, ruta, st.mensajes.slice(-16), 'whatsapp');
      await decir(r.texto, r.opciones);
      if (r.borrado) { await borrar(rutaEstado).catch(() => {}); return; }
      st.mensajes = st.mensajes.slice(-16);
      await guardar(rutaEstado, st);
      return;
    }
  }

  if (st.fase === 'permiso') {
    if (!ACEPTA(texto)) {
      await decir('Está bien. No guardé nada tuyo y no te inscribí en el programa ni en el seguimiento. Ya tienes tu plan arriba, y si quieres que te oriente de nuevo sobre otra cosa, escríbeme aquí cuando quieras. Y si cambias de opinión sobre el programa, también.');
      await borrar(rutaEstado).catch(() => {});
      return;
    }
    // Veda de 3 meses (quien salió, o borró sus datos estando inscrita, no vuelve a entrar hasta que venza). Luz sigue orientando.
    const veda = await consultarVeda({ telefono: num });
    if (veda) { await decir(textoVedaContacto(veda.hasta)); await borrar(rutaEstado).catch(() => {}); return; }
    const plan = st.plan || {}, l = plan.lectura || {}, ahora = new Date().toISOString();
    if (esMenor(l.edad)) {
      await decir('Gracias por confiar en mí. Por ahora solo guardo casos de personas de 18 años o más, así que no guardé tu caso. Puedes seguir escribiéndome cuando quieras para buscar vacantes y cursos.');
      await borrar(rutaEstado).catch(() => {});
      return;
    }
    const lista = (x, n) => (Array.isArray(x) ? x : []).map(v => String(v).slice(0, 200)).slice(0, n);
    const ficha = {
      id: randomUUID(), token: randomUUID(), creado: ahora, actualizado: ahora,
      nombre: String(nombrePerfil || 'Amiga o amigo de Luz').slice(0, 60), correo: '', telefono: num, canal: 'whatsapp',
      permisos: { amplio: true, seguimiento: true, compromiso_semanal: true, presentaciones: true, programas: true, texto: 'v2-compromiso-semanal-whatsapp', fecha: ahora, politica: POLITICA_VERSION, mayor_de_edad: true },
      programa: { estado: 'inscrito', desde: ahora },
      conversacion: st.mensajes.map(m => `${m.de === 'luz' ? 'Luz' : 'Persona'}: ${m.texto}`).join('\n').slice(0, 4000),
      resumen: String(l.resumen || '').slice(0, 400), edad: String(l.edad || '').slice(0, 20), estudios: String(l.estudios || '').slice(0, 200),
      experiencia: lista(l.experiencia, 8), habilidades: lista(l.habilidades, 12), intereses: lista(l.intereses, 10),
      opiniones: lista(l.opiniones, 10).map(t => ({ fecha: ahora, texto: t })), metas: lista(l.metas, 6), condiciones: lista(l.condiciones, 6),
      zona: String(l.zona || '').slice(0, 60), empleo: { estado: 'buscando', donde: '', cargo: '', desde: '' }, charlas: [],
      vacantes: (plan.vacantes || []).slice(0, 3).map(v => ({ id: v.id, cargo: v.cargo, empresa: v.empresa, ajuste: v.ajuste, le_falta: v.le_falta, ruta: (v.ruta || []).map(p => ({ semanas: p.semanas, curso: p.curso?.nombre, proveedor: p.curso?.proveedor })) })),
      siguiente_paso: String(plan.siguiente_paso || '').slice(0, 400),
      seguimientos: [], proximo_seguimiento: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
    };
    await guardar(`candidatos/${ficha.id}.json`, ficha);
    await sumarHistorial('en_seguimiento').catch(() => {});
    const nombre = ficha.nombre.split(' ')[0];
    await decir(`Listo, ${nombre}. Ya estás en el programa: te escribo por aquí cada semana para ver cómo vas con tu ruta (y hasta 2 veces por semana si tienes una tarea pendiente o una entrevista), y una persona de FUNDESTEAM también te acompaña. Si algún día quieres parar el seguimiento, dímelo y te explico. Si quieres verlo todo en la web, este enlace es solo tuyo: ${enlacePersonal(ficha)}`);
    await guardar(rutaEstado, { num, fase: 'conocida', ficha: ficha.id, mensajes: [] });
    return;
  }

  // Primera conversación.
  const suyos = st.mensajes.filter(m => m.de === 'yo');
  if (suyos.length === 1) await sumarHistorial('conversaciones').catch(() => {});
  const transcripcion = st.mensajes.map(m => `${m.de === 'luz' ? 'Luz' : 'Persona'}: ${m.texto}`).join('\n');
  let paso = { accion: 'orientar' };
  const alto = revisarAntes(texto);
  if (alto) { await decir(alto.texto); st.mensajes = st.mensajes.slice(-16); await guardar(rutaEstado, st); return; }
  if (suyos.length < 4) paso = revisarDespues(texto, await llamar(MODELO_RAPIDO, SISTEMA_CHARLA + `\nEstás hablando por WhatsApp: si es el primer mensaje, preséntate en una frase como Luz, la orientadora de empleo de ${SERVICIO}.`, transcripcion, 500));
  if (paso.accion !== 'orientar') {
    await decir(paso.texto, paso.opciones || []);
    st.mensajes = st.mensajes.slice(-16);
    await guardar(rutaEstado, st);
    return;
  }
  await enviarTexto(num, 'Dame unos segundos: estoy comparando tu perfil con las vacantes reales de Empleo 2.0.');
  const r = await orientar(suyos.map(m => m.texto).join('\n'));
  await sumarHistorial('planes').catch(() => {});
  for (const t of planEnTexto(r)) await decir(t);
  st.plan = { lectura: r.lectura, vacantes: r.vacantes, siguiente_paso: r.siguiente_paso };
  // Si su número está en veda no se le muestra el compromiso: se le explica desde cuándo puede entrar y se sigue orientando.
  const veda = await consultarVeda({ telefono: num });
  if (veda) { await decir(textoVedaContacto(veda.hasta)); await borrar(rutaEstado).catch(() => {}); return; }
  st.fase = 'permiso';
  await decir(PERMISO, ['Sí, acepto', 'No, gracias']);
  await guardar(rutaEstado, st);
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && process.env.WA_VERIFY_TOKEN && q['hub.verify_token'] === process.env.WA_VERIFY_TOKEN) return res.status(200).send(q['hub.challenge']);
    return res.status(403).send('no');
  }
  if (req.method !== 'POST') return res.status(405).end();
  const crudo = await leerCrudo(req);
  // Sin WA_APP_SECRET no hay forma de saber que el mensaje viene de Meta: no se procesa como real.
  if (!process.env.WA_APP_SECRET) { console.warn('WhatsApp: llegó un POST pero falta WA_APP_SECRET; no se procesa'); return res.status(200).json({ ok: true, procesado: false, motivo: 'falta-WA_APP_SECRET' }); }
  if (!firmaValida(req, crudo)) return res.status(401).end();
  let b; try { b = JSON.parse(crudo || '{}'); } catch { return res.status(400).end(); }

  for (const e of b.entry || []) for (const c of e.changes || []) {
    const v = c.value || {};
    const nombres = Object.fromEntries((v.contacts || []).map(x => [x.wa_id, x.profile?.name]));
    for (const m of v.messages || []) {
      const num = String(m.from || '').replace(/\D/g, '');
      if (!num) continue;
      // Meta reintenta si tardamos: cada mensaje se atiende una sola vez.
      if (await leer(`whatsapp/vistos/${m.id}.json`)) continue;
      await guardar(`whatsapp/vistos/${m.id}.json`, { fecha: new Date().toISOString() });
      const texto = textoDe(m);
      try {
        if (!texto) await enviarTexto(num, 'Por ahora solo leo mensajes de texto. ¿Me lo escribes?');
        else await atender(num, nombres[m.from], texto);
      } catch (err) {
        console.error(err);
        await enviarTexto(num, 'Se me complicó algo de mi lado. Escríbeme de nuevo en un minuto, por favor.').catch(() => {});
      }
    }
  }
  return res.status(200).json({ ok: true });
}
