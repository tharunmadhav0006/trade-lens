type BackHandlerFn = () => boolean;

const overlayHandlers: BackHandlerFn[] = [];

/**
 * Registers an overlay close handler (drawer, dropdown, modal).
 * Handlers execute in LIFO order (most recently opened closes first).
 */
export function registerOverlayBackHandler(handler: BackHandlerFn): () => void {
  overlayHandlers.push(handler);
  return () => {
    const idx = overlayHandlers.lastIndexOf(handler);
    if (idx !== -1) overlayHandlers.splice(idx, 1);
  };
}

/**
 * Runs the top-most active overlay back handler.
 * Returns true if an overlay handled and consumed the back press.
 */
export function tryCloseTopOverlay(): boolean {
  for (let i = overlayHandlers.length - 1; i >= 0; i--) {
    if (overlayHandlers[i]()) {
      return true;
    }
  }
  return false;
}
