import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';
import ContactNotes from './ContactNotes.vue';

// [turuta] Las notas del contacto (panel del chat y vista previa del
// tablero). Desde el 21/12 (MadHouse) cada nota lleva el color de quien la
// escribio: la IA o una persona.

const despachar = vi.fn();
const NOTAS = [
  {
    id: 1,
    content: 'IA: Busca un depa de 3 dormitorios en Surco.',
    createdAt: 1766200000,
    user: { id: 9, name: 'Admin' },
  },
  {
    id: 2,
    content: 'Prefiere que lo llamen por la tarde.',
    createdAt: 1766210000,
    user: { id: 7, name: 'Ana' },
  },
  {
    id: 3,
    content: '  IA: Pidió una visita.',
    createdAt: 1766220000,
    user: { id: 9, name: 'Admin' },
  },
  {
    id: 4,
    content: 'Viene con su esposa.',
    createdAt: 1766230000,
    user: { id: 3, name: 'Luis' },
  },
];

vi.mock('dashboard/composables/store', () => ({
  useStore: () => ({ dispatch: despachar }),
  useMapGetter: nombre =>
    ({
      getCurrentUser: ref({ id: 7, name: 'Ana' }),
      'contactNotes/getUIFlags': ref({ isFetching: false }),
      'contactNotes/getAllNotesByContactId': ref(() => NOTAS),
      getSelectedChat: ref({ messages: [] }),
    })[nombre],
}));
vi.mock('dashboard/composables/useAccount', () => ({
  useAccount: () => ({ accountId: ref(1) }),
}));
vi.mock('dashboard/composables', () => ({ useAlert: vi.fn() }));
vi.mock('shared/composables/useMessageFormatter', () => ({
  useMessageFormatter: () => ({ formatMessage: t => t }),
}));

const montar = (props = {}) =>
  mount(ContactNotes, {
    props: { contactId: 512, ...props },
    global: {
      stubs: { Editor: true, Button: true, Spinner: true, 'woot-modal': true },
      directives: {
        'dompurify-html': (el, b) => {
          el.textContent = b.value;
        },
      },
    },
  });

describe('ContactNotes', () => {
  it('pide las notas de ese contacto', () => {
    montar();
    expect(despachar).toHaveBeenCalledWith('contactNotes/get', {
      contactId: 512,
    });
  });

  it('las de la IA y las de una persona van en colores distintos, y firmadas', () => {
    const w = montar();
    const filas = w.findAll('li');
    expect(filas.map(f => f.attributes('data-de'))).toEqual([
      'ia',
      'asesor',
      'ia',
      'asesor',
    ]);
    expect(filas[0].classes()).toContain('bg-n-teal-2');
    expect(filas[1].classes()).toContain('bg-n-blue-2');
    expect(filas[0].classes()).not.toContain('bg-n-blue-2');
    // La firma: «IA», «Tú» para quien mira y el nombre de los demás.
    expect(filas.map(f => f.find('span span').text())).toEqual([
      'IA',
      'Tú',
      'IA',
      'Luis',
    ]);
  });

  it('en el panel del chat la lista tiene tope de alto; en la vista previa del tablero, no', () => {
    expect(montar().find('ul').classes()).toContain('max-h-[300px]');
    expect(montar({ libre: true }).find('ul').classes()).not.toContain(
      'max-h-[300px]'
    );
  });
});
