// WhatsApp de Luz (API oficial de Meta, WhatsApp Cloud API).
// Variables: WA_TOKEN (token de acceso), WA_PHONE_ID (id del número), WA_APP_SECRET (firma de Meta),
// WA_VERIFY_TOKEN (para verificar el webhook), WA_IDIOMA (idioma de las plantillas, por defecto «es»).
// Plantillas de UTILIDAD (seguimiento de un servicio que la persona pidió), ver PLANTILLAS abajo.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SERVICIO } from './marca.js';

const API = 'https://graph.facebook.com/v21.0';

export const waConfigurado = () => Boolean(process.env.WA_TOKEN && process.env.WA_PHONE_ID);
export const soloDigitos = t => String(t || '').replace(/\D/g, '');
// Panamá: los celulares tienen 8 dígitos; WhatsApp los manda con el 507 delante.
export const mismoNumero = (a, b) => { const x = soloDigitos(a), y = soloDigitos(b); return x.length >= 7 && y.length >= 7 && x.slice(-8) === y.slice(-8); };
export const internacional = t => { const d = soloDigitos(t); return d.length === 8 ? '507' + d : d; };

// Sin WA_APP_SECRET no se puede saber si el mensaje viene de Meta: el webhook NO lo procesa como real.
export function firmaValida(req, crudo) {
  const secreto = process.env.WA_APP_SECRET;
  if (!secreto) return false;
  const recibida = String(req.headers['x-hub-signature-256'] || '');
  const esperada = 'sha256=' + createHmac('sha256', secreto).update(crudo).digest('hex');
  return recibida.length === esperada.length && timingSafeEqual(Buffer.from(recibida), Buffer.from(esperada));
}

async function enviar(cuerpo) {
  if (!waConfigurado()) return { enviado: false, error: 'whatsapp-sin-configurar' };
  try {
    const r = await fetch(`${API}/${process.env.WA_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...cuerpo }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) console.error('WhatsApp', r.status, JSON.stringify(j));
    return { enviado: r.ok, id: j.messages?.[0]?.id, error: r.ok ? '' : (j.error?.message || `error ${r.status}`) };
  } catch (e) { return { enviado: false, error: String(e.message || e).slice(0, 120) }; }
}

// Texto, con hasta 3 botones de respuesta si las opciones son cortas (WhatsApp limita el botón a 20 caracteres).
// Solo vale DENTRO de la ventana de 24 horas desde el último mensaje de la persona.
export function enviarTexto(para, texto, opciones = []) {
  const ops = opciones.filter(o => o && o.length <= 20).slice(0, 3);
  if (ops.length) {
    return enviar({ to: para, type: 'interactive', interactive: { type: 'button', body: { text: texto.slice(0, 1024) },
      action: { buttons: ops.map((o, i) => ({ type: 'reply', reply: { id: `op${i}`, title: o } })) } } });
  }
  return enviar({ to: para, type: 'text', text: { body: texto.slice(0, 4096), preview_url: true } });
}

// Plantillas que hay que crear en Meta (categoría UTILIDAD, idioma es). Mismo texto que se le mostró a Marvin.
// 28-nov-2026: el pie cambió a «Para salir del programa, responde «no más».» (máx. 60 caracteres en Meta). Si alguna plantilla ya se envió a Meta con el pie anterior, hay que enviarla de nuevo.
// Cada {{n}} es una variable; las variables no pueden llevar saltos de línea ni más de 4 espacios seguidos.
export const PLANTILLAS = {
  luz_dia_siguiente: { variables: ['nombre', 'oficio'], texto: `Hola {{1}}, soy Luz, de ${SERVICIO}. Ayer conversamos sobre tu búsqueda de trabajo como {{2}}. ¿Pudiste revisar la vacante que te mostré? Respóndeme aquí y te ayudo con el siguiente paso.`, pie: 'Para salir del programa, responde «no más».' },
  luz_paso_ruta: { variables: ['nombre', 'meta', 'paso'], texto: 'Hola {{1}}, te recuerdo tu paso de esta semana en tu ruta hacia {{2}}: {{3}}. Si te trabaste o cambió algo, cuéntame por aquí y lo ajustamos.', pie: 'Para salir del programa, responde «no más».' },
  luz_como_te_fue: { variables: ['nombre', 'gestion'], texto: `Hola {{1}}, soy Luz, de ${SERVICIO}. ¿Cómo te fue con {{2}}? Cuéntame en una frase para actualizar tu caso y ver qué sigue.`, pie: 'Para salir del programa, responde «no más».' },
};
export const textoPlantilla = (nombre, params) => PLANTILLAS[nombre].texto.replace(/\{\{(\d)\}\}/g, (_, i) => params[Number(i) - 1] ?? '');

// Mensajes que Luz inicia fuera de la ventana de 24 horas: Meta exige una plantilla aprobada.
export function enviarPlantilla(para, nombre, params = []) {
  const limpio = params.map(p => String(p ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || '-');
  return enviar({ to: para, type: 'template', template: { name: nombre, language: { code: process.env.WA_IDIOMA || 'es' },
    components: nombre === 'hello_world' ? [] : [{ type: 'body', parameters: limpio.map(text => ({ type: 'text', text })) }] } });
}

// Lo que la persona escribió, sea texto o un botón.
export function textoDe(m) {
  if (m.type === 'text') return m.text?.body || '';
  if (m.type === 'interactive') return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '';
  if (m.type === 'button') return m.button?.text || '';
  return '';
}
