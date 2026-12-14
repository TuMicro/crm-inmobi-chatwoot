<script setup>
// [turuta] Lo que se esta preparando en nuestra API para adjuntarlo al
// mensaje (un video de mas de 16 MB que se comprime): el nombre, por donde
// va (subiendo, esperando turno, comprimiendo con su tanto por ciento) y como
// cancelarlo. Al terminar pasa a ser un adjunto normal, o varios si el video
// era largo. Ver adjuntos.js.
import Button from 'dashboard/components-next/button/Button.vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import { anchoDeAvance, textoDeAvance } from './adjuntos';

defineProps({
  items: { type: Array, default: () => [] },
});

const emit = defineEmits(['cancelar']);
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <div class="flex flex-col gap-1">
    <div
      v-for="item in items"
      :key="item.id"
      class="flex items-center gap-2 px-2 py-1 rounded-md bg-n-slate-3"
    >
      <Icon
        icon="i-lucide-loader-circle"
        class="flex-shrink-0 size-4 animate-spin text-n-blue-11"
      />
      <div class="flex-1 min-w-0">
        <div class="flex items-baseline gap-2">
          <span class="text-sm font-medium truncate text-n-slate-12">
            {{ item.nombre }}
          </span>
          <span class="text-xs flex-shrink-0 text-n-slate-11">
            {{ textoDeAvance(item) }}
          </span>
        </div>
        <div class="h-1 mt-1 overflow-hidden rounded-full bg-n-slate-5">
          <div
            class="h-full rounded-full bg-n-blue-9 transition-all"
            :class="{
              'animate-pulse': !['subiendo', 'comprimiendo'].includes(
                item.fase
              ),
            }"
            :style="{ width: `${anchoDeAvance(item)}%` }"
          />
        </div>
      </div>
      <Button
        v-tooltip.top="'Cancelar'"
        ghost
        slate
        xs
        icon="i-lucide-x"
        @click="emit('cancelar', item.id)"
      />
    </div>
    <p class="mb-0 text-xs text-n-slate-10">
      Se adjunta solo al terminar. Puedes atender otros chats mientras tanto; no
      recargues la página.
    </p>
  </div>
</template>
