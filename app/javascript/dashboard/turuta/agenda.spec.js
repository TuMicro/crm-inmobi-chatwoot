import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  clienteDeLaAgenda,
  diaDeLaSemana,
  diaEnZona,
  diaLargo,
  esDelMes,
  estadoDe,
  horaEnZona,
  lunesDe,
  mover,
  numeroDelDia,
  primeroDelMes,
  propiedadDeLaVisita,
  rangoDe,
  semanaDe,
  semanasDelMes,
  sumarDias,
  sumarMeses,
  textoDelRecordatorio,
  tituloDe,
  visitasPorDia,
} from './agenda';

afterEach(() => vi.unstubAllGlobals());

describe('las cuentas con días', () => {
  it('suma días cruzando el mes, el año y un 29 de febrero', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('la semana empieza en lunes', () => {
    // El 15/12/2026 es martes.
    expect(diaDeLaSemana('2026-12-15')).toBe(1);
    expect(diaDeLaSemana('2026-12-20')).toBe(6);
    expect(lunesDe('2026-12-15')).toBe('2026-12-14');
    expect(lunesDe('2026-12-14')).toBe('2026-12-14');
    expect(lunesDe('2026-12-20')).toBe('2026-12-14');
  });

  it('el primero del mes y los meses de antes y de después', () => {
    expect(primeroDelMes('2026-12-15')).toBe('2026-12-01');
    expect(sumarMeses('2026-12-15', 1)).toBe('2027-01-01');
    expect(sumarMeses('2026-01-31', -1)).toBe('2025-12-01');
    // Desde el 31 no se salta febrero.
    expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-01');
  });
});

describe('qué días tiene cada vista', () => {
  it('la semana: de lunes a domingo', () => {
    expect(semanaDe('2026-12-17')).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
  });

  it('el mes: semanas enteras, con los días de los meses vecinos', () => {
    // Diciembre de 2026 empieza en martes y acaba en jueves: 5 semanas.
    const dic = semanasDelMes('2026-12-15');
    expect(dic).toHaveLength(5);
    expect(dic[0][0]).toBe('2026-11-30');
    expect(dic[4][6]).toBe('2027-01-03');
    expect(dic.every(s => s.length === 7)).toBe(true);
    // Agosto de 2026 empieza en sábado y tiene 31 días: 6 semanas.
    expect(semanasDelMes('2026-08-10')).toHaveLength(6);
    // Febrero de 2027 empieza en lunes y tiene 28 días: 4 semanas justas.
    const feb = semanasDelMes('2027-02-10');
    expect(feb).toHaveLength(4);
    expect(feb[0][0]).toBe('2027-02-01');
    expect(feb[3][6]).toBe('2027-02-28');
  });

  it('lo que se le pide a la API es justo lo que se pinta', () => {
    expect(rangoDe('semana', '2026-12-17')).toEqual({
      desde: '2026-12-14',
      hasta: '2026-12-20',
    });
    expect(rangoDe('mes', '2026-12-15')).toEqual({
      desde: '2026-11-30',
      hasta: '2027-01-03',
    });
  });

  it('anterior y siguiente: una semana o un mes', () => {
    expect(mover('semana', '2026-12-17', 1)).toBe('2026-12-24');
    expect(mover('semana', '2026-12-17', -1)).toBe('2026-12-10');
    expect(mover('mes', '2026-12-17', 1)).toBe('2027-01-01');
    expect(mover('mes', '2026-12-17', -1)).toBe('2026-11-01');
  });

  it('el título de lo que se ve', () => {
    expect(tituloDe('mes', '2026-12-15')).toBe('Diciembre de 2026');
    expect(tituloDe('semana', '2026-12-17')).toBe('14 – 20 dic 2026');
    expect(tituloDe('semana', '2026-12-01')).toBe('30 nov – 6 dic 2026');
    expect(tituloDe('semana', '2026-12-31')).toBe('28 dic 2026 – 3 ene 2027');
  });

  it('un día, escrito', () => {
    expect(diaLargo('2026-12-14')).toBe('lunes 14 de diciembre');
    expect(numeroDelDia('2026-12-05')).toBe(5);
    expect(esDelMes('2026-11-30', '2026-12-15')).toBe(false);
    expect(esDelMes('2026-12-01', '2026-12-15')).toBe(true);
  });
});

describe('en qué día cae cada visita: el de la zona de la cuenta', () => {
  it('las 23:30 del domingo en Lima son del domingo, aunque en UTC ya sea lunes', () => {
    expect(diaEnZona('2026-12-21T04:30:00Z', 'America/Lima')).toBe(
      '2026-12-20'
    );
    expect(diaEnZona('2026-12-21T05:00:00Z', 'America/Lima')).toBe(
      '2026-12-21'
    );
    expect(horaEnZona('2026-12-21T04:30:00Z', 'America/Lima')).toMatch(
      /^11:30 p/
    );
    expect(diaEnZona('no es una fecha', 'America/Lima')).toBe('');
  });

  it('agrupa por día y ordena cada día por hora', () => {
    const porDia = visitasPorDia(
      [
        { id: 'tarde', en: '2026-12-15T21:00:00Z' },
        { id: 'noche', en: '2026-12-21T04:30:00Z' },
        { id: 'manana', en: '2026-12-15T15:00:00Z' },
        { id: 'rota', en: 'x' },
      ],
      'America/Lima'
    );
    expect(Object.keys(porDia).sort()).toEqual(['2026-12-15', '2026-12-20']);
    expect(porDia['2026-12-15'].map(v => v.id)).toEqual(['manana', 'tarde']);
    expect(porDia['2026-12-20'].map(v => v.id)).toEqual(['noche']);
    expect(visitasPorDia(undefined, 'America/Lima')).toEqual({});
  });
});

describe('cómo se pinta una visita', () => {
  it('un color por estado: agendada, confirmada o pide reprogramar', () => {
    const colores = ['SCHEDULED', 'CONFIRMED', 'RESCHEDULE_REQUESTED'].map(
      estado => estadoDe({ estado }).clase
    );
    expect(new Set(colores).size).toBe(3);
    expect(estadoDe({ estado: 'CONFIRMED' }).nombre).toBe(
      'Confirmada por el cliente'
    );
    // Un estado que no se conoce se pinta como agendada, no rompe.
    expect(estadoDe({ estado: 'OTRO' }).nombre).toBe('Agendada');
  });

  it('la propiedad y el recordatorio, en una línea', () => {
    expect(
      propiedadDeLaVisita({
        propiedad: { codigo: 'BAR-586', titulo: 'Dúplex en Barranco' },
      })
    ).toBe('BAR-586 · Dúplex en Barranco');
    expect(
      propiedadDeLaVisita({ propiedad: { codigo: null, titulo: 'Casa' } })
    ).toBe('Casa');
    expect(propiedadDeLaVisita({ propiedad: null })).toBe('');
    expect(textoDelRecordatorio({ recordatorio: 'SENT' })).toBe(
      'Recordatorio enviado'
    );
    expect(textoDelRecordatorio({})).toBe('');
  });
});

describe('la llamada a la API', () => {
  const config = { api: 'https://api.crm.x', token: 'T' };
  const usuario = { access_token: 'U' };

  it('pide el tramo con el token del panel y el del usuario', async () => {
    const fetchFalso = vi.fn(async () => ({
      ok: true,
      json: async () => ({ visitas: [] }),
    }));
    vi.stubGlobal('fetch', fetchFalso);
    await clienteDeLaAgenda(config, usuario, '1').cargar(
      '2026-12-14',
      '2026-12-20',
      '3'
    );
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe(
      'https://api.crm.x/dashboard-app/agenda?accountId=1&desde=2026-12-14&hasta=2026-12-20&asesor=3'
    );
    expect(init.headers).toEqual({
      Authorization: 'Bearer T',
      'X-Chatwoot-Usuario': 'U',
    });
  });

  it('sin filtro de asesor no lo manda, y un error sale con el mensaje de la API', async () => {
    const fetchFalso = vi.fn(async () => ({
      ok: false,
      json: async () => ({ message: 'El día final es anterior al inicial' }),
    }));
    vi.stubGlobal('fetch', fetchFalso);
    await expect(
      clienteDeLaAgenda(config, usuario, 1).cargar('2026-12-20', '2026-12-14')
    ).rejects.toThrow('El día final es anterior al inicial');
    expect(fetchFalso.mock.calls[0][0]).not.toContain('asesor');
    await expect(
      clienteDeLaAgenda(null, usuario, 1).cargar('a', 'b')
    ).rejects.toThrow('configuración');
  });
});
