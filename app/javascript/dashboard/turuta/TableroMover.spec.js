import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { h } from 'vue';
import TableroMover from './TableroMover.vue';

// [turuta] Lo que el tablero pregunta al soltar una tarjeta en una etapa que
// pide un dato: la fecha y la hora de la visita, o el motivo de la perdida.

const DialogFalso = {
  props: {
    title: String,
    confirmButtonLabel: String,
    disableConfirmButton: Boolean,
    isLoading: Boolean,
    solid: Boolean,
  },
  emits: ['confirm', 'close'],
  data: () => ({ abierto: false }),
  methods: {
    open() {
      this.abierto = true;
    },
    close() {
      this.abierto = false;
      this.$emit('close');
    },
  },
  render() {
    if (!this.abierto) return null;
    return h('div', { class: 'dialogo' }, [
      h('h3', this.title),
      this.$slots.default?.(),
      h(
        'button',
        {
          class: 'confirmar',
          disabled: this.disableConfirmButton,
          // Como el de verdad: Enter en un campo manda el formulario aunque
          // el boton este apagado.
          onClick: () => this.$emit('confirm'),
        },
        this.confirmButtonLabel
      ),
    ]);
  },
};

const HoraFalsa = {
  props: { modelValue: String },
  emits: ['update:modelValue'],
  render() {
    return h('input', {
      class: 'hora',
      value: this.modelValue,
      onInput: e => this.$emit('update:modelValue', e.target.value),
    });
  },
};

const MOTIVOS = [
  { code: 'precio', name: 'Precio', requiresNote: false },
  { code: 'otro', name: 'Otro', requiresNote: true },
];
const LEAD = { id: 'a', nombre: 'María Chávez' };
const VISITA = {
  codigo: 'visita_agendada',
  nombre: 'Visita agendada',
  requiereVisita: true,
};
const PERDIDO = { codigo: 'perdido', nombre: 'Perdido', requiereMotivo: true };

const montar = (props = {}) =>
  mount(TableroMover, {
    props: { motivos: MOTIVOS, ...props },
    global: { stubs: { Dialog: DialogFalso, CampoHora: HoraFalsa } },
  });

afterEach(() => vi.useRealTimers());

describe('TableroMover', () => {
  it('va con el dialogo sin desenfoques y dice quien pasa a que etapa', async () => {
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: VISITA });
    await w.vm.$nextTick();
    expect(w.findComponent(DialogFalso).props('solid')).toBe(true);
    expect(w.find('h3').text()).toBe('María Chávez pasa a Visita agendada');
  });

  it('la visita pide fecha y hora: sin la hora no se puede agendar', async () => {
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: VISITA, direccion: 'Av. Larco 345' });
    await w.vm.$nextTick();
    expect(w.find('[data-turuta="tablero-visita"]').exists()).toBe(true);
    expect(w.find('.confirmar').text()).toBe('Agendar la visita');
    expect(w.find('.confirmar').attributes('disabled')).toBeDefined();
    // Enter en un campo, con el boton apagado: no manda nada.
    await w.find('.confirmar').trigger('click');
    expect(w.emitted('confirmar')).toBeUndefined();

    await w.find('input[type="date"]').setValue('2099-12-20');
    await w.find('.hora').setValue('10:00');
    expect(w.find('.confirmar').attributes('disabled')).toBeUndefined();
    await w.find('.confirmar').trigger('click');
    const [{ lead, etapa, datos }] = w.emitted('confirmar')[0];
    expect(lead.id).toBe('a');
    expect(etapa.codigo).toBe('visita_agendada');
    expect(datos).toEqual({
      visitAt: new Date('2099-12-20T10:00:00').toISOString(),
      // La direccion de la propiedad de interes venia propuesta.
      visitAddress: 'Av. Larco 345',
    });
  });

  it('sin direccion no la manda, y una fecha que ya paso no vale', async () => {
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: VISITA });
    await w.vm.$nextTick();
    await w.find('input[type="date"]').setValue('2020-01-01');
    await w.find('.hora').setValue('10:00');
    expect(w.text()).toContain('Esa fecha y hora ya pasaron');
    expect(w.find('.confirmar').attributes('disabled')).toBeDefined();

    await w.find('input[type="date"]').setValue('2099-01-01');
    await w.find('.confirmar').trigger('click');
    expect(w.emitted('confirmar')[0][0].datos).toEqual({
      visitAt: new Date('2099-01-01T10:00:00').toISOString(),
    });
  });

  it('la fecha viene propuesta para mañana', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: VISITA });
    await w.vm.$nextTick();
    expect(w.find('input[type="date"]').element.value).toBe('2026-12-16');
    expect(w.find('input[type="date"]').attributes('min')).toBe('2026-12-15');
  });

  it('perdido pide el motivo, y la nota si ese motivo la exige', async () => {
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: PERDIDO });
    await w.vm.$nextTick();
    expect(w.find('[data-turuta="tablero-motivo"]').exists()).toBe(true);
    expect(w.find('.confirmar').text()).toBe('Mover de etapa');
    expect(w.find('.confirmar').attributes('disabled')).toBeDefined();

    const radios = w.findAll('input[type="radio"]');
    await radios[0].setValue(true);
    expect(w.find('.confirmar').attributes('disabled')).toBeUndefined();
    await w.find('.confirmar').trigger('click');
    expect(w.emitted('confirmar')[0][0].datos).toEqual({ reason: 'precio' });

    await radios[1].setValue(true);
    expect(w.find('.confirmar').attributes('disabled')).toBeDefined();
    await w.find('textarea').setValue('  Se mudó de ciudad ');
    await w.find('.confirmar').trigger('click');
    expect(w.emitted('confirmar')[1][0].datos).toEqual({
      reason: 'otro',
      reasonNote: 'Se mudó de ciudad',
    });
  });

  it('cerrarlo sin guardar avisa de que se cancelo; cerrarlo tras guardar, no', async () => {
    const w = montar();
    w.vm.abrir({ lead: LEAD, etapa: PERDIDO });
    await w.vm.$nextTick();
    w.findComponent(DialogFalso).vm.close();
    expect(w.emitted('cancelar')).toHaveLength(1);

    w.vm.abrir({ lead: LEAD, etapa: PERDIDO });
    await w.vm.$nextTick();
    w.vm.cerrar();
    expect(w.emitted('cancelar')).toHaveLength(1);
  });

  it('mientras se guarda no manda el cambio dos veces', async () => {
    const w = montar({ guardando: true });
    w.vm.abrir({ lead: LEAD, etapa: PERDIDO });
    await w.vm.$nextTick();
    await w.findAll('input[type="radio"]')[0].setValue(true);
    await w.find('.confirmar').trigger('click');
    expect(w.emitted('confirmar')).toBeUndefined();
  });
});
