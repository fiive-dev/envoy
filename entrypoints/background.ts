export default defineBackground(() => {
  // Stateless on purpose: Firefox runs this as an event page and Chrome as a
  // service worker, and both unload it when idle. Keep state in storage.
});
