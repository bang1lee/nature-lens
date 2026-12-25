type AmbientSensor = {
  readonly illuminance: number | null;
  addEventListener: (type: 'reading' | 'error', listener: EventListener) => void;
  removeEventListener: (type: 'reading' | 'error', listener: EventListener) => void;
  start: () => void;
  stop: () => void;
};

type AmbientLightEnvironment = {
  readonly isSecureContext: boolean;
  readonly AmbientLightSensor?: new () => AmbientSensor;
};

export type AmbientLightResult =
  | { status: 'success'; lux: number }
  | { status: 'unavailable' | 'denied' | 'error' | 'timeout' };

function browserEnvironment(): AmbientLightEnvironment {
  return typeof window === 'undefined'
    ? { isSecureContext: false }
    : (window as unknown as AmbientLightEnvironment);
}

export function ambientLightAvailable(environment = browserEnvironment()): boolean {
  return environment.isSecureContext && typeof environment.AmbientLightSensor === 'function';
}

function sensorFailure(value: unknown): AmbientLightResult {
  const error = (value as { error?: unknown } | null)?.error ?? value;
  const name = (error as { name?: unknown } | null)?.name;
  return { status: name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error' };
}

/** Read at most one hardware value. The returned function cancels without reporting. */
export function readAmbientLightOnce(
  report: (result: AmbientLightResult) => void,
  environment = browserEnvironment(),
): () => void {
  const Sensor = environment.AmbientLightSensor;
  if (!ambientLightAvailable(environment) || !Sensor) {
    report({ status: 'unavailable' });
    return () => {};
  }

  let sensor: AmbientSensor | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    if (timer !== undefined) clearTimeout(timer);
    if (sensor) {
      sensor.removeEventListener('reading', onReading);
      sensor.removeEventListener('error', onError);
      try { sensor.stop(); } catch { /* A failed sensor may already be stopped. */ }
    }
  };
  const finish = (result: AmbientLightResult) => {
    if (finished) return;
    cleanup();
    report(result);
  };
  const onReading: EventListener = () => {
    const lux = sensor?.illuminance;
    finish(typeof lux === 'number' && Number.isFinite(lux) && lux >= 0
      ? { status: 'success', lux }
      : { status: 'error' });
  };
  const onError: EventListener = (event) => finish(sensorFailure(event));

  try {
    sensor = new Sensor();
    sensor.addEventListener('reading', onReading);
    sensor.addEventListener('error', onError);
    timer = setTimeout(() => finish({ status: 'timeout' }), 8_000);
    sensor.start();
  } catch (error) {
    finish(sensorFailure(error));
  }
  return cleanup;
}
