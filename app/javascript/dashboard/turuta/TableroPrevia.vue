<script setup>
// [turuta] La vista previa de un lead en el tablero (TableroPage.vue): sus
// etiquetas, los atributos de su contacto y sus ultimos mensajes, para
// decidir sin abrir la conversacion. Los mensajes se le piden a Chatwoot con
// la sesion de quien mira, asi que valen sus permisos de siempre.
//
// Tiene dos pestanas (21/12, MadHouse): «Mensajes» y «Notas», las del
// contacto, que son las mismas del panel del chat (ContactNotes.vue) y se
// pueden anadir y corregir desde aqui. El boton de notas de la tarjeta abre
// directamente la segunda.
//
// Tambien deja cambiar de etapa con un selector: es el mismo movimiento que
// arrastrar la tarjeta, para quien no puede o no quiere arrastrar.
import { computed, ref, watch } from 'vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import MessageApi from 'dashboard/api/inbox/message';
import ContactNotes from './ContactNotes.vue';
import {
  ESTADO_DE_VISITA,
  colorDeAvatar,
  cuandoEsLaVisita,
  desdeDondeEspera,
  hayMasMensajes,
  iniciales,
  mensajesParaLaPrevia,
  nombreDePropiedad,
  quienAtiende,
  textoDelUltimo,
} from './tablero';

const props = defineProps({
  lead: { type: Object, required: true },
  propiedad: { type: Object, default: null },
  etapas: { type: Array, default: () => [] },
  // Los atributos de contacto de la cuenta, para escribir su nombre.
  definiciones: { type: Array, default: () => [] },
  zona: { type: String, default: '' },
  ocupada: { type: Boolean, default: false },
  // 'mensajes' o 'notas': lo decide quien la abre (la tarjeta o su boton).
  pestana: { type: String, default: 'mensajes' },
});

const emit = defineEmits(['cerrar', 'chat', 'mover', 'pestana']);

const PESTANAS = [
  { clave: 'mensajes', nombre: 'Mensajes', icono: 'i-lucide-message-circle' },
  { clave: 'notas', nombre: 'Notas', icono: 'i-lucide-sticky-note' },
];
const enNotas = computed(() => props.pestana === 'notas');

const mensajes = ref([]);
// Si el chat tiene mas mensajes que los que se pintan aqui.
const hayMas = ref(false);
const cargando = ref(false);
const error = ref('');
const lista = ref(null);

const etapa = computed(() =>
  props.etapas.find(e => e.codigo === props.lead.etapa)
);

const atributos = computed(() => {
  const nombres = new Map(
    props.definiciones.map(d => [d.attribute_key, d.attribute_display_name])
  );
  return Object.entries(props.lead.atributos || {})
    .filter(([clave]) => clave !== 'propiedad_de_interes')
    .map(([clave, valor]) => ({
      clave,
      nombre: nombres.get(clave) || clave.replace(/_/g, ' '),
      valor,
    }));
});

const corte = computed(() => desdeDondeEspera(mensajes.value));
const cuantosEsperan = computed(() =>
  corte.value < 0
    ? 0
    : mensajes.value.slice(corte.value).filter(m => m.de === 'cliente').length
);

let pedido = 0;
async function cargar() {
  pedido += 1;
  const este = pedido;
  cargando.value = true;
  error.value = '';
  try {
    const r = await MessageApi.getPreviousMessages({
      conversationId: props.lead.chat,
    });
    // Si mientras tanto se eligio otro lead, esta respuesta ya no vale.
    if (este !== pedido) return;
    mensajes.value = mensajesParaLaPrevia(r?.data?.payload);
    hayMas.value = hayMasMensajes(r?.data?.payload);
    requestAnimationFrame(() => {
      if (lista.value) lista.value.scrollTop = lista.value.scrollHeight;
    });
  } catch {
    if (este !== pedido) return;
    mensajes.value = [];
    hayMas.value = false;
    error.value = 'No se pudieron leer los mensajes de este chat.';
  } finally {
    if (este === pedido) cargando.value = false;
  }
}

// Otro lead, o el mismo con un mensaje nuevo: se vuelven a pedir.
watch(
  () => [props.lead.chat, props.lead.ultimo?.en, props.lead.sinResponder],
  cargar,
  { immediate: true }
);

const CLASE_DE = {
  cliente:
    'justify-self-start bg-n-solid-1 outline outline-1 outline-n-weak rounded-tl-sm',
  asesor: 'justify-self-end bg-n-blue-3 rounded-tr-sm',
  ia: 'justify-self-end bg-n-teal-3 rounded-tr-sm',
  nota: 'justify-self-end bg-n-amber-3 rounded-tr-sm',
};

const firma = m => {
  if (m.de === 'ia') return 'IA';
  if (m.de === 'nota') return `Nota privada${m.quien ? ` · ${m.quien}` : ''}`;
  if (m.de === 'asesor') return m.quien || 'Asesor';
  return '';
};

// El pie dice cuantos mensajes son (21/12: «Últimos mensajes» dejaba la duda
// de si eran cinco o todos). La vista previa pinta los 15 mas recientes, sin
// los avisos de actividad; el chat entero esta en «Abrir chat».
const pie = computed(() => {
  const n = mensajes.value.length;
  if (!n) return '';
  if (hayMas.value)
    return `Los ${n} mensajes más recientes. Los anteriores, en el chat.`;
  return n === 1 ? 'Su único mensaje.' : `Sus ${n} mensajes: el chat entero.`;
});

const alMover = e => {
  const codigo = e.target.value;
  // El selector vuelve a su sitio: quien manda es la etapa del lead.
  e.target.value = props.lead.etapa;
  if (codigo && codigo !== props.lead.etapa) emit('mover', codigo);
};
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <aside
    class="flex flex-col h-full min-h-0 shadow-xl bg-n-solid-2 ltr:border-l rtl:border-r border-n-weak"
    aria-label="Vista previa del chat"
    data-turuta="tablero-previa"
  >
    <header class="flex items-center gap-2 px-3 py-2.5 border-b border-n-weak">
      <span
        class="grid text-xs font-semibold rounded-full size-8 place-items-center shrink-0"
        :class="colorDeAvatar(lead.id)"
      >
        {{ iniciales(lead.nombre) }}
      </span>
      <div class="grid min-w-0">
        <span class="text-sm font-medium truncate text-n-slate-12">
          {{ lead.nombre }}
        </span>
        <span class="text-xs truncate text-n-slate-10">
          {{ lead.telefono || 'Sin teléfono' }} · {{ quienAtiende(lead) }}
        </span>
      </div>
      <button
        type="button"
        class="grid rounded-md size-7 place-items-center shrink-0 bg-n-alpha-2 hover:bg-n-alpha-3 text-n-slate-11 ltr:ml-auto rtl:mr-auto"
        aria-label="Cerrar la vista previa"
        @click="emit('cerrar')"
      >
        <Icon icon="i-lucide-x" class="size-4" />
      </button>
    </header>

    <div class="grid gap-2 px-3 py-2.5 text-xs border-b border-n-weak">
      <label class="flex items-center gap-2 mb-0 text-xs">
        <span class="text-n-slate-10 shrink-0">Etapa</span>
        <select
          class="w-full h-8 !mb-0 !py-0 text-xs disabled:opacity-60"
          :value="lead.etapa"
          :disabled="ocupada"
          aria-label="Mover a otra etapa"
          @change="alMover"
        >
          <option v-for="e in etapas" :key="e.codigo" :value="e.codigo">
            {{ e.nombre }}
          </option>
        </select>
      </label>
      <p class="flex items-center gap-1.5 mb-0 min-w-0 text-xs text-n-slate-11">
        <Icon icon="i-lucide-house" class="size-3.5 shrink-0" />
        <span
          v-if="propiedad"
          class="truncate"
          :title="propiedad.direccion || ''"
        >
          {{ nombreDePropiedad(propiedad) }}
        </span>
        <span v-else class="text-n-slate-10">Sin propiedad</span>
      </p>
      <p
        v-if="lead.visita"
        class="flex items-center gap-1.5 mb-0 text-xs text-n-slate-11"
      >
        <Icon icon="i-lucide-calendar-check" class="size-3.5 shrink-0" />
        Visita {{ cuandoEsLaVisita(lead.visita.en, zona) }} ·
        {{ ESTADO_DE_VISITA[lead.visita.estado] || lead.visita.estado }}
      </p>
      <div
        v-if="lead.etiquetas.length || atributos.length"
        class="flex flex-wrap gap-1"
        data-test="datos"
      >
        <span
          v-for="e in lead.etiquetas"
          :key="`e-${e}`"
          class="px-1.5 rounded bg-n-blue-3 text-n-blue-11 whitespace-nowrap"
        >
          {{ e }}
        </span>
        <span
          v-for="a in atributos"
          :key="`a-${a.clave}`"
          class="px-1.5 rounded outline outline-1 outline-n-weak bg-n-alpha-2 text-n-slate-11"
        >
          {{ a.nombre }}:
          <b class="font-semibold text-n-slate-12">{{ a.valor }}</b>
        </span>
      </div>
    </div>

    <div
      class="flex border-b border-n-weak bg-n-solid-2"
      role="tablist"
      aria-label="Qué ver de este lead"
    >
      <button
        v-for="p in PESTANAS"
        :key="p.clave"
        type="button"
        role="tab"
        class="inline-flex items-center justify-center flex-1 gap-1.5 h-9 text-xs border-b-2"
        :class="
          pestana === p.clave
            ? 'border-n-brand text-n-blue-11 font-semibold'
            : 'border-transparent text-n-slate-11 hover:text-n-slate-12'
        "
        :aria-selected="pestana === p.clave"
        :data-test="`pestana-${p.clave}`"
        @click="emit('pestana', p.clave)"
      >
        <Icon :icon="p.icono" class="size-3.5" />
        {{ p.nombre }}
      </button>
    </div>

    <div
      v-if="enNotas"
      class="flex-1 min-h-0 overflow-y-auto bg-n-surface-1"
      data-test="notas-del-lead"
    >
      <ContactNotes v-if="lead.contacto" :contact-id="lead.contacto" libre />
      <p v-else class="p-3 mb-0 text-xs text-n-slate-10">
        Este lead todavía no tiene un contacto donde anotar.
      </p>
    </div>

    <div
      v-else
      ref="lista"
      class="grid content-start flex-1 min-h-0 gap-2 p-3 overflow-y-auto bg-n-surface-1"
      data-test="mensajes"
    >
      <p
        v-if="cargando && !mensajes.length"
        class="mb-0 text-xs text-n-slate-10"
      >
        Cargando los mensajes...
      </p>
      <p v-else-if="error" class="mb-0 text-xs text-n-ruby-11">{{ error }}</p>
      <p v-else-if="!mensajes.length" class="mb-0 text-xs text-n-slate-10">
        {{ etapa ? 'Este chat todavía no tiene mensajes.' : '' }}
      </p>
      <template v-for="(m, i) in mensajes" :key="m.id">
        <span
          v-if="i === corte && cuantosEsperan"
          class="text-[11px] font-semibold justify-self-center text-n-ruby-11"
          data-test="corte"
        >
          {{ cuantosEsperan }} sin responder
        </span>
        <div
          class="px-2.5 py-1.5 text-[12.5px] rounded-xl max-w-[86%] text-n-slate-12 break-words whitespace-pre-line"
          :class="CLASE_DE[m.de]"
        >
          <small
            v-if="firma(m)"
            class="block text-[10.5px] font-semibold text-n-slate-11"
          >
            {{ firma(m) }}
          </small>
          {{ textoDelUltimo(m) }}
        </div>
      </template>
    </div>

    <footer class="flex items-center gap-2 px-3 py-2.5 border-t border-n-weak">
      <span class="text-xs text-n-slate-10" data-test="pie-de-mensajes">
        {{ enNotas ? 'Las notas de su contacto. Las ve el equipo.' : pie }}
      </span>
      <button
        type="button"
        class="h-8 px-3 text-xs font-semibold text-white rounded-md bg-n-brand hover:brightness-110 whitespace-nowrap ltr:ml-auto rtl:mr-auto"
        @click="emit('chat')"
      >
        Abrir chat
      </button>
    </footer>
  </aside>
</template>
