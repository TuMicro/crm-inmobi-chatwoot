<script>
import { useAlert } from 'dashboard/composables';
import Spinner from 'shared/components/Spinner.vue';
// [turuta] Un video (o una foto) que pesa mas de lo que deja WhatsApp no se
// sube tal cual, que fallaba: lo comprime nuestra API. Ver turuta/adjuntos.js.
import { leadAppConfig } from 'dashboard/turuta/leadApp';
import {
  pesaDeMas,
  prepararEnLaApi,
  problemaAlPreparar,
  sePrepara,
  textoDeAvance,
} from 'dashboard/turuta/adjuntos';
export default {
  components: {
    Spinner,
  },
  props: {
    initialFileName: {
      type: String,
      default: '',
    },
  },
  emits: ['update:modelValue'],
  data() {
    return {
      uploadState: 'idle',
      label: this.$t('AUTOMATION.ATTACHMENT.LABEL_IDLE'),
    };
  },
  mounted() {
    if (this.initialFileName) {
      this.label = this.initialFileName;
      this.uploadState = 'uploaded';
    }
    // [turuta] La direccion de nuestra API llega con las Dashboard Apps, que
    // Chatwoot solo carga al abrir un chat: aqui se piden si faltan.
    if (!(this.$store.getters['dashboardApps/getRecords'] || []).length) {
      this.$store.dispatch('dashboardApps/get');
    }
  },
  methods: {
    async onChangeFile(event) {
      this.uploadState = 'processing';
      this.label = this.$t('AUTOMATION.ATTACHMENT.LABEL_UPLOADING');
      try {
        const file = event.target.files[0];
        const id =
          (await this.turutaPreparar(file)) ??
          (await this.$store.dispatch('automations/uploadAttachment', file));
        this.$emit('update:modelValue', [id]);
        this.uploadState = 'uploaded';
        this.label = this.$t('AUTOMATION.ATTACHMENT.LABEL_UPLOADED');
      } catch (error) {
        this.uploadState = 'failed';
        this.label = this.$t('AUTOMATION.ATTACHMENT.LABEL_UPLOAD_FAILED');
        // [turuta] Si el motivo es nuestro (dura demasiado, pesa mas de
        // 2 GB), se dice ese y no «inténtelo de nuevo».
        useAlert(
          error?.turuta
            ? error.message
            : this.$t('AUTOMATION.ATTACHMENT.UPLOAD_ERROR')
        );
      }
    },
    // [turuta] Devuelve el blob de un video o una foto que pesaba de mas, ya
    // comprimido y subido por nuestra API; o null si no hace falta y sigue el
    // camino de siempre.
    async turutaPreparar(file) {
      const config = leadAppConfig(
        this.$store.getters['dashboardApps/getRecords']
      );
      if (!config || !file || !sePrepara(file) || !pesaDeMas(file)) return null;
      const problema = problemaAlPreparar(file);
      if (problema) throw Object.assign(new Error(problema), { turuta: true });
      try {
        const { promesa } = prepararEnLaApi(
          config,
          this.$store.getters.getCurrentAccountId,
          file,
          avance => {
            this.label = textoDeAvance(avance);
          }
        );
        // En una macro va un solo video: uno que dura demasiado no se parte,
        // la API lo rechaza con el motivo.
        return (await promesa).partes[0].blobId;
      } catch (e) {
        throw Object.assign(
          new Error(`No se pudo preparar «${file.name}»: ${e.message}`),
          { turuta: true }
        );
      }
    },
  },
};
</script>

<template>
  <label class="input-wrapper" :class="uploadState">
    <input
      v-if="uploadState !== 'processing'"
      type="file"
      name="attachment"
      :class="uploadState === 'processing' ? 'disabled' : ''"
      @change="onChangeFile"
    />
    <Spinner v-if="uploadState === 'processing'" />
    <fluent-icon v-if="uploadState === 'idle'" icon="file-upload" />
    <fluent-icon
      v-if="uploadState === 'uploaded'"
      icon="checkmark-circle"
      type="outline"
      class="success-icon"
    />
    <fluent-icon
      v-if="uploadState === 'failed'"
      icon="dismiss-circle"
      type="outline"
      class="error-icon"
    />
    <p class="file-button">{{ label }}</p>
  </label>
</template>

<style scoped>
input[type='file'] {
  @apply hidden;
}
.input-wrapper {
  @apply flex h-8 bg-n-background py-1 px-2 items-center text-xs cursor-pointer rounded-lg border border-dashed border-n-strong;
}
.success-icon {
  @apply text-n-teal-9 mr-2;
}
.error-icon {
  @apply text-n-ruby-9 mr-2;
}

.processing {
  @apply cursor-not-allowed opacity-90;
}
.file-button {
  @apply whitespace-nowrap overflow-hidden text-ellipsis w-full mb-0;
}
</style>
