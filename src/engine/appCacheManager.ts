const CLIENT_REV_STORAGE_KEY = 'beast_animator_cache_rev';

export const APP_CACHE_PREFIX: string =
  typeof __APP_CACHE_PREFIX__ !== 'undefined'
    ? __APP_CACHE_PREFIX__
    : 'beast-animator';

export const APP_CACHE_BASE_VERSION: number =
  typeof __APP_CACHE_VERSION__ !== 'undefined' ? __APP_CACHE_VERSION__ : 1;

export const APP_SEMVER: string =
  typeof __APP_SEMVER__ !== 'undefined' ? __APP_SEMVER__ : '1.0.0';

export interface AppCacheActivatedPayload {
  version: string;
  baseVersion: number;
  clientRev: number;
  semver: string;
}

export function getClientCacheRev(): number {
  try {
    const raw = window.localStorage.getItem(CLIENT_REV_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function getAppCacheVersionLabel(rev = getClientCacheRev()): string {
  return `v${APP_CACHE_BASE_VERSION}.${rev}`;
}

function buildSwUrl(rev: number): string {
  return `/sw.js?bv=${APP_CACHE_BASE_VERSION}&rev=${rev}`;
}

export async function registerAppCacheWorker(
  onActivated?: (info: AppCacheActivatedPayload) => void,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  const rev = getClientCacheRev();
  if (onActivated) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data as
        | ({ type?: string } & Partial<AppCacheActivatedPayload>)
        | undefined;
      if (data?.type === 'BEAST_CACHE_ACTIVATED' && data.version) {
        onActivated({
          version: data.version,
          baseVersion: data.baseVersion ?? APP_CACHE_BASE_VERSION,
          clientRev: data.clientRev ?? rev,
          semver: data.semver ?? APP_SEMVER,
        });
      }
    });
  }

  try {
    const registration = await navigator.serviceWorker.register(buildSwUrl(rev), {
      scope: '/',
      updateViaCache: 'none',
    });
    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    return registration;
  } catch {
    return null;
  }
}

export async function increaseAppCacheVersion(): Promise<{
  prevVersion: string;
  nextVersion: string;
}> {
  const prevRev = getClientCacheRev();
  const nextRev = prevRev + 1;
  const prevVersion = getAppCacheVersionLabel(prevRev);
  const nextVersion = getAppCacheVersionLabel(nextRev);

  try {
    window.localStorage.setItem(CLIENT_REV_STORAGE_KEY, String(nextRev));
  } catch {
    // Ignore storage restriction errors
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(`${APP_CACHE_PREFIX}-`))
          .map((k) => window.caches.delete(k)),
      );
    } catch {
      // Ignore Cache API errors
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register(buildSwUrl(nextRev), {
        scope: '/',
        updateViaCache: 'none',
      });
      await reg.update();
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    } catch {
      // Ignore SW re-registration errors
    }
  }

  return { prevVersion, nextVersion };
}
