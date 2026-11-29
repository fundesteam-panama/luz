// Respuestas de un toque desde los correos de seguimiento: /api/respuesta?f=<ficha>&k=<token>&r=<respuesta>
// r: postule | entrevista | empleado | buscando | baja. «empleado» es el dato de contratación; «baja» = salir del programa (se pide confirmar con un segundo toque).
import { leer, guardar, sumarHistorial } from './_lib/motor.js';
import { anotarRespuesta, salirDelPrograma, RESPUESTAS } from './_lib/acompanar.js';
import { fechaLarga } from './_lib/veda.js';

const pagina = (titulo, texto, enlace) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${titulo}</title>
<style>:root{color-scheme:light}body{margin:0;font-family:Inter,"Segoe UI",Arial,sans-serif;background:#F5F8FC;color:#172033;display:grid;place-items:center;min-height:100vh;padding:16px}main{background:#fff;max-width:460px;border-radius:18px;padding:28px;box-shadow:0 18px 50px rgba(0,59,111,.12)}h1{font-family:Poppins,"Segoe UI",Arial,sans-serif;color:#003B6F;font-size:1.35rem;margin:0 0 10px}p{line-height:1.55;margin:0 0 18px}a{display:inline-block;background:#005293;color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600}</style></head>
<body><main><h1>${titulo}</h1><p>${texto}</p>${enlace ? `<a href="${enlace}">Hablar con Luz</a>` : ''}</main></body></html>`;

export default async function handler(req, res) {
  const q = req.query || {};
  const id = String(q.f || '').replace(/[^0-9a-f-]/gi, '').slice(0, 36);
  const valor = String(q.r || '');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const ruta = `candidatos/${id}.json`;
  const ficha = id ? await leer(ruta) : null;
  if (!ficha || ficha.token !== String(q.k || '') || !RESPUESTAS[valor]) return res.status(404).send(pagina('No encontré tu enlace', 'Puede que haya vencido o que lo hayas borrado. Puedes volver a hablar con Luz cuando quieras.', '/luz/'));
  const n = String(ficha.nombre || '').split(' ')[0].replace(/[&<>"']/g, '');
  // Los antivirus del correo abren los enlaces solos: el GET solo muestra un botón; lo que cuenta es el toque (POST).
  if (req.method !== 'POST') {
    const baja = valor === 'baja';
    return res.status(200).send(pagina(baja ? `${n}, ¿quieres salir del programa?` : `${n}, ¿confirmas?`,
      baja ? 'El programa funciona porque te acompañamos cada semana. Si lo apagas, sales del programa y no podrás volver a entrar durante 3 meses, pero puedes seguir hablando con Luz cuando quieras.' : `Vas a responderle a Luz: <b>${RESPUESTAS[valor]}</b>.`, '').replace('</main>',
      `<form method="post" action="/api/respuesta?f=${ficha.id}&k=${encodeURIComponent(ficha.token)}&r=${valor}"><button style="font:inherit;background:#005293;color:#fff;border:0;padding:12px 18px;border-radius:12px;font-weight:600;cursor:pointer">${baja ? 'Sí, quiero salir del programa' : 'Sí, confirmar'}</button></form>${baja ? `<p style="margin:18px 0 0"><a href="/luz/?f=${ficha.id}&k=${encodeURIComponent(ficha.token)}" style="background:none;color:#005293;padding:0">No, sigo en el programa</a></p>` : ''}</main>`));
  }
  let veda = null;
  if (valor === 'baja') veda = await salirDelPrograma(ficha, 'correo').then(e => ({ hasta: e.veda_hasta })); else await anotarRespuesta(ficha.id, valor, 'correo');
  const enlace = `/luz/?f=${ficha.id}&k=${ficha.token}`;
  if (valor === 'baja') return res.status(200).send(pagina('Listo, saliste del programa', `${n}, saliste del programa y ya no te voy a escribir. Podrás volver a entrar a partir del ${fechaLarga(veda.hasta)}; mientras tanto puedes seguir hablando con Luz cuando quieras: entra con tu enlace. Si prefieres que borre todo lo que sé de ti, pídemelo ahí.`, enlace));
  if (valor === 'empleado') {
    // La persona misma lo dice: se anota en su ficha y suma al historial de contrataciones.
    if (ficha.empleo?.estado !== 'empleado') {
      const hoy = new Date().toISOString();
      ficha.empleo = { ...(ficha.empleo || {}), estado: 'empleado', desde: hoy.slice(0, 10), actualizado: hoy, fuente: 'correo' };
      ficha.actualizado = hoy;
      await guardar(ruta, ficha);
      await sumarHistorial('contrataciones').catch(() => {});
    }
    return res.status(200).send(pagina(`¡Felicidades, ${n}!`, 'Lo anoté: conseguiste trabajo. Me ayudaría mucho saber dónde y en qué cargo, y si la ruta te sirvió. Cuéntamelo en un minuto aquí:', enlace));
  }
  const textos = { postule: '¡Bien hecho! Lo anoté. Te pregunto en unos días cómo te fue.', entrevista: '¡Qué bien! Lo anoté. Si quieres, te ayudo a prepararla: entra y cuéntame para qué puesto es.', buscando: 'Lo anoté. Sigo buscando contigo: si quieres revisar tu ruta o ver vacantes nuevas, entra aquí.' };
  return res.status(200).send(pagina('Gracias, lo anoté', textos[valor], enlace));
}
