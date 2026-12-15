import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { h } from 'vue';
import Dialog from 'dashboard/components-next/dialog/Dialog.vue';

// [turuta] El dialogo de Chatwoot con `solid` (15/12, 4.17.1-102): fondo opaco
// y sin desenfoques, para el selector de videos. Con ellos, desplazar una
// lista larga dentro del dialogo iba a tirones en una grafica integrada.

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: clave => clave }) }));

const pasaLoDeDentro = {
  render() {
    return h('div', this.$slots.default?.());
  },
};

const montar = (props = {}) =>
  mount(Dialog, {
    props: { title: 'Videos de las propiedades', ...props },
    global: {
      stubs: {
        TeleportWithDirection: pasaLoDeDentro,
        OnClickOutside: pasaLoDeDentro,
        Button: true,
      },
    },
  });

describe('Dialog de Chatwoot, con y sin `solid`', () => {
  it('con `solid` el fondo es opaco y no hay ningun desenfoque', () => {
    const w = montar({ solid: true });
    const formulario = w.find('form').classes();
    expect(formulario).toContain('bg-n-solid-2');
    expect(formulario).not.toContain('backdrop-blur-[100px]');
    expect(formulario).not.toContain('bg-n-alpha-3');
    // La clase que le quita el desenfoque a lo de detras (dialog::backdrop).
    expect(w.find('dialog').classes()).toContain('dialog-solid');
    expect(w.html()).not.toContain('backdrop-blur');
  });

  it('sin `solid` queda como lo trae Chatwoot: los demas dialogos no cambian', () => {
    const w = montar();
    const formulario = w.find('form').classes();
    expect(formulario).toEqual(
      expect.arrayContaining(['bg-n-alpha-3', 'backdrop-blur-[100px]'])
    );
    expect(formulario).not.toContain('bg-n-solid-2');
    expect(w.find('dialog').classes()).not.toContain('dialog-solid');
  });
});
