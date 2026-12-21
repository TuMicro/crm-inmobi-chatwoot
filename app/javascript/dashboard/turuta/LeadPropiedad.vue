<script setup>
// [turuta] La propiedad de interes del lead, enlazada al inventario (15/12,
// MadHouse). Va en la ficha del lead (LeadHeader.vue), debajo de la etapa.
//
// Hasta ahora era solo un texto en los atributos del contacto, que escribe la
// IA. Sigue estando, pero el tablero y la agenda necesitan saber QUE propiedad
// es: la IA la deja enlazada al guardarla y aqui el asesor la elige o la
// corrige, de la lista de las propiedades de sus webs. Al guardar, la API
// pone tambien al dia el texto del contacto.
//
// La lista se pide una vez y se guarda cinco minutos para toda la pagina: se
// cambia de chat muchas veces y las propiedades cambian poco.
//
// Tiene dos formas (21/12). 'ficha': una linea con «Elegir» o «Cambiar», la
// de la cabecera del lead. 'lista': el desplegable siempre a la vista, que
// guarda al elegir; es la del atributo «Propiedad de interés» de «Atributos
// de contacto», donde antes habia un cuadro de texto libre y se buscaba la
// lista. Las dos guardan lo mismo y, al guardar, la ficha se vuelve a leer:
// la otra se pone al dia sola.
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useMapGetter } from 'dashboard/composables/store';
import { useAlert } from 'dashboard/composables';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import { leadAppConfig } from './leadApp';
import {
  claveDePropiedad,
  clienteDelTablero,
  nombreDePropiedad,
  opcionesDePropiedad,
} from './tablero';
import { listaDePropiedades } from './leadPropiedad';
import { recargarLead } from './useLead';

const props = defineProps({
  // El lead de la ficha (GET dashboard-app/lead): su id y su `propiedad`.
  lead: { type: Object, required: true },
  variante: {
    type: String,
    default: 'ficha',
    validator: v => ['ficha', 'lista'].includes(v),
  },
  // Lo que hay escrito en el atributo del contacto (lo anoto la IA, o alguien
  // a mano antes del 21/12). Se ensena en 'lista' cuando no hay enlace.
  anotado: { type: String, default: '' },
});

const route = useRoute();
const apps = useMapGetter('dashboardApps/getRecords');
const usuario = useMapGetter('getCurrentUser');

const cliente = computed(() =>
  clienteDelTablero(
    leadAppConfig(apps.value),
    usuario.value,
    route.params.accountId
  )
);

const propiedades = ref(null);
const editando = ref(false);
const elegidaClave = ref('');
const guardando = ref(false);
// Lo recien guardado, hasta que la ficha vuelva a leerse.
const guardada = ref(undefined);

const enlace = computed(() =>
  guardada.value !== undefined ? guardada.value : props.lead.propiedad || null
);
const propiedad = computed(() => {
  if (!enlace.value || !propiedades.value) return null;
  const clave = claveDePropiedad(enlace.value);
  return propiedades.value.find(p => claveDePropiedad(p) === clave) || null;
});
const opciones = computed(() => opcionesDePropiedad(propiedades.value || []));
const claveActual = computed(() => claveDePropiedad(enlace.value));
// Enlazada a una que ya no esta publicada: el desplegable necesita esa opcion
// para poder ensenarla elegida.
const yaNoEsta = computed(
  () => !!enlace.value && !!propiedades.value && !propiedad.value
);

const texto = computed(() => {
  if (!enlace.value) return 'Sin propiedad';
  if (!propiedades.value) return 'Cargando...';
  // Enlazada a una que ya no esta publicada en la web.
  return propiedad.value
    ? nombreDePropiedad(propiedad.value)
    : 'Una que ya no está en la web';
});

async function cargar() {
  try {
    propiedades.value = await listaDePropiedades(
      `${route.params.accountId}`,
      () => cliente.value.propiedades()
    );
  } catch {
    propiedades.value = [];
  }
}

watch(
  () => props.lead.id,
  () => {
    editando.value = false;
    guardada.value = undefined;
    if (!propiedades.value) cargar();
  },
  { immediate: true }
);
// Si la ficha se vuelve a leer (la IA pudo cambiarla), manda lo que traiga.
watch(
  () => claveDePropiedad(props.lead.propiedad),
  () => {
    guardada.value = undefined;
  }
);

function editar() {
  elegidaClave.value = claveDePropiedad(enlace.value);
  editando.value = true;
}

async function guardar(clave = elegidaClave.value) {
  if (guardando.value) return;
  const nueva =
    (propiedades.value || []).find(p => claveDePropiedad(p) === clave) || null;
  guardando.value = true;
  try {
    await cliente.value.elegirPropiedad(props.lead.id, nueva);
    guardada.value = nueva ? { site: nueva.site, id: nueva.id } : null;
    editando.value = false;
    // La ficha se vuelve a leer: la otra forma de este selector (cabecera o
    // atributo) y el resto de la ficha quedan al dia.
    recargarLead();
  } catch (e) {
    useAlert(e.message || 'No se pudo guardar la propiedad de interés.');
  } finally {
    guardando.value = false;
  }
}

// En 'lista' se guarda al elegir. Si la API lo rechaza, `enlace` no cambia y
// el desplegable vuelve a lo que habia.
async function alElegir(evento) {
  const clave = evento.target.value;
  if (clave === claveActual.value) return;
  await guardar(clave);
  if (evento.target) evento.target.value = claveActual.value;
}
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la ficha es nuestra y no pasa por el i18n de Chatwoot -->
  <div v-if="variante === 'lista'" data-turuta="lead-propiedad-lista">
    <select
      :value="claveActual"
      :disabled="guardando || !propiedades"
      class="w-full h-8 !mb-0 !py-0 text-sm disabled:opacity-60"
      aria-label="Propiedad de interés"
      data-test="lista"
      @change="alElegir"
    >
      <option value="">Sin propiedad</option>
      <option v-if="yaNoEsta" :value="claveActual">
        Una que ya no está en la web
      </option>
      <option v-for="o in opciones" :key="o.value" :value="o.value">
        {{ o.label }}
      </option>
    </select>
    <p v-if="guardando" class="mt-1 mb-0 text-xs text-n-slate-10">
      Guardando...
    </p>
    <p
      v-else-if="propiedades && !opciones.length"
      class="mt-1 mb-0 text-xs text-n-slate-10"
    >
      No hay propiedades publicadas en las webs conectadas.
    </p>
    <p
      v-else-if="!enlace && anotado"
      class="mt-1 mb-0 text-xs break-words text-n-slate-10"
      data-test="anotado"
    >
      Anotado: «{{ anotado }}». Elige de la lista cuál es.
    </p>
  </div>

  <div v-else class="mt-2" data-turuta="lead-propiedad">
    <div v-if="!editando" class="flex items-center min-w-0 gap-1.5 text-xs">
      <Icon icon="i-lucide-house" class="size-3.5 shrink-0 text-n-slate-10" />
      <span class="text-n-slate-10 shrink-0">Propiedad de interés:</span>
      <span
        class="truncate"
        :class="propiedad ? 'font-medium text-n-slate-12' : 'text-n-slate-10'"
        :title="texto"
        data-test="actual"
      >
        {{ texto }}
      </span>
      <button
        type="button"
        class="shrink-0 text-n-blue-11 hover:underline ltr:ml-auto rtl:mr-auto"
        data-test="editar"
        @click="editar"
      >
        {{ enlace ? 'Cambiar' : 'Elegir' }}
      </button>
    </div>

    <div
      v-else
      class="grid gap-2 p-2 border rounded-lg border-n-weak bg-n-alpha-1"
    >
      <label class="block mb-0 text-xs font-medium text-n-slate-11">
        Propiedad de interés
        <select
          v-model="elegidaClave"
          class="w-full h-8 !mb-0 !py-0 mt-1 text-xs"
          data-test="selector"
        >
          <option value="">Sin propiedad</option>
          <option v-for="o in opciones" :key="o.value" :value="o.value">
            {{ o.label }}
          </option>
        </select>
      </label>
      <p v-if="!opciones.length" class="mb-0 text-xs text-n-slate-10">
        No hay propiedades publicadas en las webs conectadas.
      </p>
      <div class="flex justify-end gap-3 text-xs">
        <button
          type="button"
          class="text-n-slate-11 hover:underline"
          :disabled="guardando"
          @click="editando = false"
        >
          Cancelar
        </button>
        <button
          type="button"
          class="font-semibold text-n-blue-11 hover:underline disabled:opacity-60"
          :disabled="guardando"
          data-test="guardar"
          @click="guardar()"
        >
          {{ guardando ? 'Guardando...' : 'Guardar' }}
        </button>
      </div>
    </div>
  </div>
</template>
