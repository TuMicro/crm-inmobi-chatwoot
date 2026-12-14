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

/** Por que no se puede preparar (pesa mas de 500 MB, HEIC…), o ''. */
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
  };
}

/** Lo que se dice mientras un archivo se prepara. */
export function textoDeAvance({ fase, progreso } = {}) {
  if (fase === 'subiendo' && progreso < 100) return `Subiendo ${progreso} %`;
  return 'Comprimiendo para WhatsApp… puede tardar un par de minutos';
}

/** «62.0 MB → 14.8 MB», para el aviso al terminar. */
export function textoDeAhorro(r) {
  const mb = b => `${(Number(b) / MB).toFixed(1)} MB`;
  if (!r?.convertido || !r.bytesAntes) return '';
  return `${mb(r.bytesAntes)} → ${mb(r.bytes)}`;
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

/**
 * Sube una foto o un video a la API para que lo prepare y lo deje en
 * Chatwoot. Con XMLHttpRequest y no fetch para poder enseñar el avance.
 * Devuelve la promesa (con { blobId, nombre, bytes, contentType, convertido,
 * bytesAntes }) y como cancelarla; cancelada, rechaza con `cancelado: true`.
 */
export function prepararEnLaApi(
  config,
  accountId,
  archivo,
  alAvanzar = () => {}
) {
  const xhr = new XMLHttpRequest();
  const promesa = new Promise((resolve, reject) => {
    const datos = new FormData();
    // Los campos antes que el archivo: asi el servidor los tiene al leerlo.
    datos.append('accountId', String(accountId));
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
      if (xhr.status >= 200 && xhr.status < 300 && cuerpo.blobId) {
        resolve(cuerpo);
      } else {
        reject(new Error(motivoDe(cuerpo, xhr.status)));
      }
    };
    xhr.onerror = () =>
      reject(new Error('se cortó la conexión; inténtalo otra vez'));
    xhr.onabort = () =>
      reject(Object.assign(new Error('cancelado'), { cancelado: true }));
    xhr.send(datos);
  });
  return { promesa, cancelar: () => xhr.abort() };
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
