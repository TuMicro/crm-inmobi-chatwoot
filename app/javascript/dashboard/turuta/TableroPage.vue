<script setup>
// [turuta] El tablero de leads (15/12, MadHouse): los leads en columnas por
// etapa. El embudo completo de un vistazo, a quien hay que contestar primero
// y cada chat a un clic.
//
// Los datos vienen de nuestra API (GET dashboard-app/tablero), que manda solo
// los leads que quien mira puede ver: un asesor, los suyos y los que estan sin
// asignar; un administrador, los de todo el equipo. Los calculos (filtros,
// columnas, resumen) viven en tablero.js.
//
// Mover de etapa es arrastrar la tarjeta a otra columna (vuedraggable, que ya
// trae Chatwoot y funciona con el dedo) o elegirla en el selector de la vista
// previa. Si la etapa pide un dato, lo pregunta TableroMover al soltar.
//
// Se actualiza solo: con lo que Chatwoot avisa en vivo (enVivo.js) y, por si
// algun aviso se pierde, cada minuto.
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Draggable from 'vuedraggable';
import { useMapGetter, useStore } from 'dashboard/composables/store';
import { useAlert } from 'dashboard/composables';
import { frontendURL, conversationUrl } from 'dashboard/helper/URLHelper';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import { leadAppConfig } from './leadApp';
import { CLAVE_PERSONAL, colorDeEtapa } from './coloresDeEtapa';
import { useEnVivo } from './enVivo';
import TableroTarjeta from './TableroTarjeta.vue';
import TableroPrevia from './TableroPrevia.vue';
import TableroMover from './TableroMover.vue';
import {
  CLAVE_ETAPAS,
  CLAVE_ORDEN,
  SIN_ASESOR,
  SIN_PROPIEDAD,
  TARJETAS_POR_COLUMNA,
  asesoresDe,
  atributosDe,
  claveDePropiedad,
  clienteDelTablero,
  cuentaDeColumna,
  deLaColumna,
  distritosDe,
  etapasALaVista,
  etapasEnOrden,
  etapasParaGuardar,
  etiquetasDe,
  filtroDeColumnaVacio,
  filtrosExtra,
  filtrosPuestos,
  filtrosVacios,
  indiceDePropiedades,
  loQuePide,
  moverEtapa,
  nombreDePropiedad,
  opcionesDePropiedad,
  operacionesDe,
  ordenParaGuardar,
  pasaFiltros,
  resumen,
} from './tablero';
import './tablero.css';

const route = useRoute();
const router = useRouter();
const store = useStore();
const apps = useMapGetter('dashboardApps/getRecords');
const usuario = useMapGetter('getCurrentUser');
const ajustes = useMapGetter('getUISettings');
const atributosDeContacto = useMapGetter('attributes/getAttributesByModel');

const config = computed(() => leadAppConfig(apps.value));
const cliente = computed(() =>
  clienteDelTablero(config.value, usuario.value, route.params.accountId)
);

const datos = ref(null);
const error = ref('');
const cargando = ref(false);
const ahora = ref(Date.now());

const filtros = reactive(filtrosVacios());
// El filtro propio de cada columna y si su panel esta abierto, por codigo.
const deColumna = reactive({});
const panelAbierto = reactive({});
const masDe = reactive({});
const verFiltros = ref(false);
const verEtapas = ref(false);

const abierto = ref(null); // el id del lead de la vista previa
// Lo que ensena la vista previa: sus mensajes o las notas de su contacto.
const pestana = ref('mensajes');
function ver(id, que = 'mensajes') {
  pestana.value = que;
  abierto.value = id;
}
const moviendo = ref(null); // el id del lead cuyo cambio se esta guardando
const sobre = ref(null); // la columna sobre la que se arrastra
const arrastrando = ref(false); // hay una tarjeta en el aire
const mover = ref(null);
const dialogoAbierto = ref(false); // el que pide la visita o el motivo

const etapas = computed(() => datos.value?.etapas || []);
const propiedades = computed(() => datos.value?.propiedades || []);
const indice = computed(() => indiceDePropiedades(propiedades.value));
const leads = computed(() => datos.value?.leads || []);
const zona = computed(() => datos.value?.zonaHoraria || '');

const aLaVista = computed(() =>
  etapasALaVista(etapas.value, ajustes.value?.[CLAVE_ETAPAS])
);
// Las etapas en el orden de quien mira (21/12): cada persona pone las
// columnas como quiere, igual que elige cuales ve. Sin orden propio, el del
// equipo.
const ordenadas = computed(() =>
  etapasEnOrden(etapas.value, ajustes.value?.[CLAVE_ORDEN])
);
const conOrdenPropio = computed(
  () =>
    ordenParaGuardar(
      etapas.value,
      ordenadas.value.map(e => e.codigo)
    ) !== null
);

const definiciones = computed(() => {
  const de = atributosDeContacto.value;
  return typeof de === 'function' ? de('contact_attribute') || [] : [];
});

// Los leads de las etapas que se ven y que pasan los filtros de arriba.
const visibles = computed(() =>
  leads.value.filter(
    l =>
      aLaVista.value.includes(l.etapa) && pasaFiltros(l, filtros, indice.value)
  )
);
const totales = computed(() => resumen(visibles.value, ahora.value));
// Cuantos habria sin los filtros de arriba, en las etapas que se ven.
const enEtapasALaVista = computed(
  () => leads.value.filter(l => aLaVista.value.includes(l.etapa)).length
);

// Abre o cierra el filtro propio de una columna (el embudo de su cabecera).
function alternarPanel(codigo) {
  if (!deColumna[codigo]) deColumna[codigo] = filtroDeColumnaVacio();
  panelAbierto[codigo] = !panelAbierto[codigo];
}

const columnas = computed(() =>
  ordenadas.value
    .filter(e => aLaVista.value.includes(e.codigo))
    .map(e => {
      const fc = deColumna[e.codigo] || filtroDeColumnaVacio();
      const col = deLaColumna(visibles.value, e.codigo, fc);
      const tope = masDe[e.codigo] || TARJETAS_POR_COLUMNA;
      const color = colorDeEtapa(
        e.codigo,
        { [e.codigo]: e.color },
        ajustes.value?.[CLAVE_PERSONAL]
      );
      return {
        ...e,
        color,
        cuenta: cuentaDeColumna(col),
        pintadas: col.suyos.slice(0, tope),
        faltan: Math.max(0, col.suyos.length - tope),
        vacia: !col.suyos.length,
        // Hay leads en la etapa y algun filtro (los de arriba o el suyo) los
        // esconde: se dice, para que no parezca vacia.
        hayEnLaEtapa: leads.value.some(l => l.etapa === e.codigo),
        filtrada: col.filtrando || fc.orden !== 'recientes',
      };
    })
);

// Las listas de los filtros salen de lo que hay cargado.
const opcionesProp = computed(() => opcionesDePropiedad(propiedades.value));
const distritos = computed(() => distritosDe(propiedades.value));
const operaciones = computed(() => operacionesDe(propiedades.value));
const etiquetas = computed(() => etiquetasDe(leads.value));
const atributos = computed(() => atributosDe(leads.value, definiciones.value));
const valoresDelAtributo = computed(
  () => atributos.value.find(a => a.clave === filtros.atributo)?.valores || []
);
const quienes = computed(() => asesoresDe(leads.value));
// El filtro por asesor, solo cuando hay mas de uno entre quienes elegir.
const conFiltroDeAsesor = computed(
  () =>
    quienes.value.asesores.length + (quienes.value.sinAsesor ? 1 : 0) > 1 &&
    quienes.value.asesores.length > 0
);
const extra = computed(() => filtrosExtra(filtros));
// Los filtros de arriba que estan puestos, a la vista y con su aspa.
const puestos = computed(() =>
  filtrosPuestos(filtros, {
    propiedad: nombreDePropiedad(indice.value.get(filtros.propiedad)),
  })
);
function quitarFiltro(puesto) {
  const vacios = filtrosVacios();
  puesto.campos.forEach(c => {
    filtros[c] = vacios[c];
  });
}

const elAbierto = computed(
  () => leads.value.find(l => l.id === abierto.value) || null
);
const propiedadDe = lead => indice.value.get(claveDePropiedad(lead.propiedad));

// ------------------------------------------------------------------ cargar

let pedido = 0;
async function cargar({ callado = false } = {}) {
  if (!config.value) return;
  pedido += 1;
  const este = pedido;
  if (!callado) cargando.value = true;
  try {
    // La primera vez no se sabe que etapas hay: la API manda las de fabrica.
    const codigos = datos.value ? aLaVista.value : null;
    let r = await cliente.value.cargar(codigos);
    // Si esta persona tiene encendida alguna etapa que no vino (Cierre o
    // Perdido), se pide otra vez con las suyas.
    const quiere = etapasALaVista(r.etapas, ajustes.value?.[CLAVE_ETAPAS]);
    const cargadas = r.etapas.filter(e => e.cargada).map(e => e.codigo);
    if (quiere.some(c => !cargadas.includes(c))) {
      r = await cliente.value.cargar(quiere);
    }
    // Una respuesta que llega tarde no pisa a la mas nueva.
    if (este !== pedido) return;
    datos.value = r;
    error.value = '';
    ahora.value = Date.now();
    if (abierto.value && !r.leads.some(l => l.id === abierto.value))
      abierto.value = null;
  } catch (e) {
    if (este !== pedido) return;
    // Un refresco que falla no borra lo que ya se ve.
    if (!datos.value || !callado) error.value = e.message;
  } finally {
    if (este === pedido) cargando.value = false;
  }
}

onMounted(() => {
  if (!(apps.value || []).length) store.dispatch('dashboardApps/get');
  store.dispatch('attributes/get');
  cargar();
});
// La configuracion de la Dashboard App puede llegar despues de montar.
watch(config, (cfg, antes) => {
  if (cfg && !antes) cargar();
});

// No se refresca a media jugada: ni arrastrando ni con el dialogo abierto.
useEnVivo(() => {
  if (
    moviendo.value ||
    sobre.value ||
    arrastrando.value ||
    dialogoAbierto.value
  )
    return;
  cargar({ callado: true });
});

// ------------------------------------------------------------------ etapas

async function alternarEtapa(codigo, visible) {
  const nuevas = visible
    ? [...aLaVista.value, codigo]
    : aLaVista.value.filter(c => c !== codigo);
  await store.dispatch('updateUISettings', {
    uiSettings: {
      ...(store.getters.getUISettings || {}),
      [CLAVE_ETAPAS]: etapasParaGuardar(etapas.value, nuevas),
    },
  });
  // Una etapa recien encendida puede no estar cargada todavia.
  if (visible && !etapas.value.find(e => e.codigo === codigo)?.cargada)
    cargar({ callado: true });
}

// El orden de las columnas, de cada persona. Se guarda como la lista de
// codigos; si queda igual que el del equipo, no se guarda nada.
function guardarOrden(codigos) {
  return store.dispatch('updateUISettings', {
    uiSettings: {
      ...(store.getters.getUISettings || {}),
      [CLAVE_ORDEN]: ordenParaGuardar(etapas.value, codigos),
    },
  });
}
const alReordenar = lista => guardarOrden(lista.map(e => e.codigo));
// Con el teclado, sobre el agarre de una etapa: flecha izquierda o derecha.
const correrEtapa = (codigo, paso) =>
  guardarOrden(
    moverEtapa(
      ordenadas.value.map(e => e.codigo),
      codigo,
      paso
    )
  );
const ordenDelEquipo = () => guardarOrden(etapas.value.map(e => e.codigo));

// ------------------------------------------------------------------- mover

async function guardarMovimiento(lead, etapa, extraDatos = {}) {
  moviendo.value = lead.id;
  try {
    await cliente.value.mover(lead.id, etapa.codigo, extraDatos);
    // Se ve en su columna nueva sin esperar al refresco.
    lead.etapa = etapa.codigo;
    useAlert(`${lead.nombre} pasó a ${etapa.nombre}.`);
    mover.value?.cerrar();
    dialogoAbierto.value = false;
    cargar({ callado: true });
    return true;
  } catch (e) {
    useAlert(e.message || 'No se pudo mover de etapa.');
    return false;
  } finally {
    moviendo.value = null;
  }
}

/** Arrastrando o desde la vista previa: mover `lead` a la etapa `codigo`. */
function moverA(lead, codigo) {
  const etapa = etapas.value.find(e => e.codigo === codigo);
  if (!lead || !etapa || lead.etapa === codigo || moviendo.value) return;
  if (loQuePide(etapa)) {
    dialogoAbierto.value = true;
    mover.value?.abrir({
      lead,
      etapa,
      direccion: propiedadDe(lead)?.direccion || '',
    });
    return;
  }
  guardarMovimiento(lead, etapa);
}

const alConfirmar = ({ lead, etapa, datos: d }) =>
  guardarMovimiento(lead, etapa, d);

// vuedraggable avisa en la columna de destino con { added: { element } }.
function alSoltar(codigo, evento) {
  sobre.value = null;
  if (evento.added) moverA(evento.added.element, codigo);
}

// Soltar fuera de las tarjetas tambien cuenta. SortableJS solo mira su lista:
// si la tarjeta se suelta sobre la cabecera de otra columna o en sus margenes,
// para el no ha cambiado de sitio. Aqui se mira que columna hay bajo el raton
// o el dedo al soltar y, si es otra, se mueve igual.
function alTerminar(evento) {
  sobre.value = null;
  arrastrando.value = false;
  // Si cambio de lista, ya lo llevo alSoltar.
  if (!evento || evento.to !== evento.from) return;
  const original = evento.originalEvent;
  const punto =
    original?.changedTouches?.[0] || original?.touches?.[0] || original;
  if (typeof punto?.clientX !== 'number') return;
  const codigo = document
    .elementFromPoint(punto.clientX, punto.clientY)
    ?.closest?.('[data-columna]')
    ?.getAttribute('data-columna');
  const id = evento.item?.getAttribute?.('data-lead');
  const lead = leads.value.find(l => l.id === id);
  if (codigo && lead && codigo !== lead.etapa) moverA(lead, codigo);
}

// Al levantar una tarjeta no se selecciona texto (21/12): con el arrastre
// propio de SortableJS el navegador seguia marcando el texto de las tarjetas
// por las que pasaba el raton. Las tarjetas no dejan empezar una seleccion
// (tablero.css) y, mientras dura el arrastre, tampoco el resto del tablero.
function alEmpezar() {
  arrastrando.value = true;
  try {
    window.getSelection?.()?.removeAllRanges?.();
  } catch {
    // Sin seleccion que quitar.
  }
}

// Para marcar la columna sobre la que se va a soltar.
function alArrastrarSobre(evento) {
  sobre.value = evento.to?.dataset?.etapa || null;
  return true;
}

// -------------------------------------------------------------------- chat

function abrirChat(lead) {
  router.push(
    frontendURL(
      conversationUrl({ accountId: route.params.accountId, id: lead.chat })
    )
  );
}

function verMas(codigo) {
  masDe[codigo] =
    (masDe[codigo] || TARJETAS_POR_COLUMNA) + TARJETAS_POR_COLUMNA;
}

function limpiarFiltros() {
  Object.assign(filtros, filtrosVacios());
}

function quitarFiltroDe(codigo) {
  deColumna[codigo] = filtroDeColumnaVacio();
}

watch(
  () => filtros.atributo,
  () => {
    filtros.valor = '';
  }
);

// Las opciones de SortableJS (vuedraggable se las pasa tal cual). No se
// ordena dentro de una columna: el orden es el de la actividad. Los botones
// de la tarjeta no la arrastran.
//
// forceFallback: SortableJS mueve una copia de la tarjeta, en vez de usar
// el arrastre nativo del navegador. Asi va igual con el raton y con el dedo y
// en todos los navegadores, y la copia se ve entera aunque salga de su
// columna (fallbackOnBody). Con el dedo hay que mantener pulsado un momento,
// para que deslizar siga desplazando el tablero; con el raton basta moverlo
// unos pixeles (fallbackTolerance), y un clic sin mover sigue siendo un clic.
const ARRASTRE = {
  group: { name: 'turuta-tablero' },
  sort: false,
  forceFallback: true,
  fallbackOnBody: true,
  fallbackTolerance: 5,
  fallbackClass: 'turuta-ta-arrastrada',
  delay: 200,
  delayOnTouchOnly: true,
  touchStartThreshold: 6,
  animation: 120,
  scrollSensitivity: 80,
  scrollSpeed: 14,
  filter: 'button, a, select, input',
  preventOnFilter: false,
  ghostClass: 'turuta-ta-fantasma',
};

// El orden de las etapas se cambia arrastrando su agarre, no la ficha entera:
// asi un clic sobre el nombre sigue encendiendo o apagando la etapa.
const ARRASTRE_DE_ETAPAS = {
  handle: '.turuta-agarre',
  forceFallback: true,
  fallbackTolerance: 4,
  delay: 150,
  delayOnTouchOnly: true,
  animation: 120,
  ghostClass: 'turuta-ta-fantasma',
};

const CAMPO =
  'reset-base h-8 px-2.5 text-xs rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-alpha-black2 text-n-slate-12 placeholder:text-n-slate-10 focus:outline-n-brand min-w-0';
const SELECTOR = 'h-8 !mb-0 !py-0 text-xs !w-auto max-w-[13rem] min-w-0';
const BOTON =
  'inline-flex items-center gap-1.5 h-8 px-2.5 text-xs rounded-lg outline outline-1 -outline-offset-1 whitespace-nowrap';
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <div
    class="flex flex-col w-full h-full min-w-0 min-h-0 bg-n-surface-1"
    :class="{ arrastrando }"
    data-turuta="tablero"
  >
    <!-- La barra: titulo, buscador, propiedad, quien atiende y los botones -->
    <div
      class="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-n-weak bg-n-solid-2"
    >
      <h1 class="mb-0 text-base font-medium text-n-slate-12">Tablero</h1>
      <span
        class="text-xs whitespace-nowrap text-n-slate-10 ltr:mr-auto rtl:ml-auto"
      >
        {{ totales.total }} {{ totales.total === 1 ? 'lead' : 'leads' }}
      </span>
      <input
        v-model="filtros.texto"
        type="search"
        placeholder="Buscar nombre o teléfono"
        aria-label="Buscar por nombre o teléfono"
        :class="[CAMPO, { 'turuta-buscando': filtros.texto.trim() }]"
        class="w-52"
        data-test="buscar"
      />
      <select
        v-model="filtros.propiedad"
        :class="SELECTOR"
        aria-label="Filtrar por propiedad"
        data-test="propiedad"
      >
        <option value="">Todas las propiedades</option>
        <option v-for="o in opcionesProp" :key="o.value" :value="o.value">
          {{ o.label }}
        </option>
        <option :value="SIN_PROPIEDAD">Sin propiedad</option>
      </select>
      <span
        class="inline-flex overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1"
        role="group"
        aria-label="Quién atiende"
      >
        <button
          v-for="o in [
            { v: 'todos', t: 'Todos' },
            { v: 'ia', t: 'IA' },
            { v: 'asesor', t: 'Asesor' },
          ]"
          :key="o.v"
          type="button"
          class="h-8 px-2.5 text-xs ltr:border-r rtl:border-l last:border-0 border-n-weak"
          :class="
            filtros.atiende === o.v
              ? o.v === 'ia'
                ? 'bg-n-teal-3 text-n-teal-11 font-semibold'
                : 'bg-n-blue-3 text-n-blue-11 font-semibold'
              : 'text-n-slate-11 hover:bg-n-alpha-2'
          "
          :aria-pressed="filtros.atiende === o.v"
          :data-test="`atiende-${o.v}`"
          @click="filtros.atiende = o.v"
        >
          {{ o.t }}
        </button>
      </span>
      <button
        type="button"
        :class="[
          BOTON,
          verFiltros
            ? 'outline-n-brand bg-n-blue-3 text-n-blue-11'
            : 'outline-n-weak bg-n-solid-1 text-n-slate-12',
        ]"
        :aria-expanded="verFiltros"
        data-test="mas-filtros"
        @click="verFiltros = !verFiltros"
      >
        Más filtros
        <span
          v-if="extra"
          class="px-1.5 text-[11px] font-semibold text-white rounded-full bg-n-brand"
        >
          {{ extra }}
        </span>
      </button>
      <button
        type="button"
        :class="[
          BOTON,
          verEtapas
            ? 'outline-n-brand bg-n-blue-3 text-n-blue-11'
            : 'outline-n-weak bg-n-solid-1 text-n-slate-12',
        ]"
        :aria-expanded="verEtapas"
        data-test="etapas"
        @click="verEtapas = !verEtapas"
      >
        Etapas
        <span
          class="px-1.5 text-[11px] font-semibold rounded-full bg-n-alpha-2 text-n-slate-11"
        >
          {{ aLaVista.length }} de {{ etapas.length }}
        </span>
      </button>
      <button
        type="button"
        :class="BOTON"
        class="outline-n-weak bg-n-solid-1 text-n-slate-11"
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

    <!-- El resumen: cambia con los filtros -->
    <div
      class="flex flex-wrap px-4 py-2 text-xs border-b gap-x-6 gap-y-1 border-n-weak bg-n-solid-2 text-n-slate-11"
      data-test="resumen"
    >
      <span>
        <b class="text-sm tabular-nums text-n-slate-12">{{ totales.total }}</b>
        leads a la vista
      </span>
      <span>
        <b class="text-sm tabular-nums text-n-slate-12">{{ totales.conIa }}</b>
        con la IA
      </span>
      <span>
        <b class="text-sm tabular-nums text-n-slate-12">
          {{ totales.visitas }}
        </b>
        visitas agendadas
      </span>
      <span>
        <b class="text-sm tabular-nums text-n-ruby-11">
          {{ totales.sinResponder }}
        </b>
        sin responder
      </span>
    </div>

    <!-- Lo que se esta filtrando, bien a la vista: un nombre escrito en el
         buscador se olvida y el tablero parece vacio -->
    <div
      v-if="puestos.length"
      class="flex flex-wrap items-center gap-2 px-4 py-2 text-xs border-b border-n-weak turuta-filtrando"
      role="status"
      data-test="filtrando"
    >
      <Icon icon="i-lucide-funnel" class="size-3.5 shrink-0" />
      <b class="font-semibold">Estás filtrando:</b>
      <span
        v-for="p in puestos"
        :key="p.clave"
        class="inline-flex items-center max-w-full gap-1 py-0.5 rounded-full ltr:pl-2.5 ltr:pr-1 rtl:pr-2.5 rtl:pl-1 bg-n-solid-1 outline outline-1 -outline-offset-1 outline-n-brand text-n-slate-12"
        :data-test="`puesto-${p.clave}`"
      >
        <span class="truncate">{{ p.texto }}</span>
        <button
          type="button"
          class="grid rounded-full size-5 place-items-center shrink-0 hover:bg-n-alpha-2 text-n-slate-11"
          :aria-label="`Quitar el filtro: ${p.texto}`"
          title="Quitar este filtro"
          @click="quitarFiltro(p)"
        >
          <Icon icon="i-lucide-x" class="size-3" />
        </button>
      </span>
      <button
        type="button"
        class="font-semibold hover:underline"
        data-test="quitar-todos"
        @click="limpiarFiltros"
      >
        Quitar todos
      </button>
      <span class="ltr:ml-auto rtl:mr-auto">
        Ves {{ totales.total }} de {{ enEtapasALaVista }}
      </span>
    </div>

    <!-- Mas filtros -->
    <div
      v-if="verFiltros"
      class="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-n-weak bg-n-surface-1"
      data-test="fila-filtros"
    >
      <select
        v-model="filtros.operacion"
        :class="SELECTOR"
        aria-label="Venta o alquiler"
      >
        <option value="">Venta y alquiler</option>
        <option v-for="o in operaciones" :key="o" :value="o">{{ o }}</option>
      </select>
      <select
        v-model="filtros.distrito"
        :class="SELECTOR"
        aria-label="Distrito"
      >
        <option value="">Todos los distritos</option>
        <option v-for="d in distritos" :key="d" :value="d">{{ d }}</option>
      </select>
      <select
        v-model="filtros.etiqueta"
        :class="SELECTOR"
        aria-label="Etiqueta"
        data-test="etiqueta"
      >
        <option value="">Todas las etiquetas</option>
        <option v-for="e in etiquetas" :key="e" :value="e">{{ e }}</option>
      </select>
      <select
        v-model="filtros.atributo"
        :class="SELECTOR"
        aria-label="Atributo del contacto"
        data-test="atributo"
      >
        <option value="">Atributo del contacto</option>
        <option v-for="a in atributos" :key="a.clave" :value="a.clave">
          {{ a.nombre }}
        </option>
      </select>
      <select
        v-if="filtros.atributo"
        v-model="filtros.valor"
        :class="SELECTOR"
        aria-label="Valor del atributo"
        data-test="valor"
      >
        <option value="">Cualquier valor</option>
        <option v-for="v in valoresDelAtributo" :key="v" :value="v">
          {{ v }}
        </option>
      </select>
      <select
        v-if="conFiltroDeAsesor"
        v-model="filtros.asesor"
        :class="SELECTOR"
        aria-label="Asesor"
        data-test="filtro-asesor"
      >
        <option value="">Todos los asesores</option>
        <option v-for="a in quienes.asesores" :key="a.id" :value="String(a.id)">
          {{ a.nombre }}
        </option>
        <option v-if="quienes.sinAsesor" :value="SIN_ASESOR">
          Sin asignar
        </option>
      </select>
      <button
        type="button"
        class="h-8 px-3 text-xs rounded-full outline outline-1 -outline-offset-1"
        :class="
          filtros.espera
            ? 'bg-n-slate-12 text-n-solid-1 outline-n-slate-12'
            : 'bg-n-solid-1 text-n-slate-11 outline-n-weak'
        "
        :aria-pressed="filtros.espera"
        data-test="espera"
        @click="filtros.espera = !filtros.espera"
      >
        Sin responder
      </button>
      <button
        type="button"
        class="text-xs text-n-blue-11 hover:underline"
        @click="limpiarFiltros"
      >
        Quitar filtros
      </button>
    </div>

    <!-- Que etapas se ven: el CRM lo recuerda para cada persona -->
    <div
      v-if="verEtapas"
      class="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-n-weak bg-n-surface-1"
      data-test="fila-etapas"
    >
      <Draggable
        :model-value="ordenadas"
        item-key="codigo"
        v-bind="ARRASTRE_DE_ETAPAS"
        class="flex flex-wrap items-center gap-2"
        data-test="orden-de-etapas"
        @update:model-value="alReordenar"
      >
        <template #item="{ element: e }">
          <span
            class="inline-flex items-center h-8 text-xs rounded-full outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1 text-n-slate-12"
            :data-etapa-ficha="e.codigo"
          >
            <button
              type="button"
              class="grid h-8 rounded-l-full turuta-agarre w-7 place-items-center shrink-0 text-n-slate-10 hover:text-n-slate-12"
              :aria-label="`Cambiar de sitio la etapa ${e.nombre}: flecha izquierda o derecha`"
              title="Arrastra para cambiar el orden"
              :data-test="`agarre-${e.codigo}`"
              @keydown.left.prevent="correrEtapa(e.codigo, -1)"
              @keydown.right.prevent="correrEtapa(e.codigo, 1)"
            >
              <Icon icon="i-lucide-grip-vertical" class="size-3.5" />
            </button>
            <label
              class="inline-flex items-center gap-1.5 h-8 mb-0 text-xs cursor-pointer ltr:pr-2.5 rtl:pl-2.5"
            >
              <input
                type="checkbox"
                class="m-0"
                :checked="aLaVista.includes(e.codigo)"
                :data-test="`ver-${e.codigo}`"
                @change="alternarEtapa(e.codigo, $event.target.checked)"
              />
              {{ e.nombre }}
            </label>
          </span>
        </template>
      </Draggable>
      <span class="text-xs text-n-slate-10">
        Marca las que quieres ver y arrastra
        <Icon icon="i-lucide-grip-vertical" class="inline size-3" />
        para ordenarlas. Solo cambia para ti.
      </span>
      <button
        v-if="conOrdenPropio"
        type="button"
        class="text-xs text-n-blue-11 hover:underline"
        data-test="orden-del-equipo"
        @click="ordenDelEquipo"
      >
        Volver al orden del equipo
      </button>
    </div>

    <p v-if="error" class="px-4 py-3 mb-0 text-sm text-n-ruby-11" role="alert">
      {{ error }}
    </p>
    <p
      v-else-if="!datos"
      class="px-4 py-3 mb-0 text-sm text-n-slate-11"
      data-test="cargando"
    >
      {{
        config
          ? 'Cargando el tablero...'
          : 'No se pudo leer la configuración del CRM.'
      }}
    </p>

    <!-- Las columnas, y la vista previa encima a la derecha -->
    <div v-if="datos" class="relative flex-1 min-h-0">
      <div
        class="flex items-stretch h-full gap-2.5 p-3 overflow-x-auto overflow-y-hidden"
        data-test="columnas"
      >
        <section
          v-for="col in columnas"
          :key="col.codigo"
          class="flex flex-col h-full overflow-hidden rounded-xl turuta-col shrink-0 w-[17rem]"
          :class="{ 'con-color': col.color, soltar: sobre === col.codigo }"
          :style="col.color ? { '--c': col.color } : null"
          :data-columna="col.codigo"
        >
          <header
            class="flex items-center gap-1.5 py-2 ltr:pl-3 ltr:pr-2 rtl:pr-3 rtl:pl-2 turuta-col-cab"
          >
            <h2 class="mb-0 text-sm font-semibold truncate text-n-slate-12">
              {{ col.nombre }}
            </h2>
            <span
              class="px-2 text-xs rounded-full whitespace-nowrap tabular-nums bg-n-solid-1 text-n-slate-12 ltr:ml-auto rtl:mr-auto"
              data-test="cuenta"
            >
              {{ col.cuenta }}
            </span>
            <button
              type="button"
              class="grid rounded-md size-6 place-items-center shrink-0 hover:bg-n-solid-1"
              :class="
                col.filtrada
                  ? 'bg-n-solid-1 text-n-blue-11 outline outline-1 outline-n-brand'
                  : 'text-n-slate-11'
              "
              :aria-expanded="!!panelAbierto[col.codigo]"
              :aria-label="`Filtrar la etapa ${col.nombre}`"
              title="Filtrar esta etapa"
              data-test="embudo"
              @click="alternarPanel(col.codigo)"
            >
              <Icon icon="i-lucide-funnel" class="size-3.5" />
            </button>
          </header>

          <!-- El filtro propio de la etapa -->
          <div
            v-if="panelAbierto[col.codigo] && deColumna[col.codigo]"
            class="grid gap-1.5 p-2 border-y border-n-weak bg-n-solid-2"
            data-test="filtro-de-columna"
          >
            <input
              v-model="deColumna[col.codigo].texto"
              type="search"
              placeholder="Buscar en esta etapa"
              :aria-label="`Buscar en ${col.nombre}`"
              :class="CAMPO"
              class="w-full"
            />
            <select
              v-model="deColumna[col.codigo].propiedad"
              class="w-full h-8 !mb-0 !py-0 text-xs"
              :aria-label="`Propiedad en ${col.nombre}`"
            >
              <option value="">Todas las propiedades</option>
              <option v-for="o in opcionesProp" :key="o.value" :value="o.value">
                {{ o.label }}
              </option>
              <option :value="SIN_PROPIEDAD">Sin propiedad</option>
            </select>
            <select
              v-model="deColumna[col.codigo].orden"
              class="w-full h-8 !mb-0 !py-0 text-xs"
              :aria-label="`Orden en ${col.nombre}`"
            >
              <option value="recientes">Más recientes primero</option>
              <option value="antiguos">Más antiguos primero</option>
            </select>
            <button
              type="button"
              class="text-xs justify-self-start text-n-blue-11 hover:underline"
              @click="quitarFiltroDe(col.codigo)"
            >
              Quitar filtro
            </button>
          </div>

          <Draggable
            :model-value="col.pintadas"
            item-key="id"
            v-bind="ARRASTRE"
            class="turuta-col-lista"
            :data-etapa="col.codigo"
            :move="alArrastrarSobre"
            @start="alEmpezar"
            @change="alSoltar(col.codigo, $event)"
            @end="alTerminar"
          >
            <template #item="{ element }">
              <TableroTarjeta
                :lead="element"
                :propiedad="propiedadDe(element) || null"
                :zona="zona"
                :ahora="ahora"
                :elegida="element.id === abierto"
                :ocupada="element.id === moviendo"
                @ver="ver(element.id)"
                @notas="ver(element.id, 'notas')"
                @chat="abrirChat(element)"
              />
            </template>
            <!-- Un solo elemento, siempre: vuedraggable cuenta los hijos de la lista. -->
            <template #footer>
              <div class="grid" data-test="pie">
                <p
                  v-if="col.vacia"
                  class="px-1 py-3 mb-0 text-xs text-center text-n-slate-10"
                  data-test="vacia"
                >
                  {{
                    col.hayEnLaEtapa ? 'Ninguno con ese filtro' : 'Sin leads'
                  }}
                </p>
                <button
                  v-if="col.faltan"
                  type="button"
                  class="py-1.5 text-xs rounded-md text-n-blue-11 hover:bg-n-alpha-2"
                  data-test="ver-mas"
                  @click="verMas(col.codigo)"
                >
                  Ver {{ Math.min(col.faltan, TARJETAS_POR_COLUMNA) }} más ({{
                    col.faltan
                  }}
                  sin mostrar)
                </button>
              </div>
            </template>
          </Draggable>
        </section>

        <p
          v-if="!columnas.length"
          class="px-1 py-3 mb-0 text-sm text-n-slate-11"
        >
          No hay ninguna etapa a la vista. Elige cuáles ver en «Etapas».
        </p>
      </div>

      <TableroPrevia
        v-if="elAbierto"
        class="absolute inset-y-0 z-10 ltr:right-0 rtl:left-0 w-[min(21rem,92%)]"
        :lead="elAbierto"
        :propiedad="propiedadDe(elAbierto) || null"
        :etapas="ordenadas"
        :definiciones="definiciones"
        :zona="zona"
        :ocupada="!!moviendo"
        :pestana="pestana"
        @pestana="pestana = $event"
        @cerrar="abierto = null"
        @chat="abrirChat(elAbierto)"
        @mover="moverA(elAbierto, $event)"
      />
    </div>

    <TableroMover
      ref="mover"
      :motivos="datos?.motivosPerdida || []"
      :guardando="!!moviendo"
      @confirmar="alConfirmar"
      @cancelar="dialogoAbierto = false"
    />
  </div>
</template>
