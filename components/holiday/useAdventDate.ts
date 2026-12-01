import { useEffect, useState } from 'react';
import { adventEvent } from '../../utils/adventProgress';

/** Recalcule les jours disponibles à minuit et au retour d'une PWA suspendue. */
export function useAdventDate() {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setDate(now);
      const next = new Date(now);
      next.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, next.getTime() - now.getTime() + 25);
    };
    const storage = (e: StorageEvent) => { if (!e.key || e.key.startsWith('bitter.avent.')) refresh(); };
    refresh();
    window.addEventListener(adventEvent, refresh);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(adventEvent, refresh);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return date;
}
