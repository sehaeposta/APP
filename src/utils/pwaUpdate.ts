import { registerSW } from 'virtual:pwa-register';

type UpdateListener = (needRefresh: boolean) => void;

let needRefreshState = false;
let updateServiceWorkerFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const updateListeners = new Set<UpdateListener>();

export function initPwaUpdates(): void {
  if (updateServiceWorkerFn) return;
  updateServiceWorkerFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefreshState = true;
      updateListeners.forEach((listener) => listener(true));
    },
  });
}

export function subscribePwaUpdate(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  listener(needRefreshState);
  return () => {
    updateListeners.delete(listener);
  };
}

export function dismissPwaUpdate(): void {
  needRefreshState = false;
  updateListeners.forEach((listener) => listener(false));
}

export async function applyPwaUpdate(): Promise<void> {
  needRefreshState = false;
  updateListeners.forEach((listener) => listener(false));
  if (updateServiceWorkerFn) {
    await updateServiceWorkerFn(true);
  } else {
    window.location.reload();
  }
}
