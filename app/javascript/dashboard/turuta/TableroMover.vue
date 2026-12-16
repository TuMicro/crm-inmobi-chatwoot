<script setup>
// [turuta] Lo que el tablero pregunta al soltar una tarjeta en una etapa que
// pide un dato: la fecha y la hora en «Visita agendada», el motivo en
// «Perdido». Son los mismos datos que pide la ficha del lead (LeadHeader.vue)
// y van a la misma llamada de la API. Aqui solo lo imprescindible: el
// recordatorio sale con su aviso de siempre y los invitados se ponen despues
// desde la ficha, que es donde se cambia la visita.
//
// El dialogo va con `solid`: sin los desenfoques de Chatwoot.
import { computed, ref } from 'vue';
import Dialog from 'dashboard/components-next/dialog/Dialog.vue';
import CampoHora from './CampoHora.vue';
import { fechaInput, isoDesdeInputs } from './leadApp';
import { loQuePide } from './tablero';

const props = defineProps({
  // Los motivos de perdida de la cuenta: { code, name, requiresNote }.
  motivos: { type: Array, default: () => [] },
  guardando: { type: Boolean, default: false },
});

const emit = defineEmits(['confirmar', 'cancelar']);

const dialogo = ref(null);
const lead = ref(null);
const etapa = ref(null);
const fecha = ref('');
const hora = ref('');
const direccion = ref('');
const motivo = ref('');
const nota = ref('');
// Cerrar el dialogo avisa de «cancelar», salvo que se cierre por haber guardado.
let hecho = false;

const pide = computed(() => loQuePide(etapa.value));
const elMotivo = computed(() =>
  props.motivos.find(m => m.code === motivo.value)
);
const visitaEn = computed(() => isoDesdeInputs(fecha.value, hora.value));
const enElPasado = computed(
  () => !!visitaEn.value && new Date(visitaEn.value).getTime() <= Date.now()
);

const puede = computed(() => {
  if (pide.value === 'visita') return !!visitaEn.value && !enElPasado.value;
  if (pide.value === 'motivo') {
    if (!elMotivo.value) return false;
    return !elMotivo.value.requiresNote || !!nota.value.trim();
  }
  return true;
});

const titulo = computed(() => {
  if (!lead.value || !etapa.value) return '';
  return `${lead.value.nombre} pasa a ${etapa.value.nombre}`;
});

function abrir({ lead: l, etapa: e, direccion: d = '' }) {
  lead.value = l;
  etapa.value = e;
  const manana = new Date(Date.now() + 24 * 3600 * 1000);
  fecha.value = fechaInput(manana);
  hora.value = '';
  direccion.value = d || '';
  motivo.value = '';
  nota.value = '';
  hecho = false;
  dialogo.value?.open();
}

function cerrar() {
  hecho = true;
  dialogo.value?.close();
}

function confirmar() {
  if (!puede.value || props.guardando) return;
  const datos =
    pide.value === 'visita'
      ? {
          visitAt: visitaEn.value,
          ...(direccion.value.trim()
            ? { visitAddress: direccion.value.trim() }
            : {}),
        }
      : {
          reason: motivo.value,
          ...(nota.value.trim() ? { reasonNote: nota.value.trim() } : {}),
        };
  emit('confirmar', { lead: lead.value, etapa: etapa.value, datos });
}

function alCerrar() {
  if (!hecho) emit('cancelar');
}

// El selector de fecha del navegador solo se abre al pulsar su icono, que es
// pequeño: que se abra al pulsar el campo entero.
const abrirSelector = e => e.target.showPicker?.();

defineExpose({ abrir, cerrar });
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <Dialog
    ref="dialogo"
    solid
    width="md"
    :title="titulo"
    :confirm-button-label="
      pide === 'visita' ? 'Agendar la visita' : 'Mover de etapa'
    "
    cancel-button-label="Cancelar"
    :disable-confirm-button="!puede"
    :is-loading="guardando"
    @confirm="confirmar"
    @close="alCerrar"
  >
    <div
      v-if="pide === 'visita'"
      class="grid gap-3"
      data-turuta="tablero-visita"
    >
      <p class="mb-0 text-sm text-n-slate-11">
        Esta etapa pide la fecha y la hora de la visita. Antes de la visita le
        llega al cliente su recordatorio, como siempre.
      </p>
      <label class="block mb-0 text-xs font-medium text-n-slate-11">
        Fecha
        <input
          v-model="fecha"
          type="date"
          :min="fechaInput(new Date())"
          class="reset-base block w-full h-9 px-3 mt-1 text-sm font-normal rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-alpha-black2 text-n-slate-12 focus:outline-n-brand"
          @click="abrirSelector"
        />
      </label>
      <!-- Un div y no un label: dentro va un desplegable con botones. -->
      <div class="text-xs font-medium text-n-slate-11">
        Hora
        <CampoHora v-model="hora" class="mt-1" data-turuta="tablero-hora" />
      </div>
      <label class="block mb-0 text-xs font-medium text-n-slate-11">
        Dirección (opcional)
        <input
          v-model="direccion"
          type="text"
          maxlength="200"
          placeholder="Dónde es la visita"
          class="reset-base block w-full h-9 px-3 mt-1 text-sm font-normal rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-alpha-black2 text-n-slate-12 focus:outline-n-brand"
        />
      </label>
      <p v-if="enElPasado" class="mb-0 text-xs text-n-ruby-11">
        Esa fecha y hora ya pasaron.
      </p>
      <p class="mb-0 text-xs text-n-slate-10">
        Los invitados y cuándo sale el recordatorio se cambian después, desde la
        ficha del lead en su chat.
      </p>
    </div>

    <div
      v-else-if="pide === 'motivo'"
      class="grid gap-2"
      data-turuta="tablero-motivo"
    >
      <p class="mb-0 text-sm text-n-slate-11">
        El motivo es obligatorio: sin él, los informes de pérdida no valen nada.
      </p>
      <label
        v-for="m in motivos"
        :key="m.code"
        class="flex items-center gap-2 mb-0 text-sm cursor-pointer text-n-slate-12"
      >
        <input
          v-model="motivo"
          type="radio"
          name="turuta-tablero-motivo"
          :value="m.code"
        />
        <span>{{ m.name }}</span>
      </label>
      <textarea
        v-if="elMotivo && elMotivo.requiresNote"
        v-model="nota"
        rows="2"
        placeholder="Cuenta qué pasó"
        class="w-full h-auto !mb-0 text-sm"
      />
    </div>
  </Dialog>
</template>
