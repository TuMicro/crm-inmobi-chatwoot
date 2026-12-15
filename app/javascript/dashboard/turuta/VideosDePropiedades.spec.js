import { describe, it, expect, beforeEach, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { h, ref } from 'vue';
import VideosDePropiedades from './VideosDePropiedades.vue';

const alerta = vi.fn();

vi.mock('dashboard/composables/store', () => ({
  useMapGetter: nombre =>
    ({
      'dashboardApps/getRecords': ref([
        { content: [{ url: 'https://api.crm.x/dashboard-app?token=T' }] },
      ]),
      getCurrentAccountId: ref(1),
    })[nombre],
}));
vi.mock('dashboard/composables', () => ({
  useAlert: (...args) => alerta(...args),
}));

// El dialogo de Chatwoot usa <dialog>.showModal(), que jsdom no tiene: aqui
// basta con que se abra, pinte lo de dentro y tenga su boton de confirmar.
const DialogFalso = {
  // Con sus tipos, como el de verdad: `solid` sin valor es `true`.
  props: {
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

// Como los manda la API: cada video con su miniatura, un JPG pequeño.
const video = (id, nombre) => ({
  id,
  tipo: 'video',
  nombre,
  bytes: 12 * 1024 * 1024,
  url: `https://almacen/${id}.mp4`,
  miniatura: `https://almacen/${id}.mp4.jpg`,
});

const PROPIEDADES = [
  {
    id: 'p1',
    site: 'madhouse',
    titulo: 'Dúplex en Barranco',
    tipo: 'Departamento',
    distrito: 'Barranco',
    codigo: 'MH-7',
    precio: 128000,
    moneda: 'USD',
    archivos: [video('v1', 'recorrido.mp4')],
  },
  {
    id: 'p2',
    site: 'madhouse',
    titulo: 'Flat en Miraflores',
    tipo: 'Departamento',
    distrito: 'Miraflores',
    codigo: 'MH-12',
    precio: 300000,
    moneda: 'USD',
    archivos: [video('v2', 'sala.mp4'), video('v3', 'terraza.mp4')],
  },
  // Sin videos: no sale en el selector.
  {
    id: 'p3',
    site: 'madhouse',
    titulo: 'Casa en Surco',
    tipo: 'Casa',
    distrito: 'Surco',
    archivos: [{ id: 'f1', tipo: 'imagen', nombre: 'a.jpg', bytes: 1 }],
  },
];

/** La API: la lista al abrir, y un blob por cada video que se adjunta. */
function api(propiedades = PROPIEDADES) {
  const fetchFalso = vi.fn(async (url, init = {}) => {
    if (init.method === 'POST') {
      const cuerpo = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          ok: true,
          blobId: `blob-${cuerpo.id}`,
          nombre: `${cuerpo.id}.mp4`,
          bytes: 100,
          contentType: 'video/mp4',
          tipo: 'video',
        }),
      };
    }
    return { ok: true, json: async () => ({ propiedades }) };
  });
  vi.stubGlobal('fetch', fetchFalso);
  return fetchFalso;
}

const montar = async (props = {}) => {
  const w = mount(VideosDePropiedades, {
    props,
    global: { stubs: { Dialog: DialogFalso, Icon: true } },
  });
  w.vm.abrir();
  await flushPromises();
  return w;
};

const tarjetas = w => w.findAll('[role="checkbox"]');

describe('VideosDePropiedades', () => {
  beforeEach(() => alerta.mockClear());

  it('al abrir lee las propiedades y enseña solo las que tienen video', async () => {
    const fetchFalso = api();
    const w = await montar();
    expect(fetchFalso.mock.calls[0][0]).toBe(
      'https://api.crm.x/dashboard-app/properties?accountId=1'
    );
    expect(fetchFalso.mock.calls[0][1].headers.Authorization).toBe('Bearer T');
    const texto = w.text();
    expect(texto).toContain('Dúplex en Barranco');
    expect(texto).toContain('Flat en Miraflores');
    expect(texto).not.toContain('Casa en Surco');
    expect(tarjetas(w)).toHaveLength(3);
    // Sin elegir nada, no se puede adjuntar.
    expect(w.find('.confirmar').attributes('disabled')).toBeDefined();
  });

  it('la propiedad que le interesa al lead sale la primera, marcada', async () => {
    api();
    const w = await montar({ interes: 'Flat en Miraflores (MH-12)' });
    const titulos = w.findAll('section header').map(x => x.text());
    expect(titulos[0]).toContain('Flat en Miraflores');
    expect(titulos[0]).toContain('Le interesa a este lead');
    expect(titulos[1]).not.toContain('Le interesa a este lead');
  });

  it('se eligen varios y cada uno llega al chat como un blob, en orden', async () => {
    const fetchFalso = api();
    const w = await montar();
    await tarjetas(w)[2].trigger('click');
    await tarjetas(w)[0].trigger('click');
    expect(w.find('.confirmar').text()).toBe('Adjuntar 2 videos');
    // Otro clic lo quita.
    await tarjetas(w)[2].trigger('click');
    expect(w.find('.confirmar').text()).toBe('Adjuntar');
    await tarjetas(w)[1].trigger('click');

    await w.find('.confirmar').trigger('click');
    await flushPromises();
    const subidas = fetchFalso.mock.calls.filter(c => c[1]?.method === 'POST');
    expect(subidas.map(c => c[0])).toEqual([
      'https://api.crm.x/dashboard-app/adjuntos/de-propiedad',
      'https://api.crm.x/dashboard-app/adjuntos/de-propiedad',
    ]);
    expect(JSON.parse(subidas[0][1].body)).toEqual({
      accountId: 1,
      site: 'madhouse',
      propertyId: 'p1',
      id: 'v1',
    });
    expect(w.emitted('adjuntar').map(e => e[0].blobId)).toEqual([
      'blob-v1',
      'blob-v2',
    ]);
    // Al terminar se cierra.
    expect(w.find('.dialogo').exists()).toBe(false);
  });

  // El caso del cliente (15/12): con sus videos de verdad, abrir el dialogo y
  // desplazar la lista iba a tirones, porque cada tarjeta era un <video>.
  it('las tarjetas enseñan miniaturas: no hay un reproductor por video', async () => {
    api();
    const w = await montar();
    expect(w.findAll('video')).toHaveLength(0);
    const imagenes = w.findAll('.aspect-video img');
    expect(imagenes.map(i => i.attributes('src'))).toEqual([
      'https://almacen/v1.mp4.jpg',
      'https://almacen/v2.mp4.jpg',
      'https://almacen/v3.mp4.jpg',
    ]);
    // Solo se bajan las que se ven, y se decodifican aparte.
    expect(imagenes[0].attributes('loading')).toBe('lazy');
    expect(imagenes[0].attributes('decoding')).toBe('async');
  });

  it('un video sin miniatura enseña un icono, no un reproductor', async () => {
    // Uno de antes, sin el campo; y otro cuya miniatura todavia no existe.
    const { miniatura, ...sinCampo } = video('v1', 'recorrido.mp4');
    api([{ ...PROPIEDADES[0], archivos: [sinCampo, video('v9', 'otro.mp4')] }]);
    const w = await montar();
    expect(miniatura).toBeTruthy();
    expect(tarjetas(w)[0].find('img').exists()).toBe(false);
    expect(tarjetas(w)[0].find('icon-stub').exists()).toBe(true);
    await tarjetas(w)[1].find('img').trigger('error');
    expect(tarjetas(w)[1].find('img').exists()).toBe(false);
    expect(w.findAll('video')).toHaveLength(0);
    // Se pueden elegir y ver igual.
    await tarjetas(w)[1].find('.aspect-video').trigger('click');
    expect(tarjetas(w)[1].attributes('aria-checked')).toBe('true');
    expect(tarjetas(w)[1].find('button').text()).toBe('Ver');
  });

  // El otro caso del cliente (15/12): ya con miniaturas, desplazar la lista
  // seguia yendo a tirones. Eran los desenfoques del dialogo de Chatwoot.
  it('el dialogo va sin desenfoques y la lista se desplaza sobre un fondo opaco', async () => {
    api();
    const w = await montar();
    expect(w.findComponent(DialogFalso).props('solid')).toBe(true);
    const lista = w.find('.overflow-y-auto');
    expect(lista.classes()).toContain('bg-n-solid-2');
    expect(lista.findAll('[role="checkbox"]')).toHaveLength(3);
  });

  it('los fondos oscuros usan clases que este Tailwind genera', async () => {
    api();
    const w = await montar();
    // `bg-black` aqui no existe (black es una escala): la caja salia blanca y
    // «Ver», letras blancas sin fondo, no se veia.
    expect(w.html()).not.toMatch(/[\s":]bg-black[\s"/]/);
    expect(tarjetas(w)[0].find('.aspect-video').classes()).toContain(
      'bg-n-black'
    );
    expect(tarjetas(w)[0].find('button').classes()).toContain('bg-n-black/60');
  });

  it('pulsar el video lo elige; verlo es aparte, con «Ver», y no lo elige', async () => {
    api();
    const play = vi.fn(() => Promise.resolve());
    const pause = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const w = await montar();
    const miniatura = i => tarjetas(w)[i].find('.aspect-video');
    const ver = i => tarjetas(w)[i].find('button');

    // El caso del cliente: el clic en la imagen del video tiene que elegirlo,
    // no reproducirlo. Y la marca esta a la vista antes de elegir.
    expect(tarjetas(w)[0].attributes('aria-checked')).toBe('false');
    await miniatura(0).trigger('click');
    expect(tarjetas(w)[0].attributes('aria-checked')).toBe('true');
    expect(tarjetas(w)[0].text()).toContain('Elegido');
    expect(play).not.toHaveBeenCalled();
    expect(w.find('.confirmar').text()).toBe('Adjuntar');
    expect(w.find('.confirmar').attributes('disabled')).toBeUndefined();
    // Sin verse es una imagen: el clic llega a la tarjeta.
    await tarjetas(w)[0].find('img').trigger('click');
    expect(tarjetas(w)[0].attributes('aria-checked')).toBe('false');
    await tarjetas(w)[0].find('img').trigger('click');
    expect(tarjetas(w)[0].attributes('aria-checked')).toBe('true');

    // «Ver» lo reproduce en su tarjeta, con sus controles, y no lo elige.
    expect(ver(1).text()).toBe('Ver');
    await ver(1).trigger('click');
    await flushPromises();
    expect(play).toHaveBeenCalledTimes(1);
    expect(tarjetas(w)[1].attributes('aria-checked')).toBe('false');
    // El unico reproductor es el de ese video, entero y con su miniatura
    // mientras carga.
    expect(w.findAll('video')).toHaveLength(1);
    const viendo = tarjetas(w)[1].find('video');
    expect(viendo.attributes('controls')).toBeDefined();
    expect(viendo.attributes('src')).toBe('https://almacen/v2.mp4');
    expect(viendo.attributes('poster')).toBe('https://almacen/v2.mp4.jpg');
    expect(tarjetas(w)[1].find('img').exists()).toBe(false);
    expect(ver(1).exists()).toBe(false);
    // Pausar con un clic en el video no cambia lo elegido.
    await viendo.trigger('click');
    expect(tarjetas(w)[1].attributes('aria-checked')).toBe('false');
    // Y viendolo, se elige con el resto de la tarjeta (la marca, el nombre).
    await tarjetas(w)[1].find('.rounded-full').trigger('click');
    expect(tarjetas(w)[1].attributes('aria-checked')).toBe('true');
    expect(w.find('.confirmar').text()).toBe('Adjuntar 2 videos');

    // Solo se ve uno a la vez: al ver otro, el anterior se para.
    await ver(2).trigger('click');
    await flushPromises();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(2);
    expect(w.findAll('video')).toHaveLength(1);
    expect(tarjetas(w)[2].find('video').attributes('src')).toBe(
      'https://almacen/v3.mp4'
    );
    // El anterior vuelve a ser su miniatura, con su «Ver».
    expect(tarjetas(w)[1].find('video').exists()).toBe(false);
    expect(tarjetas(w)[1].find('img').exists()).toBe(true);
    expect(ver(1).text()).toBe('Ver');

    // Al cerrar el dialogo se para y no queda ningun reproductor.
    w.findComponent(DialogFalso).vm.close();
    await flushPromises();
    expect(pause).toHaveBeenCalledTimes(2);
    w.vm.abrir();
    await flushPromises();
    expect(w.findAll('video')).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it('el buscador no hereda el estilo general de los campos de Chatwoot', async () => {
    api();
    const w = await montar();
    // Sin `reset-base`, _base.scss le pisa alto, margen y relleno, y la lupa
    // cae encima del texto.
    expect(w.find('input[type="search"]').classes()).toEqual(
      expect.arrayContaining(['reset-base', 'ltr:pl-9', 'h-9', 'm-0'])
    );
  });

  it('buscar deja solo las que coinciden, y sin videos lo dice', async () => {
    api();
    const w = await montar();
    await w.find('input[type="search"]').setValue('miraflores');
    expect(tarjetas(w)).toHaveLength(2);
    await w.find('input[type="search"]').setValue('chorrillos');
    expect(w.text()).toContain('Ninguna propiedad con video coincide');

    api([PROPIEDADES[2]]);
    const vacio = await montar();
    expect(vacio.text()).toContain('Ninguna propiedad tiene videos todavía');
  });

  it('si la API falla al adjuntar, avisa y no cierra', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) =>
        init.method === 'POST'
          ? {
              ok: false,
              status: 404,
              json: async () => ({
                message: 'Ese archivo ya no está en la propiedad.',
              }),
            }
          : { ok: true, json: async () => ({ propiedades: PROPIEDADES }) }
      )
    );
    const w = await montar();
    await tarjetas(w)[0].trigger('click');
    await w.find('.confirmar').trigger('click');
    await flushPromises();
    expect(alerta).toHaveBeenCalledWith(
      'No se pudo adjuntar el video: Ese archivo ya no está en la propiedad.'
    );
    expect(w.emitted('adjuntar')).toBeUndefined();
    expect(w.find('.dialogo').exists()).toBe(true);
  });
});
