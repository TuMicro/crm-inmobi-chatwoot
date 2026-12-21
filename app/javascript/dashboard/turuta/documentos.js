// [turuta] Los documentos de la empresa (21/12, MadHouse): la pagina
// «Documentos» (DocumentosPage.vue), contra nuestra API
// (dashboard-app/documentos). Aqui, lo que no pinta: se prueba en
// documentos.spec.js.
//
// Hay dos clases: los de todo el equipo (procedimientos, diagramas) y los
// de solo administradores (testimonio, ficha RUC, partida registral). Quien
// ve que lo decide la API con el usuario de quien mira; la pagina solo pinta
// lo que le llega.

/** Lo que se manda en `paraQuien`. */
export const PARA = [
  { valor: 'equipo', nombre: 'Todo el equipo' },
  { valor: 'administradores', nombre: 'Solo administradores' },
];

/**
 * Las llamadas a nuestra API. `config` es la de la Dashboard App (leadApp.js)
 * y `usuario` el de Chatwoot: su token viaja aparte para que la API sepa
 * quien es y si es administrador (el del panel es compartido).
 */
export function clienteDeDocumentos(config, usuario, accountId) {
  const cuenta = Number(accountId);
  const cabeceras = () => ({
    Authorization: `Bearer ${config?.token || ''}`,
    'X-Chatwoot-Usuario': usuario?.access_token || '',
  });
  const pedir = async (ruta, init = {}) => {
    if (!config) throw new Error('No se pudo leer la configuración del CRM.');
    const r = await fetch(`${config.api}/dashboard-app/documentos${ruta}`, {
      ...init,
      headers: { ...cabeceras(), ...(init.headers || {}) },
    });
    const cuerpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      // El tope lo corta el servidor antes de leer el archivo, en ingles.
      if (r.status === 413)
        throw new Error('El archivo pasa de 25 MB, que es el máximo.');
      const m = Array.isArray(cuerpo.message)
        ? cuerpo.message.join('. ')
        : cuerpo.message;
      throw new Error(m || 'No se pudo completar.');
    }
    return cuerpo;
  };
  const json = { 'Content-Type': 'application/json' };
  return {
    listar: () => pedir(`?accountId=${cuenta}`),
    /** Sube uno nuevo. El navegador pone el Content-Type del formulario. */
    subir: ({ archivo, titulo, descripcion, paraQuien }) => {
      const formulario = new FormData();
      formulario.append('accountId', String(cuenta));
      formulario.append('titulo', titulo);
      formulario.append('descripcion', descripcion || '');
      formulario.append('paraQuien', paraQuien);
      formulario.append('archivo', archivo);
      return pedir('', { method: 'POST', body: formulario });
    },
    cambiar: (id, datos) =>
      pedir(`/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: json,
        body: JSON.stringify({ accountId: cuenta, ...datos }),
      }),
    borrar: id =>
      pedir(`/${encodeURIComponent(id)}?accountId=${cuenta}`, {
        method: 'DELETE',
      }),
    /** El enlace, de cinco minutos, para abrirlo. */
    abrir: id => pedir(`/${encodeURIComponent(id)}/abrir?accountId=${cuenta}`),
  };
}

const sinTildes = s =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** La extension, en minusculas y sin el punto. '' si no tiene. */
export function extensionDe(nombre) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(nombre ?? '').trim());
  return m ? m[1].toLowerCase() : '';
}

/** «Ficha RUC 2026.pdf» → «Ficha RUC 2026»: el titulo que se propone al elegir el archivo. */
export function tituloDesdeArchivo(nombre) {
  return String(nombre ?? '')
    .replace(/\.[A-Za-z0-9]{1,8}$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/** «820 KB», «1.2 MB». */
export function pesoLegible(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Por que ese archivo no se puede subir, o '' si se puede. Es lo mismo que
 * comprueba la API: aqui se dice antes de mandarlo.
 */
export function problemaAlElegir(archivo, { maxBytes, extensiones } = {}) {
  if (!archivo) return '';
  const admitidas = extensiones || [];
  if (admitidas.length && !admitidas.includes(extensionDe(archivo.name)))
    return 'Esa clase de archivo no se admite. Sirven PDF, imágenes, Word, Excel, PowerPoint, TXT y CSV.';
  if (maxBytes && archivo.size > maxBytes)
    return `El archivo pesa ${pesoLegible(archivo.size)} y el máximo son ${pesoLegible(maxBytes)}.`;
  if (!archivo.size) return 'El archivo está vacío.';
  return '';
}

/** Lo que acepta el selector de archivos: «.pdf,.png,...». */
export const aceptados = extensiones =>
  (extensiones || []).map(e => `.${e}`).join(',');

const CLASES = {
  pdf: 'texto',
  txt: 'texto',
  png: 'imagen',
  jpg: 'imagen',
  jpeg: 'imagen',
  webp: 'imagen',
  xls: 'hoja',
  xlsx: 'hoja',
  csv: 'hoja',
  ppt: 'presentacion',
  pptx: 'presentacion',
};

/**
 * Que clase de archivo es, para elegir su icono: 'texto', 'imagen', 'hoja',
 * 'presentacion' u 'otro'. El icono lo pone la pagina y no esto: Tailwind
 * solo genera las clases que ve escritas en los .vue, y un icono nombrado
 * solo aqui saldria en blanco.
 */
export const claseDeArchivo = documento =>
  CLASES[documento?.archivo?.extension] || 'otro';

/** Los que pasan el buscador: por titulo, descripcion o nombre del archivo. */
export function filtrar(documentos, texto) {
  const t = sinTildes(texto).trim();
  if (!t) return documentos || [];
  return (documentos || []).filter(d =>
    [d.titulo, d.descripcion, d.archivo?.nombre].some(v =>
      sinTildes(v).includes(t)
    )
  );
}

/** En dos listas, cada una por orden alfabetico de titulo. */
export function separar(documentos) {
  const porTitulo = (a, b) =>
    String(a.titulo).localeCompare(String(b.titulo), 'es', {
      sensitivity: 'base',
    });
  const lista = [...(documentos || [])].sort(porTitulo);
  return {
    equipo: lista.filter(d => d.paraQuien !== 'administradores'),
    administradores: lista.filter(d => d.paraQuien === 'administradores'),
  };
}

/** «21 dic 2026». */
export function fechaCorta(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleDateString('es-PE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
    .replace(/\./g, '');
}

/** «ficha.pdf · 1.2 MB · subido por Kefrin el 21 dic 2026». */
export function pieDe(documento) {
  const a = documento?.archivo || {};
  const quien = documento?.subidoPor ? `subido por ${documento.subidoPor}` : '';
  const cuando = fechaCorta(documento?.subidoEn);
  const subida = [
    quien || (cuando ? 'subido' : ''),
    cuando ? `el ${cuando}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [a.nombre, pesoLegible(a.bytes), subida].filter(Boolean).join(' · ');
}
