// Nombre del proyecto en UN solo lugar (Marvin, 24-nov-2026: «dejamos Faro y Luz por ahora; luego podemos cambiar el nombre»).
// Para cambiarlo: variable de entorno LUZ_SERVICIO en Vercel (o este valor por defecto) y, en la web, la constante
// SERVICIO al inicio del <script> de public/luz/index.html y public/panel/index.html.
// Ojo: las plantillas de WhatsApp aprobadas por Meta llevan el texto fijo; si cambia el nombre, hay que someterlas de nuevo.
export const SERVICIO = process.env.LUZ_SERVICIO || 'El Faro';
export const PLATAFORMA = 'Empleo 2.0';
export const FIRMA = `Luz · ${SERVICIO}`;
