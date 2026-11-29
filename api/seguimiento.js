// La persona le pide a Luz que la acompañe y entra al programa: acepta el SEGUIMIENTO SEMANAL de Luz (y de una persona de
// FUNDESTEAM) —quien lo apaga sale del programa—, que Luz la conozca, la proponga a empresas y que FUNDESTEAM y la Alcaldía
// le escriban sobre programas. Si no acepta, no se guarda nada ni se la inscribe. Luz guarda su ficha en su
// memoria privada, le escribe el primer correo con su enlace personal y revisa si alguna empresa ya busca a alguien así.
import { randomUUID } from 'node:crypto';
import { FIRMA } from './_lib/marca.js';
import { medir } from './_lib/alertas.js';
import { seguimientoActivo } from './_lib/correo.js';
import { registrarSesion, limpiarOrigen } from './_lib/medicion.js';
import { POLITICA_VERSION, esMenor } from './_lib/privacidad.js';
import { consultarVeda } from './_lib/veda.js';
import { textoVedaContacto } from './_lib/acompanar.js';
import { PRINCIPIOS, MODELO_RAPIDO, MODELO_BUENO, llamar, guardar, leer, listar, sumarHistorial, enviarCorreo, enlacePersonal, permitido, cuerpo } from './_lib/motor.js';

const SISTEMA_CORREO = `${PRINCIPIOS}

Escribe el PRIMER correo de seguimiento para una persona que acaba de pedirte que la acompañes. Debe:
- saludarla por su nombre y recordarle, en una frase, su meta con sus propias palabras;
- decirle cuál es el primer paso de su ruta esta semana (curso concreto) y por qué;
- decirle que le vuelves a escribir mañana para ver cómo va, y después cada semana (hasta dos veces por semana si tiene una tarea pendiente o una entrevista), y que una persona de FUNDESTEAM también la acompaña;
- recordarle con calidez, sin amenazas, que el programa funciona porque la acompañan cada semana: si apaga el seguimiento, sale del programa y no puede volver a entrar durante 3 meses, pero puede seguir hablando contigo cuando quiera.
Máximo 140 palabras, cálido, sin promesas de empleo. Firma: «${FIRMA}, Alcaldía de Panamá».
Devuelve SOLO JSON: {"asunto": "...", "cuerpo": "..."}`;

const SISTEMA_ALERTA = `${PRINCIPIOS}

Una empresa te pidió talento y acaba de registrarse una persona nueva. Decide si esta persona encaja con la búsqueda Y si está lista o casi lista. Sé exigente: tu reputación depende de no presentar a quien no está listo.
Devuelve SOLO JSON: {"encaja": true|false, "listo": "hoy" | "en N semanas" | "no", "razon": "una frase"}`;

const correoValido = c => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 10)) return res.status(429).json({ error: 'Demasiados intentos. Intenta más tarde.' });
  const b = cuerpo(req);
  const nombre = String(b.nombre || '').trim().slice(0, 60);
  const correo = String(b.correo || '').trim().toLowerCase().slice(0, 120);
  const telefono = String(b.telefono || '').replace(/[^\d+ -]/g, '').trim().slice(0, 20);
  const telValido = telefono.replace(/\D/g, '').length >= 8;
  // Para acompañarle hace falta al menos un canal: WhatsApp (preferido) o correo.
  if (!nombre || (correo && !correoValido(correo)) || (!correo && !telValido)) return res.status(400).json({ error: 'Escribe tu nombre y tu WhatsApp o un correo válido, para poder escribirte.' });
  if (telefono && !telValido) return res.status(400).json({ error: 'Revisa tu número de WhatsApp: debe tener al menos 8 dígitos.' });
  if (!(b.acepta || b.acepta_seguimiento)) return res.status(400).json({ error: 'Para entrar al programa necesito que aceptes el seguimiento semanal de Luz.' });

  const plan = b.plan || {}, l = plan.lectura || {};
  // Solo se guardan casos de personas de 18 años o más (política de privacidad, versión 2026-11-24).
  // La persona lo confirma en el formulario; si en la conversación dijo una edad menor, tampoco se guarda.
  if (b.mayor_de_edad !== true || esMenor(l.edad)) return res.status(400).json({ error: 'Por ahora solo guardo casos de personas de 18 años o más. Puedes seguir usando Luz sin guardar nada.', menor: true });
  // Veda de 3 meses: quien salió del programa (o borró sus datos estando inscrita) no puede volver a entrar hasta que venza.
  // Se mira por una huella cifrada del teléfono o correo (veda.js); Luz sigue orientándola, solo no la inscribe.
  const veda = await consultarVeda({ telefono, correo });
  if (veda) return res.status(400).json({ error: textoVedaContacto(veda.hasta), veda: true, hasta: veda.hasta });
  const lista = (x, n) => (Array.isArray(x) ? x : []).map(v => String(v).slice(0, 200)).slice(0, n);
  const ahora = new Date().toISOString();
  const ficha = {
    id: randomUUID(), token: randomUUID(), creado: ahora, actualizado: ahora, nombre, correo, telefono, origen: limpiarOrigen(b.sesion?.origen),
    // Una sola casilla: entrar al programa es aceptar el seguimiento semanal, con cada uso dicho en claro.
    permisos: { amplio: true, seguimiento: true, compromiso_semanal: true, presentaciones: true, programas: true, texto: 'v2-compromiso-semanal', fecha: ahora, politica: POLITICA_VERSION, mayor_de_edad: true },
    programa: { estado: 'inscrito', desde: ahora },
    conversacion: String(b.conversacion || '').slice(0, 4000),
    resumen: String(l.resumen || '').slice(0, 400),
    edad: String(l.edad || '').slice(0, 20),
    estudios: String(l.estudios || '').slice(0, 200),
    experiencia: lista(l.experiencia, 8),
    habilidades: lista(l.habilidades, 12),
    intereses: lista(l.intereses, 10),
    opiniones: lista(l.opiniones, 10).map(texto => ({ fecha: ahora, texto })),
    metas: lista(l.metas, 6),
    condiciones: lista(l.condiciones, 6),
    zona: String(l.zona || '').slice(0, 60),
    idiomas: lista(l.idiomas, 5),
    empleo: { estado: 'buscando', donde: '', cargo: '', desde: '' },
    charlas: [],
    vacantes: (plan.vacantes || []).slice(0, 3).map(v => ({ id: v.id, cargo: v.cargo, empresa: v.empresa, ajuste: v.ajuste, le_falta: v.le_falta, ruta: (v.ruta || []).map(p => ({ semanas: p.semanas, curso: p.curso?.nombre, proveedor: p.curso?.proveedor })) })),
    siguiente_paso: String(plan.siguiente_paso || '').slice(0, 400),
    seguimientos: [], proximo_seguimiento: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
  };

  return medir(async () => { try {
    // Primero se guarda el caso: si el modelo falla, la persona no se queda sin acompañamiento.
    await guardar(`candidatos/${ficha.id}.json`, ficha);
    await sumarHistorial('en_seguimiento');
    let correo1;
    try {
      correo1 = await llamar(MODELO_RAPIDO, SISTEMA_CORREO, JSON.stringify({ nombre, metas: ficha.metas, resumen: ficha.resumen, vacantes: ficha.vacantes, siguiente_paso: ficha.siguiente_paso }), 700);
    } catch (e) {
      console.error('Luz bienvenida sin modelo', e.message);
      const n = nombre.split(' ')[0];
      correo1 = { asunto: `${n}, desde hoy te acompaño`, cuerpo: `Hola ${n}:

Gracias por confiar en mí. Desde hoy tu caso es mío: te escribo mañana para ver cómo vas y después cada semana (hasta dos veces por semana si tienes una tarea pendiente o una entrevista), hasta que consigas trabajo, y una persona de FUNDESTEAM también te acompaña.${ficha.siguiente_paso ? `

Tu primer paso: ${ficha.siguiente_paso}` : ''}

El programa funciona porque te acompañamos cada semana. Si apagas el seguimiento, sales del programa y no podrás volver a entrar durante 3 meses, pero puedes seguir hablando con Luz cuando quieras.

${FIRMA}, Alcaldía de Panamá` };
    }
    correo1.cuerpo = `${correo1.cuerpo}

Cuando quieras contarme cómo vas, entra aquí (es solo tuyo): ${enlacePersonal(ficha)}`;
    const envio = correo ? await enviarCorreo(correo, correo1.asunto, correo1.cuerpo) : { enviado: false, motivo: 'sin-correo' };
    ficha.seguimientos.push({ fecha: ficha.creado, tipo: 'bienvenida', asunto: correo1.asunto, enviado: envio.enviado });
    await guardar(`candidatos/${ficha.id}.json`, ficha);
    await registrarSesion(b.sesion, 'ficha', { ficha: ficha.id }).catch(() => {});

    // ¿Alguna empresa ya busca a alguien así? Luz lo anota para pedir permiso a los dos.
    const avisos = [];
    if (ficha.permisos.presentaciones) try {
      for (const ruta of (await listar('busquedas/')).slice(-20)) {
        const bq = await leer(ruta);
        if (!bq || bq.estado !== 'abierta') continue;
        const v = await llamar(MODELO_BUENO, SISTEMA_ALERTA, JSON.stringify({ busqueda: bq.necesidad, persona: { resumen: ficha.resumen, habilidades: ficha.habilidades, metas: ficha.metas, ruta: ficha.vacantes[0]?.ruta } }), 300);
        if (v.encaja && v.listo !== 'no') {
          bq.alertas = [...(bq.alertas || []), { candidato: ficha.id, listo: v.listo, razon: v.razon, fecha: ficha.creado }];
          await guardar(ruta, bq);
          avisos.push({ empresa: bq.empresa, listo: v.listo });
        }
      }
    } catch (e) { console.error('Luz alertas a empresas', e.message); }
    return res.status(200).json({
      ok: true, correo_enviado: envio.enviado, asunto: correo1.asunto, cuerpo: correo1.cuerpo, seguimiento_activo: seguimientoActivo(),
      proximo_seguimiento: new Date(Date.now() + 864e5).toISOString().slice(0, 10), empresas_interesadas: avisos.length, enlace: enlacePersonal(ficha), f: ficha.id, k: ficha.token,
    });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'Luz no pudo guardar tu seguimiento ahora. Intenta de nuevo en un minuto.' });
  } });
}
