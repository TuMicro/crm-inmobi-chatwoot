<script setup>
// [turuta] Ajustes → "Calendario" (cada persona del equipo, no solo el
// administrador): conectar SU cuenta de Google para que sus visitas se pongan
// tambien en su Google Calendar (docs/18 del repo crm-inmobi).
//
// Conectar es salir a la pantalla de Google y volver: nuestra API da la
// direccion, Google devuelve a nuestra API y ella a esta pagina con
// ?calendario=conectado (o =error). El CRM crea un calendario propio,
// "Visitas · <empresa>", y solo puede tocar ese.
//
// Aparte, quien quiera puede pedir que la Agenda le ensene todos sus eventos
// de Google Calendar: los de los calendarios que tiene marcados ahi (21/12).
// Es otra vuelta por Google, que le pide dos permisos mas, de solo lectura
// (ver sus eventos y ver su lista de calendarios). Solo se ofrece donde la
// instalacion lo tiene encendido (`estado.ofreceTodo`).
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore, useMapGetter } from 'dashboard/composables/store';
import { useAlert } from 'dashboard/composables';
import Button from 'dashboard/components-next/button/Button.vue';
import Icon from 'dashboard/components-next/icon/Icon.vue';
import ReportHeader from 'dashboard/routes/dashboard/settings/reports/components/ReportHeader.vue';
import { leadAppConfig } from './leadApp';
import Input from 'dashboard/components-next/input/Input.vue';
import { avisoDeVuelta, correosDe, errorDeInvitados } from './calendario';

const route = useRoute();
const router = useRouter();
const store = useStore();
const apps = useMapGetter('dashboardApps/getRecords');
const currentUser = useMapGetter('getCurrentUser');
const rol = useMapGetter('getCurrentRole');
const config = computed(() => leadAppConfig(apps.value));

const estado = ref(null); // respuesta de /dashboard-app/calendar
const error = ref('');
const ocupado = ref(false); // saliendo a Google o desconectando
const confirmando = ref(false); // "Desconectar" pide un segundo clic
// Al conectar por primera vez: la casilla de "ver todos mis eventos". Sin
// marcar de entrada: son permisos de mas y lo decide cada uno.
const conTodo = ref(false);

// "Copia de todas las visitas" (solo administradores): los correos que
// reciben la invitacion de cada visita de la empresa, la lleve quien la lleve.
const esAdmin = computed(() => rol.value === 'administrator');
const copia = ref('');
const guardandoCopia = ref(false);
const errorCopia = computed(() => errorDeInvitados(copia.value));
const copiaCambiada = computed(
  () =>
    correosDe(copia.value).correos.join(',') !==
    (estado.value?.copia || []).join(',')
);
watch(estado, e => {
  copia.value = (e?.copia || []).join(', ');
});

const quien = computed(() =>
  new URLSearchParams({
    accountId: String(route.params.accountId),
    userId: String(currentUser.value?.id || ''),
  }).toString()
);

async function pedir(path, init = {}) {
  const cfg = config.value;
  if (!cfg) throw new Error('No se pudo leer la configuración del CRM.');
  const r = await fetch(cfg.api + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(cuerpo.message || 'No se pudo completar.');
  return cuerpo;
}

async function cargar() {
  if (!config.value || !currentUser.value?.id) return;
  try {
    estado.value = await pedir(`/dashboard-app/calendar?${quien.value}`);
    error.value = '';
  } catch (e) {
    error.value = e.message;
  }
}

// `todo`: pedirle a Google, ademas, permiso para ver los eventos de sus
// calendarios. Quien ya lo tenia lo conserva al reconectar.
async function conectar({ todo = false } = {}) {
  if (ocupado.value) return;
  ocupado.value = true;
  try {
    const r = await pedir('/dashboard-app/calendar/connect', {
      method: 'POST',
      body: JSON.stringify({
        accountId: Number(route.params.accountId),
        userId: currentUser.value?.id,
        userName: currentUser.value?.name || '',
        todo: !!todo,
      }),
    });
    // Se sale de la pagina: Google devuelve aqui mismo al terminar.
    window.location.assign(r.url);
  } catch (e) {
    useAlert(`No se pudo abrir Google: ${e.message}`);
    ocupado.value = false;
  }
}

async function desconectar() {
  if (ocupado.value) return;
  ocupado.value = true;
  try {
    await pedir(`/dashboard-app/calendar?${quien.value}`, { method: 'DELETE' });
    useAlert('Tu Google Calendar quedó desconectado.');
    confirmando.value = false;
    await cargar();
  } catch (e) {
    useAlert(`No se pudo desconectar: ${e.message}`);
  } finally {
    ocupado.value = false;
  }
}

async function dejarDeVerTodo() {
  if (ocupado.value) return;
  ocupado.value = true;
  try {
    await pedir(`/dashboard-app/calendar/todo?${quien.value}`, {
      method: 'DELETE',
    });
    useAlert('Listo: la Agenda ya no enseña tus otros calendarios.');
    await cargar();
  } catch (e) {
    useAlert(`No se pudo cambiar: ${e.message}`);
  } finally {
    ocupado.value = false;
  }
}

async function guardarCopia() {
  if (errorCopia.value || guardandoCopia.value) return;
  guardandoCopia.value = true;
  try {
    const r = await pedir('/dashboard-app/calendar/copy', {
      method: 'PUT',
      body: JSON.stringify({
        accountId: Number(route.params.accountId),
        correos: correosDe(copia.value).correos,
      }),
    });
    estado.value = { ...estado.value, copia: r.copia };
    useAlert(
      r.copia.length
        ? `Guardado: ${r.copia.join(', ')} recibirá todas las visitas.`
        : 'Guardado: nadie recibe copia de todas las visitas.'
    );
  } catch (e) {
    useAlert(`No se pudo guardar: ${e.message}`);
  } finally {
    guardandoCopia.value = false;
  }
}

onMounted(() => {
  if (!(apps.value || []).length) store.dispatch('dashboardApps/get');
  // La vuelta de Google: se dice que paso y se limpia la direccion, para que
  // recargar la pagina no repita el aviso.
  const aviso = avisoDeVuelta(route.query);
  if (aviso) {
    useAlert(aviso.texto);
    router.replace({ query: {} });
  }
  cargar();
});

// La configuracion (la Dashboard App) y el usuario pueden llegar despues de
// montar la pagina, si se entra por la direccion.
watch([config, () => currentUser.value?.id], () => {
  if (!estado.value) cargar();
});

const TARJETA =
  'px-6 py-5 rounded-xl shadow outline outline-1 outline-n-container bg-n-solid-2';
</script>

<template>
  <!-- eslint-disable vue/no-bare-strings-in-template, @intlify/vue-i18n/no-raw-text -->
  <!-- [turuta] Textos en español a propósito: la página es nuestra y no pasa por el i18n de Chatwoot -->
  <div
    class="w-full px-6 overflow-auto bg-n-surface-1"
    data-turuta="calendario"
  >
    <div class="max-w-3xl pb-24 mx-auto">
      <ReportHeader
        header-title="Calendario"
        header-description="Tus visitas, también en tu Google Calendar."
      />

      <section class="flex flex-col gap-5" :class="TARJETA">
        <p v-if="error" class="mb-0 text-sm text-n-ruby-11">{{ error }}</p>

        <div v-else-if="!estado" class="flex flex-col gap-2 animate-pulse">
          <div class="w-1/2 h-4 rounded bg-n-alpha-2" />
          <div class="w-2/3 h-4 rounded bg-n-alpha-2" />
        </div>

        <p v-else-if="!estado.configurado" class="mb-0 text-sm text-n-slate-11">
          Todavía no está disponible en esta instalación: falta activar la
          conexión con Google en el servidor.
        </p>

        <template v-else-if="estado.conectado">
          <div
            v-if="estado.roto"
            class="flex gap-3 px-4 py-3 text-sm rounded-lg bg-n-amber-2 text-n-amber-11"
          >
            <Icon
              icon="i-lucide-triangle-alert"
              class="flex-none mt-0.5 size-4"
            />
            <div>
              <p class="mb-1 font-medium">Google dejó de aceptar la conexión</p>
              <p class="mb-0">
                {{ estado.error || 'Se revocó o caducó.' }} Tus visitas no se
                están poniendo en tu calendario. Vuelve a conectar la cuenta.
              </p>
            </div>
          </div>
          <div v-else class="flex items-start gap-3">
            <Icon
              icon="i-lucide-calendar-check"
              class="flex-none mt-0.5 size-5 text-n-teal-10"
            />
            <div class="min-w-0">
              <p class="mb-1 text-sm font-medium text-n-slate-12">
                Conectado con {{ estado.correo }}
              </p>
              <p class="mb-0 text-sm text-n-slate-11">
                Tus visitas están en el calendario «{{ estado.calendario }}» de
                esa cuenta.
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <Button
              v-if="estado.roto"
              label="Volver a conectar"
              icon="i-lucide-refresh-cw"
              :is-loading="ocupado"
              data-test="reconectar"
              @click="conectar({ todo: estado.todo })"
            />
            <template v-if="confirmando">
              <span class="text-sm text-n-slate-11">
                Las visitas que ya están en tu calendario se quedan, pero dejan
                de actualizarse.
              </span>
              <Button
                label="Sí, desconectar"
                color="ruby"
                size="sm"
                :is-loading="ocupado"
                @click="desconectar"
              />
              <Button
                label="Cancelar"
                variant="ghost"
                color="slate"
                size="sm"
                @click="confirmando = false"
              />
            </template>
            <Button
              v-else
              label="Desconectar"
              icon="i-lucide-unplug"
              variant="faded"
              color="slate"
              :disabled="ocupado"
              @click="confirmando = true"
            />
          </div>
        </template>

        <template v-else>
          <p class="mb-0 text-sm text-n-slate-11">
            Conecta tu cuenta de Google y cada visita que agendes, o que te
            toque como asesor, aparece también en tu Google Calendar, con el
            aviso en el celular.
          </p>
          <label
            v-if="estado.ofreceTodo"
            class="flex items-start gap-2 mb-0 text-sm cursor-pointer text-n-slate-12"
          >
            <input
              v-model="conTodo"
              type="checkbox"
              class="m-0 mt-0.5"
              data-test="casilla-todo"
            />
            <span>
              Ver también en la Agenda todos mis eventos de Google Calendar
              <span class="block text-xs text-n-slate-11">
                Google te pedirá permiso para ver tus eventos y la lista de tus
                calendarios. El CRM no puede cambiarlos ni borrarlos, y solo los
                ves tú.
              </span>
            </span>
          </label>
          <div>
            <Button
              label="Conectar con Google"
              icon="i-lucide-calendar-plus"
              :is-loading="ocupado"
              data-test="conectar"
              @click="conectar({ todo: conTodo })"
            />
          </div>
        </template>
      </section>

      <!-- Su calendario principal en la Agenda: una opcion de cada persona -->
      <section
        v-if="
          estado &&
          estado.configurado &&
          estado.conectado &&
          !estado.roto &&
          (estado.ofreceTodo || estado.todo)
        "
        class="flex flex-col gap-3 mt-6"
        :class="TARJETA"
        data-turuta="calendario-todo"
      >
        <div>
          <p class="mb-1 text-sm font-medium text-n-slate-12">
            Tus otros eventos en la Agenda
          </p>
          <p v-if="estado.todo" class="mb-0 text-sm text-n-slate-11">
            La Agenda te enseña también los eventos de los calendarios que
            tienes marcados en tu Google Calendar ({{ estado.correo }}). Solo
            los ves tú, y el CRM no puede cambiarlos.
          </p>
          <p v-else class="mb-0 text-sm text-n-slate-11">
            Ahora la Agenda te enseña tus visitas y lo que anotes en el
            calendario «{{ estado.calendario }}». Si quieres ver también tus
            reuniones y citas de siempre, actívalo: Google te pedirá permiso
            para ver tus eventos y la lista de tus calendarios. Es solo de
            lectura, y solo los ves tú.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <Button
            v-if="estado.todo"
            label="Dejar de verlos"
            variant="faded"
            color="slate"
            :is-loading="ocupado"
            data-test="dejar-todo"
            @click="dejarDeVerTodo"
          />
          <Button
            v-else
            label="Ver todos mis eventos de Google Calendar"
            icon="i-lucide-eye"
            :is-loading="ocupado"
            data-test="activar-todo"
            @click="conectar({ todo: true })"
          />
        </div>
        <p v-if="estado.todo" class="mb-0 text-xs text-n-slate-11">
          Al dejar de verlos el CRM deja de leerlos en ese momento. Para que
          Google retire el permiso de tu cuenta, desconecta y vuelve a conectar.
        </p>
      </section>

      <section
        v-if="estado && estado.configurado && esAdmin"
        class="flex flex-col gap-3 mt-6"
        :class="TARJETA"
        data-turuta="calendario-copia"
      >
        <div>
          <p class="mb-1 text-sm font-medium text-n-slate-12">
            Copia de todas las visitas
          </p>
          <p class="mb-0 text-sm text-n-slate-11">
            Estos correos reciben la invitación de cada visita que se agende en
            la empresa, la lleve quien la lleve. Si una visita no queda en el
            calendario de nadie y uno de estos correos tiene su calendario
            conectado aquí, va directamente al suyo. Solo lo ven los
            administradores.
          </p>
        </div>
        <form
          class="flex flex-wrap items-end gap-3"
          @submit.prevent="guardarCopia"
        >
          <div class="min-w-0 grow basis-64">
            <Input
              v-model="copia"
              label="Correos"
              placeholder="gerencia@empresa.com"
              :message-type="errorCopia ? 'error' : 'info'"
            />
          </div>
          <Button
            type="submit"
            label="Guardar"
            variant="faded"
            color="slate"
            :is-loading="guardandoCopia"
            :disabled="!!errorCopia || !copiaCambiada"
          />
        </form>
        <!-- La ayuda, aqui y no en `message` del Input: ese va en una sola
             linea y un texto largo se sale de la tarjeta o se corta -->
        <p
          class="mb-0 text-xs"
          :class="errorCopia ? 'text-n-ruby-9' : 'text-n-slate-11'"
          data-turuta="ayuda-copia"
        >
          {{
            errorCopia ||
            'Separados por comas. Las visitas ya agendadas que aún no han pasado también se ponen al día.'
          }}
        </p>
      </section>

      <section
        v-if="estado && estado.configurado"
        class="mt-6 text-sm text-n-slate-11"
        :class="TARJETA"
      >
        <p class="mb-2 font-medium text-n-slate-12">Cómo funciona</p>
        <ul class="flex flex-col gap-1.5 mb-0 list-disc ltr:pl-5 rtl:pr-5">
          <li>
            Cada persona conecta su propia cuenta. La visita va al calendario
            del asesor asignado al lead; si él no lo tiene conectado, al de
            quien la agenda.
          </li>
          <li>
            Dura siempre una hora, con la dirección, los datos del lead y el
            enlace a su chat.
          </li>
          <li>
            Al agendar puedes invitar a otros correos: les llega la invitación
            de Google, y también el cambio de hora o la cancelación.
          </li>
          <li>
            Si la visita cambia, se quita o el lead pasa a otro asesor, el
            calendario se pone al día solo.
          </li>
          <li>
            Va en un solo sentido: lo que muevas o borres en Google Calendar no
            cambia la visita en el CRM.
          </li>
          <li>
            El CRM crea un calendario aparte y solo puede ver ese: no lee el
            resto de tu agenda ni tu correo.
            <template v-if="estado.ofreceTodo || estado.todo">
              Solo si activas «Ver todos mis eventos de Google Calendar» lee,
              además, los eventos de los calendarios que tienes marcados ahí,
              sin poder cambiarlos.
            </template>
          </li>
          <li>
            Lo que anotes tú en ese calendario desde Google Calendar se ve
            también en la Agenda del CRM. Solo lo ves tú.
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
