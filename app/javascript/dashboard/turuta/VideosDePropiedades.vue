<script setup>
// [turuta] El selector «Videos de propiedades» del chat (14/12): los videos
// que el equipo subio en Propiedades > Ficha y archivos, para adjuntarlos al
// mensaje sin tenerlos en el computador. Ya estan preparados para WhatsApp
// (menos de 16 MB). La propiedad que le interesa al lead sale la primera.
// Cada video elegido lo sube nuestra API a Chatwoot y aqui solo se adjunta
// su blob: no pasa por el navegador. Ver adjuntos.js.
//
// Pulsar un video lo elige (toda la tarjeta, con su marca arriba a la
// derecha); verlo antes es aparte, con el boton «Ver». Al reves no habia forma
// facil de elegir: el clic lo reproducia.
//
// Cada tarjeta ensena la miniatura del video, una imagen que hace nuestra API
// (15/12, 4.17.1-101). Antes cada tarjeta era un <video>, y con los videos de
// un cliente de verdad abrir el dialogo y desplazar la lista iba a tirones: el
// navegador abria un reproductor por tarjeta. Ahora solo es un <video> el que
// se esta viendo.
//
// El dialogo va con `solid` (4.17.1-102): sin los desenfoques de Chatwoot.
// Con ellos, desplazar la lista seguia yendo a tirones en produccion aunque
// ya no hubiera videos: cada fotograma recalculaba el desenfoque de detras
// del dialogo (100 px) y el de toda la pantalla (4 px). Medido en el Chrome
// de un portatil con grafica integrada y pantalla de 2560 px, a un fotograma
// le costaban 13 ms con ellos y 4 sin ellos, de los 16 que hay. El diseño de
// las tarjetas (grandes, filas o rejilla) no cambiaba nada: se midio tambien.
import { computed, nextTick, ref } from 'vue';
import { useMapGetter } from 'dashboard/composables/store';
import { useAlert } from 'dashboard/composables';
import Dialog from 'dashboard/components-next/dialog/Dialog.vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import { leadAppConfig } from './leadApp';
import { precioTexto, subtitulo, tamanoLegible } from './propiedades';
import {
  adjuntoDePropiedad,
  claveDeVideo,
  textoDeAdjuntar,
  videosParaElegir,
} from './adjuntos';

const props = defineProps({
  // Lo que la IA guardo como «Propiedad de interés» del lead de este chat.
  interes: { type: String, default: '' },
});

const emit = defineEmits(['adjuntar']);

const apps = useMapGetter('dashboardApps/getRecords');
const accountId = useMapGetter('getCurrentAccountId');
const config = computed(() => leadAppConfig(apps.value));

const dialogo = ref(null);
const cargando = ref(false);
const error = ref('');
const propiedades = ref([]);
const busqueda = ref('');
const elegidos = ref([]);
const viendo = ref('');
const adjuntando = ref(false);

const lista = computed(() =>
  videosParaElegir(propiedades.value, {
    texto: busqueda.value,
    interes: props.interes,
  })
);
const hayVideos = computed(
  () => videosParaElegir(propiedades.value, {}).length > 0
);
const estaElegido = v => elegidos.value.includes(claveDeVideo(v));

function alternar(v) {
  const clave = claveDeVideo(v);
  elegidos.value = estaElegido(v)
    ? elegidos.value.filter(c => c !== clave)
    : [...elegidos.value, clave];
}

// Los videos cuya miniatura no cargo (uno de antes, al que la API todavia no
// se la hizo): ensenan un icono.
const sinMiniatura = ref([]);
const tieneMiniatura = v =>
  !!v.miniatura && !sinMiniatura.value.includes(claveDeVideo(v));
function miniaturaRota(v) {
  sinMiniatura.value = [...sinMiniatura.value, claveDeVideo(v)];
}

// El unico <video> que hay: el que se esta viendo.
let reproductor = null;
function guardarReproductor(el) {
  reproductor = el;
}

function dejarDeVer() {
  if (reproductor) {
    reproductor.pause();
    // Sin esto el navegador lo sigue bajando aunque ya no se vea.
    reproductor.removeAttribute('src');
    reproductor.load();
  }
  viendo.value = '';
}

/** Reproduce un video en su tarjeta. Solo uno a la vez. */
async function ver(v) {
  dejarDeVer();
  viendo.value = claveDeVideo(v);
  await nextTick();
  // Si el navegador no deja reproducirlo solo, quedan sus controles.
  reproductor?.play?.()?.catch?.(() => {});
}

async function cargar() {
  if (!config.value) {
    error.value = 'Este CRM no tiene conectadas las propiedades.';
    return;
  }
  cargando.value = true;
  error.value = '';
  try {
    const r = await fetch(
      `${config.value.api}/dashboard-app/properties?accountId=${accountId.value}`,
      { headers: { Authorization: `Bearer ${config.value.token}` } }
    );
    if (!r.ok) throw new Error('network');
    propiedades.value = (await r.json()).propiedades || [];
  } catch (e) {
    error.value = 'No se pudieron leer las propiedades. Inténtalo otra vez.';
  } finally {
    cargando.value = false;
  }
}

/** Se lee cada vez que se abre: los enlaces a los videos caducan en una hora. */
function abrir() {
  busqueda.value = '';
  elegidos.value = [];
  sinMiniatura.value = [];
  dejarDeVer();
  dialogo.value?.open();
  cargar();
}

async function adjuntar() {
  if (!elegidos.value.length || adjuntando.value) return;
  const videos = lista.value.flatMap(p => p.videos).filter(v => estaElegido(v));
  adjuntando.value = true;
  try {
    // De uno en uno, en el orden en que se ven: asi llegan en ese orden.
    await videos.reduce(
      (antes, v) =>
        antes.then(async () => {
          const r = await adjuntoDePropiedad(config.value, accountId.value, v);
          emit('adjuntar', r);
          elegidos.value = elegidos.value.filter(c => c !== claveDeVideo(v));
        }),
      Promise.resolve()
    );
    dialogo.value?.close();
  } catch (e) {
    useAlert(`No se pudo adjuntar el video: ${e.message}`);
  } finally {
    adjuntando.value = false;
  }
}

defineExpose({ abrir });
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <Dialog
    ref="dialogo"
    title="Videos de las propiedades"
    description="Pulsa un video para elegirlo; puedes elegir varios. Con «Ver» lo reproduces antes. Son los que se subieron en Propiedades, en «Ficha y archivos», ya listos para WhatsApp."
    :confirm-button-label="textoDeAdjuntar(elegidos.length)"
    cancel-button-label="Cancelar"
    :disable-confirm-button="!elegidos.length"
    :is-loading="adjuntando"
    width="2xl"
    solid
    @confirm="adjuntar"
    @close="dejarDeVer"
  >
    <!-- `reset-base`: sin el, el estilo general de los campos de Chatwoot
         (_base.scss) pisa el alto, el margen y el relleno, y la lupa caia
         encima del texto. -->
    <div class="relative">
      <Icon
        icon="i-lucide-search"
        class="absolute -translate-y-1/2 pointer-events-none top-1/2 ltr:left-3 rtl:right-3 size-4 text-n-slate-10"
      />
      <input
        v-model="busqueda"
        type="search"
        placeholder="Buscar por título, distrito, calle o código"
        class="reset-base block w-full h-9 m-0 py-0 ltr:pl-9 ltr:pr-3 rtl:pr-9 rtl:pl-3 text-sm rounded-lg border-0 outline outline-1 -outline-offset-1 outline-n-weak hover:outline-n-slate-6 focus:outline-n-brand bg-n-alpha-black2 text-n-slate-12 placeholder:text-n-slate-10"
      />
    </div>

    <p v-if="cargando" class="mb-0 text-sm text-n-slate-10">
      Leyendo las propiedades…
    </p>
    <p v-else-if="error" class="mb-0 text-sm text-n-ruby-11">{{ error }}</p>
    <p v-else-if="!hayVideos" class="mb-0 text-sm text-n-slate-10">
      Ninguna propiedad tiene videos todavía. Se suben en Propiedades, en la
      pestaña «Ficha y archivos».
    </p>
    <p v-else-if="!lista.length" class="mb-0 text-sm text-n-slate-10">
      Ninguna propiedad con video coincide con «{{ busqueda }}».
    </p>

    <!-- El fondo opaco, el mismo del dialogo: una lista que se desplaza
         sobre un fondo opaco le cuesta menos al navegador. -->
    <div
      v-else
      class="flex flex-col gap-4 overflow-y-auto max-h-[55vh] ltr:pr-1 rtl:pl-1 bg-n-solid-2"
    >
      <section v-for="p in lista" :key="`${p.site}/${p.id}`">
        <header class="flex items-center gap-3 mb-2">
          <img
            v-if="p.portada"
            :src="p.portada"
            alt=""
            loading="lazy"
            decoding="async"
            class="flex-shrink-0 object-cover rounded-md size-10"
          />
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium truncate text-n-slate-12">
                {{ p.titulo }}
              </span>
              <span
                v-if="p.leInteresa"
                class="flex-shrink-0 px-1.5 py-0.5 text-xs rounded bg-n-teal-3 text-n-teal-11"
              >
                Le interesa a este lead
              </span>
            </div>
            <div class="text-xs truncate text-n-slate-11">
              {{ subtitulo(p) }} · {{ precioTexto(p) }}
            </div>
          </div>
        </header>

        <div class="grid gap-2 sm:grid-cols-2">
          <!-- Toda la tarjeta elige el video. Verlo es aparte: el boton
               «Ver», que no lo elige. -->
          <div
            v-for="v in p.videos"
            :key="v.id"
            class="overflow-hidden transition-colors rounded-lg cursor-pointer outline"
            :class="
              estaElegido(v)
                ? 'outline-2 outline-n-brand bg-n-alpha-2'
                : 'outline-1 outline-n-weak hover:outline-n-slate-7 hover:bg-n-alpha-1'
            "
            role="checkbox"
            :aria-checked="estaElegido(v)"
            :aria-label="`Elegir ${v.nombre}`"
            tabindex="0"
            @click="alternar(v)"
            @keydown.enter.prevent="alternar(v)"
            @keydown.space.prevent="alternar(v)"
          >
            <!-- Los fondos oscuros son `bg-n-black`: en este Tailwind
                 `bg-black` no existe (black es una escala, black-900), y
                 con el la caja salia blanca y «Ver» no se veia. -->
            <div class="relative bg-n-black aspect-video">
              <!-- Solo el que se esta viendo es un <video>: sus clics son de
                   sus controles (pausa, volumen) y no cambian lo elegido. -->
              <video
                v-if="v.url && viendo === claveDeVideo(v)"
                :ref="guardarReproductor"
                :src="v.url"
                :poster="tieneMiniatura(v) ? v.miniatura : undefined"
                controls
                playsinline
                preload="auto"
                class="object-contain w-full h-full"
                @click.stop
              />
              <!-- Los demas, su miniatura: una imagen de pocos KB. El clic
                   la atraviesa y elige la tarjeta. -->
              <img
                v-else-if="tieneMiniatura(v)"
                :src="v.miniatura"
                alt=""
                loading="lazy"
                decoding="async"
                draggable="false"
                class="object-contain w-full h-full"
                @error="miniaturaRota(v)"
              />
              <span
                v-else
                class="flex items-center justify-center w-full h-full text-white/50"
              >
                <Icon icon="i-lucide-video" class="size-8" />
              </span>
              <!-- La marca de elegido, siempre a la vista: vacia o con su
                   visto. Tambien sirve para elegir mientras se ve el video. -->
              <span
                class="absolute flex items-center justify-center border-2 rounded-full shadow top-2 ltr:right-2 rtl:left-2 size-7"
                :class="
                  estaElegido(v)
                    ? 'bg-n-brand border-n-brand text-white'
                    : 'bg-n-black/40 border-white text-transparent'
                "
              >
                <Icon icon="i-lucide-check" class="size-4" />
              </span>
              <button
                v-if="v.url && viendo !== claveDeVideo(v)"
                type="button"
                class="absolute flex items-center gap-1 px-2 py-1 text-xs font-medium text-white rounded-md bottom-2 ltr:left-2 rtl:right-2 bg-n-black/60 hover:bg-n-black/80"
                :aria-label="`Ver ${v.nombre}`"
                @click.stop="ver(v)"
                @keydown.enter.stop
                @keydown.space.stop
              >
                <Icon icon="i-lucide-play" class="size-3.5" />
                Ver
              </button>
            </div>
            <div class="flex items-center justify-between gap-2 px-3 py-2">
              <span class="text-sm truncate text-n-slate-12">
                {{ v.nombre }}
              </span>
              <span class="flex items-center flex-shrink-0 gap-2 text-xs">
                <span v-if="estaElegido(v)" class="font-medium text-n-brand">
                  Elegido
                </span>
                <span class="text-n-slate-11">
                  {{ tamanoLegible(v.bytes) }}
                </span>
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  </Dialog>
</template>
