import { describe, it, expect } from 'vitest';
import {
  SIN_ASESOR,
  SIN_PROPIEDAD,
  asesoresDe,
  atributosDe,
  claveDePropiedad,
  coincideTexto,
  colorDeAvatar,
  cuandoEsLaVisita,
  cuentaDeColumna,
  deLaColumna,
  desdeDondeEspera,
  distritosDe,
  etapasALaVista,
  etapasEnOrden,
  etapasParaGuardar,
  etiquetasDe,
  filtroDeColumnaVacio,
  filtrosExtra,
  filtrosPuestos,
  filtrosVacios,
  hace,
  hayMasMensajes,
  indiceDePropiedades,
  iniciales,
  loQuePide,
  mensajesParaLaPrevia,
  moverEtapa,
  nombreDePropiedad,
  opcionesDePropiedad,
  operacionesDe,
  ordenParaGuardar,
  pasaFiltros,
  quienAtiende,
  quienesAtienden,
  resumen,
  textoDelUltimo,
  visitaPorVenir,
} from './tablero';

const PROPIEDADES = [
  {
    site: 'madhouse',
    id: 'p1',
    codigo: 'BAR-586',
    titulo: 'Dúplex en Barranco',
    operacion: 'Venta',
    distrito: 'Barranco',
  },
  {
    site: 'madhouse',
    id: 'p2',
    codigo: null,
    titulo: 'Oficina en San Borja',
    operacion: 'Alquiler',
    distrito: 'San Borja',
  },
];
const indice = indiceDePropiedades(PROPIEDADES);

const lead = (id, extra = {}) => ({
  id,
  nombre: `Lead ${id}`,
  telefono: '+51 999 111 222',
  etapa: 'nuevo',
  ia: false,
  asesor: null,
  chat: 10,
  propiedad: null,
  visita: null,
  ultimo: { texto: 'Hola', en: 1000, de: 'cliente', adjunto: null },
  sinResponder: 0,
  etiquetas: [],
  atributos: {},
  actividad: 1000,
  ...extra,
});

const con = (f = {}) => ({ ...filtrosVacios(), ...f });

describe('las propiedades', () => {
  it('se nombran con su código delante, si lo tienen', () => {
    expect(nombreDePropiedad(PROPIEDADES[0])).toBe(
      'BAR-586 · Dúplex en Barranco'
    );
    expect(nombreDePropiedad(PROPIEDADES[1])).toBe('Oficina en San Borja');
    expect(nombreDePropiedad(null)).toBe('');
  });

  it('las opciones del selector van por orden alfabético de lo que se lee', () => {
    expect(opcionesDePropiedad(PROPIEDADES)).toEqual([
      { value: 'madhouse/p1', label: 'BAR-586 · Dúplex en Barranco' },
      { value: 'madhouse/p2', label: 'Oficina en San Borja' },
    ]);
  });

  it('los distritos y las operaciones salen del inventario, sin repetir', () => {
    expect(distritosDe([...PROPIEDADES, PROPIEDADES[0]])).toEqual([
      'Barranco',
      'San Borja',
    ]);
    expect(operacionesDe(PROPIEDADES)).toEqual(['Alquiler', 'Venta']);
  });
});

describe('pasaFiltros: todos se combinan', () => {
  it('sin filtros pasa todo', () => {
    expect(pasaFiltros(lead('a'), con(), indice)).toBe(true);
  });

  it('busca por nombre sin tildes y por teléfono sin espacios', () => {
    const l = lead('a', {
      nombre: 'María Chávez',
      telefono: '+51 987 654 321',
    });
    expect(coincideTexto(l, 'maria')).toBe(true);
    expect(coincideTexto(l, 'CHAVEZ')).toBe(true);
    expect(coincideTexto(l, '987654')).toBe(true);
    expect(coincideTexto(l, '987 654')).toBe(true);
    expect(coincideTexto(l, 'pedro')).toBe(false);
    // Dos cifras sueltas coincidirían con casi cualquier teléfono.
    expect(coincideTexto(l, '98')).toBe(false);
  });

  it('por propiedad: una en concreto, o los que no tienen ninguna', () => {
    const conProp = lead('a', { propiedad: { site: 'madhouse', id: 'p1' } });
    const sinProp = lead('b');
    expect(
      pasaFiltros(conProp, con({ propiedad: 'madhouse/p1' }), indice)
    ).toBe(true);
    expect(
      pasaFiltros(conProp, con({ propiedad: 'madhouse/p2' }), indice)
    ).toBe(false);
    expect(
      pasaFiltros(sinProp, con({ propiedad: SIN_PROPIEDAD }), indice)
    ).toBe(true);
    expect(
      pasaFiltros(conProp, con({ propiedad: SIN_PROPIEDAD }), indice)
    ).toBe(false);
  });

  it('por quién atiende: la IA o un asesor', () => {
    const deLaIa = lead('a', { ia: true });
    const deAsesor = lead('b');
    expect(pasaFiltros(deLaIa, con({ atiende: 'ia' }), indice)).toBe(true);
    expect(pasaFiltros(deAsesor, con({ atiende: 'ia' }), indice)).toBe(false);
    expect(pasaFiltros(deAsesor, con({ atiende: 'asesor' }), indice)).toBe(
      true
    );
    expect(pasaFiltros(deLaIa, con({ atiende: 'asesor' }), indice)).toBe(false);
  });

  it('por asesor: uno, o los que están sin asignar', () => {
    const deAna = lead('a', { asesor: { id: 3, nombre: 'Ana' } });
    const libre = lead('b');
    expect(pasaFiltros(deAna, con({ asesor: '3' }), indice)).toBe(true);
    expect(pasaFiltros(deAna, con({ asesor: '8' }), indice)).toBe(false);
    expect(pasaFiltros(libre, con({ asesor: SIN_ASESOR }), indice)).toBe(true);
    expect(pasaFiltros(deAna, con({ asesor: SIN_ASESOR }), indice)).toBe(false);
  });

  it('venta o alquiler y el distrito son los de su propiedad de interés', () => {
    const venta = lead('a', { propiedad: { site: 'madhouse', id: 'p1' } });
    const alquiler = lead('b', { propiedad: { site: 'madhouse', id: 'p2' } });
    const sinProp = lead('c');
    expect(pasaFiltros(venta, con({ operacion: 'Venta' }), indice)).toBe(true);
    expect(pasaFiltros(alquiler, con({ operacion: 'Venta' }), indice)).toBe(
      false
    );
    expect(pasaFiltros(sinProp, con({ operacion: 'Venta' }), indice)).toBe(
      false
    );
    expect(pasaFiltros(alquiler, con({ distrito: 'San Borja' }), indice)).toBe(
      true
    );
    expect(pasaFiltros(venta, con({ distrito: 'San Borja' }), indice)).toBe(
      false
    );
  });

  it('por etiqueta, por atributo del contacto (con o sin valor) y sin responder', () => {
    const l = lead('a', {
      etiquetas: ['referido'],
      atributos: { forma_de_pago: 'crédito hipotecario' },
      sinResponder: 2,
    });
    expect(pasaFiltros(l, con({ etiqueta: 'referido' }), indice)).toBe(true);
    expect(pasaFiltros(l, con({ etiqueta: 'vendedor' }), indice)).toBe(false);
    expect(pasaFiltros(l, con({ atributo: 'forma_de_pago' }), indice)).toBe(
      true
    );
    expect(
      pasaFiltros(
        l,
        con({ atributo: 'forma_de_pago', valor: 'crédito hipotecario' }),
        indice
      )
    ).toBe(true);
    expect(
      pasaFiltros(l, con({ atributo: 'forma_de_pago', valor: 'mixto' }), indice)
    ).toBe(false);
    expect(pasaFiltros(l, con({ atributo: 'credito' }), indice)).toBe(false);
    expect(pasaFiltros(l, con({ espera: true }), indice)).toBe(true);
    expect(pasaFiltros(lead('b'), con({ espera: true }), indice)).toBe(false);
  });

  it('dos filtros a la vez tienen que cumplirse los dos', () => {
    const l = lead('a', { ia: true, etiquetas: ['referido'] });
    expect(
      pasaFiltros(l, con({ atiende: 'ia', etiqueta: 'referido' }), indice)
    ).toBe(true);
    expect(
      pasaFiltros(l, con({ atiende: 'asesor', etiqueta: 'referido' }), indice)
    ).toBe(false);
  });

  it('cuenta los de «Más filtros» que están puestos', () => {
    expect(filtrosExtra(con())).toBe(0);
    expect(
      filtrosExtra(con({ operacion: 'Venta', espera: true, texto: 'x' }))
    ).toBe(2);
  });
});

describe('cada columna', () => {
  const visibles = [
    lead('a', { actividad: 30 }),
    lead('b', { actividad: 90, nombre: 'Rosa Almeida' }),
    lead('c', { actividad: 60, propiedad: { site: 'madhouse', id: 'p1' } }),
    lead('d', { etapa: 'contactado', actividad: 99 }),
  ];

  it('trae los de su etapa, lo más reciente primero', () => {
    const col = deLaColumna(visibles, 'nuevo');
    expect(col.suyos.map(l => l.id)).toEqual(['b', 'c', 'a']);
    expect(col.filtrando).toBe(false);
    expect(cuentaDeColumna(col)).toBe('3');
  });

  it('con su filtro propio busca, elige propiedad y ordena solo dentro de ella', () => {
    const porNombre = deLaColumna(visibles, 'nuevo', {
      ...filtroDeColumnaVacio(),
      texto: 'rosa',
    });
    expect(porNombre.suyos.map(l => l.id)).toEqual(['b']);
    expect(cuentaDeColumna(porNombre)).toBe('1 de 3');

    const porPropiedad = deLaColumna(visibles, 'nuevo', {
      ...filtroDeColumnaVacio(),
      propiedad: 'madhouse/p1',
    });
    expect(porPropiedad.suyos.map(l => l.id)).toEqual(['c']);

    const antiguos = deLaColumna(visibles, 'nuevo', {
      ...filtroDeColumnaVacio(),
      orden: 'antiguos',
    });
    expect(antiguos.suyos.map(l => l.id)).toEqual(['a', 'c', 'b']);
    // Ordenar no es filtrar: el contador sigue entero.
    expect(cuentaDeColumna(antiguos)).toBe('3');
  });
});

describe('el resumen', () => {
  it('cuenta lo que se ve: leads, con la IA, visitas por venir y sin responder', () => {
    const ahora = new Date('2026-12-15T15:00:00Z').getTime();
    const r = resumen(
      [
        lead('a', { ia: true }),
        lead('b', { sinResponder: 3, visita: { en: '2026-12-20T15:00:00Z' } }),
        lead('c', { visita: { en: '2026-12-01T15:00:00Z' } }),
      ],
      ahora
    );
    expect(r).toEqual({ total: 3, conIa: 1, visitas: 1, sinResponder: 1 });
  });

  it('una visita de hace un rato todavía cuenta; la de ayer, no', () => {
    const ahora = new Date('2026-12-15T15:00:00Z').getTime();
    expect(visitaPorVenir({ en: '2026-12-15T14:00:00Z' }, ahora)).toBe(true);
    expect(visitaPorVenir({ en: '2026-12-14T14:00:00Z' }, ahora)).toBe(false);
    expect(visitaPorVenir(null, ahora)).toBe(false);
  });
});

describe('las listas de los filtros', () => {
  const leads = [
    lead('a', {
      etiquetas: ['referido', 'ia'],
      atributos: { forma_de_pago: 'mixto', propiedad_de_interes: 'Dúplex' },
      asesor: { id: 3, nombre: 'Ana' },
    }),
    lead('b', {
      etiquetas: ['ia'],
      atributos: { forma_de_pago: 'crédito', credito_aprobado: 'sí' },
      asesor: { id: 8, nombre: 'Luis' },
    }),
    lead('c'),
  ];

  it('las etiquetas que llevan los leads, sin repetir', () => {
    expect(etiquetasDe(leads)).toEqual(['ia', 'referido']);
  });

  it('los atributos con el nombre que les dio el equipo y sus valores', () => {
    const definiciones = [
      {
        attribute_key: 'forma_de_pago',
        attribute_display_name: 'Forma de pago',
      },
    ];
    expect(atributosDe(leads, definiciones)).toEqual([
      {
        clave: 'credito_aprobado',
        nombre: 'credito aprobado',
        valores: ['sí'],
      },
      {
        clave: 'forma_de_pago',
        nombre: 'Forma de pago',
        valores: ['crédito', 'mixto'],
      },
    ]);
  });

  it('los asesores que llevan algún lead, y si hay leads sin asesor', () => {
    expect(asesoresDe(leads)).toEqual({
      asesores: [
        { id: 3, nombre: 'Ana' },
        { id: 8, nombre: 'Luis' },
      ],
      sinAsesor: true,
    });
    expect(asesoresDe([leads[0]]).sinAsesor).toBe(false);
  });
});

describe('qué etapas se ven', () => {
  const etapas = [
    { codigo: 'nuevo', terminal: false },
    { codigo: 'contactado', terminal: false },
    { codigo: 'cierre', terminal: true },
    { codigo: 'perdido', terminal: true },
  ];

  it('de fábrica, todas menos Cierre y Perdido', () => {
    expect(etapasALaVista(etapas, undefined)).toEqual(['nuevo', 'contactado']);
    expect(etapasALaVista(etapas, 'basura')).toEqual(['nuevo', 'contactado']);
  });

  it('con lo que eligió la persona, que solo cuenta para etapas que existen', () => {
    expect(
      etapasALaVista(etapas, { perdido: true, nuevo: false, inventada: true })
    ).toEqual(['contactado', 'perdido']);
  });

  it('solo se guarda lo que se aparta de fábrica, y al leerlo sale lo mismo', () => {
    const elegidas = ['contactado', 'perdido'];
    const guardado = etapasParaGuardar(etapas, elegidas);
    expect(guardado).toEqual({ nuevo: false, perdido: true });
    expect(etapasALaVista(etapas, guardado)).toEqual(elegidas);
    expect(etapasParaGuardar(etapas, ['nuevo', 'contactado'])).toEqual({});
  });
});

describe('el orden de las etapas, de cada persona', () => {
  const etapas = [
    'nuevo',
    'contactado',
    'visita',
    'perdido',
    'seguimiento',
  ].map(codigo => ({ codigo }));
  const codigos = lista => lista.map(e => e.codigo);

  it('sin orden guardado, el del equipo', () => {
    expect(etapasEnOrden(etapas, undefined)).toBe(etapas);
    expect(etapasEnOrden(etapas, [])).toBe(etapas);
    expect(etapasEnOrden(etapas, 'basura')).toBe(etapas);
    expect(etapasEnOrden(undefined, ['nuevo'])).toEqual([]);
  });

  it('con el suyo: «Perdido» al final, por ejemplo', () => {
    const orden = ['nuevo', 'contactado', 'visita', 'seguimiento', 'perdido'];
    expect(codigos(etapasEnOrden(etapas, orden))).toEqual(orden);
  });

  it('una etapa creada después va detrás de la que la precede en el equipo', () => {
    // Guardo el orden cuando no existian ni «contactado» ni «seguimiento».
    const orden = ['perdido', 'visita', 'nuevo'];
    expect(codigos(etapasEnOrden(etapas, orden))).toEqual([
      'perdido',
      'seguimiento',
      'visita',
      'nuevo',
      'contactado',
    ]);
  });

  it('ignora los códigos que ya no existen y los repetidos', () => {
    const orden = ['perdido', 'borrada', 'perdido', 'nuevo'];
    expect(codigos(etapasEnOrden(etapas, orden))[0]).toBe('perdido');
    expect(etapasEnOrden(etapas, orden)).toHaveLength(etapas.length);
  });

  it('si queda como el del equipo no se guarda nada', () => {
    expect(ordenParaGuardar(etapas, codigos(etapas))).toBeNull();
    expect(
      ordenParaGuardar(etapas, [
        'contactado',
        'nuevo',
        'inventada',
        'visita',
        'perdido',
        'seguimiento',
      ])
    ).toEqual(['contactado', 'nuevo', 'visita', 'perdido', 'seguimiento']);
  });

  it('con el teclado se corre un puesto; en el borde no se mueve', () => {
    const c = ['a', 'b', 'c'];
    expect(moverEtapa(c, 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(moverEtapa(c, 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moverEtapa(c, 'a', -1)).toBe(c);
    expect(moverEtapa(c, 'c', 1)).toBe(c);
    expect(moverEtapa(c, 'no', 1)).toBe(c);
  });
});

describe('los filtros puestos, a la vista', () => {
  it('sin filtros no hay nada que avisar', () => {
    expect(filtrosPuestos(filtrosVacios())).toEqual([]);
    expect(filtrosPuestos({ ...filtrosVacios(), texto: '   ' })).toEqual([]);
  });

  it('dice lo que se busca, la propiedad, quién atiende y cuántos más', () => {
    const f = {
      ...filtrosVacios(),
      texto: ' pa ',
      propiedad: 'madhouse/p1',
      atiende: 'ia',
      etiqueta: 'referido',
      espera: true,
    };
    const puestos = filtrosPuestos(f, { propiedad: 'BAR-586 · Dúplex' });
    expect(puestos.map(p => p.texto)).toEqual([
      'Nombre o teléfono: «pa»',
      'Propiedad: BAR-586 · Dúplex',
      'Atiende la IA',
      '2 filtros más',
    ]);
    // Cada uno dice que campos devolver a su valor para quitarlo.
    expect(puestos[0].campos).toEqual(['texto']);
    expect(puestos[3].campos).toContain('espera');
    expect(puestos[3].campos).toContain('valor');
  });

  it('«sin propiedad» y un solo filtro de más', () => {
    const f = {
      ...filtrosVacios(),
      propiedad: SIN_PROPIEDAD,
      distrito: 'Surco',
    };
    expect(filtrosPuestos(f).map(p => p.texto)).toEqual([
      'Sin propiedad',
      '1 filtro más',
    ]);
  });
});

describe('cómo se escribe cada dato', () => {
  it('hace cuánto fue', () => {
    const ahora = 1_000_000 * 1000;
    expect(hace(1_000_000 - 20, ahora)).toBe('ahora');
    expect(hace(1_000_000 - 4 * 60, ahora)).toBe('4 min');
    expect(hace(1_000_000 - 2 * 3600, ahora)).toBe('2 h');
    expect(hace(1_000_000 - 3 * 86400, ahora)).toBe('3 d');
    expect(hace(0, ahora)).toBe('');
  });

  it('las iniciales', () => {
    expect(iniciales('María Chávez Soto')).toBe('MC');
    expect(iniciales('rosa')).toBe('R');
    expect(iniciales('+51 999 111 222')).toBe('59');
    expect(iniciales('')).toBe('?');
  });

  it('el último mensaje: su texto o, si era un archivo, qué era', () => {
    expect(textoDelUltimo({ texto: '¿Precio?' })).toBe('¿Precio?');
    expect(textoDelUltimo({ texto: '', adjunto: 'image' })).toBe('Foto');
    expect(textoDelUltimo({ texto: '', adjunto: 'audio' })).toBe('Audio');
    expect(textoDelUltimo({ texto: '', adjunto: 'raro' })).toBe('Archivo');
    expect(textoDelUltimo(null)).toBe('Sin mensajes');
  });

  it('la visita, en la zona de la cuenta y no en la del navegador', () => {
    // 21/12 a las 04:30 UTC son las 23:30 del domingo 20 en Lima.
    const t = cuandoEsLaVisita('2026-12-21T04:30:00Z', 'America/Lima');
    expect(t).toContain('20');
    expect(t).toMatch(/11:30/);
    expect(t.toLowerCase()).toContain('dom');
    expect(cuandoEsLaVisita('no es una fecha', 'America/Lima')).toBe('');
  });

  it('quién atiende', () => {
    expect(quienAtiende(lead('a', { ia: true }))).toBe('IA atendiendo');
    expect(quienAtiende(lead('a', { asesor: { id: 3, nombre: 'Ana' } }))).toBe(
      'Ana'
    );
    expect(quienAtiende(lead('a'))).toBe('Sin asignar');
    // Con asesor asignado y la IA contestando, los dos.
    expect(
      quienAtiende(lead('a', { ia: true, asesor: { id: 3, nombre: 'Ana' } }))
    ).toBe('IA atendiendo · Ana');
  });

  it('los iconos de la tarjeta: el asesor y la IA son dos cosas, y pueden ir juntas', () => {
    const ana = { id: 3, nombre: 'Ana' };
    expect(quienesAtienden(lead('a', { ia: true, asesor: ana }))).toEqual([
      { de: 'asesor', texto: 'Asignado a Ana' },
      { de: 'ia', texto: 'IA atendiendo' },
    ]);
    expect(quienesAtienden(lead('a', { asesor: ana }))).toEqual([
      { de: 'asesor', texto: 'Atiende Ana' },
    ]);
    expect(quienesAtienden(lead('a', { ia: true }))).toEqual([
      { de: 'ia', texto: 'IA atendiendo' },
    ]);
    expect(quienesAtienden(lead('a'))).toEqual([
      { de: 'nadie', texto: 'Sin asignar' },
    ]);
  });

  it('el color del avatar es siempre el mismo para el mismo lead', () => {
    expect(colorDeAvatar('abc')).toBe(colorDeAvatar('abc'));
    expect(colorDeAvatar('abc')).toMatch(/^bg-n-/);
    expect(claveDePropiedad(null)).toBe('');
  });

  it('qué pide cada etapa al soltar la tarjeta', () => {
    expect(loQuePide({ requiereVisita: true })).toBe('visita');
    expect(loQuePide({ requiereMotivo: true })).toBe('motivo');
    expect(loQuePide({})).toBeNull();
    expect(loQuePide(undefined)).toBeNull();
  });
});

describe('la vista previa del chat', () => {
  const payload = [
    { id: 1, message_type: 0, content: 'Hola' },
    { id: 2, message_type: 2, content: 'Ana se asignó el chat' },
    {
      id: 3,
      message_type: 1,
      content: '¡Hola!',
      sender: { type: 'agent_bot', name: 'Asistente' },
    },
    {
      id: 4,
      message_type: 1,
      content: 'Le llamo',
      sender: { type: 'user', name: 'Ana Ruiz', available_name: 'Ana' },
    },
    {
      id: 5,
      message_type: 0,
      content: '',
      attachments: [{ file_type: 'image' }],
    },
    {
      id: 6,
      message_type: 1,
      private: true,
      content: 'Ojo',
      sender: { name: 'Ana' },
    },
    { id: 7, message_type: 0, content: '¿Siguen ahí?' },
  ];

  it('quita las actividades y dice quién escribió cada mensaje', () => {
    const m = mensajesParaLaPrevia(payload);
    expect(m.map(x => [x.id, x.de])).toEqual([
      [1, 'cliente'],
      [3, 'ia'],
      [4, 'asesor'],
      [5, 'cliente'],
      [6, 'nota'],
      [7, 'cliente'],
    ]);
    expect(m[2].quien).toBe('Ana');
    expect(m[3].adjunto).toBe('image');
  });

  it('solo los últimos', () => {
    expect(mensajesParaLaPrevia(payload, 2).map(x => x.id)).toEqual([6, 7]);
    expect(mensajesParaLaPrevia(undefined)).toEqual([]);
  });

  it('sabe si el chat tiene más mensajes de los que pinta', () => {
    // Seis mensajes y un aviso de actividad: caben los seis.
    expect(hayMasMensajes(payload)).toBe(false);
    // Recortando a dos, quedan fuera.
    expect(hayMasMensajes(payload, 2)).toBe(true);
    // Chatwoot manda de veinte en veinte: una pagina llena es que hay mas.
    const pagina = Array.from({ length: 20 }, (_, i) => ({
      id: i,
      message_type: 2,
    }));
    expect(hayMasMensajes(pagina)).toBe(true);
    expect(hayMasMensajes(undefined)).toBe(false);
  });

  it('marca desde dónde está sin responder: una nota privada no es una respuesta', () => {
    const m = mensajesParaLaPrevia(payload);
    // Tras «Le llamo» (posición 2): la foto, la nota y «¿Siguen ahí?».
    expect(desdeDondeEspera(m)).toBe(3);
    expect(desdeDondeEspera(m.slice(0, 3))).toBe(-1);
    expect(desdeDondeEspera([])).toBe(-1);
    // Un chat al que nadie contestó nunca: todo espera.
    expect(desdeDondeEspera(mensajesParaLaPrevia([payload[0]]))).toBe(0);
  });
});
