export function enableCrossOriginIsolation() {
  if (
    import.meta.env.DEV ||
    globalThis.crossOriginIsolated ||
    !('serviceWorker' in navigator)
  ) {
    return;
  }

  const scope = import.meta.env.BASE_URL;
  void navigator.serviceWorker
    .register(`${scope}coi-serviceworker.js`, { scope })
    .then(() => {
      if (!navigator.serviceWorker.controller) window.location.reload();
    })
    .catch((error) => {
      console.warn('Could not enable cross-origin isolation.', error);
    });
}
