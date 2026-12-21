<script setup>
/* global axios */
// [turuta] Notas del contacto en el panel de conversacion. Como las de
// Chatwoot, pero se pueden EDITAR y todo esta en espanol: la suya deja textos
// en ingles y la fecha relativa sin traducir. La sustituye con una sola linea
// cambiada en ContactPanel.vue (el import).
//
// Crear y borrar van por el store de Chatwoot. Editar va directo a su API, que
// lo admite (PATCH .../notes/:id) aunque su interfaz no lo ofrezca.
import { computed, ref, watch } from 'vue';
import { formatDistanceToNow, fromUnixTime } from 'date-fns';
import { es } from 'date-fns/locale';
import { useStore, useMapGetter } from 'dashboard/composables/store';
import { useAccount } from 'dashboard/composables/useAccount';
import { useAlert } from 'dashboard/composables';
import { useMessageFormatter } from 'shared/composables/useMessageFormatter';
import Editor from 'dashboard/components-next/Editor/Editor.vue';
import Button from 'dashboard/components-next/button/Button.vue';
import Spinner from 'dashboard/components-next/spinner/Spinner.vue';

const props = defineProps({
  contactId: { type: [String, Number], required: true },
  // Sin tope de alto: donde va, ya se desplaza (la vista previa del tablero).
  libre: { type: Boolean, default: false },
});

const store = useStore();
const { accountId } = useAccount();
const { formatMessage } = useMessageFormatter();
const currentUser = useMapGetter('getCurrentUser');
const uiFlags = useMapGetter('contactNotes/getUIFlags');
const notesByContact = useMapGetter('contactNotes/getAllNotesByContactId');

const cargando = computed(() => uiFlags.value.isFetching);
const notas = computed(() =>
  props.contactId ? notesByContact.value(props.contactId) || [] : []
);

const modal = ref(false);
const editando = ref(null); // la nota que se edita, o null si es nueva
const texto = ref('');
const guardando = ref(false);

// Las que deja la IA empiezan por "IA:" y van con el token del administrador:
// salian como "Tu". Se firman como IA.
const esDeLaIa = nota => /^\s*IA:/.test(nota?.content || '');

// Cada nota, con el color de quien la escribio (21/12, MadHouse): verde
// azulado las de la IA y azul las de una persona, los mismos de los mensajes
// en la vista previa del tablero. Se distinguen de un vistazo, sin leer la
// firma.
const COLOR = {
  ia: 'bg-n-teal-2 ltr:border-l-[3px] rtl:border-r-[3px] border-l-n-teal-9 border-r-n-teal-9',
  asesor:
    'bg-n-blue-2 ltr:border-l-[3px] rtl:border-r-[3px] border-l-n-blue-9 border-r-n-blue-9',
};
const FIRMA = {
  ia: 'text-n-teal-11',
  asesor: 'text-n-blue-11',
};
const de = nota => (esDeLaIa(nota) ? 'ia' : 'asesor');

const quien = nota => {
  if (esDeLaIa(nota)) return 'IA';
  if (nota?.user?.id === currentUser.value?.id) return 'Tú';
  return nota?.user?.name || 'Bot';
};

// Una nota larga (los resumenes de la IA) se ve recortada, con "Ver más".
const abiertas = ref(new Set());
const esLarga = nota => {
  const t = nota?.content || '';
  return t.length > 260 || t.split('\n').length > 5;
};
const plegada = nota => esLarga(nota) && !abiertas.value.has(nota.id);
function alternar(nota) {
  const s = new Set(abiertas.value);
  if (s.has(nota.id)) s.delete(nota.id);
  else s.add(nota.id);
  abiertas.value = s;
}

const hace = nota =>
  nota?.createdAt
    ? formatDistanceToNow(fromUnixTime(nota.createdAt), {
        addSuffix: true,
        locale: es,
      })
    : '';

function abrir(nota = null) {
  if (!props.contactId) return;
  editando.value = nota;
  texto.value = nota ? nota.content || '' : '';
  modal.value = true;
}

function cerrar() {
  modal.value = false;
  editando.value = null;
  texto.value = '';
}

async function guardar() {
  if (!props.contactId || !texto.value.trim() || guardando.value) return;
  guardando.value = true;
  try {
    if (editando.value) {
      await axios.patch(
        `/api/v1/accounts/${accountId.value}/contacts/${props.contactId}/notes/${editando.value.id}`,
        { note: { content: texto.value } }
      );
      await store.dispatch('contactNotes/get', { contactId: props.contactId });
    } else {
      await store.dispatch('contactNotes/create', {
        content: texto.value,
        contactId: props.contactId,
      });
    }
    cerrar();
  } catch (e) {
    useAlert('No se pudo guardar la nota');
  } finally {
    guardando.value = false;
  }
}

function borrar(nota) {
  if (!props.contactId || !nota?.id) return;
  store.dispatch('contactNotes/delete', {
    noteId: nota.id,
    contactId: props.contactId,
  });
}

watch(
  () => props.contactId,
  id => {
    cerrar();
    if (id) store.dispatch('contactNotes/get', { contactId: id });
  },
  { immediate: true }
);

// Nuestra API deja notas en el contacto (la IA, al calificar o al entregar)
// y Chatwoot no las avisa por websocket: se veian solo al recargar. Cada
// nota de la IA viene con un mensaje en la conversacion (su nota privada),
// asi que se vuelven a pedir cuando llega un mensaje nuevo al chat abierto.
const currentChat = useMapGetter('getSelectedChat');
watch(
  () => {
    const mensajes = currentChat.value?.messages;
    return mensajes?.length ? mensajes[mensajes.length - 1].id : null;
  },
  (id, prev) => {
    if (!id || id === prev || !props.contactId) return;
    const contacto = props.contactId;
    setTimeout(() => {
      if (props.contactId === contacto) {
        store.dispatch('contactNotes/get', { contactId: contacto });
      }
    }, 2000);
  }
);
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en espanol a proposito: esta pieza es nuestra y no pasa por el i18n de Chatwoot -->
  <div data-turuta="contact-notes">
    <div class="px-4 pt-3 pb-2">
      <Button
        label="Añadir nota"
        icon="i-lucide-plus"
        variant="ghost"
        color="blue"
        size="xs"
        :disabled="!contactId || cargando"
        @click="abrir()"
      />
    </div>

    <div
      v-if="cargando"
      class="flex items-center justify-center py-8 text-n-slate-11"
    >
      <Spinner />
    </div>

    <ul
      v-else-if="notas.length"
      class="flex flex-col gap-1.5 px-2 pb-2 m-0 list-none"
      :class="libre ? '' : 'overflow-y-auto max-h-[300px]'"
    >
      <li
        v-for="nota in notas"
        :key="nota.id"
        class="px-3 py-2.5 rounded-md group/nota"
        :class="COLOR[de(nota)]"
        :data-de="de(nota)"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="min-w-0 text-xs truncate text-n-slate-11">
            <span class="font-semibold" :class="FIRMA[de(nota)]">
              {{ quien(nota) }}
            </span>
            · {{ hace(nota) }}
          </span>
          <span
            class="flex flex-shrink-0 gap-1 transition-opacity opacity-0 group-hover/nota:opacity-100"
          >
            <Button
              icon="i-lucide-pencil"
              variant="faded"
              color="slate"
              size="xs"
              @click="abrir(nota)"
            />
            <Button
              icon="i-lucide-trash"
              variant="faded"
              color="ruby"
              size="xs"
              @click="borrar(nota)"
            />
          </span>
        </div>
        <p
          v-dompurify-html="formatMessage(nota.content || '')"
          class="mt-1 mb-0 prose-sm prose-p:text-sm prose-p:leading-relaxed prose-p:mb-1 prose-p:mt-0 prose-ul:mb-1 prose-ul:mt-0 text-n-slate-12"
          :class="{ 'line-clamp-5': plegada(nota) }"
        />
        <button
          v-if="esLarga(nota)"
          type="button"
          class="p-0 mt-1 text-xs text-n-blue-11 hover:underline"
          @click="alternar(nota)"
        >
          {{ plegada(nota) ? 'Ver más' : 'Ver menos' }}
        </button>
      </li>
    </ul>

    <p v-else class="px-6 py-6 text-sm leading-6 text-center text-n-slate-11">
      Todavía no hay notas de este contacto.
    </p>

    <woot-modal
      v-model:show="modal"
      :on-close="cerrar"
      :close-on-backdrop-click="false"
      class="!items-start [&>div]:!top-12 [&>div]:sticky"
    >
      <div class="flex flex-col w-full gap-6 px-6 py-6">
        <h3 class="text-lg font-semibold text-n-slate-12">
          {{ editando ? 'Editar nota' : 'Añadir nota' }}
        </h3>
        <Editor
          v-model="texto"
          focus-on-mount
          placeholder="Escribe la nota"
          class="[&>div]:!border-transparent [&>div]:px-4 [&>div]:py-4"
        />
        <div class="flex items-center justify-end gap-3">
          <Button
            label="Cancelar"
            variant="ghost"
            color="slate"
            @click="cerrar"
          />
          <Button
            label="Guardar nota"
            variant="solid"
            color="blue"
            :is-loading="guardando"
            :disabled="!texto.trim() || guardando"
            @click="guardar"
          />
        </div>
      </div>
    </woot-modal>
  </div>
</template>
