// Panel de FUNDESTEAM y la Alcaldía: los perfiles que Luz conoce, de las personas que le dieron permiso amplio.
// Cada institución entra con su propia clave (variable PANEL_CLAVES = "Nombre:clave;Nombre:clave").
// Cada consulta queda anotada en accesos/ con quién entró y cuándo.
import { leer, listar, guardar, permitido } from './_lib/motor.js';

function quien(req) {
  const clave = String(req.headers['x-clave'] || '');
  if (clave.length < 16) return null;
  for (const par of String(process.env.PANEL_CLAVES || '').split(';')) {
    const i = par.lastIndexOf(':');
    if (i > 0 && par.slice(i + 1) === clave) return par.slice(0, i).trim();
  }
  return null;
}

export default async function handler(req, res) {
  if (!permitido(req, 60)) return res.status(429).json({ error: 'Demasiadas consultas. Intenta más tarde.' });
  const inst = quien(req);
  if (!inst) return res.status(401).json({ error: 'Clave incorrecta.' });
  try {
    const rutas = (await listar('candidatos/')).slice(-1000);
    const fichas = [];
    for (let i = 0; i < rutas.length; i += 25) fichas.push(...await Promise.all(rutas.slice(i, i + 25).map(leer)));
    const perfiles = fichas.filter(f => f?.permisos?.amplio).map(f => ({
      ref: f.id.slice(0, 8), creado: f.creado, actualizado: f.actualizado || f.creado,
      nombre: f.nombre, correo: f.correo, telefono: f.telefono || '', zona: f.zona, edad: f.edad || '',
      estudios: f.estudios || '', resumen: f.resumen, experiencia: f.experiencia || [], habilidades: f.habilidades || [],
      intereses: f.intereses || [], opiniones: (f.opiniones || []).map(o => o.texto), metas: f.metas || [], condiciones: f.condiciones || [],
      empleo: f.empleo || { estado: 'buscando' }, vacantes: (f.vacantes || []).map(v => `${v.cargo} · ${v.empresa}`),
      charlas: (f.charlas || []).length + 1, proximo_seguimiento: f.proximo_seguimiento,
    })).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
    const ahora = new Date().toISOString();
    await guardar(`accesos/${ahora.replace(/[:.]/g, '-')}.json`, { quien: inst, fecha: ahora, perfiles: perfiles.length }).catch(() => {});
    return res.status(200).json({ institucion: inst, perfiles });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'No pude leer la memoria de Luz ahora.' });
  }
}
