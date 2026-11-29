// Derechos de la persona sobre sus datos (Ley 81 de 2019, art. 15), sin pedírselo a nadie:
// POST {f, k, accion: 'ver'}    → todo lo que Luz tiene guardado de ella, en JSON (acceso y portabilidad).
// POST {f, k, accion: 'borrar'} → borra su caso completo (cancelación y revocación del permiso).
// f y k son los de su enlace personal: solo quien tiene el enlace puede ver o borrar ese caso.
// Pedidos por correo (sin enlace): herramientas/derechos-persona.mjs, que corre el equipo de FUNDESTEAM.
import { leer, permitido, cuerpo, sumarHistorial } from './_lib/motor.js';
import { datosDe, borrarTodo } from './_lib/privacidad.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 20)) return res.status(429).json({ error: 'Demasiados intentos. Intenta más tarde.' });
  let b; try { b = cuerpo(req); } catch { return res.status(400).json({ error: 'No pude leer tu pedido.' }); }
  const id = String(b.f || '').replace(/[^0-9a-f-]/gi, '').slice(0, 36);
  const ficha = id ? await leer(`candidatos/${id}.json`) : null;
  if (!ficha || !ficha.token || ficha.token !== String(b.k || '')) return res.status(404).json({ error: 'No encontré tu caso. Puede que ya esté borrado.' });
  res.setHeader('Cache-Control', 'no-store');
  if (b.accion === 'ver') return res.status(200).json(await datosDe(ficha));
  if (b.accion === 'borrar') {
    if (b.confirmo !== true) return res.status(400).json({ error: 'Confirma que quieres borrar todo.' });
    const r = await borrarTodo(ficha, 'persona-web');
    await sumarHistorial('en_seguimiento', -1).catch(() => {});
    return res.status(200).json(r);
  }
  return res.status(400).json({ error: 'Acción desconocida.' });
}
