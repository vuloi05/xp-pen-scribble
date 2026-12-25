import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaSnapshot {
  canInstall: boolean;
  updateReady: boolean;
}

const UPDATE_INTERVAL_MS = 10 * 60 * 1000;

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let updateAvailable = false;
let updateDismissed = false;
let reloading = false;
let lastCheck = 0;

let snapshot: PwaSnapshot = { canInstall: false, updateReady: false };
const listeners = new Set<() => void>();

function emit() {
  const next: PwaSnapshot = {
    canInstall: deferredPrompt !== null,
    updateReady: (waitingWorker !== null || updateAvailable) && !updateDismissed,
  };
  if (next.canInstall === snapshot.canInstall && next.updateReady === snapshot.updateReady) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

export function usePwa(): PwaSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export async function promptInstall(): Promise<void> {
  if (!deferredPrompt) return;
  const ev = deferredPrompt;
  try {
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt = null;
      emit();
    }
  } catch {
    // Người dùng đóng hộp thoại hoặc trình duyệt chặn
  }
}

export function applyUpdate(): void {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  if (!reloading) {
    reloading = true;
    window.location.reload();
  }
}

export function dismissUpdate(): void {
  updateDismissed = true;
  emit();
}

function setWaiting(worker: ServiceWorker | null) {
  if (worker && worker !== waitingWorker) {
    waitingWorker = worker;
    updateDismissed = false;
    emit();
  }
}

function markUpdateAvailable() {
  updateAvailable = true;
  updateDismissed = false;
  emit();
}

export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;

  window.addEventListener('beforeinstallprompt', (e) => {
    if (isStandalone) return;
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit();
  });

  const canRegisterSw =
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1');

  if (!canRegisterSw) return;

  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (waitingWorker) {
      if (reloading) return;
      reloading = true;
      window.location.reload();
      return;
    }
    markUpdateAvailable();
  });

  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  navigator.serviceWorker
    .register(swUrl)
    .then((reg) => {
      lastCheck = Date.now();

      if (reg.waiting && navigator.serviceWorker.controller) {
        setWaiting(reg.waiting);
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaiting(reg.waiting ?? installing);
          }
        });
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > UPDATE_INTERVAL_MS) {
          lastCheck = Date.now();
          reg.update().catch(() => {});
        }
      });
    })
    .catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
}
