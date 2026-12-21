import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { h, ref } from 'vue';
import { emitter } from 'shared/helpers/mitt';
import TableroPage from './TableroPage.vue';
import { EVENTO_EN_VIVO } from './enVivo';
import { CLAVE_ETAPAS, CLAVE_ORDEN } from './tablero';

// [turuta] El tablero de leads (15/12, MadHouse). Se simula nuestra API (lo
// que manda ya viene recortado a lo que ve quien mira: eso se prueba alli) y
// se comprueba lo que hace la pantalla con ello.

const empujar = vi.fn();
const alerta = vi.fn();
const despachar = vi.fn(async () => {});
const ajustes = ref({});
const mensajesDe = vi.fn();

vi.mock('dashboard/composables/store', () => ({
  useStore: () => ({
    dispatch: despachar,
    getters: {
      get getUISettings() {
        return ajustes.value;
      },
    },
  }),
  useMapGetter: nombre =>
    ({
      'dashboardApps/getRecords': ref([
        { content: [{ url: 'https://api.crm.x/dashboard-app?token=T' }] },
      ]),
      getCurrentUser: ref({ id: 7, name: 'Ana Ruiz', access_token: 'U' }),
      getUISettings: ajustes,
      'attributes/getAttributesByModel': ref(() => [
        {
          attribute_key: 'forma_de_pago',
          attribute_display_name: 'Forma de pago',
        },
      ]),
    })[nombre],
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { accountId: 1 } }),
  useRouter: () => ({ push: empujar }),
}));
vi.mock('dashboard/composables', () => ({
  useAlert: (...args) => alerta(...args),
}));
vi.mock('dashboard/api/inbox/message', () => ({
  default: { getPreviousMessages: (...args) => mensajesDe(...args) },
}));
// vuedraggable de mentira: pinta cada tarjeta y el pie, y deja simular el
// «soltar» con su evento `change`, que es lo unico que la pagina escucha.
vi.mock('vuedraggable', () => ({
  default: {
    name: 'Draggable',
    props: { modelValue: { type: Array, default: () => [] }, itemKey: String },
    emits: ['change', 'end', 'start', 'update:modelValue'],
    render() {
      return h('div', { class: 'lista-falsa' }, [
        ...this.modelValue.map(e => this.$slots.item({ element: e })),
        this.$slots.footer?.(),
      ]);
    },
  },
}));

const ETAPAS = [
  { codigo: 'nuevo', nombre: 'Nuevo', color: null },
  {
    codigo: 'visita_agendada',
    nombre: 'Visita agendada',
    color: '#A3E635',
    requiereVisita: true,
  },
  { codigo: 'separacion', nombre: 'Separación', color: '#16883F' },
  { codigo: 'cierre', nombre: 'Cierre', terminal: true },
  {
    codigo: 'perdido',
    nombre: 'Perdido',
    terminal: true,
    requiereMotivo: true,
  },
].map(e => ({
  intensidad: 1,
  terminal: false,
  requiereMotivo: false,
  requiereVisita: false,
  cargada: !e.terminal,
  ...e,
}));

const PROPIEDADES = [
  {
    site: 'madhouse',
    id: 'p1',
    codigo: 'BAR-586',
    titulo: 'Dúplex en Barranco',
    operacion: 'Venta',
    distrito: 'Barranco',
    direccion: 'Calle Enrique Barrón 586',
  },
  {
    site: 'madhouse',
    id: 'p2',
    codigo: 'SBO-231',
    titulo: 'Oficina en San Borja',
    operacion: 'Alquiler',
    distrito: 'San Borja',
    direccion: null,
  },
];

const lead = (id, nombre, extra = {}) => ({
  id,
  nombre,
  telefono: '+51 999 000 111',
  etapa: 'nuevo',
  ia: false,
  asesor: null,
  chat: 40,
  bandeja: 7,
  propiedad: null,
  visita: null,
  ultimo: { texto: 'Hola', en: 1000, de: 'cliente', adjunto: null },
  sinResponder: 0,
  etiquetas: [],
  atributos: {},
  actividad: 1000,
  ...extra,
});

const tableroDe = () => ({
  yo: { admin: true, agenteId: 7 },
  zonaHoraria: 'America/Lima',
  etapas: ETAPAS.map(e => ({ ...e })),
  motivosPerdida: [{ code: 'precio', name: 'Precio', requiresNote: false }],
  propiedades: PROPIEDADES,
  leads: [
    lead('a', 'María Chávez', {
      ia: true,
      chat: 41,
      propiedad: { site: 'madhouse', id: 'p1' },
      ultimo: { texto: '¿Cuál es el precio?', en: 3000, de: 'cliente' },
      actividad: 3000,
    }),
    lead('b', 'Roberto Ramírez', {
      chat: 42,
      asesor: { id: 3, nombre: 'Ana' },
      sinResponder: 2,
      etiquetas: ['referido'],
      atributos: { forma_de_pago: 'mixto' },
      actividad: 2000,
    }),
    lead('c', 'Carlos Gómez', {
      etapa: 'visita_agendada',
      chat: 43,
      asesor: { id: 8, nombre: 'Luis' },
      propiedad: { site: 'madhouse', id: 'p2' },
      visita: { en: '2099-12-20T15:00:00Z', estado: 'CONFIRMED' },
    }),
  ],
  generadoEn: '2026-12-15T15:00:00Z',
});

let tablero;
let llamadas;

/** Nuestra API de mentira: el tablero al leer, un «ok» al mover. */
function api({ falla } = {}) {
  llamadas = [];
  const fetchFalso = vi.fn(async (url, init = {}) => {
    llamadas.push({ url, init });
    if (falla) return { ok: false, json: async () => ({ message: falla }) };
    if (init.method === 'PATCH') return { ok: true, json: async () => ({}) };
    // Una copia: lo que la pagina cambie no toca lo que «hay en el servidor».
    return { ok: true, json: async () => JSON.parse(JSON.stringify(tablero)) };
  });
  vi.stubGlobal('fetch', fetchFalso);
  return fetchFalso;
}

const MoverFalso = {
  name: 'TableroMover',
  props: { motivos: Array, guardando: Boolean },
  emits: ['confirmar', 'cancelar'],
  data: () => ({ pedido: null, cerrado: false }),
  methods: {
    abrir(p) {
      this.pedido = p;
    },
    cerrar() {
      this.cerrado = true;
    },
  },
  render: () => null,
};

// Las notas del contacto son las del panel del chat: aqui basta saber de
// que contacto se piden.
const NotasFalsas = {
  name: 'ContactNotes',
  props: { contactId: [String, Number], libre: Boolean },
  template: '<div data-test="notas-falsas">{{ contactId }}</div>',
};

const montar = async () => {
  const w = mount(TableroPage, {
    global: {
      stubs: {
        Icon: true,
        TableroMover: MoverFalso,
        ContactNotes: NotasFalsas,
      },
    },
  });
  await flushPromises();
  return w;
};

const columna = (w, codigo) => w.find(`[data-columna="${codigo}"]`);
const nombresEn = (w, codigo) =>
  columna(w, codigo)
    .findAll('article')
    .map(a => a.attributes('data-lead'));
const soltarEn = async (w, codigo, id) => {
  const elemento = w.vm.$.setupState.leads.find(l => l.id === id);
  await columna(w, codigo)
    .findComponent({ name: 'Draggable' })
    .vm.$emit('change', { added: { element: elemento } });
  await flushPromises();
};

// Cada pagina montada escucha los avisos en vivo hasta que se desmonta: sin
// esto, las de las pruebas anteriores seguirian contestando a los de la ultima.
enableAutoUnmount(afterEach);

describe('TableroPage', () => {
  beforeEach(() => {
    tablero = tableroDe();
    ajustes.value = {};
    empujar.mockClear();
    alerta.mockClear();
    despachar.mockClear();
    mensajesDe.mockReset();
    mensajesDe.mockResolvedValue({ data: { payload: [] } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('pide el tablero con el token del panel y con el de quien mira', async () => {
    api();
    await montar();
    expect(llamadas[0].url).toBe(
      'https://api.crm.x/dashboard-app/tablero?accountId=1'
    );
    expect(llamadas[0].init.headers).toMatchObject({
      Authorization: 'Bearer T',
      'X-Chatwoot-Usuario': 'U',
    });
  });

  it('una columna por etapa con su número de leads; Cierre y Perdido vienen ocultas', async () => {
    api();
    const w = await montar();
    expect(
      w.findAll('[data-columna]').map(c => c.attributes('data-columna'))
    ).toEqual(['nuevo', 'visita_agendada', 'separacion']);
    expect(columna(w, 'nuevo').find('[data-test="cuenta"]').text()).toBe('2');
    expect(
      columna(w, 'visita_agendada').find('[data-test="cuenta"]').text()
    ).toBe('1');
    // Lo mas reciente primero.
    expect(nombresEn(w, 'nuevo')).toEqual(['a', 'b']);
    expect(columna(w, 'separacion').find('[data-test="vacia"]').text()).toBe(
      'Sin leads'
    );
  });

  it('cada columna lleva el color de su etapa', async () => {
    api();
    const w = await montar();
    expect(columna(w, 'visita_agendada').classes()).toContain('con-color');
    expect(columna(w, 'visita_agendada').attributes('style')).toContain(
      '--c: #A3E635'
    );
    expect(columna(w, 'nuevo').classes()).not.toContain('con-color');
  });

  it('en cada lead: nombre, propiedad con su código, último mensaje, visita, la marca de la IA y la burbuja', async () => {
    api();
    const w = await montar();
    const maria = w.find('[data-lead="a"]');
    expect(maria.text()).toContain('María Chávez');
    expect(maria.text()).toContain('BAR-586');
    expect(maria.text()).toContain('Dúplex en Barranco');
    expect(maria.text()).toContain('¿Cuál es el precio?');
    // Quien atiende va en un icono; el texto, al pasar el raton.
    expect(maria.find('[data-test="ia"]').attributes('title')).toBe(
      'IA atendiendo'
    );
    expect(maria.find('[data-test="ia"]').text()).toBe('');
    expect(maria.find('[data-test="sin-responder"]').exists()).toBe(false);

    const roberto = w.find('[data-lead="b"]');
    expect(roberto.text()).toContain('Sin propiedad');
    expect(roberto.find('[data-test="asesor"]').attributes('title')).toBe(
      'Atiende Ana'
    );
    expect(roberto.find('[data-test="sin-responder"]').text()).toBe('2');
    expect(
      roberto.find('[data-test="sin-responder"]').attributes('title')
    ).toBe('2 mensajes sin responder');

    const carlos = w.find('[data-lead="c"]');
    expect(carlos.find('[data-test="visita"]').text()).toContain('Visita');
    expect(carlos.find('[data-test="visita"]').attributes('title')).toBe(
      'Confirmada por el cliente'
    );
  });

  it('el resumen de arriba cambia con los filtros', async () => {
    api();
    const w = await montar();
    const resumen = () =>
      w.find('[data-test="resumen"]').text().replace(/\s+/g, ' ');
    expect(resumen()).toBe(
      '3 leads a la vista 1 con la IA 1 visitas agendadas 1 sin responder'
    );
    await w.find('[data-test="atiende-ia"]').trigger('click');
    expect(resumen()).toBe(
      '1 leads a la vista 1 con la IA 0 visitas agendadas 0 sin responder'
    );
    expect(nombresEn(w, 'nuevo')).toEqual(['a']);
    expect(nombresEn(w, 'visita_agendada')).toEqual([]);
  });

  it('filtra por propiedad, por nombre o teléfono y por «sin responder»', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="propiedad"]').setValue('madhouse/p2');
    expect(nombresEn(w, 'nuevo')).toEqual([]);
    expect(nombresEn(w, 'visita_agendada')).toEqual(['c']);
    await w.find('[data-test="propiedad"]').setValue('');

    await w.find('[data-test="buscar"]').setValue('roberto');
    expect(nombresEn(w, 'nuevo')).toEqual(['b']);
    await w.find('[data-test="buscar"]').setValue('');

    await w.find('[data-test="mas-filtros"]').trigger('click');
    await w.find('[data-test="espera"]').trigger('click');
    expect(nombresEn(w, 'nuevo')).toEqual(['b']);
    // El boton dice cuantos filtros de dentro estan puestos.
    expect(w.find('[data-test="mas-filtros"]').text()).toContain('1');
  });

  it('«Más filtros» ofrece las etiquetas y los atributos que tienen los leads, con su nombre', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="mas-filtros"]').trigger('click');
    expect(w.find('[data-test="etiqueta"]').text()).toContain('referido');
    expect(w.find('[data-test="atributo"]').text()).toContain('Forma de pago');
    await w.find('[data-test="atributo"]').setValue('forma_de_pago');
    expect(nombresEn(w, 'nuevo')).toEqual(['b']);
    expect(w.find('[data-test="valor"]').text()).toContain('mixto');
    // Con mas de un asesor entre los leads, se puede filtrar por asesor.
    await w.find('[data-test="filtro-asesor"]').setValue('8');
    expect(nombresEn(w, 'visita_agendada')).toEqual([]);
  });

  it('el filtro por asesor no sale cuando no hay entre quiénes elegir', async () => {
    api();
    tablero.leads = tablero.leads.map(l => ({
      ...l,
      asesor: { id: 3, nombre: 'Ana' },
    }));
    const w = await montar();
    await w.find('[data-test="mas-filtros"]').trigger('click');
    expect(w.find('[data-test="filtro-asesor"]').exists()).toBe(false);
  });

  it('cada etapa tiene su propio filtro, que solo afecta a su columna', async () => {
    api();
    const w = await montar();
    await columna(w, 'nuevo').find('[data-test="embudo"]').trigger('click');
    const panel = columna(w, 'nuevo').find('[data-test="filtro-de-columna"]');
    await panel.find('input').setValue('maría');
    expect(nombresEn(w, 'nuevo')).toEqual(['a']);
    expect(columna(w, 'nuevo').find('[data-test="cuenta"]').text()).toBe(
      '1 de 2'
    );
    expect(nombresEn(w, 'visita_agendada')).toEqual(['c']);
    await panel.find('input').setValue('nadie');
    expect(columna(w, 'nuevo').find('[data-test="vacia"]').text()).toBe(
      'Ninguno con ese filtro'
    );
  });

  it('encender una etapa oculta la guarda para esa persona y la carga', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="etapas"]').trigger('click');
    expect(w.find('[data-test="etapas"]').text()).toContain('3 de 5');
    // El store de mentira guarda lo que se le manda, como el de verdad.
    despachar.mockImplementation(async (accion, datos) => {
      if (accion === 'updateUISettings') ajustes.value = datos.uiSettings;
    });
    await w.find('[data-test="ver-perdido"]').setValue(true);
    await flushPromises();
    expect(despachar).toHaveBeenCalledWith('updateUISettings', {
      uiSettings: { [CLAVE_ETAPAS]: { perdido: true } },
    });
    // Perdido no venia cargada: se pide otra vez, ahora con ella.
    expect(llamadas.at(-1).url).toContain(
      'etapas=nuevo%2Cvisita_agendada%2Cseparacion%2Cperdido'
    );
    expect(columna(w, 'perdido').exists()).toBe(true);
  });

  it('quien ya tenía encendida una etapa de final la recibe al abrir', async () => {
    api();
    ajustes.value = { [CLAVE_ETAPAS]: { cierre: true, nuevo: false } };
    const w = await montar();
    expect(llamadas).toHaveLength(2);
    expect(llamadas[1].url).toContain(
      'etapas=visita_agendada%2Cseparacion%2Ccierre'
    );
    expect(
      w.findAll('[data-columna]').map(c => c.attributes('data-columna'))
    ).toEqual(['visita_agendada', 'separacion', 'cierre']);
  });

  it('soltar la tarjeta en otra etapa la mueve y lo guarda con quien lo hizo', async () => {
    api();
    const w = await montar();
    await soltarEn(w, 'separacion', 'b');
    const guardado = llamadas.find(l => l.init.method === 'PATCH');
    expect(guardado.url).toBe('https://api.crm.x/leads/b/stage');
    expect(JSON.parse(guardado.init.body)).toEqual({
      toStageCode: 'separacion',
      actorAgentId: 7,
      actorName: 'Ana Ruiz',
    });
    expect(alerta).toHaveBeenCalledWith('Roberto Ramírez pasó a Separación.');
    // Y despues vuelve a leer el tablero.
    expect(llamadas.at(-1).init.method).toBeUndefined();
  });

  it('soltarla sobre la cabecera de otra columna también la mueve', async () => {
    api();
    const w = await montar();
    // SortableJS solo mira su lista: para él la tarjeta no cambió de sitio
    // (`to` y `from` son la misma). La página mira qué columna hay debajo.
    const lista = columna(w, 'nuevo').findComponent({ name: 'Draggable' });
    const cabecera = columna(w, 'separacion').find('h2').element;
    document.elementFromPoint = vi.fn(() => cabecera);
    await lista.vm.$emit('end', {
      to: lista.element,
      from: lista.element,
      item: w.find('[data-lead="b"]').element,
      originalEvent: { clientX: 700, clientY: 120 },
    });
    await flushPromises();
    expect(document.elementFromPoint).toHaveBeenCalledWith(700, 120);
    const guardado = llamadas.find(l => l.init.method === 'PATCH');
    expect(guardado.url).toBe('https://api.crm.x/leads/b/stage');
    expect(JSON.parse(guardado.init.body).toStageCode).toBe('separacion');
    delete document.elementFromPoint;
  });

  it('y con el dedo, donde se levanta', async () => {
    api();
    const w = await montar();
    const lista = columna(w, 'nuevo').findComponent({ name: 'Draggable' });
    document.elementFromPoint = vi.fn(() => columna(w, 'separacion').element);
    await lista.vm.$emit('end', {
      to: lista.element,
      from: lista.element,
      item: w.find('[data-lead="b"]').element,
      originalEvent: { changedTouches: [{ clientX: 300, clientY: 400 }] },
    });
    await flushPromises();
    expect(document.elementFromPoint).toHaveBeenCalledWith(300, 400);
    expect(llamadas.some(l => l.init.method === 'PATCH')).toBe(true);
    delete document.elementFromPoint;
  });

  it('soltarla fuera de cualquier columna, o en la suya, no hace nada', async () => {
    api();
    const w = await montar();
    const lista = columna(w, 'nuevo').findComponent({ name: 'Draggable' });
    const item = w.find('[data-lead="b"]').element;
    document.elementFromPoint = vi.fn(() => document.body);
    await lista.vm.$emit('end', {
      to: lista.element,
      from: lista.element,
      item,
      originalEvent: { clientX: 5, clientY: 5 },
    });
    document.elementFromPoint = vi.fn(() => columna(w, 'nuevo').element);
    await lista.vm.$emit('end', {
      to: lista.element,
      from: lista.element,
      item,
      originalEvent: { clientX: 100, clientY: 300 },
    });
    await flushPromises();
    expect(llamadas.some(l => l.init.method === 'PATCH')).toBe(false);
    delete document.elementFromPoint;
  });

  it('soltarla en la misma etapa no hace nada', async () => {
    api();
    const w = await montar();
    await soltarEn(w, 'nuevo', 'b');
    expect(llamadas.some(l => l.init.method === 'PATCH')).toBe(false);
  });

  it('si la etapa pide un dato, lo pregunta al soltar y no mueve hasta tenerlo', async () => {
    api();
    const w = await montar();
    await soltarEn(w, 'visita_agendada', 'a');
    const mover = w.findComponent({ name: 'TableroMover' });
    expect(mover.vm.pedido.etapa.codigo).toBe('visita_agendada');
    expect(mover.vm.pedido.lead.id).toBe('a');
    // La direccion de su propiedad de interes viene propuesta.
    expect(mover.vm.pedido.direccion).toBe('Calle Enrique Barrón 586');
    expect(llamadas.some(l => l.init.method === 'PATCH')).toBe(false);
    expect(nombresEn(w, 'nuevo')).toContain('a');

    await mover.vm.$emit('confirmar', {
      lead: mover.vm.pedido.lead,
      etapa: mover.vm.pedido.etapa,
      datos: {
        visitAt: '2099-12-20T15:00:00.000Z',
        visitAddress: 'Av. Larco 345',
      },
    });
    await flushPromises();
    const guardado = llamadas.find(l => l.init.method === 'PATCH');
    expect(JSON.parse(guardado.init.body)).toMatchObject({
      toStageCode: 'visita_agendada',
      visitAt: '2099-12-20T15:00:00.000Z',
      visitAddress: 'Av. Larco 345',
    });
    expect(mover.vm.cerrado).toBe(true);
  });

  it('si la API rechaza el cambio, lo dice y la tarjeta se queda donde estaba', async () => {
    api();
    const w = await montar();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ message: 'No se puede pasar a esa etapa' }),
      }))
    );
    await soltarEn(w, 'separacion', 'b');
    expect(alerta).toHaveBeenCalledWith('No se puede pasar a esa etapa');
    expect(nombresEn(w, 'nuevo')).toContain('b');
    expect(nombresEn(w, 'separacion')).toEqual([]);
  });

  it('pulsar un lead abre a un lado sus etiquetas, sus atributos y sus últimos mensajes', async () => {
    api();
    mensajesDe.mockResolvedValue({
      data: {
        payload: [
          {
            id: 1,
            message_type: 1,
            content: 'Hola, Roberto',
            sender: { type: 'user', name: 'Ana' },
          },
          { id: 2, message_type: 0, content: 'Buenas tardes' },
          { id: 3, message_type: 0, content: '¿Me pueden llamar?' },
        ],
      },
    });
    const w = await montar();
    await w.find('[data-lead="b"]').trigger('click');
    await flushPromises();
    const previa = w.find('[data-turuta="tablero-previa"]');
    expect(mensajesDe).toHaveBeenCalledWith({ conversationId: 42 });
    expect(previa.find('[data-test="datos"]').text()).toContain('referido');
    expect(previa.find('[data-test="datos"]').text()).toContain(
      'Forma de pago'
    );
    expect(previa.find('[data-test="datos"]').text()).toContain('mixto');
    expect(previa.find('[data-test="mensajes"]').text()).toContain(
      '¿Me pueden llamar?'
    );
    expect(previa.find('[data-test="corte"]').text()).toBe('2 sin responder');
    // La tarjeta elegida queda marcada.
    expect(w.find('[data-lead="b"]').classes()).toContain('outline-n-brand');
  });

  it('desde la vista previa también se cambia de etapa, sin arrastrar', async () => {
    api();
    const w = await montar();
    await w.find('[data-lead="b"]').trigger('click');
    await flushPromises();
    await w
      .find('[data-turuta="tablero-previa"] select')
      .setValue('separacion');
    await flushPromises();
    const guardado = llamadas.find(l => l.init.method === 'PATCH');
    expect(guardado.url).toBe('https://api.crm.x/leads/b/stage');
  });

  it('«Abrir chat» lleva a la conversación del lead', async () => {
    api();
    const w = await montar();
    const boton = w
      .find('[data-lead="c"]')
      .findAll('button')
      .find(b => b.text() === 'Abrir chat');
    await boton.trigger('click');
    expect(empujar).toHaveBeenCalledWith('/app/accounts/1/conversations/43');
    // Y no abre la vista previa: el boton no cuenta como pulsar la tarjeta.
    expect(w.find('[data-turuta="tablero-previa"]').exists()).toBe(false);
  });

  it('con muchos leads en una etapa pinta los primeros y ofrece ver más', async () => {
    api();
    tablero.leads = Array.from({ length: 55 }, (_, i) =>
      lead(`l${i}`, `Lead ${i}`, { actividad: 5000 - i })
    );
    const w = await montar();
    expect(nombresEn(w, 'nuevo')).toHaveLength(40);
    expect(columna(w, 'nuevo').find('[data-test="cuenta"]').text()).toBe('55');
    await columna(w, 'nuevo').find('[data-test="ver-mas"]').trigger('click');
    expect(nombresEn(w, 'nuevo')).toHaveLength(55);
    expect(columna(w, 'nuevo').find('[data-test="ver-mas"]').exists()).toBe(
      false
    );
  });

  it('si la API no deja verlo, enseña su mensaje', async () => {
    api({ falla: 'Para ver el tablero hay que entrar al CRM con tu usuario' });
    const w = await montar();
    expect(w.find('[role="alert"]').text()).toBe(
      'Para ver el tablero hay que entrar al CRM con tu usuario'
    );
    expect(w.find('[data-test="columnas"]').exists()).toBe(false);
  });

  it('con asesor asignado y la IA contestando, la tarjeta enseña los dos iconos', async () => {
    api();
    // María: la atiende la IA y además está asignada a Ana.
    tablero.leads[0].asesor = { id: 3, nombre: 'Ana' };
    const w = await montar();
    const maria = w.find('[data-lead="a"]');
    expect(maria.find('[data-test="asesor"]').attributes('title')).toBe(
      'Asignado a Ana'
    );
    expect(maria.find('[data-test="ia"]').attributes('title')).toBe(
      'IA atendiendo'
    );
    // Roberto, solo con asesor: un icono. Y uno sin nadie, el de «Sin asignar».
    const roberto = w.find('[data-lead="b"]');
    expect(roberto.find('[data-test="ia"]').exists()).toBe(false);
    tablero.leads[1].asesor = null;
    const otro = await montar();
    expect(
      otro.find('[data-lead="b"] [data-test="sin-asignar"]').attributes('title')
    ).toBe('Sin asignar');
  });

  it('el botón de notas de la tarjeta abre a un lado las notas de su contacto', async () => {
    api();
    tablero.leads[1].contacto = 512;
    const w = await montar();
    await w.find('[data-lead="b"] [data-test="notas"]').trigger('click');
    await flushPromises();
    const previa = w.find('[data-turuta="tablero-previa"]');
    expect(previa.find('[data-test="notas-falsas"]').text()).toBe('512');
    expect(
      previa.find('[data-test="pestana-notas"]').attributes('aria-selected')
    ).toBe('true');
    // No abre el chat ni pide sus mensajes para pintarlos.
    expect(empujar).not.toHaveBeenCalled();
    expect(previa.find('[data-test="mensajes"]').exists()).toBe(false);

    // De ahi se pasa a los mensajes y se vuelve, sin cerrar.
    await previa.find('[data-test="pestana-mensajes"]').trigger('click');
    expect(previa.find('[data-test="mensajes"]').exists()).toBe(true);
    expect(previa.find('[data-test="notas-falsas"]').exists()).toBe(false);

    // Pulsar la tarjeta abre siempre los mensajes, aunque antes se mirasen las notas.
    await w.find('[data-lead="b"] [data-test="notas"]').trigger('click');
    await w.find('[data-lead="a"]').trigger('click');
    await flushPromises();
    expect(
      w.find('[data-test="pestana-mensajes"]').attributes('aria-selected')
    ).toBe('true');
  });

  it('un lead sin contacto dice que no hay dónde anotar', async () => {
    api();
    const w = await montar();
    await w.find('[data-lead="c"] [data-test="notas"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="notas-del-lead"]').text()).toContain(
      'todavía no tiene un contacto'
    );
  });

  it('con un filtro de arriba puesto lo dice bien a la vista, y se quita con su aspa', async () => {
    api();
    const w = await montar();
    expect(w.find('[data-test="filtrando"]').exists()).toBe(false);
    expect(w.find('[data-test="buscar"]').classes()).not.toContain(
      'turuta-buscando'
    );

    await w.find('[data-test="buscar"]').setValue('roberto');
    const aviso = w.find('[data-test="filtrando"]');
    expect(aviso.text()).toContain('Estás filtrando:');
    expect(aviso.find('[data-test="puesto-texto"]').text()).toContain(
      'Nombre o teléfono: «roberto»'
    );
    expect(aviso.text()).toContain('Ves 1 de 3');
    // El buscador queda resaltado.
    expect(w.find('[data-test="buscar"]').classes()).toContain(
      'turuta-buscando'
    );
    // Una etapa que tiene leads y el filtro esconde no dice «Sin leads».
    expect(
      columna(w, 'visita_agendada').find('[data-test="vacia"]').text()
    ).toBe('Ninguno con ese filtro');
    expect(columna(w, 'separacion').find('[data-test="vacia"]').text()).toBe(
      'Sin leads'
    );

    await aviso.find('[data-test="puesto-texto"] button').trigger('click');
    expect(w.find('[data-test="filtrando"]').exists()).toBe(false);
    expect(w.find('[data-test="buscar"]').element.value).toBe('');
    expect(nombresEn(w, 'nuevo')).toEqual(['a', 'b']);
  });

  it('«Quitar todos» deja el tablero sin filtros', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="propiedad"]').setValue('madhouse/p2');
    await w.find('[data-test="atiende-asesor"]').trigger('click');
    const textos = w
      .findAll('[data-test="filtrando"] [data-test^="puesto-"]')
      .map(p => p.text());
    expect(textos).toEqual([
      'Propiedad: SBO-231 · Oficina en San Borja',
      'Atiende un asesor',
    ]);
    await w.find('[data-test="quitar-todos"]').trigger('click');
    expect(w.find('[data-test="filtrando"]').exists()).toBe(false);
    expect(nombresEn(w, 'nuevo')).toEqual(['a', 'b']);
  });

  it('las columnas salen en el orden que guardó la persona', async () => {
    api();
    ajustes.value = {
      [CLAVE_ORDEN]: ['separacion', 'nuevo', 'visita_agendada'],
    };
    const w = await montar();
    expect(
      w.findAll('[data-columna]').map(c => c.attributes('data-columna'))
    ).toEqual(['separacion', 'nuevo', 'visita_agendada']);
  });

  it('en «Etapas» se reordenan arrastrando, y se guarda para esa persona', async () => {
    api();
    const w = await montar();
    despachar.mockImplementation(async (accion, datos) => {
      if (accion === 'updateUISettings') ajustes.value = datos.uiSettings;
    });
    await w.find('[data-test="etapas"]').trigger('click');
    expect(w.find('[data-test="orden-del-equipo"]').exists()).toBe(false);
    const fila = w.find('[data-test="fila-etapas"]');
    const fichas = () =>
      fila
        .findAll('[data-etapa-ficha]')
        .map(f => f.attributes('data-etapa-ficha'));
    expect(fichas()).toEqual(ETAPAS.map(e => e.codigo));

    // «Perdido» delante de «Cierre», y «Nuevo» al final de las que se ven.
    const nuevo = [
      'visita_agendada',
      'separacion',
      'nuevo',
      'perdido',
      'cierre',
    ];
    await fila.findComponent({ name: 'Draggable' }).vm.$emit(
      'update:modelValue',
      nuevo.map(c => ETAPAS.find(e => e.codigo === c))
    );
    await flushPromises();
    expect(despachar).toHaveBeenCalledWith('updateUISettings', {
      uiSettings: { [CLAVE_ORDEN]: nuevo },
    });
    expect(fichas()).toEqual(nuevo);
    expect(
      w.findAll('[data-columna]').map(c => c.attributes('data-columna'))
    ).toEqual(['visita_agendada', 'separacion', 'nuevo']);

    // Con el teclado, desde el agarre: «Nuevo» un puesto a la izquierda.
    await w.find('[data-test="agarre-nuevo"]').trigger('keydown.left');
    await flushPromises();
    expect(fichas().slice(0, 3)).toEqual([
      'visita_agendada',
      'nuevo',
      'separacion',
    ]);

    // Y se vuelve al del equipo: no queda nada guardado.
    await w.find('[data-test="orden-del-equipo"]').trigger('click');
    await flushPromises();
    expect(ajustes.value[CLAVE_ORDEN]).toBeNull();
    expect(fichas()).toEqual(ETAPAS.map(e => e.codigo));
    expect(w.find('[data-test="orden-del-equipo"]').exists()).toBe(false);
  });

  it('con una tarjeta en el aire el tablero no deja seleccionar texto', async () => {
    api();
    const w = await montar();
    const quitar = vi.fn();
    vi.stubGlobal('getSelection', () => ({ removeAllRanges: quitar }));
    const raiz = w.find('[data-turuta="tablero"]');
    const lista = columna(w, 'nuevo').findComponent({ name: 'Draggable' });
    expect(raiz.classes()).not.toContain('arrastrando');
    await lista.vm.$emit('start', {});
    expect(raiz.classes()).toContain('arrastrando');
    // Lo que hubiera marcado se desmarca al levantar la tarjeta.
    expect(quitar).toHaveBeenCalled();
    await lista.vm.$emit('end', {});
    expect(raiz.classes()).not.toContain('arrastrando');
  });

  it('el pie de la vista previa dice cuántos mensajes enseña', async () => {
    api();
    mensajesDe.mockResolvedValue({
      data: {
        payload: [
          { id: 1, message_type: 0, content: 'Hola' },
          {
            id: 2,
            message_type: 1,
            content: 'Buenas',
            sender: { name: 'Ana' },
          },
        ],
      },
    });
    const w = await montar();
    await w.find('[data-lead="b"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="pie-de-mensajes"]').text()).toBe(
      'Sus 2 mensajes: el chat entero.'
    );

    // Un chat largo: Chatwoot manda veinte y la vista previa pinta quince.
    mensajesDe.mockResolvedValue({
      data: {
        payload: Array.from({ length: 20 }, (_, i) => ({
          id: i + 1,
          message_type: 0,
          content: `m${i}`,
        })),
      },
    });
    await w.find('[data-lead="a"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="pie-de-mensajes"]').text()).toBe(
      'Los 15 mensajes más recientes. Los anteriores, en el chat.'
    );
  });

  it('se actualiza solo cuando Chatwoot avisa de un mensaje o de un cambio', async () => {
    vi.useFakeTimers();
    api();
    const w = mount(TableroPage, {
      global: { stubs: { Icon: true, TableroMover: MoverFalso } },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(llamadas).toHaveLength(1);

    // Entra un mensaje: Roberto pasa a tener 3 sin responder.
    tablero.leads[1].sinResponder = 3;
    emitter.emit(EVENTO_EN_VIVO, 'message.created');
    emitter.emit(EVENTO_EN_VIVO, 'conversation.updated');
    await vi.advanceTimersByTimeAsync(2000);
    // Los dos avisos seguidos, una sola lectura.
    expect(llamadas).toHaveLength(2);
    expect(w.find('[data-lead="b"] [data-test="sin-responder"]').text()).toBe(
      '3'
    );

    // Y sin avisos, pasado un minuto vuelve a mirar (lo comprueba cada 15 s).
    await vi.advanceTimersByTimeAsync(80000);
    expect(llamadas.length).toBeGreaterThanOrEqual(3);
    w.unmount();
  });
});
