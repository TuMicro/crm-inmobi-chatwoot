import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import AtributoPropiedad from './AtributoPropiedad.vue';

// [turuta] El atributo «Propiedad de interés» de «Atributos de contacto»
// (21/12, MadHouse): con un chat abierto es la lista de propiedades, no un
// cuadro de texto libre.

const estado = reactive({ conversationId: null, lead: null });
vi.mock('../useLead', () => ({ leadActual: () => estado }));

const montar = props =>
  mount(AtributoPropiedad, {
    props: { conversationId: 40, label: 'Propiedad de interés', ...props },
    global: {
      stubs: {
        LeadPropiedad: {
          name: 'LeadPropiedad',
          props: ['lead', 'variante', 'anotado'],
          template: '<i data-test="selector" />',
        },
      },
    },
  });

describe('AtributoPropiedad', () => {
  beforeEach(() => {
    estado.conversationId = null;
    estado.lead = null;
  });

  it('con el lead del chat abierto pone la lista, con lo anotado', () => {
    estado.conversationId = 40;
    estado.lead = { found: true, id: 'lead-1', propiedad: null };
    const w = montar({ value: '  el dúplex de Barranco ' });
    const selector = w.findComponent({ name: 'LeadPropiedad' });
    expect(selector.props()).toEqual({
      lead: estado.lead,
      variante: 'lista',
      anotado: 'el dúplex de Barranco',
    });
    expect(w.find('[data-test="solo-texto"]').exists()).toBe(false);
    expect(w.text()).toContain('Propiedad de interés');
  });

  it('si el lead cargado es de otro chat, o no hay lead, solo enseña lo anotado', () => {
    estado.conversationId = 99;
    estado.lead = { found: true, id: 'lead-9', propiedad: null };
    let w = montar({ value: 'el dúplex' });
    expect(w.findComponent({ name: 'LeadPropiedad' }).exists()).toBe(false);
    expect(w.find('[data-test="solo-texto"]').text()).toBe('el dúplex');

    estado.conversationId = 40;
    estado.lead = { found: false };
    w = montar({ value: '' });
    expect(w.find('[data-test="solo-texto"]').text()).toBe('Sin propiedad');
    // En ningun caso un cuadro donde escribir.
    expect(w.find('input').exists()).toBe(false);
  });
});
