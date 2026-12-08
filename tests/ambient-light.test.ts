import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAmbientLightOnce } from '../src/lib/ambient-light';

class FakeSensor extends EventTarget {
  static last: FakeSensor;
  illuminance: number | null = null;
  start = vi.fn();
  stop = vi.fn();

  constructor() {
    super();
    FakeSensor.last = this;
  }
}

const supported = { isSecureContext: true, AmbientLightSensor: FakeSensor };

afterEach(() => vi.useRealTimers());

describe('one-time ambient light reading', () => {
  it.each([0, 250])('accepts %s lux, stops, and ignores later events', (lux) => {
    vi.useFakeTimers();
    const result = vi.fn();
    const cancel = readAmbientLightOnce(result, supported);
    const sensor = FakeSensor.last;
    const remove = vi.spyOn(sensor, 'removeEventListener');
    expect(sensor.start).toHaveBeenCalledOnce();

    sensor.illuminance = lux;
    sensor.dispatchEvent(new Event('reading'));
    sensor.dispatchEvent(new Event('reading'));
    vi.runAllTimers();
    cancel();

    expect(result).toHaveBeenCalledExactlyOnceWith({ status: 'success', lux });
    expect(sensor.stop).toHaveBeenCalledOnce();
    expect(remove.mock.calls.map(([type]) => type)).toEqual(['reading', 'error']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports unavailable when the browser has no sensor or secure context', () => {
    const result = vi.fn();
    readAmbientLightOnce(result, { isSecureContext: true });
    readAmbientLightOnce(result, { ...supported, isSecureContext: false });
    expect(result.mock.calls).toEqual([
      [{ status: 'unavailable' }],
      [{ status: 'unavailable' }],
    ]);
  });

  it('reports a policy or permission denial during construction or start', () => {
    const result = vi.fn();
    class PolicyDenied extends FakeSensor {
      constructor() {
        super();
        throw new DOMException('blocked', 'SecurityError');
      }
    }
    class PermissionDenied extends FakeSensor {
      start = vi.fn(() => { throw new DOMException('denied', 'NotAllowedError'); });
    }
    readAmbientLightOnce(result, { ...supported, AmbientLightSensor: PolicyDenied });
    readAmbientLightOnce(result, { ...supported, AmbientLightSensor: PermissionDenied });
    expect(result.mock.calls).toEqual([[{ status: 'denied' }], [{ status: 'denied' }]]);
    expect(FakeSensor.last.stop).toHaveBeenCalledOnce();
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotReadableError', 'error'],
  ])('cleans up after a sensor %s event', (name, status) => {
    vi.useFakeTimers();
    const result = vi.fn();
    readAmbientLightOnce(result, supported);
    const sensor = FakeSensor.last;
    const event = Object.assign(new Event('error'), { error: new DOMException('failed', name) });
    sensor.dispatchEvent(event);
    vi.runAllTimers();
    expect(result).toHaveBeenCalledExactlyOnceWith({ status });
    expect(sensor.stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects an invalid reading rather than presenting it as lux', () => {
    const result = vi.fn();
    readAmbientLightOnce(result, supported);
    const sensor = FakeSensor.last;
    sensor.illuminance = Number.NaN;
    sensor.dispatchEvent(new Event('reading'));
    expect(result).toHaveBeenCalledExactlyOnceWith({ status: 'error' });
    expect(sensor.stop).toHaveBeenCalledOnce();
  });

  it('times out and stops when a sensor never reports', () => {
    vi.useFakeTimers();
    const result = vi.fn();
    readAmbientLightOnce(result, supported);
    const sensor = FakeSensor.last;
    vi.advanceTimersByTime(8_000);
    sensor.dispatchEvent(new Event('reading'));
    expect(result).toHaveBeenCalledExactlyOnceWith({ status: 'timeout' });
    expect(sensor.stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops and removes listeners without reporting when cancelled on unmount', () => {
    vi.useFakeTimers();
    const result = vi.fn();
    const cancel = readAmbientLightOnce(result, supported);
    const sensor = FakeSensor.last;
    cancel();
    cancel();
    sensor.dispatchEvent(new Event('reading'));
    vi.runAllTimers();
    expect(result).not.toHaveBeenCalled();
    expect(sensor.stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
