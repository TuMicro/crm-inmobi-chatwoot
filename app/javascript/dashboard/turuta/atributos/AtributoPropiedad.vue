<script setup>
// [turuta] El atributo «Propiedad de interés» en «Atributos de contacto» del
// panel del chat (21/12, MadHouse). Chatwoot lo pintaba como cualquier
// atributo de texto: un cuadro donde escribir lo que fuera. Pero la propiedad
// de interes va enlazada al inventario (LeadPropiedad.vue), y quien la busca
// la busca aqui, por su nombre: «no sale una lista con las propiedades».
//
// Asi que aqui va la lista. El lead es el de la conversacion abierta, el
// mismo que lee la ficha (useLead.js): no se pide otra vez. Sin lead (la
// ficha no cargo, o el chat todavia no tiene uno) se ensena lo anotado, sin
// dejar escribir.
import { computed } from 'vue';
import LeadPropiedad from '../LeadPropiedad.vue';
import { leadActual } from '../useLead';

const props = defineProps({
  conversationId: { type: [Number, String], default: null },
  label: { type: String, default: 'Propiedad de interés' },
  description: { type: String, default: '' },
  // El texto del atributo en el contacto de Chatwoot.
  value: { type: [String, Number, Boolean, Array], default: '' },
});

const estado = leadActual();
const lead = computed(() =>
  estado.lead?.found &&
  String(estado.conversationId) === String(props.conversationId)
    ? estado.lead
    : null
);
const anotado = computed(() =>
  typeof props.value === 'string' ? props.value.trim() : ''
);
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: el selector es nuestro y no pasa por el i18n de Chatwoot -->
  <div class="px-4 py-3" data-turuta="atributo-propiedad">
    <h4
      class="m-0 mb-1 text-sm font-medium text-n-slate-12"
      :title="description || null"
    >
      {{ label }}
    </h4>
    <LeadPropiedad
      v-if="lead"
      :lead="lead"
      variante="lista"
      :anotado="anotado"
    />
    <p
      v-else
      class="mb-0 text-sm break-words text-n-slate-11"
      data-test="solo-texto"
    >
      {{ anotado || 'Sin propiedad' }}
    </p>
  </div>
</template>
