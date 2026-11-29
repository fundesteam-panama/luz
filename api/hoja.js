// Hoja de vida en la conversación web.
// POST {accion:'leer', archivo (base64), sesion}: Luz la lee y devuelve lo que entendió + 3 a 5 mejoras. No guarda el archivo.
// POST {accion:'guardar', f, k, archivo}: SOLO si la persona marcó que quiere guardarla; va al Blob privado junto a su ficha.
// POST {accion:'armar', conversacion, lectura, datos, sesion}: para quien no tiene, Luz le arma una en Word (.docx) para descargar.
import { permitido, cuerpo, leer, guardar } from './_lib/motor.js';
import { guardarArchivo } from './_lib/memoria.js';
import { tipoReal, leerHoja, armarHoja, hojaDocx, TAMANO_MAXIMO, TIPOS } from './_lib/hoja.js';
import { medir } from './_lib/alertas.js';
import { registrarSesion } from './_lib/medicion.js';
import { POLITICA_VERSION } from './_lib/privacidad.js';

function decodificar(b64) {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '');
  if (!s || s.length > Math.ceil(TAMANO_MAXIMO * 4 / 3) + 8) return null;
  return Buffer.from(s, 'base64');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 60)) return res.status(429).json({ error: 'Llegaste al límite por hora. Intenta más tarde.' });
  let b; try { b = cuerpo(req); } catch { return res.status(400).json({ error: 'No pude abrir lo que enviaste.' }); }
  const accion = b.accion;

  if (accion === 'leer') {
    const buf = decodificar(b.archivo);
    if (!buf) return res.status(413).json({ error: 'Tu archivo pesa más de 3 MB. Prueba con un PDF más liviano o con una foto.' });
    const tipo = tipoReal(buf);
    if (!tipo) return res.status(415).json({ error: 'Solo puedo leer hojas de vida en PDF, Word (.docx) o foto (JPG o PNG).' });
    return medir(async () => {
      try {
        const r = await leerHoja(buf, tipo);
        await registrarSesion(b.sesion, 'hoja', { hoja_via: r.via }).catch(() => {});
        return res.status(200).json({ tipo, ...r });
      } catch (e) {
        console.error('Luz hoja', e.message);
        const foto = tipo !== 'pdf' && tipo !== 'docx';
        return res.status(502).json({ error: foto
          ? 'No pude leer la foto ahora mismo. Si la tienes en PDF o Word, súbela así; si no, cuéntame en el chat qué has estudiado y en qué has trabajado y seguimos.'
          : 'No pude leer tu hoja de vida ahora mismo. Inténtalo de nuevo en un momento, o cuéntame en el chat qué has estudiado y en qué has trabajado y seguimos.' });
      }
    });
  }

  if (accion === 'guardar') {
    const id = String(b.f || '').replace(/[^0-9a-f-]/gi, '').slice(0, 36);
    const ruta = `candidatos/${id}.json`;
    const ficha = id ? await leer(ruta) : null;
    if (!ficha || ficha.token !== String(b.k || '')) return res.status(404).json({ error: 'No encontré tu caso.' });
    if (b.consiento !== true) return res.status(400).json({ error: 'Falta tu permiso para guardar el archivo.' });
    const buf = decodificar(b.archivo);
    const tipo = buf && tipoReal(buf);
    if (!tipo) return res.status(415).json({ error: 'No pude guardar ese archivo.' });
    const rutaHoja = `hojas/${ficha.id}.${tipo}`;
    await guardarArchivo(rutaHoja, buf, TIPOS[tipo]);
    ficha.hoja = { ruta: rutaHoja, tipo, fecha: new Date().toISOString(), consentimiento: 'v1-guardar-archivo', politica: POLITICA_VERSION };
    ficha.actualizado = ficha.hoja.fecha;
    await guardar(ruta, ficha);
    await registrarSesion(b.sesion, 'hoja-guardada').catch(() => {});
    return res.status(200).json({ ok: true });
  }

  if (accion === 'armar') {
    return medir(async () => {
      try {
        const h = await armarHoja(String(b.conversacion || ''), b.lectura || {});
        const d = b.datos || {};
        const docx = hojaDocx(h, { nombre: String(d.nombre || '').slice(0, 60), correo: String(d.correo || '').slice(0, 120), telefono: String(d.telefono || '').slice(0, 20), zona: String(b.lectura?.zona || '').slice(0, 60) });
        await registrarSesion(b.sesion, 'hoja-armada').catch(() => {});
        return res.status(200).json({ hoja: h, docx: docx.toString('base64'), nombre_archivo: 'hoja-de-vida.docx' });
      } catch (e) {
        console.error('Luz armar hoja', e.message);
        return res.status(502).json({ error: 'No pude armar tu hoja de vida ahora mismo. Inténtalo de nuevo en un rato: lo que conversamos sigue aquí.' });
      }
    });
  }
  return res.status(400).json({ error: 'Acción desconocida.' });
}
