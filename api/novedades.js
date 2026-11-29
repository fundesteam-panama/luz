// La persona vuelve con su enlace personal y le cuenta a Luz cómo le va. Luz la reconoce, conversa con ella
// y actualiza lo que sabe: si consiguió trabajo y dónde, qué le gusta, qué opina, sus metas y condiciones.
// Si la persona pide que la borre, Luz borra su ficha.
import { leer, permitido, cuerpo } from './_lib/motor.js';
import { conversarConocida } from './_lib/conocida.js';
import { registrarSesion } from './_lib/medicion.js';
import { medir } from './_lib/alertas.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 120)) return res.status(429).json({ error: 'Llegaste al límite de mensajes por hora. Intenta más tarde.' });
  const b = cuerpo(req);
  const id = String(b.f || '').replace(/[^0-9a-f-]/gi, '').slice(0, 36);
  const ruta = `candidatos/${id}.json`;
  const ficha = id ? await leer(ruta) : null;
  if (!ficha || !ficha.token || ficha.token !== String(b.k || '')) return res.status(404).json({ error: 'No encontré tu enlace. Puede que lo hayas borrado: puedes empezar de nuevo con Luz.' });

  const nombre = ficha.nombre.split(' ')[0];
  const mensajes = (b.mensajes || []).slice(-16)
    .map(m => ({ de: m.de === 'luz' ? 'luz' : 'yo', texto: String(m.texto || '').slice(0, 1500) }))
    .filter(m => m.texto.trim());
  if (!mensajes.some(m => m.de === 'yo')) {
    await registrarSesion(b.sesion, 'regreso', { ficha: ficha.id }).catch(() => {});
    const meta = ficha.metas?.[0] ? ` La última vez me dijiste que querías ${ficha.metas[0].toLowerCase()}.` : '';
    return res.status(200).json({ nombre, texto: `¡Hola de nuevo, ${nombre}!${meta} ¿Cómo te ha ido desde entonces?`, opciones: ['Conseguí trabajo', 'Sigo buscando', 'Estoy haciendo los cursos'] });
  }

  try {
    return await medir(async () => {
      const r = await conversarConocida(ficha, ruta, mensajes, 'web');
      await registrarSesion(b.sesion, 'mensaje', { mensajes: mensajes.filter(m => m.de === 'yo').length }).catch(() => {});
      return res.status(200).json(r);
    });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'Se me complicó algo de mi lado. Lo que escribiste sigue en la caja: intenta enviarlo de nuevo en un momento.' });
  }
}
