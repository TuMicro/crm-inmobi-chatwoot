// [turuta] Lo que ReplyBox hace con los adjuntos que prepara nuestra API: las
// partes de un video largo salen por WhatsApp de una en una y diciendo cual
// es cada una, y lo que acaba de comprimirse mientras se atiende otro chat
// espera en el suyo. Ver turuta/adjuntos.js.
import { shallowMount } from '@vue/test-utils';
import { REPLY_EDITOR_MODES } from 'dashboard/components/widgets/WootWriter/constants';
import { nextTick } from 'vue';
import { createStore } from 'vuex';
import { adjuntoDeBlob } from 'dashboard/turuta/adjuntos';
import ReplyBox from '../ReplyBox.vue';

const CHAT = {
  id: 1,
  inbox_id: 1,
  can_reply: true,
  status: 'open',
  meta: { sender: { id: 2 } },
  messages: [],
};

const montar = ({ inbox = { channel_type: 'Channel::Whatsapp' } } = {}) => {
  const enviados = [];
  // Cada envio se queda esperando hasta que la prueba lo suelta.
  const pendientes = [];
  const enviar = accion => (_contexto, payload) => {
    enviados.push({ accion, payload });
    return new Promise(resolve => {
      pendientes.push(resolve);
    });
  };
  const store = createStore({
    state: { chat: { ...CHAT } },
    mutations: {
      selectChat: (s, c) => {
        s.chat = c;
      },
    },
    actions: {
      'draftMessages/setReplyEditorMode': () => {},
      'draftMessages/set': () => {},
      'draftMessages/delete': () => {},
      createPendingMessageAndSend: enviar('createPendingMessageAndSend'),
      turutaCrearMensajeYEsperar: enviar('turutaCrearMensajeYEsperar'),
    },
    getters: {
      getSelectedChat: s => s.chat,
      getCurrentUser: () => ({ id: 7, name: 'Agent', accounts: [] }),
      getCurrentAccountId: () => 1,
      getMessageSignature: () => '',
      getUISettings: () => ({}),
      getLastEmailInSelectedChat: () => null,
      'globalConfig/get': () => ({}),
      'globalConfig/isMetaMessageSendingDisabled': () => false,
      'inboxes/getInbox': () => inboxId => ({ id: inboxId, ...inbox }),
      'inboxes/getWhatsAppTemplates': () => () => [],
      'contacts/getContact': () => () => ({}),
      'draftMessages/get': () => () => '',
      'draftMessages/getReplyEditorMode': () => REPLY_EDITOR_MODES.REPLY,
      'accounts/isFeatureEnabledonAccount': () => () => false,
      'accounts/getAccount': () => () => ({}),
      'portals/allPortals': () => [],
      'integrations/getUIFlags': () => ({ isFetching: false }),
    },
  });
  const wrapper = shallowMount(ReplyBox, {
    global: {
      plugins: [store],
      mocks: { $t: key => key },
      stubs: { transition: false },
    },
  });
  return { wrapper, store, enviados, pendientes };
};

const parte = (n, de) => ({
  blobId: `blob-${n}`,
  nombre: `tour (parte ${n} de ${de}).mp4`,
  bytes: 15 * 1024 * 1024,
  contentType: 'video/mp4',
  parte: n,
  de,
});

const vaciar = async () => {
  await Promise.resolve();
  await nextTick();
};

describe('ReplyBox, con adjuntos preparados por nuestra API', () => {
  it('por WhatsApp, cada parte de un video largo va en su mensaje y dice cual es', () => {
    const { wrapper } = montar();
    [1, 2, 3].forEach(n => wrapper.vm.turutaAdjuntarBlob(parte(n, 3)));
    const mensajes = wrapper.vm.getMultipleMessagesPayload('Te paso la visita');
    expect(mensajes.map(m => m.files)).toEqual([
      ['blob-1'],
      ['blob-2'],
      ['blob-3'],
    ]);
    // Lo escrito, solo en el primero; la parte, en todos.
    expect(mensajes.map(m => m.message)).toEqual([
      'Te paso la visita\n\nParte 1 de 3',
      'Parte 2 de 3',
      'Parte 3 de 3',
    ]);
  });

  it('las partes salen de una en una: la siguiente, cuando la anterior ya esta creada', async () => {
    const { wrapper, enviados, pendientes } = montar();
    [1, 2].forEach(n => wrapper.vm.turutaAdjuntarBlob(parte(n, 2)));
    wrapper.vm.sendMessageAsMultipleMessages('');
    await vaciar();
    expect(enviados.map(e => [e.accion, e.payload.message])).toEqual([
      ['turutaCrearMensajeYEsperar', 'Parte 1 de 2'],
    ]);
    pendientes[0]();
    await vaciar();
    await vaciar();
    expect(enviados.map(e => e.payload.message)).toEqual([
      'Parte 1 de 2',
      'Parte 2 de 2',
    ]);
  });

  it('sin partes, todo sale como siempre: a la vez y sin pie añadido', async () => {
    const { wrapper, enviados } = montar();
    ['a', 'b'].forEach(id =>
      wrapper.vm.turutaAdjuntarBlob({
        blobId: id,
        nombre: `${id}.mp4`,
        bytes: 1,
        contentType: 'video/mp4',
      })
    );
    wrapper.vm.sendMessageAsMultipleMessages('Hola');
    await vaciar();
    expect(enviados.map(e => [e.accion, e.payload.message])).toEqual([
      ['createPendingMessageAndSend', 'Hola'],
      ['createPendingMessageAndSend', ''],
    ]);
  });

  it('en Instagram un adjunto no lleva pie, tampoco el de la parte', () => {
    const { wrapper } = montar({
      inbox: { channel_type: 'Channel::Instagram' },
    });
    [1, 2].forEach(n => wrapper.vm.turutaAdjuntarBlob(parte(n, 2)));
    const mensajes = wrapper.vm.getMultipleMessagesPayload('Hola');
    expect(mensajes.filter(m => m.files).map(m => m.message)).toEqual(['', '']);
  });

  it('lo que acabo de comprimirse mientras se atendia otro chat espera en el suyo', async () => {
    const { wrapper, store } = montar();
    // Se comprimio para el chat 1 mientras estaba abierto el 99.
    store.commit('selectChat', { ...CHAT, id: 99 });
    await nextTick();
    wrapper.vm.turutaListos[1] = [parte(1, 2), parte(2, 2)];
    expect(wrapper.vm.attachedFiles).toEqual([]);

    store.commit('selectChat', { ...CHAT, id: 1 });
    await nextTick();
    expect(wrapper.vm.attachedFiles).toEqual(
      [parte(1, 2), parte(2, 2)].map(p =>
        adjuntoDeBlob(p, { chatId: 1, privado: false })
      )
    );
    expect(wrapper.vm.turutaListos[1]).toBeUndefined();

    // Y no vuelven a adjuntarse al entrar otra vez.
    store.commit('selectChat', { ...CHAT, id: 99 });
    await nextTick();
    store.commit('selectChat', { ...CHAT, id: 1 });
    await nextTick();
    expect(wrapper.vm.attachedFiles).toEqual([]);
  });
});
