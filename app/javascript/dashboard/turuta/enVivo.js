// [turuta] Para que el tablero y la agenda se actualicen solos.
//
// Chatwoot avisa al navegador de lo que pasa (un mensaje nuevo, un chat que
// cambia de asesor o de atributos) por su ActionCable, pero cada aviso solo
// llega a su propio manejador. Aqui se envuelven los que nos interesan para
// que, ademas de hacer lo suyo, lo digan por el bus; las paginas nuestras
// escuchan y vuelven a pedir sus datos.
//
// A un agente solo le llegan los avisos de sus chats y de los que estan sin
// asignar (Turuta::OwnConversations::CableScope): justo lo que ve.
import { onBeforeUnmount, onMounted } from 'vue';
import { emitter } from 'shared/helpers/mitt';

export const EVENTO_EN_VIVO = 'turuta_en_vivo';

/** Los avisos de Chatwoot tras los que puede haber cambiado un lead. */
export const AVISOS = [
  'message.created',
  'conversation.created',
  'conversation.updated',
  'conversation.status_changed',
  'assignee.changed',
  'contact.updated',
];

/**
 * Envuelve los manejadores de `eventos` (el mapa del conector de Chatwoot,
 * helper/actionCable.js) para que avisen por el bus. Lo que hacia cada uno
 * sigue igual, y si el aviso falla no lo estropea.
 */
export function avisarEnVivo(eventos) {
  AVISOS.forEach(nombre => {
    const original = eventos[nombre];
    if (typeof original !== 'function') return;
    eventos[nombre] = (...args) => {
      try {
        emitter.emit(EVENTO_EN_VIVO, nombre);
      } catch {
        // Un fallo de una pagina nuestra no tiene que cortar los avisos de Chatwoot.
      }
      return original(...args);
    };
  });
  return eventos;
}

/**
 * Llama a `recargar` cuando algo cambia: poco despues de un aviso en vivo
 * (juntando los que llegan seguidos), cada `cadaMs` por si alguno se pierde,
 * y al volver a la pestaña. Nunca mientras la pestaña no se ve, y nunca dos
 * veces en menos de `minimoMs`: en un rato de muchos mensajes los avisos
 * llegan sin parar, y cada lectura le cuesta una consulta al servidor.
 */
export function useEnVivo(
  recargar,
  { esperaMs = 1500, cadaMs = 60000, minimoMs = 5000 } = {}
) {
  let espera = null;
  let reloj = null;
  // Cuando se pidio por ultima vez por un aviso o por el reloj. La carga del
  // principio la hace la pagina y no cuenta: el primer aviso se atiende pronto.
  let ultima = 0;
  let montada = Date.now();

  const ahora = () => {
    clearTimeout(espera);
    espera = null;
    if (document.hidden) return;
    ultima = Date.now();
    recargar();
  };
  const pronto = () => {
    if (espera) return;
    const desdeLaUltima = Date.now() - ultima;
    espera = setTimeout(ahora, Math.max(esperaMs, minimoMs - desdeLaUltima));
  };
  const alVolver = () => {
    if (!document.hidden && Date.now() - Math.max(ultima, montada) > minimoMs)
      ahora();
  };

  onMounted(() => {
    montada = Date.now();
    emitter.on(EVENTO_EN_VIVO, pronto);
    document.addEventListener('visibilitychange', alVolver);
    reloj = setInterval(
      () => {
        if (Date.now() - Math.max(ultima, montada) >= cadaMs) ahora();
      },
      Math.min(cadaMs, 15000)
    );
  });
  onBeforeUnmount(() => {
    emitter.off(EVENTO_EN_VIVO, pronto);
    document.removeEventListener('visibilitychange', alVolver);
    clearTimeout(espera);
    clearInterval(reloj);
  });

  return { pronto, ahora };
}
