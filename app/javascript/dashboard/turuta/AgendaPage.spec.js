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
    expect(texto).toContain('domingo 20 de diciembre , 11:30 p. m.');
    expect(texto).toContain('Pide reprogramar');
    expect(texto).toContain('BAR-586 · Dúplex en Barranco');
    expect(texto).toContain('Av. Larco 345');
    expect(texto).toContain('Ana · la agendó Kefrin');
    expect(texto).toContain('socio@x.pe');
    await w.find('.confirmar').trigger('click');
    expect(empujar).toHaveBeenCalledWith('/app/accounts/1/conversations/40');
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
