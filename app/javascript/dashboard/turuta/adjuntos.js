// [turuta] Adjuntos que prepara nuestra API (14/12, docs/42 en crm-inmobi).
//
// Chatwoot rechazaba en el chat un video de mas de 16 MB («El archivo supera
// el limite…») y en una macro la subida fallaba. Ahora una foto o un video que
// pesa de mas se manda a nuestra API, que lo deja como lo quiere WhatsApp (lo
// mismo que hace con los de la pagina Propiedades) y lo sube a Chatwoot: aqui
// solo llega su blob firmado, que es lo que se adjunta al mensaje o a la
// macro. Y los videos de las propiedades, que ya estan preparados, se pueden
// elegir desde el chat sin tenerlos en el computador.
//
// Un video puede pesar hasta 2 GB, y comprimirlo tarda minutos: la API
// responde en cuanto le llega, con un trabajo, y aqui se le pregunta por donde
// va. Uno que dura demasiado para caber en los 16 MB de WhatsApp sale, en el
// chat, en varias partes.
//
// Lo que no toca la red son funciones puras: adjuntos.spec.js.

import { filtrar, problemaConElArchivo, tipoDeArchivo } from './propiedades';

const MB = 1024 * 1024;

/** Lo que WhatsApp acepta, en MB. Como WHATSAPP_MAX_BYTES de la API. */
export const WHATSAPP_MAX_MB = { imagen: 5, video: 16 };

/** Si es una foto o un video: lo que la API sabe preparar. */
export function sePrepara(archivo) {
  const tipo = tipoDeArchivo(archivo);
  return tipo === 'video' || tipo === 'imagen';
}

/** Si pesa mas de lo que WhatsApp deja mandar de ese tipo. */
export function pesaDeMas(archivo) {
  const tipo = tipoDeArchivo(archivo);
  return !!WHATSAPP_MAX_MB[tipo] && archivo.size > WHATSAPP_MAX_MB[tipo] * MB;
}

/** Por que no se puede preparar (pesa mas de 2 GB, HEIC…), o ''. */
export const problemaAlPreparar = archivo => problemaConElArchivo(archivo);

/**
 * La entrada de `attachedFiles` de ReplyBox para un blob que ya esta en
 * Chatwoot. `resource` lleva los nombres de un blob de Active Storage, que es
 * lo que lee la vista previa (AttachmentsPreview.vue).
 */
export function adjuntoDeBlob(r, { chatId, privado = false, miniatura } = {}) {
  return {
    currentChatId: chatId,
    resource: {
      filename: r.nombre,
      byte_size: r.bytes,
      content_type: r.contentType,
      signed_id: r.blobId,
    },
    isPrivate: privado,
    thumb: miniatura,
    blobSignedId: r.blobId,
    isVoiceMessage: false,
    // Si es un trozo de un video largo: «Parte 2 de 3». WhatsApp no enseña el
    // nombre de un video, asi que va como pie del mensaje (pieDeAdjunto).
    turutaParte: r.de > 1 ? `Parte ${r.parte} de ${r.de}` : '',
  };
}

/**
 * El pie con el que sale un adjunto por WhatsApp: lo que escribio el asesor
 * y, si es un trozo de un video largo, cual es.
 */
export const pieDeAdjunto = (texto, adjunto) =>
  [texto, adjunto?.turutaParte].filter(Boolean).join('\n\n');

/**
 * Lo que se dice mientras un archivo se prepara. Las fases: subiendo (al
 * servidor), en-cola (hay otro video delante), comprimiendo y guardando.
 */
export function textoDeAvance({ fase, progreso = 0, parte = 1, de = 1 } = {}) {
  if (fase === 'subiendo' && progreso < 100) return `Subiendo ${progreso} %`;
  if (fase === 'en-cola')
    return 'Esperando su turno: se está comprimiendo otro video';
  if (fase === 'guardando') return 'Guardando…';
  if (fase === 'comprimiendo') {
    return de > 1
      ? `Comprimiendo la parte ${parte} de ${de} · ${progreso} %`
      : `Comprimiendo para WhatsApp… ${progreso} %`;
  }
  return 'Comprimiendo para WhatsApp…';
}

/**
 * Lo ancho de la barra, de 0 a 100: la subida y, despues, la compresion
 * entera (todas las partes). Donde no se sabe cuanto falta, llena.
 */
export function anchoDeAvance({ fase, progreso = 0, parte = 1, de = 1 } = {}) {
  if (fase === 'subiendo') return progreso;
  if (fase === 'comprimiendo')
    return Math.round(((parte - 1) * 100 + progreso) / de);
  return 100;
}

/** «62.0 MB → 14.8 MB», para el aviso al terminar. */
export function textoDeAhorro(r) {
  const mb = b => `${(Number(b) / MB).toFixed(1)} MB`;
  if (!r?.convertido || !r.bytesAntes) return '';
  return `${mb(r.bytesAntes)} → ${mb(r.bytes)}`;
}

/**
 * El aviso al terminar: lo que se ahorro o, si el video salio en partes,
 * cuantas son.
 */
export function textoDeListo(nombre, r) {
  const partes = r?.partes || [];
  if (partes.length > 1) {
    return `«${nombre}» es largo para un solo video de WhatsApp: va en ${partes.length} partes, listas para enviar.`;
  }
  const ahorro = textoDeAhorro({ ...r, bytes: partes[0]?.bytes });
  return ahorro ? `«${partes[0].nombre}» listo para enviar: ${ahorro}.` : '';
}

/** El motivo que da la API (Nest lo manda en `message`, a veces en lista). */
function motivoDe(cuerpo, estado) {
  const m = Array.isArray(cuerpo?.message)
    ? cuerpo.message.join('. ')
    : cuerpo?.message;
  if (m && m !== 'Internal server error') return m;
  if (estado === 413) return 'pesa demasiado para subirlo';
  if (estado === 401 || estado === 403) return 'no se pudo entrar en el CRM';
  return 'el servidor no pudo prepararlo; inténtalo otra vez';
}

const cancelado = () =>
  Object.assign(new Error('cancelado'), { cancelado: true });

const espera = ms =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

/** Las veces seguidas que puede fallar la red al preguntar antes de rendirse. */
const FALLOS_DE_RED = 30;

/**
 * Pregunta a la API por donde va un trabajo hasta que acaba. Resuelve con
 * { partes, convertido, bytesAntes, nombre } y rechaza con el motivo. Un
 * corte de red no lo tumba: el trabajo sigue en el servidor y se vuelve a
 * preguntar. `sigue` dice si todavia interesa (no se cancelo).
 */
export async function seguirTrabajo(
  config,
  accountId,
  id,
  alAvanzar = () => {},
  { cada = 2000, sigue = () => true, pedir = (...a) => fetch(...a) } = {}
) {
  const url = `${config.api}/dashboard-app/adjuntos/trabajo?accountId=${encodeURIComponent(accountId)}&id=${encodeURIComponent(id)}`;
  let fallos = 0;
  for (;;) {
    if (!sigue()) throw cancelado();
    let r = null;
    let cuerpo = {};
    try {
      // eslint-disable-next-line no-await-in-loop
      r = await pedir(url, {
        headers: { Authorization: `Bearer ${config.token}` },
      });
      // eslint-disable-next-line no-await-in-loop
      cuerpo = await r.json().catch(() => ({}));
    } catch (e) {
      r = null;
    }
    if (!r || r.status >= 500) {
      fallos += 1;
      if (fallos > FALLOS_DE_RED)
        throw new Error('se cortó la conexión; inténtalo otra vez');
    } else if (!r.ok) {
      throw new Error(motivoDe(cuerpo, r.status));
    } else {
      fallos = 0;
      if (cuerpo.estado === 'listo') return cuerpo;
      if (cuerpo.estado === 'cancelado') throw cancelado();
      if (cuerpo.estado === 'fallo')
        throw new Error(cuerpo.problema || motivoDe({}, 500));
      alAvanzar({
        fase: cuerpo.estado,
        parte: cuerpo.parte,
        de: cuerpo.de,
        progreso: cuerpo.progreso,
      });
    }
    // eslint-disable-next-line no-await-in-loop
    await espera(cada);
  }
}

/**
 * Sube una foto o un video a la API para que lo prepare y lo deje en
 * Chatwoot. La subida va con XMLHttpRequest y no fetch, para poder enseñar el
 * avance; despues se pregunta por el trabajo (seguirTrabajo). Con `partes`
 * (el chat), un video largo sale en varios. Devuelve la promesa (con
 * { partes: [{ blobId, nombre, bytes, contentType, parte, de }], convertido,
 * bytesAntes }) y como cancelarla; cancelada, rechaza con `cancelado: true`.
 */
export function prepararEnLaApi(
  config,
  accountId,
  archivo,
  alAvanzar = () => {},
  { partes = false, cada = 2000 } = {}
) {
  const xhr = new XMLHttpRequest();
  let seCancelo = false;
  let trabajo = '';
  const subida = new Promise((resolve, reject) => {
    const datos = new FormData();
    // Los campos antes que el archivo: asi el servidor los tiene al leerlo.
    datos.append('accountId', String(accountId));
    datos.append('partes', partes ? '1' : '0');
    datos.append('archivo', archivo);
    xhr.open('POST', `${config.api}/dashboard-app/adjuntos/preparar`);
    xhr.setRequestHeader('Authorization', `Bearer ${config.token}`);
    xhr.upload.onprogress = e => {
      if (!e.lengthComputable) return;
      alAvanzar({
        fase: 'subiendo',
        progreso: Math.min(99, Math.round((e.loaded / e.total) * 100)),
      });
    };
    xhr.upload.onload = () => alAvanzar({ fase: 'preparando', progreso: 100 });
    xhr.onload = () => {
      let cuerpo = {};
      try {
        cuerpo = JSON.parse(xhr.responseText || '{}');
      } catch (e) {
        cuerpo = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && cuerpo.trabajo) {
        resolve(cuerpo.trabajo);
      } else {
        reject(new Error(motivoDe(cuerpo, xhr.status)));
      }
    };
    xhr.onerror = () =>
      reject(new Error('se cortó la conexión; inténtalo otra vez'));
    xhr.onabort = () => reject(cancelado());
    xhr.send(datos);
  });
  const promesa = subida.then(id => {
    trabajo = id;
    return seguirTrabajo(config, accountId, id, alAvanzar, {
      cada,
      sigue: () => !seCancelo,
    });
  });
  const cancelar = () => {
    seCancelo = true;
    if (!trabajo) {
      xhr.abort();
      return;
    }
    // Ya esta en el servidor: que deje de comprimir. Si no llega, da igual.
    fetch(`${config.api}/dashboard-app/adjuntos/cancelar`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: Number(accountId), id: trabajo }),
    }).catch(() => {});
  };
  return { promesa, cancelar };
}

/**
 * Pide a la API que suba a Chatwoot un archivo de los que van tras la ficha
 * de una propiedad. No pasa por el computador del asesor.
 */
export async function adjuntoDePropiedad(config, accountId, archivo) {
  const r = await fetch(`${config.api}/dashboard-app/adjuntos/de-propiedad`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      accountId: Number(accountId),
      site: archivo.site,
      propertyId: archivo.propertyId,
      id: archivo.id,
    }),
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok || !cuerpo.blobId) throw new Error(motivoDe(cuerpo, r.status));
  return cuerpo;
}

const sinTildes = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const escaparRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Lo que identifica un video en el selector. */
export const claveDeVideo = v => `${v.site}/${v.propertyId}/${v.id}`;

/** Las propiedades que tienen algun video, cada una con los suyos. */
export function propiedadesConVideos(propiedades) {
  return (propiedades || [])
    .map(p => ({
      ...p,
      videos: (p.archivos || [])
        .filter(a => a.tipo === 'video')
        .map(a => ({ ...a, site: p.site, propertyId: p.id })),
    }))
    .filter(p => p.videos.length);
}

/**
 * La propiedad de la que habla lo que la IA guardo como «Propiedad de
 * interés» del lead (titulo, distrito y, si lo tiene, el codigo): por el
 * codigo y, si no, por el titulo. Solo si no hay duda. Como propiedadDeInteres
 * de la API (inventario.logic.ts), pero entre todas, no solo las disponibles.
 */
export function propiedadDeInteres(texto, propiedades) {
  const t = sinTildes(texto).replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const lista = propiedades || [];
  const porCodigo = lista.filter(
    p =>
      p.codigo &&
      new RegExp(
        `(^|[^a-z0-9])${escaparRe(sinTildes(p.codigo))}([^a-z0-9]|$)`
      ).test(t)
  );
  if (porCodigo.length === 1) return porCodigo[0];
  const porTitulo = lista.filter(
    p => p.titulo && t.includes(sinTildes(p.titulo).replace(/\s+/g, ' ').trim())
  );
  return porTitulo.length === 1 ? porTitulo[0] : null;
}

/**
 * Lo que enseña el selector: las propiedades con video que casan con lo
 * buscado, y la que le interesa al lead la primera, marcada.
 */
export function videosParaElegir(propiedades, { texto = '', interes = '' }) {
  const conVideos = propiedadesConVideos(propiedades);
  const deInteres = propiedadDeInteres(interes, conVideos);
  return filtrar(conVideos, { texto })
    .map(p => ({ ...p, leInteresa: !!deInteres && p.id === deInteres.id }))
    .sort((a, b) => Number(b.leInteresa) - Number(a.leInteresa));
}

/** «Adjuntar», «Adjuntar 2 videos». */
export const textoDeAdjuntar = cuantos =>
  cuantos > 1 ? `Adjuntar ${cuantos} videos` : 'Adjuntar';
