// Historial público de Luz: su reputación, a la vista de todos.
// «Personas en seguimiento» se cuenta con las fichas que de verdad hay guardadas (antes era un contador que perdía cuentas).
import { leer, listar } from './_lib/memoria.js';

export default async function handler(req, res) {
  const h = (await leer('historial.json')) || {};
  const fichas = await listar('candidatos/').then(l => l.filter(r => /^candidatos\/[0-9a-f-]{36}\.json$/.test(r)).length).catch(() => null);
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
  return res.status(200).json({
    conversaciones: h.conversaciones || 0, planes: h.planes || 0, en_seguimiento: fichas ?? (h.en_seguimiento || 0),
    busquedas_de_empresas: h.busquedas_de_empresas || 0, presentaciones_propuestas: h.presentaciones_propuestas || 0,
    presentaciones_aceptadas: h.presentaciones_aceptadas || 0, contrataciones: h.contrataciones || 0, desde: h.desde || null,
  });
}
