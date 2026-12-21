import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { h, ref } from 'vue';
import AgendaPage from './AgendaPage.vue';

// [turuta] La agenda de visitas (15/12, MadHouse). Se simula nuestra API (que
// ya manda solo las visitas que ve quien mira: eso se prueba alli) y se
// comprueba que la pantalla pide el tramo justo y pone cada visita en su dia.

const empujar = vi.fn();

vi.mock('dashboard/composables/store', () => ({
  useStore: () => ({ dispatch: vi.fn() }),
  useMapGetter: nombre =>
    ({
      'dashboardApps/getRecords': ref([
        { content: [{ url: 'https://api.crm.x/dashboard-app?token=T' }] },
      ]),
      getCurrentUser: ref({ id: 7, name: 'Ana', access_token: 'U' }),
    })[nombre],
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { accountId: 1 } }),
  useRouter: () => ({ push: empujar }),
}));

const DialogFalso = {
  props: {
    title: String,
    confirmButtonLabel: String,
    disableConfirmButton: Boolean,
    solid: Boolean,
  },
  emits: ['confirm', 'close'],
  data: () => ({ abierto: false }),
  methods: {
    open() {
      this.abierto = true;
    },
    close() {
      this.abierto = false;
      this.$emit('close');
    },
  },
  render() {
    if (!this.abierto) return null;
    return h('div', { class: 'dialogo' }, [
      h('h3', this.title),
      this.$slots.default?.(),
      h(
        'button',
        {
          class: 'confirmar',
          disabled: this.disableConfirmButton,
          onClick: () => this.$emit('confirm'),
        },
        this.confirmButtonLabel
      ),
    ]);
  },
};

const visita = (id, en, extra = {}) => ({
  id,
  leadId: `lead-${id}`,
  en,
  estado: 'SCHEDULED',
  direccion: 'Av. Larco 345',
  invitados: [],
  recordatorio: 'PENDING',
  cliente: `Cliente ${id}`,
  telefono: '+51 999 000 111',
  chat: 40,
  etapa: 'Visita agendada',
  asesor: { id: 3, nombre: 'Ana' },
  agendadaPor: 'Kefrin',
  propiedad: { codigo: 'BAR-586', titulo: 'Dúplex en Barranco' },
  ...extra,
});

let respuesta;
let llamadas;

function api({ falla } = {}) {
  llamadas = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      llamadas.push({ url, init });
      if (falla) return { ok: false, json: async () => ({ message: falla }) };
      return { ok: true, json: async () => respuesta };
    })
  );
}

const montar = async () => {
  const w = mount(AgendaPage, {
    global: { stubs: { Icon: true, Dialog: DialogFalso } },
  });
  await flushPromises();
  return w;
};

const dia = (w, d) => w.find(`[data-dia="${d}"]`);
const parametros = llamada =>
  Object.fromEntries(new URL(llamada.url).searchParams);

enableAutoUnmount(afterEach);

describe('AgendaPage', () => {
  beforeEach(() => {
    // Martes 15/12/2026 al mediodia de Lima.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T17:00:00Z'));
    localStorage.clear();
    empujar.mockClear();
    respuesta = {
      yo: { admin: true, agenteId: 7 },
      zonaHoraria: 'America/Lima',
      asesores: [
        { id: 3, nombre: 'Ana' },
        { id: 8, nombre: 'Luis' },
      ],
      visitas: [
        visita('a', '2026-12-15T15:00:00Z'),
        visita('b', '2026-12-15T21:00:00Z', { estado: 'CONFIRMED' }),
        // 20/12 a las 23:30 de Lima: en UTC ya es dia 21.
        visita('c', '2026-12-21T04:30:00Z', {
          estado: 'RESCHEDULE_REQUESTED',
          invitados: ['socio@x.pe'],
        }),
      ],
      generadoEn: '2026-12-15T17:00:00Z',
    };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('abre en el mes de hoy y pide justo las semanas que pinta, con los dos tokens', async () => {
    api();
    const w = await montar();
    expect(parametros(llamadas[0])).toEqual({
      accountId: '1',
      desde: '2026-11-30',
      hasta: '2027-01-03',
    });
    expect(llamadas[0].init.headers).toEqual({
      Authorization: 'Bearer T',
      'X-Chatwoot-Usuario': 'U',
    });
    expect(w.find('[data-test="titulo"]').text()).toContain(
      'Diciembre de 2026'
    );
    expect(w.find('[data-test="titulo"]').text()).toContain('3 visitas');
    expect(w.findAll('[data-test="mes"] [data-dia]')).toHaveLength(35);
  });

  it('cada visita cae en su dia de la zona de la cuenta, con su hora, el cliente y su color', async () => {
    api();
    const w = await montar();
    const hoy = dia(w, '2026-12-15').findAll('[data-test="visita"]');
    expect(hoy).toHaveLength(2);
    expect(hoy[0].text()).toContain('10:00 a. m.');
    expect(hoy[0].text()).toContain('Cliente a');
    expect(hoy[1].text()).toContain('4:00 p. m.');
    expect(hoy[1].text()).toContain('Cliente b');
    expect(hoy[0].classes()).toContain('bg-n-blue-3');
    expect(hoy[1].classes()).toContain('bg-n-teal-3');
    // La de las 23:30 del domingo es del domingo 20, no del lunes 21.
    const domingo = dia(w, '2026-12-20').findAll('[data-test="visita"]');
    expect(domingo).toHaveLength(1);
    expect(domingo[0].classes()).toContain('bg-n-amber-3');
    expect(dia(w, '2026-12-21').findAll('[data-test="visita"]')).toHaveLength(
      0
    );
  });

  it('el dia de hoy va resaltado', async () => {
    api();
    const w = await montar();
    expect(dia(w, '2026-12-15').find('button').attributes('aria-current')).toBe(
      'date'
    );
    expect(
      dia(w, '2026-12-16').find('button').attributes('aria-current')
    ).toBeUndefined();
  });

  it('un dia con muchas visitas enseña las primeras y lleva a su semana para ver el resto', async () => {
    api();
    respuesta.visitas = Array.from({ length: 5 }, (_, i) =>
      visita(`v${i}`, `2026-12-15T${15 + i}:00:00Z`)
    );
    const w = await montar();
    expect(dia(w, '2026-12-15').findAll('[data-test="visita"]')).toHaveLength(
      3
    );
    const mas = dia(w, '2026-12-15').find('[data-test="mas"]');
    expect(mas.text()).toBe('+2 más');
    await mas.trigger('click');
    await flushPromises();
    expect(w.find('[data-test="semana"]').exists()).toBe(true);
    expect(dia(w, '2026-12-15').findAll('[data-test="visita"]')).toHaveLength(
      5
    );
  });

  it('la semana pide sus siete dias y enseña cada visita con su propiedad', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="vista-semana"]').trigger('click');
    await flushPromises();
    expect(parametros(llamadas.at(-1))).toMatchObject({
      desde: '2026-12-14',
      hasta: '2026-12-20',
    });
    expect(w.find('[data-test="titulo"]').text()).toContain('14 – 20 dic 2026');
    expect(w.findAll('[data-test="semana"] [data-dia]')).toHaveLength(7);
    const tarjeta = dia(w, '2026-12-15').find('[data-test="visita"]');
    expect(tarjeta.text()).toContain('Cliente a');
    expect(tarjeta.text()).toContain('BAR-586 · Dúplex en Barranco');
    expect(dia(w, '2026-12-16').text()).toContain('Sin visitas');
    // La vista elegida se recuerda en este navegador.
    expect(localStorage.getItem('turuta_agenda_vista')).toBe('semana');
  });

  it('avanza, retrocede y vuelve a hoy', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="siguiente"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="titulo"]').text()).toContain('Enero de 2027');
    expect(parametros(llamadas.at(-1)).desde).toBe('2026-12-28');
    await w.find('[data-test="anterior"]').trigger('click');
    await w.find('[data-test="anterior"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="titulo"]').text()).toContain(
      'Noviembre de 2026'
    );
    await w.find('[data-test="hoy"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test="titulo"]').text()).toContain(
      'Diciembre de 2026'
    );
  });

  it('el administrador puede filtrar por asesor; el asesor no tiene ese filtro', async () => {
    api();
    const w = await montar();
    await w.find('[data-test="asesor"]').setValue('8');
    await flushPromises();
    expect(parametros(llamadas.at(-1)).asesor).toBe('8');

    respuesta = {
      ...respuesta,
      yo: { admin: false, agenteId: 3 },
      asesores: [],
    };
    const deAsesor = await montar();
    expect(deAsesor.find('[data-test="asesor"]').exists()).toBe(false);
  });

  it('al pulsar una visita: la direccion, el asesor, los invitados y «Abrir chat»', async () => {
    api();
    const w = await montar();
    await dia(w, '2026-12-20').find('[data-test="visita"]').trigger('click');
    const detalle = w.find('[data-turuta="agenda-detalle"]');
    const texto = detalle.text().replace(/\s+/g, ' ');
    expect(w.find('.dialogo h3').text()).toBe('Visita de Cliente c');
    expect(texto).toContain('Domingo 20 de diciembre, 11:30 p. m.');
    expect(texto).toContain('Pide reprogramar');
    expect(texto).toContain('BAR-586 · Dúplex en Barranco');
    expect(texto).toContain('Av. Larco 345');
    expect(texto).toContain('Ana · la agendó Kefrin');
    expect(texto).toContain('socio@x.pe');
    await w.find('.confirmar').trigger('click');
    expect(empujar).toHaveBeenCalledWith('/app/accounts/1/conversations/40');
  });

  // ------------------------------------------- el Google Calendar propio (18/12)

  const SIN_CONECTAR = {
    configurado: true,
    conectado: false,
    roto: false,
    correo: null,
    nombre: 'Visitas · MadHouse',
    aviso: null,
  };
  const CONECTADO = {
    ...SIN_CONECTAR,
    conectado: true,
    correo: 'ana@gmail.com',
  };
  const A_CALENDARIO = {
    name: 'turuta_calendario',
    params: { accountId: 1 },
  };

  it('sin su Google Calendar conectado, lo ofrece y lleva a donde se conecta', async () => {
    api();
    respuesta.calendario = SIN_CONECTAR;
    respuesta.otros = [];
    const w = await montar();
    const aviso = w.find('[data-test="aviso-calendario"]');
    expect(aviso.text()).toContain('Conecta tu Google Calendar');
    expect(w.find('[data-test="leyenda-google"]').exists()).toBe(false);
    await aviso.find('[data-test="conectar"]').trigger('click');
    expect(empujar).toHaveBeenCalledWith(A_CALENDARIO);
  });

  it('«Ahora no» guarda el aviso en este navegador y deja un enlace discreto', async () => {
    api();
    respuesta.calendario = SIN_CONECTAR;
    const w = await montar();
    await w.find('[data-test="ahora-no"]').trigger('click');
    expect(w.find('[data-test="aviso-calendario"]').exists()).toBe(false);
    await w.find('[data-test="conectar-discreto"]').trigger('click');
    expect(empujar).toHaveBeenCalledWith(A_CALENDARIO);
    // Al volver a entrar, sigue guardado.
    const otra = await montar();
    expect(otra.find('[data-test="aviso-calendario"]').exists()).toBe(false);
    expect(otra.find('[data-test="conectar-discreto"]').exists()).toBe(true);
  });

  it('si Google dejó de aceptar la conexión, lo dice aunque se hubiera cerrado el aviso', async () => {
    api();
    localStorage.setItem('turuta_agenda_sin_aviso_calendario', '1');
    respuesta.calendario = { ...CONECTADO, roto: true };
    const w = await montar();
    const aviso = w.find('[data-test="aviso-calendario"]');
    expect(aviso.text()).toContain('Google dejó de aceptar la conexión');
    expect(aviso.text()).toContain('ana@gmail.com');
    expect(aviso.find('[data-test="conectar"]').text()).toBe(
      'Volver a conectar'
    );
    expect(w.find('[data-test="ahora-no"]').exists()).toBe(false);
    expect(w.find('[data-test="leyenda-google"]').exists()).toBe(false);
  });

  it('sin la conexión con Google en el servidor (o con una API anterior) no dice nada', async () => {
    api();
    const w = await montar();
    expect(w.find('[data-test="aviso-calendario"]').exists()).toBe(false);
    respuesta.calendario = { ...SIN_CONECTAR, configurado: false };
    const otra = await montar();
    expect(otra.find('[data-test="aviso-calendario"]').exists()).toBe(false);
    expect(otra.find('[data-test="conectar-discreto"]').exists()).toBe(false);
  });

  it('conectado: pinta también lo demás de su calendario, en su día y por hora', async () => {
    api();
    respuesta.calendario = CONECTADO;
    respuesta.otros = [
      {
        id: 'g1',
        titulo: 'Reunión de equipo',
        en: '2026-12-15T18:00:00.000Z',
        hasta: '2026-12-15T19:00:00.000Z',
        dia: null,
        hastaDia: null,
        lugar: 'Oficina',
        enlace: 'https://www.google.com/calendar/event?eid=abc',
      },
      {
        id: 'g2',
        titulo: 'Feria inmobiliaria',
        en: null,
        hasta: null,
        dia: '2026-12-16',
        hastaDia: '2026-12-17',
        lugar: null,
        enlace: null,
      },
    ];
    const w = await montar();
    expect(w.find('[data-test="aviso-calendario"]').exists()).toBe(false);
    expect(w.find('[data-test="leyenda-google"]').text()).toBe(
      'De tu Google Calendar'
    );
    const titulo = w.find('[data-test="titulo"]').text().replace(/\s+/g, ' ');
    expect(titulo).toContain('3 visitas · 2 de tu Google Calendar');
    // El martes 15: la visita de las 10, la reunión de la 1 y la visita de las 4.
    const martes = dia(w, '2026-12-15').findAll('button[data-test]');
    expect(martes.map(b => b.attributes('data-test'))).toEqual([
      'visita',
      'evento',
      'visita',
    ]);
    expect(martes[1].text()).toContain('1:00 p. m.');
    expect(martes[1].text()).toContain('Reunión de equipo');
    expect(martes[1].classes()).toContain('bg-n-slate-3');
    // El de día entero sale los dos días, sin hora.
    ['2026-12-16', '2026-12-17'].forEach(d => {
      const feria = dia(w, d).find('[data-test="evento"]');
      expect(feria.text()).toBe('Feria inmobiliaria');
    });
    expect(dia(w, '2026-12-18').find('[data-test="evento"]').exists()).toBe(
      false
    );
  });

  it('al pulsar un evento suyo: cuándo, dónde, de qué calendario, y «Abrir en Google»', async () => {
    api();
    const abrir = vi.fn();
    vi.stubGlobal('open', abrir);
    respuesta.calendario = CONECTADO;
    respuesta.otros = [
      {
        id: 'g1',
        titulo: 'Reunión de equipo',
        en: '2026-12-16T15:00:00.000Z',
        hasta: '2026-12-16T16:00:00.000Z',
        dia: null,
        hastaDia: null,
        lugar: 'Oficina',
        enlace: 'https://www.google.com/calendar/event?eid=abc',
      },
    ];
    const w = await montar();
    await w.find('[data-test="vista-semana"]').trigger('click');
    await flushPromises();
    const tarjeta = dia(w, '2026-12-16').find('[data-test="evento"]');
    expect(tarjeta.text()).toContain('10:00 a. m.');
    expect(tarjeta.text()).toContain('Oficina');
    // Ese día solo tiene el evento: no dice «Sin visitas».
    expect(dia(w, '2026-12-16').text()).not.toContain('Sin visitas');
    await tarjeta.trigger('click');
    expect(w.find('.dialogo h3').text()).toBe('Reunión de equipo');
    const texto = w
      .find('[data-turuta="agenda-evento"]')
      .text()
      .replace(/\s+/g, ' ');
    expect(texto).toContain(
      'Miércoles 16 de diciembre, 10:00 a. m. – 11:00 a. m.'
    );
    expect(texto).toContain('Oficina');
    expect(texto).toContain('«Visitas · MadHouse», en tu Google Calendar');
    expect(texto).toContain('ana@gmail.com');
    await w.find('.confirmar').trigger('click');
    expect(abrir).toHaveBeenCalledWith(
      'https://www.google.com/calendar/event?eid=abc',
      '_blank',
      'noopener,noreferrer'
    );
    // No es una visita: no lleva a ningún chat.
    expect(empujar).not.toHaveBeenCalled();
  });

  it('un evento de su calendario principal lo dice, y no habla del calendario de las visitas', async () => {
    api();
    respuesta.calendario = { ...CONECTADO, todo: true, ofreceTodo: true };
    respuesta.otros = [
      {
        id: 'kick',
        titulo: 'Kick Off Migración Infra',
        en: '2026-12-16T16:00:00.000Z',
        hasta: '2026-12-16T16:45:00.000Z',
        dia: null,
        hastaDia: null,
        lugar: null,
        enlace: 'https://www.google.com/calendar/event?eid=k',
        origen: 'principal',
      },
    ];
    const w = await montar();
    // Ya lo tiene activado: no se le ofrece otra vez.
    expect(w.find('[data-test="ver-todo"]').exists()).toBe(false);
    expect(
      w.find('[data-test="leyenda-google"]').attributes('title')
    ).toContain('los calendarios que ves en tu Google Calendar');
    await dia(w, '2026-12-16').find('[data-test="evento"]').trigger('click');
    const origen = w.find('[data-test="origen"]').text();
    expect(origen).toContain('Tu calendario principal de Google');
    expect(origen).toContain('ana@gmail.com');
    expect(origen).not.toContain('Visitas · MadHouse');
  });

  it('un evento de otro de sus calendarios dice de cuál', async () => {
    api();
    respuesta.calendario = { ...CONECTADO, todo: true, ofreceTodo: true };
    respuesta.otros = [
      {
        id: 'nav',
        titulo: 'Navidad',
        en: null,
        hasta: null,
        dia: '2026-12-25',
        hastaDia: '2026-12-25',
        lugar: null,
        enlace: null,
        origen: 'otro',
        calendario: 'Festivos en Perú',
      },
    ];
    const w = await montar();
    await dia(w, '2026-12-25').find('[data-test="evento"]').trigger('click');
    const origen = w.find('[data-test="origen"]').text().replace(/\s+/g, ' ');
    expect(origen).toContain('«Festivos en Perú», en tu Google Calendar');
    expect(origen).toContain('Está en tu Google Calendar');
  });

  it('conectado sin su calendario principal: ofrece verlo, donde la instalación lo permite', async () => {
    api();
    respuesta.calendario = { ...CONECTADO, todo: false, ofreceTodo: true };
    const w = await montar();
    await w.find('[data-test="ver-todo"]').trigger('click');
    expect(empujar).toHaveBeenCalledWith({
      name: 'turuta_calendario',
      params: { accountId: 1 },
    });

    // Donde no se ofrece (o con una API anterior), no dice nada.
    respuesta.calendario = CONECTADO;
    const otro = await montar();
    expect(otro.find('[data-test="ver-todo"]').exists()).toBe(false);
  });

  it('si ahora no se pudo leer su calendario, lo avisa y las visitas siguen', async () => {
    api();
    respuesta.calendario = {
      ...CONECTADO,
      aviso: 'Ahora no se pudieron leer los eventos de tu Google Calendar.',
    };
    respuesta.otros = [];
    const w = await montar();
    expect(w.find('[data-test="aviso-calendario"]').text()).toBe(
      'Ahora no se pudieron leer los eventos de tu Google Calendar.'
    );
    expect(dia(w, '2026-12-15').findAll('[data-test="visita"]')).toHaveLength(
      2
    );
  });

  it('si la API no deja verla, enseña su mensaje', async () => {
    api({ falla: 'Para ver la agenda hay que entrar al CRM con tu usuario' });
    const w = await montar();
    expect(w.find('[role="alert"]').text()).toBe(
      'Para ver la agenda hay que entrar al CRM con tu usuario'
    );
    expect(w.find('[data-test="mes"]').exists()).toBe(false);
  });
});
