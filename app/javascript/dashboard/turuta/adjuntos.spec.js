import {
  adjuntoDeBlob,
  claveDeVideo,
  pesaDeMas,
  problemaAlPreparar,
  propiedadDeInteres,
  propiedadesConVideos,
  sePrepara,
  textoDeAdjuntar,
  textoDeAhorro,
  textoDeAvance,
  videosParaElegir,
} from './adjuntos';

const MB = 1024 * 1024;
const archivo = (name, type, mb) => ({ name, type, size: mb * MB });

const prop = (extra = {}) => ({
  id: 'p1',
  site: 'madhouse',
  titulo: 'Dúplex en Barranco',
  distrito: 'Barranco',
  direccion: 'Calle Enrique Barrón 586',
  codigo: 'MH-7',
  tipo: 'Departamento',
  archivos: [
    { id: 'f1', tipo: 'imagen', nombre: 'sala.jpg', bytes: 2 * MB },
    { id: 'v1', tipo: 'video', nombre: 'recorrido.mp4', bytes: 12 * MB },
  ],
  ...extra,
});

describe('que se prepara en la API en vez de rechazarlo', () => {
  it('fotos y videos si; un PDF u otra cosa, no', () => {
    expect(sePrepara(archivo('prueba.mp4', 'video/mp4', 60))).toBe(true);
    // Windows no siempre da el tipo: vale la extension.
    expect(sePrepara(archivo('prueba.MOV', '', 60))).toBe(true);
    expect(sePrepara(archivo('sala.png', 'image/png', 8))).toBe(true);
    expect(sePrepara(archivo('contrato.pdf', 'application/pdf', 30))).toBe(
      false
    );
    expect(sePrepara(archivo('hoja.xlsx', '', 1))).toBe(false);
  });

  it('pesa de mas: un video desde 16 MB y una foto desde 5 MB', () => {
    // El caso del cliente: un video de mas de 16 MB.
    expect(pesaDeMas(archivo('prueba.mp4', 'video/mp4', 17))).toBe(true);
    expect(pesaDeMas(archivo('corto.mp4', 'video/mp4', 15))).toBe(false);
    expect(pesaDeMas(archivo('sala.jpg', 'image/jpeg', 6))).toBe(true);
    expect(pesaDeMas(archivo('sala.jpg', 'image/jpeg', 4))).toBe(false);
    expect(pesaDeMas(archivo('contrato.pdf', 'application/pdf', 30))).toBe(
      false
    );
  });

  it('lo que ni la API puede: mas de 500 MB, o una foto HEIC', () => {
    expect(problemaAlPreparar(archivo('prueba.mp4', 'video/mp4', 60))).toBe('');
    expect(problemaAlPreparar(archivo('largo.mp4', 'video/mp4', 600))).toMatch(
      /el máximo es 500 MB/
    );
    expect(problemaAlPreparar(archivo('foto.heic', '', 3))).toMatch(/HEIC/);
  });
});

describe('el adjunto de un blob que ya esta en Chatwoot', () => {
  it('tiene lo que lee la vista previa y lo que se manda al enviar', () => {
    const a = adjuntoDeBlob(
      {
        blobId: 'firmado',
        nombre: 'prueba.mp4',
        bytes: 14 * MB,
        contentType: 'video/mp4',
      },
      { chatId: 33, privado: false }
    );
    expect(a.blobSignedId).toBe('firmado');
    expect(a.currentChatId).toBe(33);
    expect(a.resource).toEqual({
      filename: 'prueba.mp4',
      byte_size: 14 * MB,
      content_type: 'video/mp4',
      signed_id: 'firmado',
    });
    expect(a.isVoiceMessage).toBe(false);
  });
});

describe('lo que se dice mientras se prepara y al terminar', () => {
  it('subiendo con su porcentaje, y despues comprimiendo', () => {
    expect(textoDeAvance({ fase: 'subiendo', progreso: 40 })).toBe(
      'Subiendo 40 %'
    );
    expect(textoDeAvance({ fase: 'preparando', progreso: 100 })).toMatch(
      /^Comprimiendo para WhatsApp/
    );
    expect(textoDeAvance({ fase: 'subiendo', progreso: 100 })).toMatch(
      /^Comprimiendo/
    );
  });

  it('el ahorro solo si se comprimio', () => {
    expect(
      textoDeAhorro({ convertido: true, bytesAntes: 62 * MB, bytes: 14.8 * MB })
    ).toBe('62.0 MB → 14.8 MB');
    expect(
      textoDeAhorro({ convertido: false, bytesAntes: 9 * MB, bytes: 9 * MB })
    ).toBe('');
  });

  it('el boton dice cuantos', () => {
    expect(textoDeAdjuntar(0)).toBe('Adjuntar');
    expect(textoDeAdjuntar(1)).toBe('Adjuntar');
    expect(textoDeAdjuntar(2)).toBe('Adjuntar 2 videos');
  });
});

describe('los videos de las propiedades, para elegir', () => {
  const lista = [
    prop(),
    prop({
      id: 'p2',
      titulo: 'Flat en Miraflores',
      distrito: 'Miraflores',
      direccion: 'Av. Pardo 200',
      codigo: 'MH-12',
      archivos: [
        { id: 'v2', tipo: 'video', nombre: 'a.mp4', bytes: 1 },
        { id: 'v3', tipo: 'video', nombre: 'b.mp4', bytes: 1 },
      ],
    }),
    // Sin videos: no sale.
    prop({ id: 'p3', titulo: 'Casa en Surco', codigo: 'MH-3', archivos: [] }),
  ];

  it('solo las que tienen video, cada video con de donde es', () => {
    const r = propiedadesConVideos(lista);
    expect(r.map(p => p.id)).toEqual(['p1', 'p2']);
    expect(r[0].videos).toEqual([
      {
        id: 'v1',
        tipo: 'video',
        nombre: 'recorrido.mp4',
        bytes: 12 * MB,
        site: 'madhouse',
        propertyId: 'p1',
      },
    ]);
    expect(claveDeVideo(r[1].videos[1])).toBe('madhouse/p2/v3');
    expect(propiedadesConVideos(null)).toEqual([]);
  });

  it('la propiedad de interes del lead: por el codigo o por el titulo, sin dudas', () => {
    expect(
      propiedadDeInteres('Flat en Miraflores, Miraflores (MH-12)', lista).id
    ).toBe('p2');
    expect(propiedadDeInteres('el duplex en barranco', lista).id).toBe('p1');
    // MH-1 no es MH-12.
    expect(propiedadDeInteres('codigo MH-1', lista)).toBeNull();
    expect(propiedadDeInteres('', lista)).toBeNull();
    expect(propiedadDeInteres('algo en San Borja', lista)).toBeNull();
  });

  it('la que le interesa al lead va la primera, marcada; y se busca por texto', () => {
    const r = videosParaElegir(lista, { interes: 'Flat en Miraflores' });
    expect(r.map(p => [p.id, p.leInteresa])).toEqual([
      ['p2', true],
      ['p1', false],
    ]);
    const buscado = videosParaElegir(lista, {
      texto: 'barranco',
      interes: 'Flat en Miraflores',
    });
    expect(buscado.map(p => p.id)).toEqual(['p1']);
    // Sin tildes y por calle.
    expect(
      videosParaElegir(lista, { texto: 'enrique barron' }).map(p => p.id)
    ).toEqual(['p1']);
    expect(videosParaElegir(lista, { texto: 'surco' })).toEqual([]);
  });
});
