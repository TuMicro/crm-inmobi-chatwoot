import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import DocumentosPage from './DocumentosPage.vue';

// [turuta] La página «Documentos» (21/12, MadHouse). Se simula nuestra API:
// lo que manda ya viene recortado a lo que ve quien mira (eso se prueba
// allí) y se comprueba lo que hace la pantalla con ello.

const alerta = vi.fn();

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
}));
vi.mock('dashboard/composables', () => ({
  useAlert: (...args) => alerta(...args),
}));
// La cabecera de Chatwoot arrastra el router entero; aquí no pinta nada.
vi.mock(
  'dashboard/routes/dashboard/settings/reports/components/ReportHeader.vue',
  () => ({ default: { render: () => null } })
);

const doc = (id, titulo, paraQuien = 'equipo', extra = {}) => ({
  id,
  titulo,
  descripcion: null,
  paraQuien,
  archivo: {
    nombre: `${id}.pdf`,
    tipo: 'application/pdf',
    bytes: 2048,
    extension: 'pdf',
  },
  subidoPor: 'Kefrin',
  subidoEn: '2026-12-21T15:00:00.000Z',
  ...extra,
});

const respuestaDe = (admin, documentos, extra = {}) => ({
  yo: { admin },
  disponible: true,
  maxBytes: 25 * 1024 * 1024,
  extensiones: ['pdf', 'png', 'docx'],
  documentos,
  ...extra,
});

let lista;
let llamadas;
/** Nuestra API de mentira: la lista al leer; lo que toque al escribir. */
function api({ falla } = {}) {
  llamadas = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      llamadas.push({ url, init });
      const metodo = init.method || 'GET';
      if (falla && metodo !== 'GET')
        return {
          ok: false,
          status: 400,
          json: async () => ({ message: falla }),
        };
      if (String(url).includes('/abrir'))
        return {
          ok: true,
          json: async () => ({ url: 'https://almacen/x?firma=1' }),
        };
      if (metodo === 'POST')
        return {
          ok: true,
          json: async () => ({
            id: 'nuevo',
            titulo: init.body.get('titulo'),
            paraQuien: init.body.get('paraQuien'),
          }),
        };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(lista)) };
    })
  );
}

// Los botones de Chatwoot, en lo que importa aquí: su texto y su clic.
const BotonFalso = {
  name: 'Button',
  props: { label: String, disabled: Boolean, isLoading: Boolean, type: String },
  template:
    '<button :type="type || \'button\'" :disabled="disabled">{{ label }}</button>',
};

const montar = async () => {
  const w = mount(DocumentosPage, {
    global: { stubs: { Icon: true, Button: BotonFalso } },
  });
  await flushPromises();
  return w;
};

const titulosDe = (w, clave) =>
  w
    .findAll(`[data-test="lista-${clave}"] [data-documento]`)
    .map(li => li.attributes('data-documento'));

describe('DocumentosPage', () => {
  beforeEach(() => {
    alerta.mockClear();
    lista = respuestaDe(true, [
      doc('p', 'Procedimiento de visitas'),
      doc('t', 'Testimonio', 'administradores'),
      doc('f', 'Flujo de ventas'),
    ]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('pide los documentos con el token del panel y el de quien mira', async () => {
    api();
    await montar();
    expect(llamadas[0].url).toBe(
      'https://api.crm.x/dashboard-app/documentos?accountId=1'
    );
    expect(llamadas[0].init.headers).toEqual({
      Authorization: 'Bearer T',
      'X-Chatwoot-Usuario': 'U',
    });
  });

  it('el administrador ve las dos listas, cada documento en la suya y por orden', async () => {
    api();
    const w = await montar();
    expect(titulosDe(w, 'equipo')).toEqual(['f', 'p']);
    expect(titulosDe(w, 'administradores')).toEqual(['t']);
    expect(w.find('[data-test="lista-administradores"]').text()).toContain(
      'Los asesores no los ven'
    );
    expect(w.find('[data-documento="t"]').text()).toContain(
      't.pdf · 2 KB · subido por Kefrin'
    );
    expect(w.find('[data-test="subir"]').exists()).toBe(true);
  });

  it('un asesor ve solo los del equipo: ni la otra lista, ni subir, ni corregir, ni borrar', async () => {
    api();
    // A un asesor la API no le manda los privados.
    lista = respuestaDe(false, [doc('p', 'Procedimiento de visitas')]);
    const w = await montar();
    expect(titulosDe(w, 'equipo')).toEqual(['p']);
    expect(w.find('[data-test="lista-administradores"]').exists()).toBe(false);
    expect(w.find('[data-test="subir"]').exists()).toBe(false);
    expect(w.find('[data-test="editar"]').exists()).toBe(false);
    expect(w.find('[data-test="borrar"]').exists()).toBe(false);
    expect(w.find('[data-test="abrir"]').exists()).toBe(true);
    expect(w.text()).not.toContain('Testimonio');
  });

  it('sin documentos lo dice, distinto para quien puede subirlos', async () => {
    api();
    lista = respuestaDe(false, []);
    const asesor = await montar();
    expect(asesor.find('[data-test="vacia"]').text()).toContain(
      'Los sube un administrador'
    );
    lista = respuestaDe(true, []);
    const admin = await montar();
    expect(admin.find('[data-test="vacia"]').text()).toContain(
      'Súbelo con el formulario de arriba'
    );
  });

  it('subir: propone el título, exige archivo y título, y manda para quién es', async () => {
    api();
    const w = await montar();
    const boton = () => w.find('[data-test="boton-subir"]');
    expect(boton().attributes('disabled')).toBeDefined();

    const archivo = new File(['contenido'], 'Ficha_RUC 2026.pdf', {
      type: 'application/pdf',
    });
    const selector = w.find('[data-test="archivo"]');
    Object.defineProperty(selector.element, 'files', { value: [archivo] });
    await selector.trigger('change');
    expect(w.find('[data-test="titulo"]').element.value).toBe('Ficha RUC 2026');
    expect(boton().attributes('disabled')).toBeUndefined();

    await w.find('[data-test="para-administradores"]').setValue(true);
    expect(w.find('[data-test="subir"]').text()).toContain(
      'Los asesores no lo verán'
    );
    await w.find('[data-test="subir"] form').trigger('submit');
    await flushPromises();

    const subida = llamadas.find(l => l.init.method === 'POST');
    expect(subida.url).toBe('https://api.crm.x/dashboard-app/documentos');
    expect(subida.init.body.get('titulo')).toBe('Ficha RUC 2026');
    expect(subida.init.body.get('paraQuien')).toBe('administradores');
    expect(subida.init.body.get('archivo').name).toBe('Ficha_RUC 2026.pdf');
    expect(alerta).toHaveBeenCalledWith(
      '«Ficha RUC 2026» quedó subido. Solo lo ven los administradores.'
    );
    // El formulario queda limpio y la lista se vuelve a leer.
    expect(w.find('[data-test="titulo"]').element.value).toBe('');
    expect(llamadas.at(-1).init.method).toBeUndefined();
  });

  it('un archivo que no se admite se dice antes de mandarlo, y no deja subir', async () => {
    api();
    const w = await montar();
    const selector = w.find('[data-test="archivo"]');
    Object.defineProperty(selector.element, 'files', {
      value: [new File(['x'], 'pagina.html', { type: 'text/html' })],
    });
    await selector.trigger('change');
    expect(w.find('[data-test="problema"]').text()).toContain('no se admite');
    expect(
      w.find('[data-test="boton-subir"]').attributes('disabled')
    ).toBeDefined();
  });

  it('sin almacén en el servidor, lo dice en vez del formulario', async () => {
    api();
    lista = respuestaDe(true, [], { disponible: false });
    const w = await montar();
    expect(w.find('[data-test="sin-almacen"]').exists()).toBe(true);
    expect(w.find('[data-test="archivo"]').exists()).toBe(false);
  });

  it('«Abrir» pide el enlace de ese documento y lo abre en otra pestaña', async () => {
    api();
    const pestana = { opener: {}, location: { href: '' }, close: vi.fn() };
    const abrir = vi.fn(() => pestana);
    vi.stubGlobal('open', abrir);
    const w = await montar();
    await w.find('[data-documento="t"] [data-test="abrir"]').trigger('click');
    await flushPromises();
    // La pestaña se abre en el mismo clic, antes de tener el enlace.
    expect(abrir).toHaveBeenCalledWith('', '_blank');
    expect(llamadas.at(-1).url).toBe(
      'https://api.crm.x/dashboard-app/documentos/t/abrir?accountId=1'
    );
    expect(pestana.location.href).toBe('https://almacen/x?firma=1');
    expect(pestana.opener).toBeNull();
  });

  it('si la API no deja abrirlo, cierra la pestaña y lo dice', async () => {
    api();
    const pestana = { location: {}, close: vi.fn() };
    vi.stubGlobal('open', () => pestana);
    const w = await montar();
    fetch.mockImplementationOnce(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ message: 'Ese documento no existe' }),
    }));
    await w.find('[data-documento="p"] [data-test="abrir"]').trigger('click');
    await flushPromises();
    expect(pestana.close).toHaveBeenCalled();
    expect(alerta).toHaveBeenCalledWith(
      'No se pudo abrir: Ese documento no existe'
    );
  });

  it('corregir: cambia el título y para quién es', async () => {
    api();
    const w = await montar();
    await w.find('[data-documento="p"] [data-test="editar"]').trigger('click');
    const fila = w.find('[data-documento="p"]');
    expect(fila.find('[data-test="ed-titulo"]').element.value).toBe(
      'Procedimiento de visitas'
    );
    await fila
      .find('[data-test="ed-titulo"]')
      .setValue('Cómo se hace una visita');
    await fila.find('[data-test="ed-para-administradores"]').setValue(true);
    await fila.find('[data-test="edicion"]').trigger('submit');
    await flushPromises();
    const cambio = llamadas.find(l => l.init.method === 'PATCH');
    expect(cambio.url).toBe('https://api.crm.x/dashboard-app/documentos/p');
    expect(JSON.parse(cambio.init.body)).toEqual({
      accountId: 1,
      titulo: 'Cómo se hace una visita',
      descripcion: '',
      paraQuien: 'administradores',
    });
    expect(w.find('[data-test="edicion"]').exists()).toBe(false);
  });

  it('borrar pide confirmación antes', async () => {
    api();
    const w = await montar();
    await w.find('[data-documento="f"] [data-test="borrar"]').trigger('click');
    expect(llamadas.some(l => l.init.method === 'DELETE')).toBe(false);
    const aviso = w.find(
      '[data-documento="f"] [data-test="confirmar-borrado"]'
    );
    expect(aviso.text()).toContain('No se puede deshacer');
    await aviso.findAll('button')[0].trigger('click');
    await flushPromises();
    expect(llamadas.find(l => l.init.method === 'DELETE').url).toBe(
      'https://api.crm.x/dashboard-app/documentos/f?accountId=1'
    );
    expect(alerta).toHaveBeenCalledWith('«Flujo de ventas» quedó borrado.');
  });

  it('con muchos documentos sale un buscador', async () => {
    api();
    lista = respuestaDe(
      false,
      Array.from({ length: 8 }, (_, i) => doc(`d${i}`, `Documento ${i}`))
    );
    const w = await montar();
    await w.find('[data-test="buscar"]').setValue('documento 3');
    expect(titulosDe(w, 'equipo')).toEqual(['d3']);
    await w.find('[data-test="buscar"]').setValue('nada de esto');
    expect(w.find('[data-test="vacia"]').text()).toBe('Ninguno con ese texto.');
  });

  it('si la API no deja verlos, enseña su mensaje', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          message:
            'Para ver los documentos hay que entrar al CRM con tu usuario',
        }),
      }))
    );
    const w = await montar();
    expect(w.find('[role="alert"]').text()).toBe(
      'Para ver los documentos hay que entrar al CRM con tu usuario'
    );
  });
});
