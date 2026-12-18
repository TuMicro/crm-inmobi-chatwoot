// [turuta] La agenda de visitas (AgendaPage.vue): las visitas del equipo en
// un calendario, de mes o de semana. Aqui va lo que se puede probar sin
// montar la pantalla: que dias tiene cada vista y en cual cae cada visita.
//
// Los dias son textos "AAAA-MM-DD" y siempre son los de la zona horaria de la
// cuenta, no los del navegador: una visita de las 11 de la noche en Lima cae
// en ese dia aunque quien mire este en Madrid. Las cuentas con dias (sumar,
// dia de la semana) se hacen en UTC, donde ningun dia dura 23 o 25 horas.

const DIA_MS = 24 * 60 * 60 * 1000;

/** Las llamadas a nuestra API, con el token del usuario para que sepa quien mira. */
export function clienteDeLaAgenda(config, usuario, accountId) {
  return {
    /** `asesor`: un id de agente, 'sin' o '' (todas); solo lo usa el administrador. */
    cargar: async (desde, hasta, asesor = '') => {
      if (!config) throw new Error('No se pudo leer la configuración del CRM.');
      const q = new URLSearchParams({
        accountId: String(Number(accountId)),
        desde,
        hasta,
      });
      if (asesor) q.set('asesor', String(asesor));
      const r = await fetch(`${config.api}/dashboard-app/agenda?${q}`, {
        headers: {
          Authorization: `Bearer ${config.token}`,
          'X-Chatwoot-Usuario': usuario?.access_token || '',
        },
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        const m = Array.isArray(cuerpo.message)
          ? cuerpo.message.join('. ')
          : cuerpo.message;
        throw new Error(m || 'No se pudo leer la agenda.');
      }
      return cuerpo;
    },
  };
}

// --------------------------------------------------------------------- dias

const aUtc = dia => {
  const [a, m, d] = String(dia).split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};
const deUtc = ms => new Date(ms).toISOString().slice(0, 10);

export const sumarDias = (dia, n) => deUtc(aUtc(dia) + n * DIA_MS);

/** 0 es lunes y 6 es domingo: la semana empieza en lunes. */
export const diaDeLaSemana = dia => (new Date(aUtc(dia)).getUTCDay() + 6) % 7;

export const lunesDe = dia => sumarDias(dia, -diaDeLaSemana(dia));

export const primeroDelMes = dia => `${String(dia).slice(0, 8)}01`;

/** El dia 1 del mes que esta `n` meses despues (o antes) del de `dia`. */
export function sumarMeses(dia, n) {
  const [a, m] = String(dia).split('-').map(Number);
  return deUtc(Date.UTC(a, m - 1 + n, 1));
}

/** El dia (AAAA-MM-DD) en que cae un instante en una zona horaria. */
export function diaEnZona(instante, zona) {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    ...(zona ? { timeZone: zona } : {}),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** "10:00 a. m.": la hora de un instante en una zona horaria. */
export function horaEnZona(instante, zona) {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleTimeString('es-PE', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      ...(zona ? { timeZone: zona } : {}),
    })
    .replace(/\s+/g, ' ');
}

// ------------------------------------------------------------------- vistas

/** Los siete dias de la semana de `dia`, de lunes a domingo. */
export const semanaDe = dia => {
  const lunes = lunesDe(dia);
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
};

/**
 * Las semanas que ocupa el mes de `dia`, enteras: desde el lunes de la semana
 * del dia 1 hasta el domingo de la del ultimo. Cinco o seis filas (cuatro en
 * un febrero que empieza en lunes).
 */
export function semanasDelMes(dia) {
  const primero = primeroDelMes(dia);
  const ultimo = sumarDias(sumarMeses(primero, 1), -1);
  const semanas = [];
  for (
    let lunes = lunesDe(primero);
    lunes <= ultimo;
    lunes = sumarDias(lunes, 7)
  ) {
    semanas.push(semanaDe(lunes));
  }
  return semanas;
}

/** El tramo de dias (los dos incluidos) que hay que pedir para una vista. */
export function rangoDe(vista, dia) {
  if (vista === 'semana') {
    const semana = semanaDe(dia);
    return { desde: semana[0], hasta: semana[6] };
  }
  const semanas = semanasDelMes(dia);
  return { desde: semanas[0][0], hasta: semanas[semanas.length - 1][6] };
}

/** A donde llevan «anterior» (-1) y «siguiente» (+1) desde `dia`. */
export const mover = (vista, dia, sentido) =>
  vista === 'semana' ? sumarDias(dia, 7 * sentido) : sumarMeses(dia, sentido);

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MES_CORTO = MESES.map(m => m.slice(0, 3));
export const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

const partes = dia => String(dia).split('-').map(Number);

/** El titulo de lo que se ve: "Diciembre de 2026" o "14 – 20 dic 2026". */
export function tituloDe(vista, dia) {
  if (vista !== 'semana') {
    const [a, m] = partes(dia);
    return `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} de ${a}`;
  }
  const semana = semanaDe(dia);
  const [a1, m1, d1] = partes(semana[0]);
  const [a2, m2, d2] = partes(semana[6]);
  if (a1 !== a2)
    return `${d1} ${MES_CORTO[m1 - 1]} ${a1} – ${d2} ${MES_CORTO[m2 - 1]} ${a2}`;
  if (m1 !== m2)
    return `${d1} ${MES_CORTO[m1 - 1]} – ${d2} ${MES_CORTO[m2 - 1]} ${a2}`;
  return `${d1} – ${d2} ${MES_CORTO[m2 - 1]} ${a2}`;
}

/** "lunes 14 de diciembre": un dia, escrito entero. */
export function diaLargo(dia) {
  const [, m, d] = partes(dia);
  const nombres = [
    'lunes',
    'martes',
    'miércoles',
    'jueves',
    'viernes',
    'sábado',
    'domingo',
  ];
  return `${nombres[diaDeLaSemana(dia)]} ${d} de ${MESES[m - 1]}`;
}

export const numeroDelDia = dia => partes(dia)[2];
export const esDelMes = (dia, referencia) =>
  String(dia).slice(0, 7) === String(referencia).slice(0, 7);

// ------------------------------------------------------------------ visitas

/**
 * Las visitas agrupadas por el dia en que caen en la zona de la cuenta, cada
 * dia por hora: { 'AAAA-MM-DD': [visita, ...] }.
 */
export function visitasPorDia(visitas, zona) {
  const porDia = {};
  (visitas || []).forEach(v => {
    const dia = diaEnZona(v.en, zona);
    if (!dia) return;
    (porDia[dia] = porDia[dia] || []).push(v);
  });
  Object.values(porDia).forEach(lista =>
    lista.sort((a, b) => new Date(a.en) - new Date(b.en))
  );
  return porDia;
}

// ------------------------------------------------- el Google Calendar propio
//
// Desde el 18/12 la agenda ensena tambien lo demas que quien mira tiene en SU
// calendario de Google (el que el CRM creo en su cuenta, «Visitas · empresa»):
// lo que el anote ahi. Viene en `otros`, aparte de las visitas. Con hora traen
// `en` y `hasta` (instantes); los de dia entero, `dia` y `hastaDia` (el ultimo
// incluido), que no dependen de la zona horaria.

/** Como se pinta lo que viene del Google Calendar de quien mira. */
export const EVENTO = {
  nombre: 'De tu Google Calendar',
  clase: 'bg-n-slate-3 text-n-slate-12',
  punto: 'bg-n-slate-9',
};

/** Lo mas que se despliega un evento de varios dias (la rejilla del mes son 42). */
const MAX_DIAS_DE_UN_EVENTO = 62;

/**
 * Los dias (AAAA-MM-DD) en que se pinta un evento de Google: todos los suyos
 * si es de dia entero; si tiene hora, el dia en que empieza.
 */
export function diasDelEvento(evento, zona) {
  if (evento?.dia) {
    const ultimo =
      evento.hastaDia && evento.hastaDia > evento.dia
        ? evento.hastaDia
        : evento.dia;
    const dias = [];
    for (
      let d = evento.dia;
      d <= ultimo && dias.length < MAX_DIAS_DE_UN_EVENTO;
      d = sumarDias(d, 1)
    ) {
      dias.push(d);
    }
    return dias;
  }
  const dia = diaEnZona(evento?.en, zona);
  return dia ? [dia] : [];
}

/**
 * Lo que hay cada dia, junto: las visitas y lo demas del Google Calendar de
 * quien mira. Primero lo de dia entero; despues, todo por hora.
 * { 'AAAA-MM-DD': [{ tipo: 'visita' | 'evento', clave, visita | evento }] }
 */
export function entradasPorDia(visitas, otros, zona) {
  const porDia = {};
  const poner = (dia, entrada) => {
    (porDia[dia] = porDia[dia] || []).push(entrada);
  };
  (visitas || []).forEach(v => {
    const dia = diaEnZona(v.en, zona);
    if (!dia) return;
    poner(dia, {
      tipo: 'visita',
      clave: `v-${v.id}`,
      cuando: new Date(v.en).getTime(),
      visita: v,
    });
  });
  (otros || []).forEach(e => {
    // Los de dia entero, arriba: su «hora» es anterior a cualquier otra.
    const cuando = e.dia ? 0 : new Date(e.en).getTime();
    diasDelEvento(e, zona).forEach(dia =>
      poner(dia, { tipo: 'evento', clave: `e-${e.id}`, cuando, evento: e })
    );
  });
  Object.values(porDia).forEach(lista =>
    lista.sort((a, b) => a.cuando - b.cuando)
  );
  return porDia;
}

/** "10:00 a. m.", o "Todo el día". */
export const horaDelEvento = (evento, zona) =>
  evento?.dia ? 'Todo el día' : horaEnZona(evento?.en, zona);

const conMayuscula = texto => `${texto[0].toUpperCase()}${texto.slice(1)}`;

/**
 * Cuando es un evento, escrito entero: "Miércoles 16 de diciembre, 10:00 a. m.
 * – 11:00 a. m.", "Viernes 25 de diciembre, todo el día" o "Del miércoles 30
 * de diciembre al viernes 1 de enero".
 */
export function cuandoEsElEvento(evento, zona) {
  if (evento?.dia) {
    if (evento.hastaDia && evento.hastaDia > evento.dia)
      return `Del ${diaLargo(evento.dia)} al ${diaLargo(evento.hastaDia)}`;
    return `${conMayuscula(diaLargo(evento.dia))}, todo el día`;
  }
  const dia = diaEnZona(evento?.en, zona);
  if (!dia) return '';
  const empieza = `${conMayuscula(diaLargo(dia))}, ${horaEnZona(evento.en, zona)}`;
  if (!evento.hasta) return empieza;
  // Si acaba otro dia, se dice cual; si no, basta la hora.
  const diaFinal = diaEnZona(evento.hasta, zona);
  const acaba =
    diaFinal && diaFinal !== dia
      ? `${diaLargo(diaFinal)}, ${horaEnZona(evento.hasta, zona)}`
      : horaEnZona(evento.hasta, zona);
  return `${empieza} – ${acaba}`;
}

/** Como se pinta cada estado: su nombre y sus colores (los de Chatwoot). */
export const ESTADOS = {
  SCHEDULED: {
    nombre: 'Agendada',
    clase: 'bg-n-blue-3 text-n-blue-11',
    punto: 'bg-n-blue-9',
  },
  CONFIRMED: {
    nombre: 'Confirmada por el cliente',
    clase: 'bg-n-teal-3 text-n-teal-11',
    punto: 'bg-n-teal-9',
  },
  RESCHEDULE_REQUESTED: {
    nombre: 'Pide reprogramar',
    clase: 'bg-n-amber-3 text-n-amber-11',
    punto: 'bg-n-amber-9',
  },
};

export const estadoDe = visita => ESTADOS[visita?.estado] || ESTADOS.SCHEDULED;

/** La propiedad de una visita en una linea: "BAR-586 · Dúplex en Barranco". */
export function propiedadDeLaVisita(visita) {
  const p = visita?.propiedad;
  if (!p) return '';
  return p.codigo ? `${p.codigo} · ${p.titulo}` : p.titulo;
}

const RECORDATORIO = {
  PENDING: 'El recordatorio todavía no ha salido',
  SENT: 'Recordatorio enviado',
  SKIPPED: 'Sin recordatorio',
  FAILED: 'El recordatorio no se pudo enviar',
};

export const textoDelRecordatorio = visita =>
  RECORDATORIO[visita?.recordatorio] || '';
