// [turuta] El tablero de leads (TableroPage.vue): los leads en columnas por
// etapa, con sus filtros. Aqui va lo que se puede probar sin montar la
// pantalla: como se filtra, como se cuenta y como se escribe cada dato.
//
// Los datos vienen de nuestra API (GET dashboard-app/tablero), que ya manda
// solo los leads que quien mira puede ver: un asesor, los suyos y los que
// estan sin asignar; un administrador, los de todo el equipo.

/** En el filtro por propiedad: los leads que no tienen ninguna. */
export const SIN_PROPIEDAD = '-';
/** En el filtro por asesor: los leads sin asesor. */
export const SIN_ASESOR = 'sin';
/** Donde guarda cada persona que etapas quiere ver (ui_settings de Chatwoot). */
export const CLAVE_ETAPAS = 'turuta_tablero_etapas';
/** Donde guarda cada persona en que orden quiere las columnas (ui_settings). */
export const CLAVE_ORDEN = 'turuta_tablero_orden';
/** Tarjetas que se pintan de entrada en cada columna; el resto, con "Ver mas". */
export const TARJETAS_POR_COLUMNA = 40;

const sinTildes = s =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/**
 * Las llamadas a nuestra API. `config` es la de la Dashboard App (leadApp.js)
 * y `usuario` el de Chatwoot: su token viaja aparte para que la API sepa
 * quien es (el del panel es compartido) y le pida a Chatwoot sus chats.
 */
export function clienteDelTablero(config, usuario, accountId) {
  const cuenta = Number(accountId);
  const pedir = async (path, init = {}) => {
    if (!config) throw new Error('No se pudo leer la configuración del CRM.');
    const r = await fetch(`${config.api}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        'X-Chatwoot-Usuario': usuario?.access_token || '',
      },
    });
    const cuerpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = Array.isArray(cuerpo.message)
        ? cuerpo.message.join('. ')
        : cuerpo.message;
      throw new Error(m || 'No se pudo completar.');
    }
    return cuerpo;
  };
  const actor = () => ({
    actorAgentId: usuario?.id,
    actorName: usuario?.available_name || usuario?.name,
  });
  return {
    /** `etapas`: los codigos que se quieren cargar; sin ellos, las que no son de final. */
    cargar: etapas => {
      const q = new URLSearchParams({ accountId: String(cuenta) });
      if (etapas?.length) q.set('etapas', etapas.join(','));
      return pedir(`/dashboard-app/tablero?${q}`);
    },
    /** `datos`: { reason, reasonNote } o { visitAt, visitAddress }, lo que pida la etapa. */
    mover: (leadId, etapa, datos = {}) =>
      pedir(`/leads/${leadId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ toStageCode: etapa, ...datos, ...actor() }),
      }),
    propiedades: () =>
      pedir(`/dashboard-app/tablero/propiedades?accountId=${cuenta}`),
    /** `propiedad`: { site, id } o null para quitarla. */
    elegirPropiedad: (leadId, propiedad) =>
      pedir(`/dashboard-app/tablero/leads/${leadId}/propiedad`, {
        method: 'PUT',
        body: JSON.stringify({
          accountId: cuenta,
          site: propiedad?.site || '',
          propertyId: propiedad?.id || '',
        }),
      }),
  };
}

// ------------------------------------------------------------ propiedades

export const claveDePropiedad = p => (p ? `${p.site}/${p.id}` : '');

/** Las propiedades por su clave ("web/id"), para encontrar la de cada lead. */
export function indiceDePropiedades(propiedades) {
  return new Map((propiedades || []).map(p => [claveDePropiedad(p), p]));
}

/** Como se nombra una propiedad en una lista: "BAR-586 · Dúplex en Barranco". */
export function nombreDePropiedad(p) {
  if (!p) return '';
  return p.codigo ? `${p.codigo} · ${p.titulo}` : p.titulo;
}

/** Las opciones del selector de propiedad, por orden alfabetico de lo que se lee. */
export function opcionesDePropiedad(propiedades) {
  return (propiedades || [])
    .map(p => ({ value: claveDePropiedad(p), label: nombreDePropiedad(p) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

export const distritosDe = propiedades =>
  Array.from(
    new Set((propiedades || []).map(p => p.distrito).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'es'));

export const operacionesDe = propiedades =>
  Array.from(
    new Set((propiedades || []).map(p => p.operacion).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'es'));

// ----------------------------------------------------------------- filtros

export const filtrosVacios = () => ({
  texto: '',
  propiedad: '',
  atiende: 'todos',
  asesor: '',
  operacion: '',
  distrito: '',
  etiqueta: '',
  atributo: '',
  valor: '',
  espera: false,
});

export const filtroDeColumnaVacio = () => ({
  texto: '',
  propiedad: '',
  orden: 'recientes',
});

/** Cuantos de los filtros de "Mas filtros" estan puestos: el numero del boton. */
export const filtrosExtra = f =>
  [f.operacion, f.distrito, f.etiqueta, f.atributo, f.espera, f.asesor].filter(
    Boolean
  ).length;

/** Por nombre o por telefono: sin tildes, y el telefono sin espacios ni signos. */
export function coincideTexto(lead, texto) {
  const t = sinTildes(texto).trim();
  if (!t) return true;
  if (sinTildes(lead.nombre).includes(t)) return true;
  const digitos = t.replace(/\D/g, '');
  return (
    digitos.length >= 3 &&
    String(lead.telefono || '')
      .replace(/\D/g, '')
      .includes(digitos)
  );
}

function coincidePropiedad(lead, clave) {
  if (!clave) return true;
  const suya = claveDePropiedad(lead.propiedad);
  return clave === SIN_PROPIEDAD ? !suya : suya === clave;
}

/**
 * Si el lead pasa los filtros de arriba. Todos se combinan. `indice` es el
 * de indiceDePropiedades: venta o alquiler y el distrito son de la propiedad
 * de interes, asi que un lead sin propiedad no pasa esos dos.
 */
export function pasaFiltros(lead, f, indice) {
  if (!coincideTexto(lead, f.texto)) return false;
  if (!coincidePropiedad(lead, f.propiedad)) return false;
  if (f.atiende === 'ia' && !lead.ia) return false;
  if (f.atiende === 'asesor' && lead.ia) return false;
  if (f.asesor) {
    if (
      f.asesor === SIN_ASESOR
        ? !!lead.asesor
        : String(lead.asesor?.id) !== String(f.asesor)
    )
      return false;
  }
  if (f.operacion || f.distrito) {
    const p = indice.get(claveDePropiedad(lead.propiedad));
    if (f.operacion && p?.operacion !== f.operacion) return false;
    if (f.distrito && p?.distrito !== f.distrito) return false;
  }
  if (f.etiqueta && !(lead.etiquetas || []).includes(f.etiqueta)) return false;
  if (f.atributo) {
    const valor = lead.atributos?.[f.atributo];
    if (f.valor ? String(valor ?? '') !== f.valor : !valor) return false;
  }
  if (f.espera && !lead.sinResponder) return false;
  return true;
}

/**
 * Los leads de una columna: `base` son los que pasan los filtros de arriba;
 * `suyos`, los que ademas pasan el filtro propio de la columna, en su orden.
 */
export function deLaColumna(visibles, etapa, fc = filtroDeColumnaVacio()) {
  const base = visibles.filter(l => l.etapa === etapa);
  const suyos = base
    .filter(
      l => coincideTexto(l, fc.texto) && coincidePropiedad(l, fc.propiedad)
    )
    .sort((a, b) =>
      fc.orden === 'antiguos'
        ? a.actividad - b.actividad
        : b.actividad - a.actividad
    );
  return { base, suyos, filtrando: !!(fc.texto.trim() || fc.propiedad) };
}

/** El contador de la cabecera de una columna: "12", o "3 de 12" si se filtra. */
export const cuentaDeColumna = ({ base, suyos, filtrando }) =>
  filtrando ? `${suyos.length} de ${base.length}` : String(base.length);

/** Si la visita todavia no ha pasado (con dos horas de margen: puede estar ocurriendo). */
export function visitaPorVenir(visita, ahora = Date.now()) {
  if (!visita?.en) return false;
  const t = new Date(visita.en).getTime();
  return Number.isFinite(t) && t > ahora - 2 * 3600 * 1000;
}

/** El resumen de arriba, sobre los leads a la vista. */
export function resumen(visibles, ahora = Date.now()) {
  return {
    total: visibles.length,
    conIa: visibles.filter(l => l.ia).length,
    visitas: visibles.filter(l => visitaPorVenir(l.visita, ahora)).length,
    sinResponder: visibles.filter(l => l.sinResponder > 0).length,
  };
}

// --------------------------------------------------------- listas de filtros

/** Las etiquetas que llevan los leads a la vista, por orden alfabetico. */
export const etiquetasDe = leads =>
  Array.from(new Set((leads || []).flatMap(l => l.etiquetas || []))).sort(
    (a, b) => a.localeCompare(b, 'es')
  );

/**
 * Los atributos del contacto por los que se puede filtrar: los que algun lead
 * tiene puestos, con el nombre que les dio el equipo (`definiciones`, las de
 * Chatwoot) y los valores que hay. La propiedad de interes tiene su filtro.
 */
export function atributosDe(leads, definiciones = []) {
  const nombres = new Map(
    definiciones.map(d => [d.attribute_key, d.attribute_display_name])
  );
  const valores = new Map();
  (leads || []).forEach(l =>
    Object.entries(l.atributos || {}).forEach(([clave, valor]) => {
      if (clave === 'propiedad_de_interes') return;
      if (!valores.has(clave)) valores.set(clave, new Set());
      valores.get(clave).add(String(valor));
    })
  );
  return Array.from(valores.entries())
    .map(([clave, v]) => ({
      clave,
      nombre: nombres.get(clave) || clave.replace(/_/g, ' '),
      valores: Array.from(v).sort((a, b) => a.localeCompare(b, 'es')),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Los asesores que llevan algun lead a la vista, y si hay leads sin asesor. */
export function asesoresDe(leads) {
  const porId = new Map();
  let sinAsesor = false;
  (leads || []).forEach(l => {
    if (l.asesor) porId.set(l.asesor.id, l.asesor.nombre);
    else sinAsesor = true;
  });
  const asesores = Array.from(porId.entries())
    .map(([id, nombre]) => ({ id, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { asesores, sinAsesor };
}

// ------------------------------------------------------------------ etapas

/**
 * Las etapas que se ven. De fabrica, todas menos las de final (Cierre y
 * Perdido); `guardadas` es lo que eligio la persona ({ codigo: true|false }),
 * y solo cuenta para las etapas que existen.
 */
export function etapasALaVista(etapas, guardadas) {
  const elegidas = guardadas && typeof guardadas === 'object' ? guardadas : {};
  return (etapas || [])
    .filter(e =>
      typeof elegidas[e.codigo] === 'boolean' ? elegidas[e.codigo] : !e.terminal
    )
    .map(e => e.codigo);
}

/** Lo que se guarda al encender o apagar una etapa: solo lo que se aparta de fabrica. */
export function etapasParaGuardar(etapas, aLaVista) {
  const salida = {};
  (etapas || []).forEach(e => {
    const visible = aLaVista.includes(e.codigo);
    if (visible !== !e.terminal) salida[e.codigo] = visible;
  });
  return salida;
}

/**
 * Las etapas en el orden de la persona (21/12). `orden` son los codigos tal
 * como los dejo ella; sin orden guardado, el del equipo. Una etapa que no
 * esta en lo guardado (la crearon despues) va detras de la que la precede en
 * el orden del equipo, y un codigo que ya no existe se ignora.
 */
export function etapasEnOrden(etapas, orden) {
  const todas = etapas || [];
  if (!Array.isArray(orden) || !orden.length) return todas;
  const porCodigo = new Map(todas.map(e => [e.codigo, e]));
  const codigos = orden.filter(
    (c, i) => porCodigo.has(c) && orden.indexOf(c) === i
  );
  todas.forEach((e, i) => {
    if (codigos.includes(e.codigo)) return;
    const donde = i > 0 ? codigos.indexOf(todas[i - 1].codigo) + 1 : 0;
    codigos.splice(donde, 0, e.codigo);
  });
  return codigos.map(c => porCodigo.get(c));
}

/** Lo que se guarda al reordenar: los codigos, o null si es el orden del equipo. */
export function ordenParaGuardar(etapas, codigos) {
  const delEquipo = (etapas || []).map(e => e.codigo);
  const suyos = (codigos || []).filter(c => delEquipo.includes(c));
  return suyos.join('|') === delEquipo.join('|') ? null : suyos;
}

/** Los codigos con `codigo` un puesto antes (-1) o despues (+1); en el borde, igual. */
export function moverEtapa(codigos, codigo, paso) {
  const desde = codigos.indexOf(codigo);
  const hasta = desde + paso;
  if (desde < 0 || hasta < 0 || hasta >= codigos.length) return codigos;
  const salida = [...codigos];
  salida.splice(desde, 1);
  salida.splice(hasta, 0, codigo);
  return salida;
}

// ----------------------------------------------------------------- avisos

/**
 * Los filtros de arriba que estan puestos, para decirlo a la vista (21/12:
 * un nombre escrito en el buscador se olvidaba y el tablero parecia vacio).
 * `nombres` da el de la propiedad y el del asesor. Cada uno dice como se
 * quita: los campos de `filtrosVacios` que hay que devolver a su valor.
 */
export function filtrosPuestos(f, nombres = {}) {
  const salida = [];
  const texto = String(f.texto || '').trim();
  if (texto)
    salida.push({
      clave: 'texto',
      texto: `Nombre o teléfono: «${texto}»`,
      campos: ['texto'],
    });
  if (f.propiedad)
    salida.push({
      clave: 'propiedad',
      texto:
        f.propiedad === SIN_PROPIEDAD
          ? 'Sin propiedad'
          : `Propiedad: ${nombres.propiedad || 'la elegida'}`,
      campos: ['propiedad'],
    });
  if (f.atiende === 'ia' || f.atiende === 'asesor')
    salida.push({
      clave: 'atiende',
      texto: f.atiende === 'ia' ? 'Atiende la IA' : 'Atiende un asesor',
      campos: ['atiende'],
    });
  const extra = filtrosExtra(f);
  if (extra)
    salida.push({
      clave: 'extra',
      texto: extra === 1 ? '1 filtro más' : `${extra} filtros más`,
      campos: [
        'operacion',
        'distrito',
        'etiqueta',
        'atributo',
        'valor',
        'espera',
        'asesor',
      ],
    });
  return salida;
}

// ---------------------------------------------------------------- escritura

/** "4 min", "2 h", "3 d": hace cuanto fue (segundos desde 1970). */
export function hace(segundos, ahora = Date.now()) {
  if (!segundos) return '';
  const min = Math.max(0, Math.floor((ahora / 1000 - segundos) / 60));
  if (min < 1) return 'ahora';
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / (60 * 24))} d`;
}

export function iniciales(nombre) {
  // De cada palabra, su primera letra o cifra: de "+51 999..." sale "59".
  const primeras = String(nombre || '')
    .trim()
    .split(/\s+/)
    .map(p => p.match(/[\p{L}\p{N}]/u)?.[0])
    .filter(Boolean);
  if (!primeras.length) return '?';
  return (primeras[0] + (primeras[1] || '')).toUpperCase();
}

const NOMBRE_DE_ADJUNTO = {
  image: 'Foto',
  audio: 'Audio',
  video: 'Video',
  file: 'Archivo',
  location: 'Ubicación',
  contact: 'Contacto',
};

/** El ultimo mensaje en una linea: su texto o, si era un archivo, que era. */
export function textoDelUltimo(ultimo) {
  if (!ultimo) return 'Sin mensajes';
  if (ultimo.texto) return ultimo.texto;
  return NOMBRE_DE_ADJUNTO[ultimo.adjunto] || 'Archivo';
}

/** "sáb 21, 10:00 a. m.": el dia y la hora de la visita, en la zona de la cuenta. */
export function cuandoEsLaVisita(iso, zonaHoraria) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const zona = zonaHoraria ? { timeZone: zonaHoraria } : {};
  const dia = d
    .toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', ...zona })
    .replace(/\./g, '');
  const hora = d
    .toLocaleTimeString('es-PE', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      ...zona,
    })
    .replace(/\s+/g, ' ');
  return `${dia}, ${hora}`;
}

export const ESTADO_DE_VISITA = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada por el cliente',
  RESCHEDULE_REQUESTED: 'Pide reprogramar',
};

/**
 * Quien atiende, en una frase: la IA, el asesor por su nombre, o nadie
 * todavia. Un lead puede tener asesor asignado y a la IA contestando a la
 * vez (la IA lo entrega por detras y sigue): entonces, los dos.
 */
export function quienAtiende(lead) {
  if (lead.ia && lead.asesor) return `IA atendiendo · ${lead.asesor.nombre}`;
  if (lead.ia) return 'IA atendiendo';
  if (lead.asesor) return lead.asesor.nombre;
  return 'Sin asignar';
}

/**
 * Los iconos de quien atiende en el pie de la tarjeta (21/12, MadHouse): uno
 * por el asesor asignado y otro por la IA, si esta contestando. Son dos
 * cosas distintas y pueden darse a la vez; antes, con la IA activa, el
 * asesor no salia. Sin ninguno de los dos, «Sin asignar».
 */
export function quienesAtienden(lead) {
  const salida = [];
  if (lead.asesor)
    salida.push({
      de: 'asesor',
      texto: lead.ia
        ? `Asignado a ${lead.asesor.nombre}`
        : `Atiende ${lead.asesor.nombre}`,
    });
  if (lead.ia) salida.push({ de: 'ia', texto: 'IA atendiendo' });
  if (!salida.length) salida.push({ de: 'nadie', texto: 'Sin asignar' });
  return salida;
}

/**
 * Lo que la etapa de destino pide al soltar la tarjeta: 'visita' (fecha y
 * hora), 'motivo' (por que se pierde) o null (se mueve sin preguntar).
 */
export function loQuePide(etapa) {
  if (etapa?.requiereVisita) return 'visita';
  if (etapa?.requiereMotivo) return 'motivo';
  return null;
}

// ------------------------------------------------------------ vista previa

const ACTIVIDAD = 2;
const ENTRANTE = 0;
/** Cuantos mensajes pinta la vista previa: los mas recientes. */
export const MENSAJES_EN_LA_PREVIA = 15;
/** Los que manda Chatwoot de una vez (MessageFinder): si llegan tantos, hay mas. */
const PAGINA_DE_CHATWOOT = 20;

/**
 * Si el chat tiene mas mensajes que los que pinta la vista previa: Chatwoot
 * mando una pagina entera, o hubo que recortar. Para decir «los ultimos N» o
 * «todos» al pie, y no dejar la duda.
 */
export function hayMasMensajes(payload, limite = MENSAJES_EN_LA_PREVIA) {
  const todos = payload || [];
  if (todos.length >= PAGINA_DE_CHATWOOT) return true;
  return todos.filter(m => m && m.message_type !== ACTIVIDAD).length > limite;
}

/**
 * Los ultimos mensajes de un chat para la vista previa, de lo que devuelve
 * Chatwoot (GET conversations/:id/messages). Sin las actividades ("Fulano
 * asigno el chat a..."); las notas privadas salen marcadas como tales.
 */
export function mensajesParaLaPrevia(payload, limite = MENSAJES_EN_LA_PREVIA) {
  return (payload || [])
    .filter(m => m && m.message_type !== ACTIVIDAD)
    .slice(-limite)
    .map(m => {
      let de = 'asesor';
      if (m.private) de = 'nota';
      else if (m.message_type === ENTRANTE) de = 'cliente';
      else if (m.sender?.type === 'agent_bot') de = 'ia';
      return {
        id: m.id,
        de,
        quien: m.sender?.available_name || m.sender?.name || '',
        texto: m.content || '',
        adjunto: m.attachments?.[0]?.file_type || null,
        en: m.created_at,
      };
    });
}

/**
 * Desde que mensaje (su posicion) todo esta sin responder: el primero del
 * cliente tras la ultima respuesta del equipo. -1 si no hay nada pendiente.
 * Una nota privada no es una respuesta.
 */
export function desdeDondeEspera(mensajes) {
  let primero = -1;
  for (let i = mensajes.length - 1; i >= 0; i -= 1) {
    const { de } = mensajes[i];
    if (de === 'asesor' || de === 'ia') break;
    if (de === 'cliente') primero = i;
  }
  return primero;
}

/** Un color de avatar estable para cada lead, de una paleta corta. */
export const PALETA_DE_AVATAR = [
  'bg-n-blue-3 text-n-blue-11',
  'bg-n-teal-3 text-n-teal-11',
  'bg-n-amber-3 text-n-amber-11',
  'bg-n-ruby-3 text-n-ruby-11',
  'bg-n-iris-3 text-n-iris-11',
  'bg-n-violet-3 text-n-violet-11',
];

export function colorDeAvatar(id) {
  const s = String(id ?? '');
  let n = 0;
  for (let i = 0; i < s.length; i += 1) n = (n * 31 + s.charCodeAt(i)) % 9973;
  return PALETA_DE_AVATAR[n % PALETA_DE_AVATAR.length];
}
