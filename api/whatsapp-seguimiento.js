// Ruta antigua del cron de WhatsApp: ahora la ronda diaria vive en api/acompanar.js (WhatsApp + correo,
// con interruptor). Se deja esta ruta para que cualquier llamada vieja pase por la misma lógica y el mismo interruptor.
export { default } from './acompanar.js';
