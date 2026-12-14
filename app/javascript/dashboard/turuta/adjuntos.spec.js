import {
  adjuntoDeBlob,
  anchoDeAvance,
  claveDeVideo,
  pesaDeMas,
  pieDeAdjunto,
  problemaAlPreparar,
  propiedadDeInteres,
  propiedadesConVideos,
  seguirTrabajo,
  sePrepara,
  textoDeAdjuntar,
  textoDeAhorro,
  textoDeAvance,
  textoDeListo,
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

  it('lo que ni la API puede: mas de 2 GB, o una foto HEIC', () => {
    expect(problemaAlPreparar(archivo('prueba.mp4', 'video/mp4', 60))).toBe('');
    // El caso del cliente: 599 MB ya no se rechaza.
    expect(problemaAlPreparar(archivo('tour.mp4', 'video/mp4', 599))).toBe('');
    expect(problemaAlPreparar(archivo('boda.mp4', 'video/mp4', 2500))).toMatch(
      /el máximo es 2 GB/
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
    expect(a.turutaParte).toBe('');
  });

  it('un trozo de un video largo dice cual es, y va como pie por WhatsApp', () => {
    const a = adjuntoDeBlob(
      { blobId: 'b2', nombre: 'tour (parte 2 de 3).mp4', parte: 2, de: 3 },
      { chatId: 33 }
    );
    expect(a.turutaParte).toBe('Parte 2 de 3');
    expect(pieDeAdjunto('', a)).toBe('Parte 2 de 3');
    expect(pieDeAdjunto('Te paso el recorrido', a)).toBe(
      'Te paso el recorrido\n\nParte 2 de 3'
    );
    // Un adjunto normal sale como siempre: con lo escrito, o sin pie.
    const normal = adjuntoDeBlob({ blobId: 'b1', nombre: 'a.mp4' }, {});
    expect(pieDeAdjunto('Hola', normal)).toBe('Hola');
    expect(pieDeAdjunto('', normal)).toBe('');
    expect(pieDeAdjunto('Hola', { resource: {} })).toBe('Hola');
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

  it('comprimiendo dice cuanto lleva, y de que parte si son varias', () => {
    expect(textoDeAvance({ fase: 'comprimiendo', progreso: 37 })).toBe(
      'Comprimiendo para WhatsApp… 37 %'
    );
    expect(
      textoDeAvance({ fase: 'comprimiendo', progreso: 37, parte: 2, de: 3 })
    ).toBe('Comprimiendo la parte 2 de 3 · 37 %');
    expect(textoDeAvance({ fase: 'en-cola' })).toMatch(/Esperando su turno/);
    expect(textoDeAvance({ fase: 'guardando' })).toBe('Guardando…');
  });

  it('la barra: la subida, y despues la compresion entera', () => {
    expect(anchoDeAvance({ fase: 'subiendo', progreso: 40 })).toBe(40);
    expect(anchoDeAvance({ fase: 'comprimiendo', progreso: 50 })).toBe(50);
    // La mitad de la segunda de tres partes: la mitad de todo.
    expect(
      anchoDeAvance({ fase: 'comprimiendo', progreso: 50, parte: 2, de: 3 })
    ).toBe(50);
    expect(
      anchoDeAvance({ fase: 'comprimiendo', progreso: 0, parte: 3, de: 3 })
    ).toBe(67);
    // Donde no se sabe cuanto falta, llena (y late).
    expect(anchoDeAvance({ fase: 'en-cola' })).toBe(100);
    expect(anchoDeAvance({ fase: 'guardando' })).toBe(100);
  });

  it('el aviso al terminar: el ahorro, o en cuantas partes va', () => {
    expect(
      textoDeListo('tour.MOV', {
        convertido: true,
        bytesAntes: 599 * MB,
        partes: [{ nombre: 'tour.mp4', bytes: 14.8 * MB }],
      })
    ).toBe('«tour.mp4» listo para enviar: 599.0 MB → 14.8 MB.');
    expect(
      textoDeListo('visita.mp4', {
        convertido: true,
        bytesAntes: 900 * MB,
        partes: [{ nombre: 'a' }, { nombre: 'b' }, { nombre: 'c' }],
      })
    ).toBe(
      '«visita.mp4» es largo para un solo video de WhatsApp: va en 3 partes, listas para enviar.'
    );
    // Una foto que ya servia: nada que avisar.
    expect(
      textoDeListo('sala.jpg', {
        convertido: false,
        bytesAntes: 6 * MB,
        partes: [{ nombre: 'sala.jpg', bytes: 6 * MB }],
      })
    ).toBe('');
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

describe('seguir un trabajo de la API hasta que acaba', () => {
  const config = { api: 'https://api.prueba', token: 'tok' };
  const respuesta = (cuerpo, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => cuerpo,
  });
  // Una respuesta por pregunta, en orden; la ultima se repite.
  const servidor = respuestas => {
    let i = 0;
    return vi.fn(async () => {
      const r = respuestas[Math.min(i, respuestas.length - 1)];
      i += 1;
      if (r instanceof Error) throw r;
      return r;
    });
  };

  it('va diciendo por donde va y resuelve con las partes', async () => {
    const pedir = servidor([
      respuesta({ estado: 'en-cola', parte: 1, de: 1, progreso: 0 }),
      respuesta({ estado: 'comprimiendo', parte: 2, de: 3, progreso: 40 }),
      respuesta({ estado: 'guardando', parte: 3, de: 3, progreso: 100 }),
      respuesta({
        estado: 'listo',
        convertido: true,
        bytesAntes: 900 * MB,
        partes: [{ blobId: 'b1' }, { blobId: 'b2' }, { blobId: 'b3' }],
      }),
    ]);
    const avances = [];
    const r = await seguirTrabajo(config, 7, 'abc', a => avances.push(a), {
      cada: 0,
      pedir,
    });
    expect(r.partes.map(p => p.blobId)).toEqual(['b1', 'b2', 'b3']);
    expect(avances).toEqual([
      { fase: 'en-cola', parte: 1, de: 1, progreso: 0 },
      { fase: 'comprimiendo', parte: 2, de: 3, progreso: 40 },
      { fase: 'guardando', parte: 3, de: 3, progreso: 100 },
    ]);
    expect(pedir).toHaveBeenCalledWith(
      'https://api.prueba/dashboard-app/adjuntos/trabajo?accountId=7&id=abc',
      { headers: { Authorization: 'Bearer tok' } }
    );
  });

  it('si no se pudo, rechaza con el motivo que da la API', async () => {
    const pedir = servidor([
      respuesta({ estado: 'fallo', problema: 'Dura 71 min: ni en 10 partes' }),
    ]);
    await expect(
      seguirTrabajo(config, 7, 'abc', () => {}, { cada: 0, pedir })
    ).rejects.toThrow('Dura 71 min: ni en 10 partes');
  });

  it('un corte de red no lo tumba: el trabajo sigue en el servidor', async () => {
    const pedir = servidor([
      new Error('Failed to fetch'),
      respuesta({}, 502),
      respuesta({ estado: 'listo', partes: [{ blobId: 'b1' }] }),
    ]);
    const r = await seguirTrabajo(config, 7, 'abc', () => {}, {
      cada: 0,
      pedir,
    });
    expect(r.partes).toEqual([{ blobId: 'b1' }]);
    expect(pedir).toHaveBeenCalledTimes(3);
  });

  it('si la API ya no lo tiene (se reinicio), lo dice', async () => {
    const pedir = servidor([
      respuesta({ message: 'Ese archivo ya no se está preparando' }, 404),
    ]);
    await expect(
      seguirTrabajo(config, 7, 'abc', () => {}, { cada: 0, pedir })
    ).rejects.toThrow(/ya no se está preparando/);
  });

  it('cancelado, deja de preguntar', async () => {
    const pedir = servidor([respuesta({ estado: 'comprimiendo' })]);
    let sigue = true;
    const intento = seguirTrabajo(
      config,
      7,
      'abc',
      () => {
        sigue = false;
      },
      { cada: 0, pedir, sigue: () => sigue }
    );
    await expect(intento).rejects.toMatchObject({ cancelado: true });
    expect(pedir).toHaveBeenCalledTimes(1);
    // Y si quien lo cancelo fue el servidor, tambien.
    await expect(
      seguirTrabajo(config, 7, 'abc', () => {}, {
        cada: 0,
        pedir: servidor([respuesta({ estado: 'cancelado' })]),
      })
    ).rejects.toMatchObject({ cancelado: true });
  });
});
