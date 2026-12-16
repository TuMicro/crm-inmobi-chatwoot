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
  clienteDeLaAgenda,
  diaEnZona,
  diaLargo,
  esDelMes,
  estadoDe,
  ESTADOS,
  horaEnZona,
  mover,
  numeroDelDia,
  propiedadDeLaVisita,
  rangoDe,
  semanaDe,
  semanasDelMes,
  textoDelRecordatorio,
  tituloDe,
  visitasPorDia,
} from './agenda';

/** Visitas que caben escritas en la casilla de un dia del mes; el resto, "+N más". */
const POR_CASILLA = 3;
const CLAVE_VISTA = 'turuta_agenda_vista';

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

const zona = computed(() => datos.value?.zonaHoraria || '');
const hoy = ref(diaEnZona(Date.now(), ''));
// El dia de referencia: el mes o la semana que se ve es el suyo.
const dia = ref(hoy.value);

const titulo = computed(() => tituloDe(vista.value, dia.value));
const porDia = computed(() => visitasPorDia(datos.value?.visitas, zona.value));
const semanas = computed(() => semanasDelMes(dia.value));
const semana = computed(() => semanaDe(dia.value));
const total = computed(() => datos.value?.visitas?.length || 0);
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

const BOTON =
  'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1 text-n-slate-12 hover:bg-n-alpha-2 whitespace-nowrap';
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
      <span class="text-n-slate-10 ltr:ml-auto rtl:mr-auto">
        Las visitas se agendan y se cambian desde la ficha del lead, en su chat.
      </span>
    </div>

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

            <!-- En pantalla ancha, cada visita escrita -->
            <div class="hidden min-w-0 gap-1 sm:grid">
              <button
                v-for="v in (porDia[d] || []).slice(0, POR_CASILLA)"
                :key="v.id"
                type="button"
                class="flex items-center min-w-0 gap-1 px-1.5 py-0.5 text-[11.5px] rounded ltr:text-left rtl:text-right hover:brightness-95"
                :class="estadoDe(v).clase"
                :title="`${horaEnZona(v.en, zona)} · ${v.cliente} · ${estadoDe(v).nombre}`"
                data-test="visita"
                @click="ver(v)"
              >
                <span class="font-semibold whitespace-nowrap">
                  {{ horaEnZona(v.en, zona) }}
                </span>
                <span class="truncate">{{ v.cliente }}</span>
              </button>
              <button
                v-if="(porDia[d] || []).length > POR_CASILLA"
                type="button"
                class="px-1.5 text-[11.5px] ltr:text-left rtl:text-right text-n-blue-11 hover:underline"
                data-test="mas"
                @click="verLaSemanaDe(d)"
              >
                +{{ porDia[d].length - POR_CASILLA }} más
              </button>
            </div>

            <!-- En el celular no cabe el texto: un punto por visita, y se
                 pulsa el dia para verlas en la semana -->
            <button
              v-if="(porDia[d] || []).length"
              type="button"
              class="flex flex-wrap items-center gap-0.5 sm:hidden"
              :aria-label="`${porDia[d].length} visitas el ${diaLargo(d)}`"
              @click="verLaSemanaDe(d)"
            >
              <i
                v-for="v in porDia[d].slice(0, 6)"
                :key="v.id"
                class="rounded-full size-1.5"
                :class="estadoDe(v).punto"
              />
              <span class="text-[10px] text-n-slate-11 ltr:ml-0.5 rtl:mr-0.5">
                {{ porDia[d].length }}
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
        <button
          v-for="v in porDia[d] || []"
          :key="v.id"
          type="button"
          class="grid min-w-0 gap-0.5 px-2 py-1.5 text-xs rounded-lg ltr:text-left rtl:text-right hover:brightness-95"
          :class="estadoDe(v).clase"
          :title="estadoDe(v).nombre"
          data-test="visita"
          @click="ver(v)"
        >
          <span class="font-semibold">{{ horaEnZona(v.en, zona) }}</span>
          <span class="font-medium truncate text-n-slate-12">
            {{ v.cliente }}
          </span>
          <span class="truncate text-n-slate-11">
            {{ propiedadDeLaVisita(v) || v.direccion || 'Sin propiedad' }}
          </span>
          <span
            v-if="esAdmin && v.asesor"
            class="truncate text-[11px] text-n-slate-11"
          >
            {{ v.asesor.nombre }}
          </span>
        </button>
        <p
          v-if="!(porDia[d] || []).length"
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
  </div>
</template>
