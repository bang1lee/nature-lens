/** Keep deadlines working on mobile runtimes without AbortSignal.any/timeout. */
export function withAbortDeadline(parent: AbortSignal, ms: number) {
  const controller = new AbortController();
  const abort = () => controller.abort(parent.reason);
  if (parent.aborted) abort();
  else parent.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(
    () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
    ms,
  );
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer);
      parent.removeEventListener('abort', abort);
    },
  };
}

export function throwIfRequestAborted(signal: AbortSignal) {
  if (signal.aborted) throw signal.reason ?? new DOMException('Request cancelled', 'AbortError');
}
