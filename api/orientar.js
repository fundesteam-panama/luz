// Orientación de un solo envío (la usa la página /orientador). Luz usa el mismo motor en /api/luz.
import { orientar, permitido, cuerpo } from './_lib/motor.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!permitido(req, 12)) return res.status(429).json({ error: 'Llegaste al límite de consultas por hora. Intenta más tarde.' });
  const perfil = String(cuerpo(req).perfil || '').trim().slice(0, 4000);
  if (perfil.length < 30) return res.status(400).json({ error: 'Cuéntanos un poco más de ti: qué has estudiado, en qué has trabajado y qué te gustaría hacer.' });
  try {
    return res.status(200).json(await orientar(perfil));
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'El orientador no pudo responder ahora. Intenta de nuevo en un minuto.' });
  }
}
