// Métricas de la prueba (protegidas con la clave del panel, cabecera x-clave).
// GET /api/metricas            → embudo por origen y por día, sin las sesiones internas (?o=interna)
// GET /api/metricas?internas=1 → incluye las internas
// Embudo: sesiones → con 2+ mensajes → plan entregado → hoja de vida subida → caso guardado → volvió otro día.
// Además: encuestas por origen, fichas (total, por origen y por día), respuestas al seguimiento, contrataciones y costo de IA.
import { listar, leerVarias } from './_lib/memoria.js';
import { permitido } from './_lib/motor.js';

function quien(req) {
  const clave = String(req.headers['x-clave'] || '');
  if (clave.length < 16) return null;
  for (const par of String(process.env.PANEL_CLAVES || '').split(';')) {
    const i = par.lastIndexOf(':');
    if (i > 0 && par.slice(i + 1) === clave) return par.slice(0, i).trim();
  }
  return null;
}

const vacio = () => ({ sesiones: 0, con_2_mensajes: 0, plan: 0, plan_sin_modelo: 0, hoja_subida: 0, hoja_guardada: 0, hoja_armada: 0, caso_guardado: 0, volvio_otro_dia: 0, mensajes: 0, costo_usd: 0 });
function sumar(g, s) {
  g.sesiones++;
  if (s.mensajes >= 2) g.con_2_mensajes++;
  if (s.eventos?.plan) g.plan++;
  if (s.eventos?.plan_sin_modelo) g.plan_sin_modelo++;
  if (s.eventos?.hoja) g.hoja_subida++;
  if (s.eventos?.['hoja-guardada']) g.hoja_guardada++;
  if (s.eventos?.['hoja-armada']) g.hoja_armada++;
  if (s.eventos?.ficha) g.caso_guardado++;
  if ((s.dias || []).length > 1) g.volvio_otro_dia++;
  g.mensajes += s.mensajes || 0;
  g.costo_usd = Math.round((g.costo_usd + (s.consumo?.costo_usd || 0)) * 1e4) / 1e4;
}

export default async function handler(req, res) {
  if (!permitido(req, 30)) return res.status(429).json({ error: 'Demasiadas consultas.' });
  if (!quien(req)) return res.status(401).json({ error: 'Clave incorrecta.' });
  const internas = req.query?.internas === '1';
  try {
    const [rs, rf, re, ra] = await Promise.all([listar('sesiones/'), listar('candidatos/'), listar('encuestas/'), listar('acompanamiento/')]);
    const sesiones = (await leerVarias(rs)).filter(Boolean).filter(s => internas || !s.interna);
    const fichas = (await leerVarias(rf.filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r)))).filter(Boolean);
    const encuestas = (await leerVarias(re)).filter(Boolean);
    const acomp = (await leerVarias(ra)).filter(Boolean);

    const total = vacio(), porOrigen = {}, porDia = {};
    for (const s of sesiones) {
      sumar(total, s);
      sumar(porOrigen[s.origen] ||= vacio(), s);
      sumar(porDia[String(s.creado).slice(0, 10)] ||= vacio(), s);
    }
    const conHoja = sesiones.filter(s => s.eventos?.plan && s.eventos?.hoja);
    const promedio = l => l.length ? Math.round(l.reduce((a, s) => a + (s.consumo?.costo_usd || 0), 0) / l.length * 1e4) / 1e4 : null;
    const cuenta = (l, f) => l.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
    const respuestas = acomp.flatMap(a => a.respuestas || []);
    return res.status(200).json({
      generado: new Date().toISOString(), incluye_internas: internas,
      nota: 'Las sesiones se registran desde la versión del 24-nov-2026; lo anterior solo está en fichas y encuestas. Retorno = la misma sesión (navegador) activa en dos días distintos.',
      embudo_total: total, por_origen: porOrigen, por_dia: porDia,
      costo_promedio_usd: { sesion_con_plan: promedio(sesiones.filter(s => s.eventos?.plan)), sesion_con_plan_y_hoja: promedio(conHoja), sesiones_con_plan_y_hoja: conHoja.length },
      fichas: { total: fichas.length, por_origen: cuenta(fichas, f => f.origen || 'sin-marca (antes del 24-nov)'), por_dia: cuenta(fichas, f => String(f.creado).slice(0, 10)), con_whatsapp: fichas.filter(f => f.telefono).length, con_correo: fichas.filter(f => f.correo).length, empleadas: fichas.filter(f => f.empleo?.estado === 'empleado').length },
      encuestas: { total: encuestas.length, por_origen: cuenta(encuestas, e => e.origen || 'sin-marca (antes del 24-nov)') },
      seguimiento: { contactos_enviados: acomp.reduce((a, x) => a + (x.contactos || []).filter(c => c.enviado).length, 0), bajas: acomp.filter(a => a.baja).length, respuestas: cuenta(respuestas, r => r.valor) },
    });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'No pude leer las métricas ahora.' });
  }
}
