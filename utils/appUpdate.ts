/**
 * Repérer une nouvelle version de l'app, et redémarrer proprement.
 *
 * Deux signaux :
 * - un écran chargé à la demande qui n'existe plus (« Failed to fetch dynamically
 *   imported module ») : l'app ouverte avant un déploiement cherche l'ancien
 *   fichier, que le serveur ne sert plus. Ce n'est pas une panne ;
 * - `/version.json`, écrit à chaque build (vite.config.ts), qui ne correspond plus
 *   à la version en cours. Lu au retour dans l'app, sans cache.
 *
 * Dans les deux cas on affiche l'écran « Changement de bobine »
 * (components/UpdateScreen.tsx) au lieu d'une erreur.
 *
 * Troisième cas, la mise à jour silencieuse : le service worker remplace l'app en
 * arrière-plan dès son ouverture. Refermée avant la lecture de `version.json`, elle
 * se rouvre déjà à jour et ne disait rien. On montre alors une fois les nouveautés.
 */

declare const __BUILD_ID__: string;

/** Identifiant du build en cours ; vide en développement. */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : '';

export type UpdateMode = 'error' | 'found' | 'updated' | 'preview';

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk [\w-]+ failed|Unable to preload CSS/i;

/** Vrai pour une erreur due à un fichier d'une version précédente. */
export const isChunkLoadError = (error: unknown): boolean => {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return CHUNK_ERROR.test(text);
};

type Listener = (mode: UpdateMode) => void;
const listeners = new Set<Listener>();
let current: UpdateMode | null = null;

export const subscribeUpdate = (listener: Listener) => {
  listeners.add(listener);
  if (current) listener(current);
  return () => {
    listeners.delete(listener);
  };
};

/** Demande l'écran de mise à jour. Une erreur de chargement l'emporte sur un simple signal, une version à installer sur l'annonce de la précédente. */
export const requestUpdateScreen = (mode: UpdateMode) => {
  if (current === 'error' && mode !== 'error') return;
  if (current === 'found' && mode === 'updated') return;
  current = mode;
  listeners.forEach((l) => l(mode));
};

/** Dernier build ouvert, et dernière version des nouveautés vue, sur cet appareil. */
const SEEN_BUILD_KEY = 'bitter_seen_build';
const SEEN_NOTES_KEY = 'bitter_seen_notes';

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sans stockage, l'annonce pourra revenir.
  }
};

/** Faut-il annoncer ces nouveautés ? Jamais à qui découvre l'app, ni deux fois les mêmes. */
export const shouldAnnounce = (seenNotes: string | null, notes: string, hasUsedApp: boolean): boolean =>
  seenNotes === null ? hasUsedApp : seenNotes !== notes;

/** Au démarrage : l'app s'est-elle mise à jour sans le dire ? */
export const announceSilentUpdate = async () => {
  if (!BUILD_ID) return;
  let seenNotes: string | null;
  let hasUsedApp: boolean;
  try {
    if (localStorage.getItem(SEEN_BUILD_KEY) === BUILD_ID) return;
    seenNotes = localStorage.getItem(SEEN_NOTES_KEY);
    // Lu avant le premier rendu : l'app n'a encore rien écrit chez un nouveau venu.
    hasUsedApp = localStorage.getItem('the_bitter_profiles_v2') !== null;
  } catch {
    return;
  }
  try {
    const res = await fetch(`/changelog.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = (await res.json()) as { version?: string };
    if (!version) return;
    if (shouldAnnounce(seenNotes, version, hasUsedApp)) {
      requestUpdateScreen('updated');
      return;
    }
    remember(SEEN_NOTES_KEY, version);
    remember(SEEN_BUILD_KEY, BUILD_ID);
  } catch {
    // Hors ligne : on réessaiera à la prochaine ouverture.
  }
};

/** Fermer l'écran. Les nouveautés ne comptent comme vues qu'ici, pas au simple affichage. */
export const dismissUpdateScreen = (mode: UpdateMode, notes?: string) => {
  current = null;
  if (mode !== 'found') {
    if (notes) remember(SEEN_NOTES_KEY, notes);
    remember(SEEN_BUILD_KEY, BUILD_ID);
    return;
  }
  try {
    sessionStorage.setItem(DISMISS_KEY, BUILD_ID);
  } catch {
    // Sans stockage, l'écran pourra revenir au prochain retour dans l'app.
  }
};

const DISMISS_KEY = 'bitter_update_dismissed';

/**
 * Redémarrer : retirer l'ancien service worker et ses caches, puis recharger.
 * Une PWA installée sert sinon obstinément la version enregistrée.
 */
export const restartApp = async (notes?: string) => {
  // Les nouveautés viennent d'être lues sur cet écran : ne pas les répéter au retour.
  if (notes) remember(SEEN_NOTES_KEY, notes);
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (e) {
    console.warn('[Mise à jour] Nettoyage du cache impossible :', e);
  } finally {
    window.location.reload();
  }
};

let lastCheck = 0;
/** Une nouvelle version est-elle en ligne ? Au plus une lecture toutes les deux minutes. */
export const checkForNewVersion = async (force = false): Promise<boolean> => {
  if (!BUILD_ID || (!force && Date.now() - lastCheck < 120_000)) return false;
  lastCheck = Date.now();
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const { build } = (await res.json()) as { build?: string };
    if (!build || build === BUILD_ID) return false;
    let dismissed = '';
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) ?? '';
    } catch {
      // Pas de stockage : on montre l'écran.
    }
    if (dismissed === BUILD_ID) return false;
    requestUpdateScreen('found');
    return true;
  } catch {
    return false;
  }
};

let installed = false;
/** À appeler une fois au démarrage. */
export const installUpdateWatch = () => {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Vite signale lui-même l'échec d'un préchargement d'écran.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    requestUpdateScreen('error');
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) requestUpdateScreen('error');
  });

  // Au retour dans l'app (après l'avoir laissée en arrière-plan) : nouvelle version ?
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForNewVersion();
  });
  window.setTimeout(() => void checkForNewVersion(true), 8_000);
  void announceSilentUpdate();

  // Aperçu volontaire : thebitter.watch/?nouveautes
  const url = new URL(window.location.href);
  if (url.searchParams.has('nouveautes')) {
    url.searchParams.delete('nouveautes');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    requestUpdateScreen('preview');
  }
};
