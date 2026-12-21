import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  aceptados,
  claseDeArchivo,
  clienteDeDocumentos,
  extensionDe,
  fechaCorta,
  filtrar,
  pesoLegible,
  pieDe,
  problemaAlElegir,
  separar,
  tituloDesdeArchivo,
} from './documentos';

// [turuta] Los documentos de la empresa (21/12, MadHouse): lo que la página
// calcula sin pintar nada.

const doc = (id, extra = {}) => ({
  id,
  titulo: `Doc ${id}`,
  descripcion: null,
  paraQuien: 'equipo',
  archivo: {
    nombre: `${id}.pdf`,
    tipo: 'application/pdf',
    bytes: 1000,
    extension: 'pdf',
  },
  subidoPor: 'Kefrin',
  subidoEn: '2026-12-21T15:00:00.000Z',
  ...extra,
});

describe('las llamadas a la API', () => {
  afterEach(() => vi.unstubAllGlobals());

  const config = { api: 'https://api.crm.x', token: 'T' };
  const usuario = { id: 7, access_token: 'U' };
  const conFetch = respuesta => {
    const f = vi.fn(async () => respuesta);
    vi.stubGlobal('fetch', f);
    return f;
  };

  it('cada llamada lleva el token del panel y el de quien mira', async () => {
    const f = conFetch({ ok: true, json: async () => ({ documentos: [] }) });
    await clienteDeDocumentos(config, usuario, '1').listar();
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.crm.x/dashboard-app/documentos?accountId=1');
    expect(init.headers).toEqual({
      Authorization: 'Bearer T',
      'X-Chatwoot-Usuario': 'U',
    });
  });

  it('subir manda el archivo y sus datos en un formulario, sin fijar el Content-Type', async () => {
    const f = conFetch({ ok: true, json: async () => ({ id: 'D1' }) });
    const archivo = new File(['x'], 'ficha.pdf', { type: 'application/pdf' });
    await clienteDeDocumentos(config, usuario, 1).subir({
      archivo,
      titulo: 'Ficha RUC',
      descripcion: '',
      paraQuien: 'administradores',
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.crm.x/dashboard-app/documentos');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBeUndefined();
    expect(init.body.get('accountId')).toBe('1');
    expect(init.body.get('titulo')).toBe('Ficha RUC');
    expect(init.body.get('paraQuien')).toBe('administradores');
    expect(init.body.get('archivo').name).toBe('ficha.pdf');
  });

  it('cambiar, borrar y abrir van al documento, con la cuenta', async () => {
    const f = conFetch({ ok: true, json: async () => ({}) });
    const c = clienteDeDocumentos(config, usuario, 1);
    await c.cambiar('D1', { titulo: 'Otro' });
    await c.borrar('D1');
    await c.abrir('D1');
    expect(f.mock.calls.map(([u, i]) => [i.method || 'GET', u])).toEqual([
      ['PATCH', 'https://api.crm.x/dashboard-app/documentos/D1'],
      ['DELETE', 'https://api.crm.x/dashboard-app/documentos/D1?accountId=1'],
      [
        'GET',
        'https://api.crm.x/dashboard-app/documentos/D1/abrir?accountId=1',
      ],
    ]);
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({
      accountId: 1,
      titulo: 'Otro',
    });
  });

  it('lo que la API rechaza se dice con su mensaje; el tope de peso, en español', async () => {
    conFetch({
      ok: false,
      status: 403,
      json: async () => ({
        message: 'Los documentos los sube un administrador',
      }),
    });
    await expect(
      clienteDeDocumentos(config, usuario, 1).borrar('D1')
    ).rejects.toThrow('Los documentos los sube un administrador');
    conFetch({
      ok: false,
      status: 413,
      json: async () => ({ message: 'File too large' }),
    });
    await expect(
      clienteDeDocumentos(config, usuario, 1).listar()
    ).rejects.toThrow('25 MB');
    await expect(
      clienteDeDocumentos(null, usuario, 1).listar()
    ).rejects.toThrow('configuración');
  });
});

describe('al elegir el archivo', () => {
  const limites = {
    maxBytes: 25 * 1024 * 1024,
    extensiones: ['pdf', 'png', 'docx'],
  };

  it('propone su nombre como título', () => {
    expect(tituloDesdeArchivo('Ficha_RUC  2026.pdf')).toBe('Ficha RUC 2026');
    expect(tituloDesdeArchivo('sin-extension')).toBe('sin-extension');
    expect(tituloDesdeArchivo(undefined)).toBe('');
    expect(extensionDe('Plano.PNG')).toBe('png');
  });

  it('dice antes de subirlo si no se admite, si pesa demasiado o si está vacío', () => {
    expect(problemaAlElegir(null, limites)).toBe('');
    expect(problemaAlElegir({ name: 'a.pdf', size: 1000 }, limites)).toBe('');
    expect(problemaAlElegir({ name: 'a.html', size: 1000 }, limites)).toContain(
      'no se admite'
    );
    expect(
      problemaAlElegir({ name: 'a.pdf', size: 30 * 1024 * 1024 }, limites)
    ).toBe('El archivo pesa 30.0 MB y el máximo son 25.0 MB.');
    expect(problemaAlElegir({ name: 'a.pdf', size: 0 }, limites)).toContain(
      'vacío'
    );
    expect(aceptados(limites.extensiones)).toBe('.pdf,.png,.docx');
  });
});

describe('cómo se enseña cada documento', () => {
  it('el peso, la fecha y el pie', () => {
    expect(pesoLegible(500)).toBe('500 B');
    expect(pesoLegible(820 * 1024)).toBe('820 KB');
    expect(pesoLegible(1.24 * 1024 * 1024)).toBe('1.2 MB');
    expect(fechaCorta('2026-12-21T15:00:00.000Z')).toMatch(/21 dic 2026/);
    expect(fechaCorta('nada')).toBe('');
    expect(pieDe(doc('a'))).toMatch(
      /^a\.pdf · 1000 B · subido por Kefrin el 21 dic 2026$/
    );
    expect(pieDe(doc('a', { subidoPor: null }))).toMatch(/· subido el 21 dic/);
  });

  it('la clase de archivo, para elegir su icono', () => {
    const de = extension =>
      claseDeArchivo(doc('a', { archivo: { extension } }));
    expect(de('pdf')).toBe('texto');
    expect(de('png')).toBe('imagen');
    expect(de('xlsx')).toBe('hoja');
    expect(de('pptx')).toBe('presentacion');
    expect(de('docx')).toBe('otro');
    expect(claseDeArchivo(null)).toBe('otro');
  });

  it('en dos listas, por orden alfabético', () => {
    const r = separar([
      doc('z', { titulo: 'Ventas: proceso' }),
      doc('p', { titulo: 'Testimonio', paraQuien: 'administradores' }),
      doc('a', { titulo: 'alquileres: formato' }),
    ]);
    expect(r.equipo.map(d => d.id)).toEqual(['a', 'z']);
    expect(r.administradores.map(d => d.id)).toEqual(['p']);
    expect(separar(undefined)).toEqual({ equipo: [], administradores: [] });
  });

  it('el buscador mira el título, la descripción y el nombre del archivo, sin tildes', () => {
    const lista = [
      doc('a', { titulo: 'Constitución de la empresa' }),
      doc('b', { descripcion: 'Flujo de una visita' }),
      doc('c', {
        archivo: { nombre: 'ficha-ruc.pdf', extension: 'pdf', bytes: 1 },
      }),
    ];
    expect(filtrar(lista, 'constitucion').map(d => d.id)).toEqual(['a']);
    expect(filtrar(lista, 'VISITA').map(d => d.id)).toEqual(['b']);
    expect(filtrar(lista, 'ruc').map(d => d.id)).toEqual(['c']);
    expect(filtrar(lista, '  ')).toBe(lista);
  });
});
