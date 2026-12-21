<script setup>
// [turuta] «Documentos» (21/12, MadHouse): un sitio en el CRM para lo de la
// empresa. Dos clases de documento:
//
//  - para todo el equipo: procedimientos, diagramas de flujo, formatos...
//  - solo para administradores: el testimonio, la ficha RUC, la partida
//    registral.
//
// Los sube, corrige y borra un administrador. Un asesor ve los del equipo y
// los abre. Quien es quien no lo decide esta pagina: la API lo comprueba con
// Chatwoot en cada llamada (el token del propio usuario viaja aparte), y a un
// asesor los privados ni le llegan.
//
// Los archivos no tienen direccion publica. «Abrir» le pide a la API un
// enlace que caduca en cinco minutos y lo abre en otra pestana.
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useStore, useMapGetter } from 'dashboard/composables/store';
import { useAlert } from 'dashboard/composables';
import Button from 'dashboard/components-next/button/Button.vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import ReportHeader from 'dashboard/routes/dashboard/settings/reports/components/ReportHeader.vue';
import { leadAppConfig } from './leadApp';
import {
  PARA,
  aceptados,
  claseDeArchivo,
  clienteDeDocumentos,
  filtrar,
  pesoLegible,
  pieDe,
  problemaAlElegir,
  separar,
  tituloDesdeArchivo,
} from './documentos';

const route = useRoute();
const store = useStore();
const apps = useMapGetter('dashboardApps/getRecords');
const usuario = useMapGetter('getCurrentUser');

const config = computed(() => leadAppConfig(apps.value));
const cliente = computed(() =>
  clienteDeDocumentos(config.value, usuario.value, route.params.accountId)
);

const datos = ref(null); // lo que contesta la API
const error = ref('');
const cargando = ref(false);
const buscado = ref('');

const esAdmin = computed(() => !!datos.value?.yo?.admin);
const limites = computed(() => ({
  maxBytes: datos.value?.maxBytes,
  extensiones: datos.value?.extensiones,
}));
const listas = computed(() =>
  separar(filtrar(datos.value?.documentos, buscado.value))
);
const total = computed(() => datos.value?.documentos?.length || 0);

async function cargar() {
  if (!config.value || !usuario.value?.id) return;
  cargando.value = true;
  try {
    datos.value = await cliente.value.listar();
    error.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    cargando.value = false;
  }
}

onMounted(() => {
  if (!(apps.value || []).length) store.dispatch('dashboardApps/get');
  cargar();
});
// La configuracion (la Dashboard App) y el usuario pueden llegar despues de
// montar la pagina, si se entra por la direccion.
watch([config, () => usuario.value?.id], () => {
  if (!datos.value) cargar();
});

// ------------------------------------------------------------------ subir

const vacio = () => ({
  archivo: null,
  titulo: '',
  descripcion: '',
  paraQuien: 'equipo',
});
const nuevo = reactive(vacio());
const subiendo = ref(false);
const selector = ref(null);

const problemaDelArchivo = computed(() =>
  problemaAlElegir(nuevo.archivo, limites.value)
);
const puedeSubir = computed(
  () =>
    !!nuevo.archivo &&
    !problemaDelArchivo.value &&
    !!nuevo.titulo.trim() &&
    !subiendo.value
);

function alElegirArchivo(evento) {
  const archivo = evento.target.files?.[0] || null;
  nuevo.archivo = archivo;
  // Se propone su nombre como titulo, si todavia no se escribio ninguno.
  if (archivo && !nuevo.titulo.trim())
    nuevo.titulo = tituloDesdeArchivo(archivo.name);
}

function limpiarFormulario() {
  Object.assign(nuevo, vacio());
  if (selector.value) selector.value.value = '';
}

async function subir() {
  if (!puedeSubir.value) return;
  subiendo.value = true;
  try {
    const d = await cliente.value.subir({
      archivo: nuevo.archivo,
      titulo: nuevo.titulo.trim(),
      descripcion: nuevo.descripcion.trim(),
      paraQuien: nuevo.paraQuien,
    });
    useAlert(
      d.paraQuien === 'administradores'
        ? `«${d.titulo}» quedó subido. Solo lo ven los administradores.`
        : `«${d.titulo}» quedó subido. Lo ve todo el equipo.`
    );
    limpiarFormulario();
    await cargar();
  } catch (e) {
    useAlert(`No se pudo subir: ${e.message}`);
  } finally {
    subiendo.value = false;
  }
}

// ----------------------------------------------------- abrir, cambiar, borrar

const abriendo = ref(null); // el id del que se esta abriendo

// La pestana se abre en el mismo clic (si se abriera despues de preguntarle a
// la API, el navegador la bloquearia como ventana emergente) y se le pone la
// direccion cuando llega el enlace.
async function abrir(documento) {
  if (abriendo.value) return;
  abriendo.value = documento.id;
  const pestana = window.open('', '_blank');
  try {
    const { url } = await cliente.value.abrir(documento.id);
    if (pestana) {
      pestana.opener = null;
      pestana.location.href = url;
    } else {
      window.location.assign(url);
    }
  } catch (e) {
    pestana?.close();
    useAlert(`No se pudo abrir: ${e.message}`);
  } finally {
    abriendo.value = null;
  }
}

const editando = ref(null); // el id del que se corrige
const confirmando = ref(null); // el id del que se va a borrar
const borrando = ref(false);
const edicion = reactive({ titulo: '', descripcion: '', paraQuien: 'equipo' });
const guardando = ref(false);

function editar(documento) {
  confirmando.value = null;
  editando.value = documento.id;
  Object.assign(edicion, {
    titulo: documento.titulo,
    descripcion: documento.descripcion || '',
    paraQuien: documento.paraQuien,
  });
}

async function guardar(documento) {
  if (guardando.value || !edicion.titulo.trim()) return;
  guardando.value = true;
  try {
    await cliente.value.cambiar(documento.id, {
      titulo: edicion.titulo.trim(),
      descripcion: edicion.descripcion.trim(),
      paraQuien: edicion.paraQuien,
    });
    editando.value = null;
    await cargar();
  } catch (e) {
    useAlert(`No se pudo guardar: ${e.message}`);
  } finally {
    guardando.value = false;
  }
}

async function borrar(documento) {
  if (borrando.value) return;
  borrando.value = true;
  try {
    await cliente.value.borrar(documento.id);
    useAlert(`«${documento.titulo}» quedó borrado.`);
    confirmando.value = null;
    await cargar();
  } catch (e) {
    useAlert(`No se pudo borrar: ${e.message}`);
  } finally {
    borrando.value = false;
  }
}

// El icono de cada clase de archivo. Va aqui y no en documentos.js: Tailwind
// solo genera las clases que ve escritas en los .vue.
const ICONOS = {
  texto: 'i-lucide-file-text',
  imagen: 'i-lucide-image',
  hoja: 'i-lucide-sheet',
  presentacion: 'i-lucide-presentation',
  otro: 'i-lucide-file',
};
const iconoDe = documento => ICONOS[claseDeArchivo(documento)];

const TARJETA =
  'px-6 py-5 rounded-xl shadow outline outline-1 outline-n-container bg-n-solid-2';
const CAMPO =
  'reset-base w-full h-9 px-3 text-sm rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-alpha-black2 text-n-slate-12 placeholder:text-n-slate-10 focus:outline-n-brand';
const ROTULO = 'block mb-1 text-xs font-medium text-n-slate-11';

// Las dos listas de la pagina. La de administradores solo se pinta para ellos
// (y a un asesor ni le llegan sus documentos).
const SECCIONES = [
  {
    clave: 'equipo',
    titulo: 'Para todo el equipo',
    icono: 'i-lucide-users-round',
    nota: 'Procedimientos, diagramas, formatos: lo que consulta cualquiera del equipo.',
    soloAdmin: false,
  },
  {
    clave: 'administradores',
    titulo: 'Solo administradores',
    icono: 'i-lucide-lock',
    nota: 'El testimonio, la ficha RUC, la partida registral. Los asesores no los ven ni pueden abrirlos.',
    soloAdmin: true,
  },
];
const secciones = computed(() =>
  SECCIONES.filter(s => !s.soloAdmin || esAdmin.value)
);
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <div
    class="w-full px-6 overflow-auto bg-n-surface-1"
    data-turuta="documentos"
  >
    <div class="max-w-3xl pb-24 mx-auto">
      <ReportHeader
        header-title="Documentos"
        header-description="Lo de la empresa, para consultarlo sin salir del CRM."
      />

      <p
        v-if="error"
        class="mb-0 text-sm text-n-ruby-11"
        :class="TARJETA"
        role="alert"
      >
        {{ error }}
      </p>

      <div
        v-else-if="!datos"
        class="flex flex-col gap-2 animate-pulse"
        :class="TARJETA"
        data-test="cargando"
      >
        <div class="w-1/2 h-4 rounded bg-n-alpha-2" />
        <div class="w-2/3 h-4 rounded bg-n-alpha-2" />
      </div>

      <template v-else>
        <!-- Subir: solo administradores -->
        <section
          v-if="esAdmin"
          class="flex flex-col gap-4 mb-6"
          :class="TARJETA"
          data-test="subir"
        >
          <div>
            <p class="mb-1 text-sm font-medium text-n-slate-12">
              Subir un documento
            </p>
            <p class="mb-0 text-sm text-n-slate-11">
              PDF, imágenes, Word, Excel o PowerPoint, de hasta
              {{ pesoLegible(datos.maxBytes) }}. Tú eliges quién lo ve.
            </p>
          </div>

          <p
            v-if="!datos.disponible"
            class="px-4 py-3 mb-0 text-sm rounded-lg bg-n-amber-2 text-n-amber-11"
            data-test="sin-almacen"
          >
            Todavía no se pueden subir documentos en esta instalación: falta
            configurar el almacén de archivos en el servidor.
          </p>

          <form v-else class="grid gap-4" @submit.prevent="subir">
            <div>
              <label :class="ROTULO" for="doc-archivo">Archivo</label>
              <input
                id="doc-archivo"
                ref="selector"
                type="file"
                class="reset-base block w-full text-sm text-n-slate-12 file:mr-3 file:h-9 file:px-3 file:rounded-lg file:border-0 file:bg-n-alpha-2 file:text-n-slate-12 file:text-sm file:cursor-pointer"
                :accept="aceptados(datos.extensiones)"
                data-test="archivo"
                @change="alElegirArchivo"
              />
              <p
                v-if="problemaDelArchivo"
                class="mt-1 mb-0 text-xs text-n-ruby-11"
                data-test="problema"
              >
                {{ problemaDelArchivo }}
              </p>
            </div>
            <div>
              <label :class="ROTULO" for="doc-titulo">Título</label>
              <input
                id="doc-titulo"
                v-model="nuevo.titulo"
                type="text"
                maxlength="120"
                placeholder="Ficha RUC, Procedimiento de visitas..."
                :class="CAMPO"
                data-test="titulo"
              />
            </div>
            <div>
              <label :class="ROTULO" for="doc-descripcion">
                Descripción (opcional)
              </label>
              <input
                id="doc-descripcion"
                v-model="nuevo.descripcion"
                type="text"
                maxlength="500"
                placeholder="De qué trata o cuándo se actualizó"
                :class="CAMPO"
                data-test="descripcion"
              />
            </div>
            <fieldset class="p-0 m-0 border-0">
              <legend :class="ROTULO">Quién lo puede ver</legend>
              <div class="flex flex-wrap gap-x-6 gap-y-2">
                <label
                  v-for="p in PARA"
                  :key="p.valor"
                  class="inline-flex items-center gap-2 mb-0 text-sm cursor-pointer text-n-slate-12"
                >
                  <input
                    v-model="nuevo.paraQuien"
                    type="radio"
                    name="doc-para-quien"
                    class="m-0"
                    :value="p.valor"
                    :data-test="`para-${p.valor}`"
                  />
                  {{ p.nombre }}
                </label>
              </div>
              <p class="mt-1 mb-0 text-xs text-n-slate-10">
                {{
                  nuevo.paraQuien === 'administradores'
                    ? 'Los asesores no lo verán en esta página ni podrán abrirlo.'
                    : 'Lo podrá abrir cualquier persona con usuario en el CRM.'
                }}
              </p>
            </fieldset>
            <div>
              <Button
                type="submit"
                label="Subir documento"
                icon="i-lucide-upload"
                :is-loading="subiendo"
                :disabled="!puedeSubir"
                data-test="boton-subir"
              />
            </div>
          </form>
        </section>

        <!-- El buscador, cuando ya hay unos cuantos -->
        <div v-if="total > 6" class="mb-4">
          <input
            v-model="buscado"
            type="search"
            placeholder="Buscar por título o nombre del archivo"
            aria-label="Buscar un documento"
            :class="CAMPO"
            data-test="buscar"
          />
        </div>

        <section
          v-for="s in secciones"
          :key="s.clave"
          class="mb-6"
          :class="TARJETA"
          :data-test="`lista-${s.clave}`"
        >
          <div class="flex items-start gap-2 mb-3">
            <Icon
              :icon="s.icono"
              class="flex-none mt-0.5 size-4 text-n-slate-11"
            />
            <div class="min-w-0">
              <p class="mb-0.5 text-sm font-medium text-n-slate-12">
                {{ s.titulo }}
                <span class="font-normal text-n-slate-10">
                  · {{ listas[s.clave].length }}
                </span>
              </p>
              <p class="mb-0 text-xs text-n-slate-11">{{ s.nota }}</p>
            </div>
          </div>

          <p
            v-if="!listas[s.clave].length"
            class="py-4 mb-0 text-sm text-center text-n-slate-10"
            data-test="vacia"
          >
            <template v-if="buscado.trim()">Ninguno con ese texto.</template>
            <template v-else-if="esAdmin">
              Todavía no hay ninguno. Súbelo con el formulario de arriba.
            </template>
            <template v-else>
              Todavía no hay ninguno. Los sube un administrador.
            </template>
          </p>

          <ul v-else class="flex flex-col gap-2 p-0 m-0 list-none">
            <li
              v-for="d in listas[s.clave]"
              :key="d.id"
              class="px-3 py-2.5 rounded-lg outline outline-1 -outline-offset-1 outline-n-weak bg-n-solid-1"
              :data-documento="d.id"
            >
              <!-- Corregirlo: titulo, descripcion y quien lo ve -->
              <form
                v-if="editando === d.id"
                class="grid gap-3"
                data-test="edicion"
                @submit.prevent="guardar(d)"
              >
                <div>
                  <label :class="ROTULO" :for="`ed-titulo-${d.id}`">
                    Título
                  </label>
                  <input
                    :id="`ed-titulo-${d.id}`"
                    v-model="edicion.titulo"
                    type="text"
                    maxlength="120"
                    :class="CAMPO"
                    data-test="ed-titulo"
                  />
                </div>
                <div>
                  <label :class="ROTULO" :for="`ed-descripcion-${d.id}`">
                    Descripción (opcional)
                  </label>
                  <input
                    :id="`ed-descripcion-${d.id}`"
                    v-model="edicion.descripcion"
                    type="text"
                    maxlength="500"
                    :class="CAMPO"
                    data-test="ed-descripcion"
                  />
                </div>
                <div class="flex flex-wrap gap-x-6 gap-y-2">
                  <label
                    v-for="p in PARA"
                    :key="p.valor"
                    class="inline-flex items-center gap-2 mb-0 text-sm cursor-pointer text-n-slate-12"
                  >
                    <input
                      v-model="edicion.paraQuien"
                      type="radio"
                      class="m-0"
                      :name="`ed-para-${d.id}`"
                      :value="p.valor"
                      :data-test="`ed-para-${p.valor}`"
                    />
                    {{ p.nombre }}
                  </label>
                </div>
                <div class="flex items-center gap-3">
                  <Button
                    type="submit"
                    label="Guardar"
                    size="sm"
                    :is-loading="guardando"
                    :disabled="!edicion.titulo.trim()"
                  />
                  <Button
                    label="Cancelar"
                    variant="ghost"
                    color="slate"
                    size="sm"
                    @click="editando = null"
                  />
                </div>
              </form>

              <div v-else class="flex items-start gap-3">
                <span
                  class="grid flex-none rounded-lg size-9 place-items-center bg-n-alpha-2 text-n-slate-11"
                >
                  <Icon :icon="iconoDe(d)" class="size-4" />
                </span>
                <div class="flex-1 min-w-0">
                  <p
                    class="mb-0 text-sm font-medium break-words text-n-slate-12"
                  >
                    {{ d.titulo }}
                  </p>
                  <p
                    v-if="d.descripcion"
                    class="mb-0 text-sm break-words text-n-slate-11"
                  >
                    {{ d.descripcion }}
                  </p>
                  <p class="mb-0 text-xs break-words text-n-slate-10">
                    {{ pieDe(d) }}
                  </p>

                  <p
                    v-if="confirmando === d.id"
                    class="flex flex-wrap items-center gap-3 mt-2 mb-0 text-sm text-n-slate-11"
                    data-test="confirmar-borrado"
                  >
                    Se borra el documento y su archivo. No se puede deshacer.
                    <Button
                      label="Sí, borrar"
                      color="ruby"
                      size="sm"
                      :is-loading="borrando"
                      @click="borrar(d)"
                    />
                    <Button
                      label="Cancelar"
                      variant="ghost"
                      color="slate"
                      size="sm"
                      @click="confirmando = null"
                    />
                  </p>
                </div>
                <div class="flex items-center flex-none gap-1.5">
                  <Button
                    label="Abrir"
                    icon="i-lucide-external-link"
                    size="sm"
                    :is-loading="abriendo === d.id"
                    data-test="abrir"
                    @click="abrir(d)"
                  />
                  <template v-if="esAdmin">
                    <Button
                      icon="i-lucide-pencil"
                      variant="faded"
                      color="slate"
                      size="sm"
                      title="Corregir el título, la descripción o quién lo ve"
                      aria-label="Corregir"
                      data-test="editar"
                      @click="editar(d)"
                    />
                    <Button
                      icon="i-lucide-trash-2"
                      variant="faded"
                      color="ruby"
                      size="sm"
                      title="Borrar"
                      aria-label="Borrar"
                      data-test="borrar"
                      @click="confirmando = d.id"
                    />
                  </template>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <p class="mb-0 text-xs text-n-slate-10">
          Al pulsar «Abrir», el CRM comprueba que puedes ver ese documento y lo
          abre en otra pestaña con un enlace que deja de valer a los cinco
          minutos.
        </p>
      </template>
    </div>
  </div>
</template>
