import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import LeadPropiedad from './LeadPropiedad.vue';
import {
  CADUCA_MS,
  listaDePropiedades,
  olvidarPropiedades,
} from './leadPropiedad';

// [turuta] La propiedad de interes en la ficha del lead (15/12, MadHouse):
// enlazada al inventario, y el asesor la elige o la corrige de una lista.

const alerta = vi.fn();

vi.mock('dashboard/composables/store', () => ({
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
}));
vi.mock('dashboard/composables', () => ({
  useAlert: (...args) => alerta(...args),
}));

const PROPIEDADES = [
  {
    site: 'madhouse',
    id: 'p1',
    codigo: 'BAR-586',
    titulo: 'Dúplex en Barranco',
  },
  { site: 'madhouse', id: 'p2', codigo: null, titulo: 'Oficina en San Borja' },
];

let llamadas;
function api({ falla } = {}) {
  llamadas = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      llamadas.push({ url, init });
      if (init.method === 'PUT') {
        if (falla) return { ok: false, json: async () => ({ message: falla }) };
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, json: async () => ({ propiedades: PROPIEDADES }) };
    })
  );
}

const montar = async (lead, extra = {}) => {
  const w = mount(LeadPropiedad, {
    props: { lead, ...extra },
    global: { stubs: { Icon: true } },
  });
  await flushPromises();
  return w;
};

describe('LeadPropiedad', () => {
  beforeEach(() => {
    olvidarPropiedades();
    alerta.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('enseña la propiedad enlazada, con su código', async () => {
    api();
    const w = await montar({
      id: 'lead-1',
      propiedad: { site: 'madhouse', id: 'p1' },
    });
    expect(w.find('[data-test="actual"]').text()).toBe(
      'BAR-586 · Dúplex en Barranco'
    );
    expect(w.find('[data-test="editar"]').text()).toBe('Cambiar');
    expect(llamadas[0].url).toBe(
      'https://api.crm.x/dashboard-app/tablero/propiedades?accountId=1'
    );
  });

  it('sin enlace dice «Sin propiedad» y deja elegirla', async () => {
    api();
    const w = await montar({ id: 'lead-1', propiedad: null });
    expect(w.find('[data-test="actual"]').text()).toBe('Sin propiedad');
    expect(w.find('[data-test="editar"]').text()).toBe('Elegir');
  });

  it('enlazada a una que ya no está publicada, lo dice', async () => {
    api();
    const w = await montar({
      id: 'lead-1',
      propiedad: { site: 'madhouse', id: 'ya-no' },
    });
    expect(w.find('[data-test="actual"]').text()).toBe(
      'Una que ya no está en la web'
    );
  });

  it('el asesor la elige de la lista y se guarda con su usuario', async () => {
    api();
    const w = await montar({ id: 'lead-1', propiedad: null });
    await w.find('[data-test="editar"]').trigger('click');
    const opciones = w
      .findAll('[data-test="selector"] option')
      .map(o => o.text());
    expect(opciones).toEqual([
      'Sin propiedad',
      'BAR-586 · Dúplex en Barranco',
      'Oficina en San Borja',
    ]);
    await w.find('[data-test="selector"]').setValue('madhouse/p2');
    await w.find('[data-test="guardar"]').trigger('click');
    await flushPromises();
    const guardado = llamadas.find(l => l.init.method === 'PUT');
    expect(guardado.url).toBe(
      'https://api.crm.x/dashboard-app/tablero/leads/lead-1/propiedad'
    );
    expect(JSON.parse(guardado.init.body)).toEqual({
      accountId: 1,
      site: 'madhouse',
      propertyId: 'p2',
    });
    expect(guardado.init.headers['X-Chatwoot-Usuario']).toBe('U');
    // Se ve ya la nueva, sin esperar a que la ficha se vuelva a leer.
    expect(w.find('[data-test="actual"]').text()).toBe('Oficina en San Borja');
  });

  it('en «Atributos de contacto» la lista está siempre a la vista y guarda al elegir', async () => {
    api();
    const w = await montar(
      { id: 'lead-1', propiedad: null },
      { variante: 'lista', anotado: 'q' }
    );
    // Ni «Elegir» ni cuadro de texto: el desplegable, con las propiedades.
    expect(w.find('[data-test="editar"]').exists()).toBe(false);
    expect(w.findAll('[data-test="lista"] option').map(o => o.text())).toEqual([
      'Sin propiedad',
      'BAR-586 · Dúplex en Barranco',
      'Oficina en San Borja',
    ]);
    // Lo que habia escrito a mano se ensena, para elegir cual es.
    expect(w.find('[data-test="anotado"]').text()).toBe(
      'Anotado: «q». Elige de la lista cuál es.'
    );

    await w.find('[data-test="lista"]').setValue('madhouse/p1');
    await flushPromises();
    const guardado = llamadas.find(l => l.init.method === 'PUT');
    expect(JSON.parse(guardado.init.body)).toEqual({
      accountId: 1,
      site: 'madhouse',
      propertyId: 'p1',
    });
    expect(w.find('[data-test="lista"]').element.value).toBe('madhouse/p1');
    expect(w.find('[data-test="anotado"]').exists()).toBe(false);
  });

  it('en la lista, si la API lo rechaza vuelve a lo que había', async () => {
    api({ falla: 'Esa propiedad no es de tus webs' });
    const w = await montar(
      { id: 'lead-1', propiedad: { site: 'madhouse', id: 'p1' } },
      { variante: 'lista' }
    );
    await w.find('[data-test="lista"]').setValue('madhouse/p2');
    await flushPromises();
    expect(alerta).toHaveBeenCalledWith('Esa propiedad no es de tus webs');
    expect(w.find('[data-test="lista"]').element.value).toBe('madhouse/p1');
  });

  it('en la lista, enlazada a una que ya no está publicada, la enseña elegida', async () => {
    api();
    const w = await montar(
      { id: 'lead-1', propiedad: { site: 'madhouse', id: 'ya-no' } },
      { variante: 'lista' }
    );
    const lista = w.find('[data-test="lista"]');
    expect(lista.element.value).toBe('madhouse/ya-no');
    expect(lista.find('option:checked').text()).toBe(
      'Una que ya no está en la web'
    );
  });

  it('también se puede quitar', async () => {
    api();
    const w = await montar({
      id: 'lead-1',
      propiedad: { site: 'madhouse', id: 'p1' },
    });
    await w.find('[data-test="editar"]').trigger('click');
    expect(w.find('[data-test="selector"]').element.value).toBe('madhouse/p1');
    await w.find('[data-test="selector"]').setValue('');
    await w.find('[data-test="guardar"]').trigger('click');
    await flushPromises();
    const guardado = llamadas.find(l => l.init.method === 'PUT');
    expect(JSON.parse(guardado.init.body)).toEqual({
      accountId: 1,
      site: '',
      propertyId: '',
    });
    expect(w.find('[data-test="actual"]').text()).toBe('Sin propiedad');
  });

  it('si la API no lo deja (el lead es de otro asesor), lo dice y no cambia nada', async () => {
    api({ falla: 'Ese lead es de otro asesor' });
    const w = await montar({ id: 'lead-1', propiedad: null });
    await w.find('[data-test="editar"]').trigger('click');
    await w.find('[data-test="selector"]').setValue('madhouse/p1');
    await w.find('[data-test="guardar"]').trigger('click');
    await flushPromises();
    expect(alerta).toHaveBeenCalledWith('Ese lead es de otro asesor');
    expect(w.find('[data-test="selector"]').exists()).toBe(true);
  });

  it('al cambiar de chat vuelve a lo que diga la ficha del otro lead', async () => {
    api();
    const w = await montar({ id: 'lead-1', propiedad: null });
    await w.find('[data-test="editar"]').trigger('click');
    await w.setProps({
      lead: { id: 'lead-2', propiedad: { site: 'madhouse', id: 'p1' } },
    });
    await flushPromises();
    expect(w.find('[data-test="selector"]').exists()).toBe(false);
    expect(w.find('[data-test="actual"]').text()).toBe(
      'BAR-586 · Dúplex en Barranco'
    );
    // La lista no se vuelve a pedir: sigue guardada.
    expect(llamadas.filter(l => !l.init.method)).toHaveLength(1);
  });
});

describe('listaDePropiedades: la lista, guardada un rato', () => {
  beforeEach(() => olvidarPropiedades());

  it('dos fichas a la vez comparten la petición, y pasado el rato se pide otra vez', async () => {
    const pedir = vi.fn(async () => ({ propiedades: PROPIEDADES }));
    const [a, b] = await Promise.all([
      listaDePropiedades('1', pedir, 1000),
      listaDePropiedades('1', pedir, 1001),
    ]);
    expect(a).toBe(b);
    expect(pedir).toHaveBeenCalledTimes(1);
    await listaDePropiedades('1', pedir, 1000 + CADUCA_MS + 1);
    expect(pedir).toHaveBeenCalledTimes(2);
    // Cada cuenta, la suya.
    await listaDePropiedades('2', pedir, 1002);
    expect(pedir).toHaveBeenCalledTimes(3);
  });

  it('si falla no se queda guardado el fallo', async () => {
    const pedir = vi
      .fn()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ propiedades: PROPIEDADES });
    await expect(listaDePropiedades('1', pedir, 1000)).rejects.toThrow(
      'sin red'
    );
    expect(await listaDePropiedades('1', pedir, 1001)).toHaveLength(2);
  });
});
