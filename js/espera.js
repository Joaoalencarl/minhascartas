/** Espera cancelável por AbortSignal. */
export function esperar(ms, signal) {
  return new Promise((resolver, rejeitar) => {
    if (signal?.aborted) return rejeitar(signal.reason);
    const aoCancelar = () => {
      clearTimeout(timer);
      rejeitar(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', aoCancelar);
      resolver();
    }, ms);
    signal?.addEventListener('abort', aoCancelar, { once: true });
  });
}
