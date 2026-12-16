// [turuta] La lista de propiedades para elegir la de interes en la ficha del
// lead (LeadPropiedad.vue), guardada un rato: se cambia de chat muchas veces
// y las propiedades cambian poco. Una lista por cuenta.

export const CADUCA_MS = 5 * 60 * 1000;

const guardadas = new Map();

/**
 * Las propiedades de la cuenta: las guardadas si son recientes; si no, las
 * que devuelva `pedir` (que contesta { propiedades }). Dos fichas que la
 * piden a la vez comparten la misma peticion. Si falla no se guarda nada:
 * la siguiente vez se vuelve a pedir.
 */
export function listaDePropiedades(cuenta, pedir, ahora = Date.now()) {
  const guardada = guardadas.get(cuenta);
  if (guardada && ahora - guardada.en < CADUCA_MS) return guardada.promesa;
  const promesa = Promise.resolve()
    .then(pedir)
    .then(r => r?.propiedades || [])
    .catch(e => {
      if (guardadas.get(cuenta)?.promesa === promesa) guardadas.delete(cuenta);
      throw e;
    });
  guardadas.set(cuenta, { en: ahora, promesa });
  return promesa;
}

/** Para las pruebas: olvida lo guardado. */
export const olvidarPropiedades = () => guardadas.clear();
