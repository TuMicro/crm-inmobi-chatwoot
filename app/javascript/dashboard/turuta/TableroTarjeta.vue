<script setup>
// [turuta] La tarjeta de un lead en el tablero (TableroPage.vue).
//
// Pulsarla abre la vista previa de su chat; el boton «Abrir chat» lleva a la
// conversacion. Arrastrarla a otra columna la cambia de etapa: eso lo lleva
// la pagina, aqui solo se pinta.
import { computed } from 'vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import {
  ESTADO_DE_VISITA,
  colorDeAvatar,
  cuandoEsLaVisita,
  hace,
  iniciales,
  quienAtiende,
  textoDelUltimo,
  visitaPorVenir,
} from './tablero';

const props = defineProps({
  lead: { type: Object, required: true },
  // La propiedad de interes ya resuelta contra el inventario, o null.
  propiedad: { type: Object, default: null },
  zona: { type: String, default: '' },
  ahora: { type: Number, default: () => Date.now() },
  elegida: { type: Boolean, default: false },
  // Mientras se guarda su cambio de etapa.
  ocupada: { type: Boolean, default: false },
});

const emit = defineEmits(['ver', 'chat']);

const sinResponder = computed(() => {
  const n = props.lead.sinResponder || 0;
  if (!n) return null;
  return {
    numero: n > 99 ? '99+' : String(n),
    titulo: `${n} ${n === 1 ? 'mensaje' : 'mensajes'} sin responder`,
  };
});

// Quien escribio lo ultimo, si no fue el cliente: asi se distingue de un
// vistazo "me escribio" de "le escribimos".
const prefijo = computed(() => {
  const de = props.lead.ultimo?.de;
  if (de === 'ia') return 'IA: ';
  if (de === 'asesor') return 'Asesor: ';
  return '';
});

const visita = computed(() => {
  const v = props.lead.visita;
  if (!v) return null;
  const porVenir = visitaPorVenir(v, props.ahora);
  let clase = 'bg-n-slate-3 text-n-slate-11';
  if (porVenir) {
    clase = 'bg-n-teal-3 text-n-teal-11';
    if (v.estado === 'RESCHEDULE_REQUESTED')
      clase = 'bg-n-amber-3 text-n-amber-11';
  }
  return {
    texto: `${porVenir ? 'Visita' : 'Visita fue'} ${cuandoEsLaVisita(v.en, props.zona)}`,
    titulo: ESTADO_DE_VISITA[v.estado] || '',
    clase,
    reprogramar: porVenir && v.estado === 'RESCHEDULE_REQUESTED',
    confirmada: porVenir && v.estado === 'CONFIRMED',
  };
});
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <article
    class="grid gap-1.5 p-2.5 min-w-0 rounded-lg shadow-sm outline outline-1 turuta-ta bg-n-solid-1 hover:shadow-md focus-visible:outline-2 focus-visible:outline-n-brand"
    :class="[
      elegida ? 'outline-2 outline-n-brand' : 'outline-n-weak',
      { ocupada },
    ]"
    tabindex="0"
    :data-lead="lead.id"
    @click="emit('ver')"
    @keydown.enter.self="emit('ver')"
  >
    <div class="flex items-center min-w-0 gap-1.5">
      <span
        class="grid text-[10.5px] font-semibold rounded-full size-6 place-items-center shrink-0"
        :class="colorDeAvatar(lead.id)"
      >
        {{ iniciales(lead.nombre) }}
      </span>
      <span class="text-sm font-medium truncate text-n-slate-12">
        {{ lead.nombre }}
      </span>
      <span
        class="text-[11px] whitespace-nowrap text-n-slate-10 ltr:ml-auto rtl:mr-auto"
      >
        {{ hace(lead.actividad, ahora) }}
      </span>
      <span
        v-if="sinResponder"
        class="grid px-1.5 text-[11px] font-bold text-white rounded-full min-w-[18px] h-[18px] place-items-center shrink-0 bg-n-ruby-9"
        :title="sinResponder.titulo"
        data-test="sin-responder"
      >
        {{ sinResponder.numero }}
      </span>
    </div>

    <div class="flex items-center min-w-0 gap-1.5 text-xs text-n-slate-11">
      <template v-if="propiedad">
        <span
          v-if="propiedad.codigo"
          class="px-1.5 font-mono text-[11px] font-semibold rounded outline outline-1 outline-n-weak bg-n-alpha-2 text-n-slate-12 whitespace-nowrap"
        >
          {{ propiedad.codigo }}
        </span>
        <Icon v-else icon="i-lucide-house" class="size-3.5 shrink-0" />
        <span class="truncate" :title="propiedad.titulo">
          {{ propiedad.titulo }}
        </span>
      </template>
      <span v-else class="text-n-slate-10">Sin propiedad</span>
    </div>

    <p class="mb-0 text-xs truncate text-n-slate-11">
      <span v-if="prefijo" class="text-n-slate-10">{{ prefijo }}</span>
      {{ textoDelUltimo(lead.ultimo) }}
    </p>

    <span
      v-if="visita"
      class="inline-flex items-center gap-1 px-1.5 py-px text-[11.5px] rounded justify-self-start whitespace-nowrap"
      :class="visita.clase"
      :title="visita.titulo"
      data-test="visita"
    >
      <Icon
        v-if="visita.reprogramar"
        icon="i-lucide-triangle-alert"
        class="size-3"
      />
      <Icon
        v-else-if="visita.confirmada"
        icon="i-lucide-check"
        class="size-3"
      />
      {{ visita.texto }}
    </span>

    <div
      class="flex items-center gap-1.5 pt-1.5 border-t border-n-weak min-h-[26px]"
    >
      <span
        v-if="lead.ia"
        class="inline-flex items-center gap-1 px-2 py-px text-[11.5px] font-semibold rounded-full whitespace-nowrap bg-n-teal-3 text-n-teal-11"
        data-test="ia"
      >
        <Icon icon="i-lucide-sparkles" class="size-3" />
        IA atendiendo
      </span>
      <span
        v-else
        class="inline-flex items-center min-w-0 gap-1 text-[11.5px] text-n-slate-11"
        data-test="asesor"
      >
        <Icon icon="i-lucide-user-round" class="size-3 shrink-0" />
        <span class="truncate">{{ quienAtiende(lead) }}</span>
      </span>
      <button
        type="button"
        class="h-[26px] px-2 text-xs font-semibold rounded-md outline outline-1 outline-n-brand text-n-blue-11 bg-n-solid-1 hover:bg-n-brand hover:text-white whitespace-nowrap ltr:ml-auto rtl:mr-auto"
        @click.stop="emit('chat')"
      >
        Abrir chat
      </button>
    </div>
  </article>
</template>
