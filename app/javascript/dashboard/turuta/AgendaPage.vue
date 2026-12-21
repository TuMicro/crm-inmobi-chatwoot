<script setup>
// [turuta] La agenda de visitas (15/12, MadHouse): las visitas agendadas en
// un calendario, de mes o de semana, sin salir a Google Calendar. Salen las
// de todo el equipo, tenga o no cada asesor su Google conectado.
//
// Los datos vienen de nuestra API (GET dashboard-app/agenda), que decide que
// ve cada uno: el administrador, las de todos (y puede filtrar por asesor);
// el asesor, las suyas. Los dias y las horas son los de la zona horaria de la
// cuenta. Las cuentas con fechas viven en agenda.js.
//
// Aqui solo se mira: una visita se agenda, se cambia o se quita desde la
// ficha del lead, en su chat. Se actualiza sola (enVivo.js) cada medio minuto
// y cuando Chatwoot avisa de un cambio.
//
// Desde el 18/12 trae tambien el Google Calendar de quien mira (`calendario`
// y `otros` en la respuesta): si no lo tiene conectado, se lo ofrece y lo
// lleva a Ajustes -> Calendario; si lo tiene, pinta en gris lo demas que haya
// en su calendario «Visitas · empresa», que es el unico que el CRM puede leer.
// Eso es de cada uno: ni el administrador ve lo de otra persona.
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMapGetter, useStore } from 'dashboard/composables/store';
import { frontendURL, conversationUrl } from 'dashboard/helper/URLHelper';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import Dialog from 'dashboard/components-next/dialog/Dialog.vue';
import { leadAppConfig } from './leadApp';
import { useEnVivo } from './enVivo';
import {
  DIAS_CORTOS,
  EVENTO,
  clienteDeLaAgenda,
  cuandoEsElEvento,
  diaEnZona,
  diaLargo,
  entradasPorDia,
  esDelMes,
  estadoDe,
  ESTADOS,
  horaDelEvento,
  horaEnZona,
  mover,
  numeroDelDia,
  propiedadDeLaVisita,
  rangoDe,
  semanaDe,
  semanasDelMes,
  textoDelRecordatorio,
  tituloDe,
} from './agenda';

/** Visitas que caben escritas en la casilla de un dia del mes; el resto, "+N más". */
const POR_CASILLA = 3;
const CLAVE_VISTA = 'turuta_agenda_vista';
/** Quien pulso «Ahora no» en el aviso de conectar el calendario, en este navegador. */
const CLAVE_SIN_AVISO = 'turuta_agenda_sin_aviso_calendario';

const route = useRoute();
const router = useRouter();
const store = useStore();
const apps = useMapGetter('dashboardApps/getRecords');
const usuario = useMapGetter('getCurrentUser');

const config = computed(() => leadAppConfig(apps.value));
const cliente = computed(() =>
  clienteDeLaAgenda(config.value, usuario.value, route.params.accountId)
);

const vistaGuardada = () => {
  try {
    return localStorage.getItem(CLAVE_VISTA) === 'semana' ? 'semana' : 'mes';
  } catch {
    return 'mes';
  }
};

const vista = ref(vistaGuardada());
const datos = ref(null);
const error = ref('');
const cargando = ref(false);
const asesor = ref('');
const elegida = ref(null);
const detalle = ref(null);
const eventoElegido = ref(null);
const detalleDelEvento = ref(null);

const zona = computed(() => datos.value?.zonaHoraria || '');
const hoy = ref(diaEnZona(Date.now(), ''));
// El dia de referencia: el mes o la semana que se ve es el suyo.
const dia = ref(hoy.value);

const titulo = computed(() => tituloDe(vista.value, dia.value));
// Lo de cada dia: las visitas y lo demas de su Google Calendar, por hora.
const entradas = computed(() =>
  entradasPorDia(datos.value?.visitas, datos.value?.otros, zona.value)
);
const semanas = computed(() => semanasDelMes(dia.value));
const semana = computed(() => semanaDe(dia.value));
const total = computed(() => datos.value?.visitas?.length || 0);
const otros = computed(() => datos.value?.otros?.length || 0);

// El Google Calendar de quien mira. Null con una API anterior al 18/12.
const calendario = computed(() => datos.value?.calendario || null);
const pideConectar = computed(
  () => !!calendario.value?.configurado && !calendario.value.conectado
);
const pideReconectar = computed(
  () => !!calendario.value?.conectado && !!calendario.value.roto
);
const loLee = computed(
  () => !!calendario.value?.conectado && !calendario.value.roto
);
// Lee tambien sus otros calendarios de Google, los que tiene marcados ahi
// (lo pidio en Ajustes → Calendario), o puede pedirlo: se le ofrece con un
// enlace discreto.
const leeTodo = computed(() => loLee.value && !!calendario.value.todo);
const ofreceTodo = computed(
  () => loLee.value && !calendario.value.todo && !!calendario.value.ofreceTodo
);
const avisoCerrado = ref(false);
try {
  avisoCerrado.value = localStorage.getItem(CLAVE_SIN_AVISO) === '1';
} catch {
  // Sin almacenamiento, el aviso sale cada vez.
}
function cerrarAviso() {
  avisoCerrado.value = true;
  try {
    localStorage.setItem(CLAVE_SIN_AVISO, '1');
  } catch {
    // Sin almacenamiento, vuelve a salir al recargar: no pasa nada.
  }
}
/** A Ajustes -> Calendario, que es donde se conecta. */
const irACalendario = () =>
  router.push({
    name: 'turuta_calendario',
    params: { accountId: route.params.accountId },
  });
const esAdmin = computed(() => !!datos.value?.yo?.admin);
const asesores = computed(() => datos.value?.asesores || []);

let pedido = 0;
async function cargar({ callado = false } = {}) {
  if (!config.value) return;
  pedido += 1;
  const este = pedido;
  if (!callado) cargando.value = true;
  try {
    const { desde, hasta } = rangoDe(vista.value, dia.value);
    const r = await cliente.value.cargar(desde, hasta, asesor.value);
    // Si mientras tanto se cambio de mes, esta respuesta ya no vale.
    if (este !== pedido) return;
    datos.value = r;
    error.value = '';
    // "Hoy" es el de la cuenta, que se sabe al llegar la primera respuesta.
    hoy.value = diaEnZona(Date.now(), r.zonaHoraria);
    if (elegida.value) {
      const sigue = r.visitas.find(v => v.id === elegida.value.id);
      if (sigue) elegida.value = sigue;
    }
  } catch (e) {
    if (este !== pedido) return;
    if (!datos.value || !callado) error.value = e.message;
  } finally {
    if (este === pedido) cargando.value = false;
  }
}

onMounted(() => {
  if (!(apps.value || []).length) store.dispatch('dashboardApps/get');
  cargar();
});
watch(config, (cfg, antes) => {
  if (cfg && !antes) cargar();
});
watch([vista, dia, asesor], () => cargar());
watch(vista, v => {
  try {
    localStorage.setItem(CLAVE_VISTA, v);
  } catch {
    // Sin almacenamiento (modo privado), la vista no se recuerda: no pasa nada.
  }
});

useEnVivo(() => cargar({ callado: true }), { cadaMs: 30000 });

const irA = sentido => {
  dia.value = mover(vista.value, dia.value, sentido);
};
const irAHoy = () => {
  dia.value = hoy.value;
};
/** Del mes a la semana de ese dia, para ver sus visitas enteras. */
const verLaSemanaDe = d => {
  dia.value = d;
  vista.value = 'semana';
};

function ver(visita) {
  elegida.value = visita;
  detalle.value?.open();
}

function verEvento(evento) {
  eventoElegido.value = evento;
  detalleDelEvento.value?.open();
}

const abrir = entrada =>
  entrada.visita ? ver(entrada.visita) : verEvento(entrada.evento);

function abrirEnGoogle() {
  const enlace = eventoElegido.value?.enlace;
  if (!enlace) return;
  detalleDelEvento.value?.close();
  window.open(enlace, '_blank', 'noopener,noreferrer');
}

function abrirChat() {
  const chat = elegida.value?.chat;
  if (!chat) return;
  detalle.value?.close();
  router.push(
    frontendURL(
      conversationUrl({ accountId: route.params.accountId, id: chat })
    )
  );
}

// "Martes 15 de diciembre, 10:00 a. m.", en la zona de la cuenta.
const cuandoEs = visita => {
  const escrito = diaLargo(diaEnZona(visita.en, zona.value));
  const hora = horaEnZona(visita.en, zona.value);
  return `${escrito[0].toUpperCase()}${escrito.slice(1)}, ${hora}`;
};

// Lo que dice cada casilla del mes: la hora (si la tiene) y de quien o de que es.
const horaDe = entrada =>
  entrada.visita
    ? horaEnZona(entrada.visita.en, zona.value)
    : horaDelEvento(entrada.evento, zona.value);
const textoDe = entrada =>
  entrada.visita ? entrada.visita.cliente : entrada.evento.titulo;
const claseDe = entrada =>
  entrada.visita ? estadoDe(entrada.visita).clase : EVENTO.clase;
const puntoDe = entrada =>
  entrada.visita ? estadoDe(entrada.visita).punto : EVENTO.punto;
const ayudaDe = entrada =>
  `${horaDe(entrada)} · ${textoDe(entrada)} · ${
    entrada.visita ? estadoDe(entrada.visita).nombre : EVENTO.nombre
  }`;

const BOTON =
  'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1 text-n-slate-12 hover:bg-n-alpha-2 whitespace-nowrap';
const BOTON_PRINCIPAL =
  'inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg bg-n-brand text-white hover:brightness-110 whitespace-nowrap';
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <div
    class="flex flex-col w-full h-full min-w-0 min-h-0 bg-n-surface-1"
    data-turuta="agenda"
  >
    <div
      class="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-n-weak bg-n-solid-2"
    >
      <h1 class="mb-0 text-base font-medium text-n-slate-12">Agenda</h1>
      <button type="button" :class="BOTON" data-test="hoy" @click="irAHoy">
        Hoy
      </button>
      <span class="inline-flex gap-1">
        <button
          type="button"
          :class="BOTON"
          class="!px-2"
          :aria-label="vista === 'semana' ? 'Semana anterior' : 'Mes anterior'"
          data-test="anterior"
          @click="irA(-1)"
        >
          <Icon icon="i-lucide-chevron-left" class="size-4" />
        </button>
        <button
          type="button"
          :class="BOTON"
          class="!px-2"
          :aria-label="
            vista === 'semana' ? 'Semana siguiente' : 'Mes siguiente'
          "
          data-test="siguiente"
          @click="irA(1)"
        >
          <Icon icon="i-lucide-chevron-right" class="size-4" />
        </button>
      </span>
      <span
        class="text-sm font-medium text-n-slate-12 ltr:mr-auto rtl:ml-auto"
        data-test="titulo"
        aria-live="polite"
      >
        {{ titulo }}
        <span v-if="datos" class="text-xs font-normal text-n-slate-10">
          · {{ total }} {{ total === 1 ? 'visita' : 'visitas' }}
          <template v-if="otros">
            · {{ otros }} de tu Google Calendar
          </template>
        </span>
      </span>

      <select
        v-if="esAdmin && asesores.length > 1"
        v-model="asesor"
        class="h-8 !mb-0 !py-0 text-xs !w-auto max-w-[13rem]"
        aria-label="Filtrar por asesor"
        data-test="asesor"
      >
        <option value="">Todo el equipo</option>
        <option v-for="a in asesores" :key="a.id" :value="String(a.id)">
          {{ a.nombre }}
        </option>
        <option value="sin">Sin asesor</option>
      </select>

      <span
        class="inline-flex overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1"
        role="group"
        aria-label="Vista"
      >
        <button
          v-for="o in [
            { v: 'mes', t: 'Mes' },
            { v: 'semana', t: 'Semana' },
          ]"
          :key="o.v"
          type="button"
          class="h-8 px-3 text-xs ltr:border-r rtl:border-l last:border-0 border-n-weak"
          :class="
            vista === o.v
              ? 'bg-n-blue-3 text-n-blue-11 font-semibold'
              : 'text-n-slate-11 hover:bg-n-alpha-2'
          "
          :aria-pressed="vista === o.v"
          :data-test="`vista-${o.v}`"
          @click="vista = o.v"
        >
          {{ o.t }}
        </button>
      </span>
      <button
        type="button"
        :class="BOTON"
        class="!px-2"
        title="Actualizar"
        aria-label="Actualizar"
        @click="cargar()"
      >
        <Icon
          icon="i-lucide-refresh-cw"
          class="size-3.5"
          :class="{ 'animate-spin': cargando }"
        />
      </button>
    </div>

    <!-- Que significa cada color -->
    <div
      class="flex flex-wrap items-center px-4 py-1.5 text-xs border-b gap-x-4 gap-y-1 border-n-weak bg-n-solid-2 text-n-slate-11"
    >
      <span
        v-for="(e, clave) in ESTADOS"
        :key="clave"
        class="inline-flex items-center gap-1.5"
      >
        <i class="rounded-full size-2" :class="e.punto" />
        {{ e.nombre }}
      </span>
      <span
        v-if="loLee"
        class="inline-flex items-center gap-1.5"
        :title="
          leeTodo
            ? `Lo que tienes en los calendarios que ves en tu Google Calendar. Solo lo ves tú.`
            : `Lo demás que tienes en tu calendario «${calendario.nombre}» de Google. Solo lo ves tú.`
        "
        data-test="leyenda-google"
      >
        <i class="rounded-full size-2" :class="EVENTO.punto" />
        {{ EVENTO.nombre }}
      </span>
      <button
        v-if="pideConectar && avisoCerrado"
        type="button"
        class="text-xs text-n-blue-11 hover:underline"
        data-test="conectar-discreto"
        @click="irACalendario"
      >
        Conectar mi Google Calendar
      </button>
      <button
        v-if="ofreceTodo"
        type="button"
        class="text-xs text-n-blue-11 hover:underline"
        title="Ahora solo ves lo del calendario de las visitas. Se activa en Ajustes → Calendario."
        data-test="ver-todo"
        @click="irACalendario"
      >
        Ver todos mis eventos de Google
      </button>
      <span class="text-n-slate-10 ltr:ml-auto rtl:mr-auto">
        Las visitas se agendan y se cambian desde la ficha del lead, en su chat.
      </span>
    </div>

    <!-- El Google Calendar de quien mira: conectarlo, o volver a conectarlo -->
    <div
      v-if="pideReconectar"
      class="flex flex-wrap items-center px-4 py-2.5 text-sm border-b gap-x-3 gap-y-2 border-n-weak bg-n-amber-2 text-n-amber-11"
      role="status"
      data-test="aviso-calendario"
    >
      <Icon icon="i-lucide-triangle-alert" class="flex-none size-4" />
      <span class="min-w-0 grow basis-64">
        Google dejó de aceptar la conexión con tu calendario
        <template v-if="calendario.correo">({{ calendario.correo }})</template>.
        Tus visitas siguen aquí, pero ya no se ponen en tu Google Calendar.
      </span>
      <button
        type="button"
        :class="BOTON_PRINCIPAL"
        data-test="conectar"
        @click="irACalendario"
      >
        Volver a conectar
      </button>
    </div>
    <div
      v-else-if="pideConectar && !avisoCerrado"
      class="flex flex-wrap items-center px-4 py-2.5 text-sm border-b gap-x-3 gap-y-2 border-n-weak bg-n-blue-2 text-n-slate-12"
      role="status"
      data-test="aviso-calendario"
    >
      <Icon
        icon="i-lucide-calendar-plus"
        class="flex-none size-4 text-n-blue-11"
      />
      <span class="min-w-0 grow basis-64">
        <strong class="font-medium">Conecta tu Google Calendar.</strong>
        Todavía no lo tienes conectado. Al conectarlo, tus visitas se ponen
        también ahí, con el aviso en el celular, y lo que anotes en ese
        calendario se ve en esta agenda.
      </span>
      <button
        type="button"
        :class="BOTON_PRINCIPAL"
        data-test="conectar"
        @click="irACalendario"
      >
        Conectar mi calendario
      </button>
      <button
        type="button"
        :class="BOTON"
        data-test="ahora-no"
        @click="cerrarAviso"
      >
        Ahora no
      </button>
    </div>
    <p
      v-else-if="calendario?.aviso"
      class="px-4 py-2 mb-0 text-xs border-b border-n-weak text-n-amber-11"
      data-test="aviso-calendario"
    >
      {{ calendario.aviso }}
    </p>

    <p v-if="error" class="px-4 py-3 mb-0 text-sm text-n-ruby-11" role="alert">
      {{ error }}
    </p>
    <p v-else-if="!datos" class="px-4 py-3 mb-0 text-sm text-n-slate-11">
      {{
        config
          ? 'Cargando la agenda...'
          : 'No se pudo leer la configuración del CRM.'
      }}
    </p>

    <!-- El mes -->
    <div
      v-if="datos && vista === 'mes'"
      class="flex flex-col flex-1 min-h-0 p-3 overflow-auto"
      data-test="mes"
    >
      <div
        class="grid grid-cols-7 text-xs font-medium text-center text-n-slate-10"
      >
        <span v-for="d in DIAS_CORTOS" :key="d" class="py-1">{{ d }}</span>
      </div>
      <div
        class="grid flex-1 grid-cols-7 overflow-hidden rounded-xl outline outline-1 outline-n-weak bg-n-solid-2"
        :style="{
          gridTemplateRows: `repeat(${semanas.length}, minmax(5.5rem, 1fr))`,
        }"
      >
        <template v-for="fila in semanas" :key="fila[0]">
          <div
            v-for="d in fila"
            :key="d"
            class="flex flex-col min-w-0 gap-1 p-1.5 border-b ltr:border-r rtl:border-l border-n-weak"
            :class="esDelMes(d, dia) ? '' : 'bg-n-alpha-1'"
            :data-dia="d"
          >
            <button
              type="button"
              class="grid text-xs rounded-full size-6 place-items-center shrink-0 hover:bg-n-alpha-2"
              :class="[
                d === hoy
                  ? 'bg-n-brand text-white font-semibold hover:bg-n-brand'
                  : esDelMes(d, dia)
                    ? 'text-n-slate-12'
                    : 'text-n-slate-10',
              ]"
              :aria-label="`Ver la semana del ${diaLargo(d)}`"
              :aria-current="d === hoy ? 'date' : undefined"
              @click="verLaSemanaDe(d)"
            >
              {{ numeroDelDia(d) }}
            </button>

            <!-- En pantalla ancha, cada visita (y cada evento suyo) escrita -->
            <div class="hidden min-w-0 gap-1 sm:grid">
              <button
                v-for="x in (entradas[d] || []).slice(0, POR_CASILLA)"
                :key="x.clave"
                type="button"
                class="flex items-center min-w-0 gap-1 px-1.5 py-0.5 text-[11.5px] rounded ltr:text-left rtl:text-right hover:brightness-95"
                :class="claseDe(x)"
                :title="ayudaDe(x)"
                :data-test="x.tipo"
                @click="abrir(x)"
              >
                <!-- Un evento de dia entero no tiene hora que poner -->
                <span
                  v-if="x.visita || !x.evento.dia"
                  class="font-semibold whitespace-nowrap"
                >
                  {{ horaDe(x) }}
                </span>
                <span class="truncate">{{ textoDe(x) }}</span>
              </button>
              <button
                v-if="(entradas[d] || []).length > POR_CASILLA"
                type="button"
                class="px-1.5 text-[11.5px] ltr:text-left rtl:text-right text-n-blue-11 hover:underline"
                data-test="mas"
                @click="verLaSemanaDe(d)"
              >
                +{{ entradas[d].length - POR_CASILLA }} más
              </button>
            </div>

            <!-- En el celular no cabe el texto: un punto por cada cosa, y se
                 pulsa el dia para verlas en la semana -->
            <button
              v-if="(entradas[d] || []).length"
              type="button"
              class="flex flex-wrap items-center gap-0.5 sm:hidden"
              :aria-label="`Ver lo del ${diaLargo(d)} (${entradas[d].length})`"
              @click="verLaSemanaDe(d)"
            >
              <i
                v-for="x in entradas[d].slice(0, 6)"
                :key="x.clave"
                class="rounded-full size-1.5"
                :class="puntoDe(x)"
              />
              <span class="text-[10px] text-n-slate-11 ltr:ml-0.5 rtl:mr-0.5">
                {{ entradas[d].length }}
              </span>
            </button>
          </div>
        </template>
      </div>
    </div>

    <!-- La semana: una columna por dia; en el celular, una debajo de otra -->
    <div
      v-if="datos && vista === 'semana'"
      class="grid content-start flex-1 min-h-0 grid-cols-1 gap-2 p-3 overflow-auto md:grid-cols-7"
      data-test="semana"
    >
      <section
        v-for="(d, i) in semana"
        :key="d"
        class="flex flex-col min-w-0 gap-1.5 p-2 rounded-xl outline outline-1 bg-n-solid-2 md:min-h-[14rem]"
        :class="d === hoy ? 'outline-n-brand outline-2' : 'outline-n-weak'"
        :data-dia="d"
      >
        <h2
          class="flex items-baseline gap-1.5 mb-0 text-xs font-medium"
          :class="d === hoy ? 'text-n-blue-11' : 'text-n-slate-11'"
        >
          <span class="capitalize">{{ DIAS_CORTOS[i] }}</span>
          <span class="text-base font-semibold text-n-slate-12">
            {{ numeroDelDia(d) }}
          </span>
          <span v-if="d === hoy" class="text-[11px] ltr:ml-auto rtl:mr-auto">
            Hoy
          </span>
        </h2>
        <template v-for="x in entradas[d] || []" :key="x.clave">
          <button
            v-if="x.visita"
            type="button"
            class="grid min-w-0 gap-0.5 px-2 py-1.5 text-xs rounded-lg ltr:text-left rtl:text-right hover:brightness-95"
            :class="estadoDe(x.visita).clase"
            :title="estadoDe(x.visita).nombre"
            data-test="visita"
            @click="ver(x.visita)"
          >
            <span class="font-semibold">
              {{ horaEnZona(x.visita.en, zona) }}
            </span>
            <span class="font-medium truncate text-n-slate-12">
              {{ x.visita.cliente }}
            </span>
            <span class="truncate text-n-slate-11">
              {{
                propiedadDeLaVisita(x.visita) ||
                x.visita.direccion ||
                'Sin propiedad'
              }}
            </span>
            <span
              v-if="esAdmin && x.visita.asesor"
              class="truncate text-[11px] text-n-slate-11"
            >
              {{ x.visita.asesor.nombre }}
            </span>
          </button>
          <!-- Lo demas de su Google Calendar -->
          <button
            v-else
            type="button"
            class="grid min-w-0 gap-0.5 px-2 py-1.5 text-xs rounded-lg ltr:text-left rtl:text-right hover:brightness-95"
            :class="EVENTO.clase"
            :title="EVENTO.nombre"
            data-test="evento"
            @click="verEvento(x.evento)"
          >
            <span class="font-semibold">
              {{ horaDelEvento(x.evento, zona) }}
            </span>
            <span class="font-medium truncate">{{ x.evento.titulo }}</span>
            <span v-if="x.evento.lugar" class="truncate text-n-slate-11">
              {{ x.evento.lugar }}
            </span>
          </button>
        </template>
        <p
          v-if="!(entradas[d] || []).length"
          class="mb-0 text-[11.5px] text-n-slate-10"
        >
          Sin visitas
        </p>
      </section>
    </div>

    <!-- El detalle de una visita -->
    <Dialog
      ref="detalle"
      solid
      width="md"
      :title="elegida ? `Visita de ${elegida.cliente}` : ''"
      confirm-button-label="Abrir chat"
      cancel-button-label="Cerrar"
      :disable-confirm-button="!elegida?.chat"
      @confirm="abrirChat"
    >
      <dl
        v-if="elegida"
        class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 mb-0 text-sm list-none"
        data-turuta="agenda-detalle"
      >
        <dt class="text-n-slate-10">Cuándo</dt>
        <dd class="mb-0 text-n-slate-12">{{ cuandoEs(elegida) }}</dd>
        <dt class="text-n-slate-10">Estado</dt>
        <dd class="mb-0">
          <span
            class="px-1.5 py-0.5 text-xs rounded"
            :class="estadoDe(elegida).clase"
          >
            {{ estadoDe(elegida).nombre }}
          </span>
        </dd>
        <dt class="text-n-slate-10">Propiedad</dt>
        <dd class="mb-0 text-n-slate-12">
          {{ propiedadDeLaVisita(elegida) || 'Sin propiedad enlazada' }}
        </dd>
        <dt class="text-n-slate-10">Dirección</dt>
        <dd class="mb-0 break-words text-n-slate-12">
          {{ elegida.direccion || 'Sin dirección' }}
        </dd>
        <dt class="text-n-slate-10">Asesor</dt>
        <dd class="mb-0 text-n-slate-12">
          {{ elegida.asesor?.nombre || 'Sin asesor' }}
          <span v-if="elegida.agendadaPor" class="text-n-slate-10">
            · la agendó {{ elegida.agendadaPor }}
          </span>
        </dd>
        <dt class="text-n-slate-10">Invitados</dt>
        <dd class="mb-0 break-words text-n-slate-12">
          {{
            elegida.invitados?.length ? elegida.invitados.join(', ') : 'Ninguno'
          }}
        </dd>
        <dt class="text-n-slate-10">Cliente</dt>
        <dd class="mb-0 text-n-slate-12">
          {{ elegida.cliente }}
          <span v-if="elegida.telefono" class="text-n-slate-10">
            · {{ elegida.telefono }}
          </span>
          <span class="text-n-slate-10"> · {{ elegida.etapa }}</span>
        </dd>
        <template v-if="textoDelRecordatorio(elegida)">
          <dt class="text-n-slate-10">Recordatorio</dt>
          <dd class="mb-0 text-n-slate-12">
            {{ textoDelRecordatorio(elegida) }}
          </dd>
        </template>
      </dl>
    </Dialog>

    <!-- El detalle de algo de su Google Calendar -->
    <Dialog
      ref="detalleDelEvento"
      solid
      width="md"
      :title="eventoElegido ? eventoElegido.titulo : ''"
      confirm-button-label="Abrir en Google"
      cancel-button-label="Cerrar"
      :disable-confirm-button="!eventoElegido?.enlace"
      @confirm="abrirEnGoogle"
    >
      <dl
        v-if="eventoElegido"
        class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 mb-0 text-sm list-none"
        data-turuta="agenda-evento"
      >
        <dt class="text-n-slate-10">Cuándo</dt>
        <dd class="mb-0 text-n-slate-12">
          {{ cuandoEsElEvento(eventoElegido, zona) }}
        </dd>
        <template v-if="eventoElegido.lugar">
          <dt class="text-n-slate-10">Dónde</dt>
          <dd class="mb-0 break-words text-n-slate-12">
            {{ eventoElegido.lugar }}
          </dd>
        </template>
        <dt class="text-n-slate-10">Calendario</dt>
        <dd class="mb-0 break-words text-n-slate-12" data-test="origen">
          <template v-if="eventoElegido.origen === 'principal'">
            Tu calendario principal de Google
          </template>
          <template v-else-if="eventoElegido.origen === 'otro'">
            «{{ eventoElegido.calendario || 'Otro calendario' }}», en tu Google
            Calendar
          </template>
          <template v-else>
            «{{ calendario?.nombre }}», en tu Google Calendar
          </template>
          <template v-if="calendario?.correo">
            ({{ calendario.correo }})
          </template>
          <span class="block text-xs text-n-slate-10">
            {{
              eventoElegido.origen === 'principal' ||
              eventoElegido.origen === 'otro'
                ? 'Está en tu Google Calendar. En el CRM solo lo ves tú.'
                : 'Lo anotaste tú en Google Calendar. En el CRM solo lo ves tú.'
            }}
          </span>
        </dd>
      </dl>
    </Dialog>
  </div>
</template>
