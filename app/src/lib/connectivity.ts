/** An offline shell means the navigation failed, even on a connected network. */
export function isOffline() {
  return !navigator.onLine || document.documentElement.hasAttribute("data-offline-shell");
}
