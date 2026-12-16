import { describe, it, expect, vi, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { emitter } from 'shared/helpers/mitt';
import { AVISOS, EVENTO_EN_VIVO, avisarEnVivo, useEnVivo } from './enVivo';

// [turuta] Como se enteran el tablero y la agenda de que algo cambio.

afterEach(() => {
  vi.useRealTimers();
  emitter.all.clear();
});

describe('avisarEnVivo: los avisos de Chatwoot, tambien por el bus', () => {
  it('cada manejador sigue haciendo lo suyo, con sus datos, y ademas avisa', () => {
    const oidos = [];
    emitter.on(EVENTO_EN_VIVO, nombre => oidos.push(nombre));
    const original = vi.fn(() => 'lo de siempre');
    const eventos = avisarEnVivo({
      'message.created': original,
      'user:logout': vi.fn(),
    });
    expect(eventos['message.created']({ id: 9 })).toBe('lo de siempre');
    expect(original).toHaveBeenCalledWith({ id: 9 });
    expect(oidos).toEqual(['message.created']);
  });

  it('solo envuelve los avisos tras los que puede haber cambiado un lead', () => {
    const salir = vi.fn();
    const eventos = avisarEnVivo({ 'user:logout': salir });
    expect(eventos['user:logout']).toBe(salir);
    expect(AVISOS).toEqual(
      expect.arrayContaining([
        'message.created',
        'conversation.updated',
        'assignee.changed',
      ])
    );
  });

  it('si quien escucha falla, el aviso de Chatwoot no se pierde', () => {
    emitter.on(EVENTO_EN_VIVO, () => {
      throw new Error('una pagina nuestra rota');
    });
    const original = vi.fn();
    avisarEnVivo({ 'message.created': original })['message.created']({});
    expect(original).toHaveBeenCalled();
  });
});

describe('useEnVivo: cuando se vuelve a pedir', () => {
  const montar = (recargar, opciones) =>
    mount(
      defineComponent({
        setup() {
          useEnVivo(recargar, opciones);
          return () => h('div');
        },
      })
    );

  it('poco despues de un aviso, y varios seguidos cuentan como uno', async () => {
    vi.useFakeTimers();
    const recargar = vi.fn();
    const w = montar(recargar, { esperaMs: 1500, cadaMs: 60000 });
    emitter.emit(EVENTO_EN_VIVO, 'message.created');
    emitter.emit(EVENTO_EN_VIVO, 'conversation.updated');
    expect(recargar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(recargar).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it('con avisos sin parar, no mas de una lectura cada pocos segundos', async () => {
    vi.useFakeTimers();
    const recargar = vi.fn();
    const w = montar(recargar, {
      esperaMs: 1500,
      cadaMs: 60000,
      minimoMs: 5000,
    });
    // Un mensaje cada medio segundo durante doce segundos.
    for (let i = 0; i < 24; i += 1) {
      emitter.emit(EVENTO_EN_VIVO, 'message.created');
      // eslint-disable-next-line no-await-in-loop
      await vi.advanceTimersByTimeAsync(500);
    }
    // El primero se atiende al segundo y medio; despues, uno cada cinco.
    expect(recargar).toHaveBeenCalledTimes(3);
    w.unmount();
  });

  it('sin avisos, cada cierto tiempo', async () => {
    vi.useFakeTimers();
    const recargar = vi.fn();
    const w = montar(recargar, { cadaMs: 30000 });
    await vi.advanceTimersByTimeAsync(29000);
    expect(recargar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(recargar).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it('al desmontar la pagina deja de escuchar y de mirar', async () => {
    vi.useFakeTimers();
    const recargar = vi.fn();
    const w = montar(recargar, { cadaMs: 30000 });
    w.unmount();
    emitter.emit(EVENTO_EN_VIVO, 'message.created');
    await vi.advanceTimersByTimeAsync(120000);
    expect(recargar).not.toHaveBeenCalled();
  });
});
