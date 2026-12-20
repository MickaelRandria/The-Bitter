import React, { useState, useEffect, useRef, useCallback } from 'react';
import { openBookingReturn } from '../services/bookingReturn';
import { BarChart3, Bell, Check, Clock, Loader2, SlidersHorizontal, Trash2, Users, X, BellOff } from 'lucide-react';
import { CinemaScreening, Movie } from '../types';
import {
  AppNotification,
  computeNotifications,
  markAsRead,
  markAllAsRead,
  getNotificationPrefs,
  saveNotificationPrefs,
  getDismissedIds,
  dismissNotifications,
  NotificationPrefs,
} from '../utils/notifications';
import {
  SocialNotification,
  answerWatchInvite,
  getEmailPref,
  setEmailPref,
  getNotifications,
  markNotificationsRead,
  subscribeToNotifications,
  deleteNotifications,
  getNotifServerPrefs,
  saveNotifServerPrefs,
  DEFAULT_NOTIF_PREFS,
  NotifServerPrefs,
  spaceNotifLevel,
  withSpaceNotifLevel,
} from '../services/social';
import {
  FeedEntry,
  NOTIF_FILTERS,
  NotifFilter,
  clearable,
  daysLeft,
  filterOfKind,
  filterOfLocal,
  groupOf,
  isExpired,
  isTodoKind,
  prefCategoryOf,
  sortFeed,
} from '../utils/notificationFeed';
import SwipeRow from './notifications/SwipeRow';
import NotificationSettings from './notifications/NotificationSettings';
import { socialMessage, formatSlot, listNames } from '../supabase/functions/notify/messages.ts';
import { openWrapped } from './wrapped/WrappedEntry';
import { openDailyFil } from '../services/dailyFil';
import { acceptSlot } from '../services/plans';
import { enablePushNotifications, hasPushSubscription, isPushSupported } from '../services/pushNotifications';
import { avatarSrc } from '../utils/avatar';
import { haptics } from '../utils/haptics';
import { trackEvent } from '../utils/analytics';
import PushStatusCard from './PushStatusCard';
import { useLanguage } from '../contexts/LanguageContext';

interface NotificationCenterProps {
  movies: Movie[];
  screenings?: CinemaScreening[];
  onRateScreening?: (screening: CinemaScreening) => void;
  /** Une séance hors de la liste récente : l'agenda, ouvert sur elle. */
  onOpenScreening?: (screeningId: string) => void;
  /** Compte connecté : sans lui, seules les notifications locales existent. */
  userId?: string | null;
  /** Incrémenté pour ouvrir le panneau de l'extérieur (lien d'une notification push). */
  openSignal?: number;
  /** Ouvre l'espace d'une notification ; `rate` ouvre la notation du film. */
  onOpenSpace?: (spaceId: string, sharedMovieId: string | null, rate: boolean) => void;
  onToast?: (message: string) => void;
  /** « Voir avec… » sur un film de la liste : envie commune, sortie, streaming. */
  onWatchWith?: (tmdbId: number, mediaType: 'movie' | 'tv', preselect?: string[]) => void;
  /** Une alerte de série suivie : nouvel épisode, nouvelle saison. */
  onOpenSeries?: (tmdbId: number) => void;
  /** Une réponse vient d'être donnée : bon moment pour proposer les notifications. */
  onEngaged?: (source: string) => void;
  /** Des invitations attendent une réponse. */
  onPending?: (count: number) => void;
  /** Le nombre de notifications non lues, pour le bandeau d'accueil « Active les notifications ». */
  onUnreadChange?: (count: number) => void;
  /** Les espaces du compte : les couper un par un dans les réglages. */
  spaces?: { id: string; name: string }[];
}

type FeedItem = { src: 'social'; n: SocialNotification } | { src: 'local'; n: AppNotification };
const NO_SPACES: { id: string; name: string }[] = [];
const LOCAL_PREF_KEYS: (keyof NotificationPrefs)[] = ['streak', 'weekly', 'unrated', 'monthly'];

const typeIcon: Record<AppNotification['type'], string> = {
  screening: '🎟️',
  streak: '🔥',
  weekly: '📅',
  unrated: '🎬',
  monthly: '📊',
};

const ago = (iso: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'hier' : `il y a ${days} j`;
};

const EMPTY_SCREENINGS: CinemaScreening[] = [];
const NotificationCenter: React.FC<NotificationCenterProps> = ({
  movies,
  screenings = EMPTY_SCREENINGS,
  onRateScreening,
  onOpenScreening,
  userId,
  openSignal,
  onOpenSpace,
  onToast,
  onWatchWith,
  onOpenSeries,
  onEngaged,
  onPending,
  onUnreadChange,
  spaces = NO_SPACES,
}) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [social, setSocial] = useState<SocialNotification[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);
  const [pushNeeded, setPushNeeded] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  /**
   * Combien de notifications on montre : les cinq dernières, puis dix de plus à
   * chaque « Afficher plus ». Toutes d'un coup faisaient une fenêtre immense.
   */
  const PAGE = 5;
  const [limit, setLimit] = useState(PAGE);
  /** E-mail de secours : `null` tant qu'on ne sait pas, ou sans adresse. */
  const [emailPref, setEmailPrefState] = useState<boolean | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<NotifFilter | 'all'>('all');
  const [view, setView] = useState<'list' | 'settings'>('list');
  const [confirmClear, setConfirmClear] = useState(false);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(() => getDismissedIds());
  const [serverPrefs, setServerPrefs] = useState<NotifServerPrefs>(DEFAULT_NOTIF_PREFS);
  const [localPrefs, setLocalPrefs] = useState<NotificationPrefs>(() => getNotificationPrefs());

  useEffect(() => {
    setNotifications(computeNotifications(movies, localPrefs, screenings));
  }, [movies, screenings, localPrefs]);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    getNotifServerPrefs(userId).then((prefs) => alive && setServerPrefs(prefs));
    return () => {
      alive = false;
    };
  }, [userId]);

  const loadSocial = useCallback(async () => {
    if (!userId) {
      setSocial([]);
      return;
    }
    const result = await getNotifications();
    if (result.data) {
      setSocial(result.data);
      const waiting = result.data.filter(
        (n) => !n.read_at && ['watch_invite', 'vote_reminder', 'plan_proposed', 'verdict_request'].includes(n.kind)
      ).length;
      if (waiting) onPending?.(waiting);
    }
  }, [userId]);

  useEffect(() => {
    loadSocial();
    if (!userId) return;
    return subscribeToNotifications(userId, loadSocial);
  }, [userId, loadSocial]);

  useEffect(() => {
    if (!openSignal) return;
    setOpen(true);
    loadSocial();
  }, [openSignal, loadSocial]);

  useEffect(() => {
    if (!open || !userId) return;
    let alive = true;
    getEmailPref(userId).then((pref) => alive && setEmailPrefState(pref));
    // Un compte, un appareil pas encore abonné : c'est ici que la question a du sens.
    hasPushSubscription().then((subscribed) => {
      if (alive) setPushNeeded(isPushSupported() && Notification.permission !== 'denied' && !subscribed);
    });
    return () => {
      alive = false;
    };
  }, [open, userId]);

  useEffect(() => {
    if (open) return;
    setView('list');
    setConfirmClear(false);
    setMenuKey(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    // Échap ferme aussi, comme les autres fenêtres de l'app.
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const now = Date.now();
  // Le ménage : ce qui a passé sa date de fin ne s'affiche plus.
  const liveSocial = social.filter((n) => !(serverPrefs.auto_clean && isExpired(n.expires_at, now)));
  const wrappedNotif = liveSocial.find((n) => n.kind === 'wrapped') ?? null;
  const pushedScreeningIds = new Set(
    liveSocial
      .filter((n) => n.kind === 'screening_rate')
      .map((n) => String((n.payload as { screening_id?: string } | null)?.screening_id ?? ''))
      .filter(Boolean)
  );
  const feed: FeedEntry<FeedItem>[] = sortFeed<FeedItem>([
    ...liveSocial
      .filter((n) => n.kind !== 'wrapped')
      .map((n) => ({
        key: 's:' + n.id,
        ts: new Date(n.created_at).getTime(),
        filter: filterOfKind(n.kind),
        todo: isTodoKind(n.kind, !!n.read_at),
        read: !!n.read_at,
        item: { src: 'social' as const, n },
      })),
    ...notifications
      .filter((n) => !dismissed.has(n.id))
      // « Alors, ce film ? » venu du serveur dit la même chose que la carte de l'appareil.
      .filter((n) => !(n.type === 'screening' && n.screeningId && pushedScreeningIds.has(n.screeningId)))
      .map((n) => ({
        key: 'l:' + n.id,
        ts: n.createdAt,
        filter: filterOfLocal(n.type),
        todo: n.type === 'screening' && !n.read,
        read: n.read,
        item: { src: 'local' as const, n },
      })),
  ]);
  const counts = Object.fromEntries(NOTIF_FILTERS.map((f) => [f, feed.filter((e) => e.filter === f).length])) as Record<NotifFilter, number>;
  const shown = filter === 'all' ? feed : feed.filter((e) => e.filter === filter);
  const todoEntries = shown.filter((e) => e.todo);
  const infoEntries = shown.filter((e) => !e.todo);
  const todoCount = feed.filter((e) => e.todo).length;
  const menuEntry = menuKey ? feed.find((e) => e.key === menuKey) ?? null : null;

  const socialUnread = social.filter((n) => !n.read_at).length;
  const unreadCount = notifications.filter((n) => !n.read && !dismissed.has(n.id)).length + socialUnread;
  useEffect(() => {
    onUnreadChange?.(unreadCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadCount]);

  useEffect(() => {
    if (!userId || !serverPrefs.auto_clean) return;
    const expired = social.filter((n) => isExpired(n.expires_at, Date.now())).map((n) => n.id);
    if (expired.length) deleteNotifications(expired);
  }, [social, userId, serverPrefs.auto_clean]);

  /** Supprime des entrées de la liste : en base pour le compte, sur l'appareil sinon. */
  const removeEntries = (entries: FeedEntry<FeedItem>[]) => {
    const socialIds = entries.flatMap((e) => (e.item.src === 'social' ? [e.item.n.id] : []));
    const localIds = entries.flatMap((e) => (e.item.src === 'local' ? [e.item.n.id] : []));
    if (socialIds.length) {
      const gone = new Set(socialIds);
      setSocial((prev) => prev.filter((n) => !gone.has(n.id)));
      deleteNotifications(socialIds).then((ok) => {
        if (!ok) {
          onToast?.(t('social.failed'));
          loadSocial();
        }
      });
    }
    if (localIds.length) {
      dismissNotifications(localIds);
      setDismissed((prev) => new Set([...prev, ...localIds]));
    }
    haptics.soft();
    trackEvent('notifications', 'deleted', String(entries.length));
  };

  const removeMany = (entries: FeedEntry<FeedItem>[]) => {
    if (!entries.length) return;
    removeEntries(entries);
    onToast?.(entries.length === 1 ? t('notifCenter.deletedOne') : t('notifCenter.deleted', { n: String(entries.length) }));
  };

  const updateServerPrefs = async (next: NotifServerPrefs) => {
    if (!userId) return;
    const previous = serverPrefs;
    setServerPrefs(next);
    const ok = await saveNotifServerPrefs(userId, next);
    if (!ok) {
      setServerPrefs(previous);
      onToast?.(t('social.failed'));
    }
  };

  const updateLocalPrefs = (next: NotificationPrefs) => {
    saveNotificationPrefs(next);
    setLocalPrefs(next);
  };

  const handleMarkOne = (id: string) => {
    markAsRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };
  const openLocalNotification = (notification: AppNotification) => {
    handleMarkOne(notification.id);
    const screening = screenings.find(row => row.id === notification.screeningId);
    if (screening && onRateScreening) { setOpen(false); onRateScreening(screening); }
  };

  const handleMarkAll = () => {
    markAllAsRead(notifications.map((n) => n.id));
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (socialUnread > 0) {
      const now = new Date().toISOString();
      setSocial((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? now })));
      markNotificationsRead();
    }
  };

  const markSocialRead = (n: SocialNotification) => {
    if (n.read_at) return;
    const now = new Date().toISOString();
    setSocial((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
    markNotificationsRead([n.id]);
  };

  const answer = async (n: SocialNotification, interested: boolean) => {
    if (!userId || !n.shared_movie_id || answering) return;
    setAnswering(n.id);
    const result = await answerWatchInvite(n.shared_movie_id, userId, interested);
    setAnswering(null);
    if (result.error) {
      onToast?.(result.error);
      haptics.error();
      return;
    }
    haptics.success();
    trackEvent('social', 'watch_invite_answered', interested ? 'yes' : 'no');
    markSocialRead(n);
    if (interested) onEngaged?.('answer');
    onToast?.(interested ? t('social.answeredYes', { name: n.actor?.first_name ?? '' }) : t('social.answeredNo'));
  };

  /** Un créneau choisi depuis la cloche : oui au film et séance calée, d'un geste. */
  const pickSlot = async (n: SocialNotification, slotId: string) => {
    if (answering) return;
    setAnswering(n.id);
    const result = await acceptSlot(slotId);
    setAnswering(null);
    if (!result.ok) {
      onToast?.(result.error ?? t('social.failed'));
      haptics.error();
      return;
    }
    haptics.success();
    trackEvent('social', 'plan_accepted', 'bell');
    markSocialRead(n);
    onEngaged?.('plan');
    onToast?.(t('plan.acceptedWith', { name: n.actor?.first_name ?? '' }));
  };

  const openNotification = (n: SocialNotification, rate = false) => {
    markSocialRead(n);
    // « Tu as bien tes places ? » : la question elle-même, pas un espace.
    const screeningId = (n.payload as { screening_id?: string } | null)?.screening_id;
    // L'annonce du Wrapped le relance, même déjà vu.
    if (n.kind === 'wrapped') {
      setOpen(false);
      openWrapped();
      return;
    }
    // Le rappel de 19 h : le Fil du jour lui-même.
    if (n.kind === 'fil_daily') {
      setOpen(false);
      openDailyFil();
      return;
    }
    if (n.kind === 'booking_check' && screeningId) {
      setOpen(false);
      openBookingReturn(screeningId);
      return;
    }
    // « Alors, ce film ? » : la notation de la séance elle-même.
    if (n.kind === 'screening_rate' && screeningId) {
      const screening = screenings.find((row) => row.id === screeningId);
      setOpen(false);
      if (screening && onRateScreening) onRateScreening(screening);
      else onOpenScreening?.(screeningId);
      return;
    }
    if (n.space_id && onOpenSpace) {
      setOpen(false);
      onOpenSpace(n.space_id, n.shared_movie_id, rate);
    }
  };

  const requestBrowserPermission = async () => {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  };

  const enablePush = async () => {
    setPushBusy(true);
    const result = await enablePushNotifications();
    setPushBusy(false);
    if (result.ok) {
      setPushNeeded(false);
      trackEvent('social', 'push_enabled', 'bell');
      onToast?.(t('social.pushOn'));
    } else {
      onToast?.('message' in result ? result.message : t('social.failed'));
    }
  };

  const expiryLabel = (n: SocialNotification): string | null => {
    if (!serverPrefs.auto_clean || isTodoKind(n.kind, !!n.read_at)) return null;
    const left = daysLeft(n.expires_at, now);
    if (left === null) return null;
    return left <= 1 ? t('notifCenter.expiresSoon') : t('notifCenter.expiresIn', { n: String(left) });
  };

  // Le Wrapped épinglé : l'année de l'annonce et trois affiches de l'année.
  const wrappedYear = wrappedNotif ? new Date(wrappedNotif.created_at).getFullYear() : new Date().getFullYear();
  const wrappedPosters = movies
    .filter((m) => m.status === 'watched' && m.posterUrl && m.dateWatched && new Date(m.dateWatched).getFullYear() === wrappedYear)
    .sort((x, y) => (y.dateWatched || 0) - (x.dateWatched || 0))
    .slice(0, 3)
    .map((m) => m.posterUrl as string);

  const renderSocialRow = (n: SocialNotification) => {
                  // Un film dont la séance est déjà proposée ou calée : plus besoin de « on y va quand ? ».
                  const planned = social.some(
                    (x) =>
                      x.shared_movie_id === n.shared_movie_id &&
                      ['plan_proposed', 'plan_agreed'].includes(x.kind)
                  );
                  const message = socialMessage({
                    kind: n.kind,
                    actor: n.actor?.first_name,
                    guestName: n.guest_name,
                    title: n.title,
                    rating: n.rating,
                    linkKind: n.kind === 'link_answered' ? (n.rating != null ? 'verdict' : 'watch') : null,
                    payload: n.payload,
                  });
                  const unread = !n.read_at;
                  const avatar = avatarSrc(n.actor?.avatar_url);
                  // Une relance se règle comme l'invitation : « partant » ou « pas envie », sur place.
                  const pendingInvite = unread && (n.kind === 'watch_invite' || n.kind === 'vote_reminder') && !!n.shared_movie_id;
                  const pendingVerdict = unread && (n.kind === 'verdict_request' || n.kind === 'plan_rate') && !!n.space_id;
                  const pendingPlan = unread && n.kind === 'plan_proposed' && !!n.space_id;
                  // Créneaux encore à venir d'une invitation ou d'une proposition.
                  const openSlots = (n.payload?.slots ?? []).filter(
                    (slot) => slot.id && new Date(slot.starts_at).getTime() > Date.now()
                  );
                  const offersSlots = (pendingInvite || pendingPlan) && openSlots.length > 0;
                  // Quelqu'un vient de dire oui : c'est le moment de proposer une date.
                  const canPlan = n.kind === 'watch_accepted' && !!n.space_id && !!n.shared_movie_id && !planned;
                  // Un film de ma liste : envie commune, sortie en salle, arrivée en streaming.
                  const wishTmdb = ['common_wish', 'release_today', 'now_streaming'].includes(n.kind)
                    ? n.payload?.tmdb_id
                    : undefined;
                  const watchWith = () => {
                    if (!wishTmdb || !onWatchWith) return;
                    markSocialRead(n);
                    setOpen(false);
                    onWatchWith(
                      wishTmdb,
                      n.payload?.media_type === 'tv' ? 'tv' : 'movie',
                      n.kind === 'common_wish' && n.actor_id ? [n.actor_id] : undefined
                    );
                  };
                  // Une série suivie : l'alerte ouvre sa fiche, là où l'on coche et reprend.
                  const seriesTmdb = ['tv_episode', 'tv_season', 'tv_season_soon'].includes(n.kind)
                    ? n.payload?.tmdb_id
                    : undefined;
                  const openSeries = () => {
                    if (!seriesTmdb || !onOpenSeries) return;
                    markSocialRead(n);
                    setOpen(false);
                    onOpenSeries(seriesTmdb);
                  };
                  const interactive = pendingInvite || pendingVerdict || pendingPlan;
                  return (
                    <div
                      key={n.id}
                      onClick={() =>
                        seriesTmdb ? openSeries() : wishTmdb ? watchWith() : !interactive && openNotification(n)
                      }
                      className={`flex gap-3 px-4 py-3 transition-colors ${
                        interactive ? '' : 'cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800'
                      } ${unread ? 'bg-lime-50 dark:bg-stone-800/60' : ''}`}
                    >
                      <div className="relative shrink-0">
                        {n.kind === 'wrapped' ? (
                          <span className="w-10 h-14 rounded-lg bg-[#102819] flex items-center justify-center font-['Anton',Impact,sans-serif] text-[15px] text-[#F1EDE1]">
                            26
                          </span>
                        ) : n.poster_url ? (
                          <img src={n.poster_url} alt="" className="w-10 h-14 rounded-lg object-cover" />
                        ) : (
                          <span className="w-10 h-14 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-lg">🎬</span>
                        )}
                        {avatar && (
                          <img src={avatar} alt="" className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-stone-900" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`text-sm font-semibold leading-tight ${
                              unread ? 'text-stone-900 dark:text-stone-100' : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            {message.title}
                          </p>
                          {unread && <span className="shrink-0 w-2 h-2 rounded-full bg-bitter-lime mt-1" />}
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-500 mt-0.5 leading-snug">
                          {message.body} · {ago(n.created_at)}
                        </p>
                        {expiryLabel(n) && (
                          <p className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-stone-400 dark:text-stone-500">
                            <Clock size={11} strokeWidth={2.6} />
                            {expiryLabel(n)}
                          </p>
                        )}
                        {offersSlots && (
                          <div className="mt-2.5 space-y-1.5">
                            {openSlots.map((slot) => (
                              <button
                                key={slot.id}
                                onClick={() => pickSlot(n, slot.id!)}
                                disabled={answering === n.id}
                                className="w-full flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 px-3 py-2 text-left disabled:opacity-50"
                              >
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-100 truncate">{formatSlot(slot)}</span>
                                <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-forest dark:text-lime-400">
                                  {t('plan.works')}
                                </span>
                              </button>
                            ))}
                            <div className="flex gap-3 pt-0.5 text-[11px] font-bold">
                              <button
                                onClick={() => openNotification(n)}
                                className="text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-white"
                              >
                                {t('plan.counter')}
                              </button>
                              {pendingInvite && (
                                <button onClick={() => answer(n, false)} className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200">
                                  {t('social.no')}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                        {wishTmdb && onWatchWith && (
                          <div className="mt-2 flex items-center gap-3">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                watchWith();
                              }}
                              className="text-[11px] font-black uppercase tracking-wider text-forest dark:text-lime-400"
                            >
                              {n.kind === 'common_wish' && n.actor?.first_name
                                ? t('wish.watchWithNames', { names: n.actor.first_name })
                                : n.payload?.also?.length
                                  ? t('wish.watchWithNames', { names: listNames(n.payload.also) })
                                  : t('social.watchWith')}
                            </button>
                            {/* TMDB tient ses données de streaming de JustWatch, qui demande d'être cité. */}
                            {n.kind === 'now_streaming' && (
                              <span className="text-[10px] text-stone-400">{t('wish.justwatch')}</span>
                            )}
                          </div>
                        )}
                        {canPlan && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openNotification(n);
                            }}
                            className="mt-2 text-[11px] font-black uppercase tracking-wider text-forest dark:text-lime-400"
                          >
                            {t('plan.when')}
                          </button>
                        )}
                        {pendingInvite && !offersSlots && (
                          <div className="flex gap-2 mt-2.5">
                            <button
                              onClick={() => answer(n, true)}
                              disabled={answering === n.id}
                              className="flex-1 py-2 rounded-full bg-charcoal dark:bg-white text-white dark:text-charcoal text-[11px] font-black uppercase tracking-wider disabled:opacity-50 flex items-center justify-center gap-1.5"
                            >
                              {answering === n.id && <Loader2 size={12} className="animate-spin" />}
                              {t('social.yes')}
                            </button>
                            <button
                              onClick={() => answer(n, false)}
                              disabled={answering === n.id}
                              className="flex-1 py-2 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                            >
                              {t('social.no')}
                            </button>
                          </div>
                        )}
                        {pendingVerdict && (
                          <div className="flex gap-2 mt-2.5">
                            <button
                              onClick={() => openNotification(n, true)}
                              className="flex-1 py-2 rounded-full bg-charcoal dark:bg-white text-white dark:text-charcoal text-[11px] font-black uppercase tracking-wider"
                            >
                              {t('social.rateIt')}
                            </button>
                            <button
                              onClick={() => {
                                markSocialRead(n);
                                onToast?.(t('social.notSeenYet'));
                              }}
                              className="flex-1 py-2 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[11px] font-black uppercase tracking-wider"
                            >
                              {t('social.notSeen')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
  };

  const renderLocalRow = (n: AppNotification) => (
                  <div
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openLocalNotification(n)}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openLocalNotification(n); } }}
                    className={`flex gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-stone-50 dark:hover:bg-stone-800 ${
                      !n.read ? 'bg-lime-50 dark:bg-stone-800/60' : ''
                    }`}
                  >
                    <span className="text-2xl leading-none mt-0.5">{typeIcon[n.type]}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-sm font-semibold leading-tight ${
                            !n.read
                              ? 'text-stone-900 dark:text-stone-100'
                              : 'text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          {n.type === 'screening' ? t('lifecycle.screeningTitle') : n.title}
                        </p>
                        {!n.read && (
                          <span className="shrink-0 w-2 h-2 rounded-full bg-bitter-lime mt-1" />
                        )}
                      </div>
                      <p className="text-xs text-stone-500 dark:text-stone-500 mt-0.5 leading-snug">
                        {n.type === 'screening' ? t('lifecycle.screeningNotification', { title: screenings.find(row => row.id === n.screeningId)?.title || '' }) : n.body}
                      </p>
                      {n.type === 'screening' && !n.read && serverPrefs.auto_clean && (
                        <p className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-stone-400 dark:text-stone-500">
                          <Clock size={11} strokeWidth={2.6} />
                          {t('notifCenter.expiresOnRate')}
                        </p>
                      )}
                    </div>
                  </div>
  );

  const renderEntry = (entry: FeedEntry<FeedItem>) => (
    <div key={entry.key} className="border-b border-stone-100 dark:border-stone-800 last:border-b-0">
      <SwipeRow onDelete={() => removeEntries([entry])} onMenu={() => { haptics.soft(); setMenuKey(entry.key); }}>
        {entry.item.src === 'social' ? renderSocialRow(entry.item.n) : renderLocalRow(entry.item.n)}
      </SwipeRow>
    </div>
  );

  // Le menu d'appui long : supprimer, couper la catégorie ou l'espace, réglages.
  const menuOptions = (() => {
    if (!menuEntry) return null;
    const item = menuEntry.item;
    const close = () => setMenuKey(null);
    const options: { icon: React.ElementType; label: string; hint?: string; danger?: boolean; run: () => void }[] = [
      { icon: Trash2, label: t('notifCenter.menu.delete'), danger: true, run: () => { removeEntries([menuEntry]); close(); } },
    ];
    if (item.src === 'social' && userId) {
      const cat = prefCategoryOf(item.n.kind);
      if (cat !== 'invites' && cat !== 'stats' && !serverPrefs.muted_categories.includes(cat)) {
        options.push({
          icon: BellOff,
          label: t('notifCenter.menu.mute', { cat: t(`notifCenter.cat.${cat}`) }),
          hint: t('notifCenter.menu.muteHint'),
          run: () => {
            updateServerPrefs({ ...serverPrefs, muted_categories: [...serverPrefs.muted_categories, cat] });
            onToast?.(t('notifCenter.muted'));
            close();
          },
        });
      }
      const space = item.n.space_id ? spaces.find((x) => x.id === item.n.space_id) : undefined;
      // Couper un espace le faisait disparaître jusque de la cloche : on propose
      // d'abord le silencieux, la cloche sans alerte sur le téléphone.
      if (space && spaceNotifLevel(serverPrefs, space.id) === 'all') {
        options.push({
          icon: Users,
          label: t('notifCenter.menu.silentSpace', { name: space.name }),
          hint: t('notifCenter.menu.silentSpaceHint'),
          run: () => {
            updateServerPrefs(withSpaceNotifLevel(serverPrefs, space.id, 'silent'));
            onToast?.(t('notifCenter.spaceSilent', { name: space.name }));
            close();
          },
        });
      }
    }
    if (item.src === 'local' && item.n.type !== 'screening') {
      const key = item.n.type as keyof NotificationPrefs;
      options.push({
        icon: BarChart3,
        label: t('notifCenter.menu.muteLocal'),
        hint: t('notifCenter.menu.muteHint'),
        run: () => {
          updateLocalPrefs({ ...localPrefs, [key]: false });
          onToast?.(t('notifCenter.muted'));
          close();
        },
      });
    }
    if (userId) {
      options.push({ icon: SlidersHorizontal, label: t('notifCenter.settings.title'), hint: t('notifCenter.menu.settingsHint'), run: () => { close(); setView('settings'); } });
    }
    return options;
  })();

  const clearRead = clearable(feed, true);
  const clearAll = clearable(feed, false);

  const isEmpty = notifications.length === 0 && social.length === 0;

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => {
          setOpen((v) => !v);
          if (!open) {
            setLimit(PAGE);
            loadSocial();
          }
        }}
        data-tour="notif-bell"
        className="relative p-2 rounded-full text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
        aria-label="Notifications"
      >
        <Bell size={20} />
        {todoCount > 0 ? (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 bg-bitter-lime text-stone-900 text-[10px] font-black rounded-full flex items-center justify-center px-0.5 leading-none">
            {todoCount > 9 ? '9+' : todoCount}
          </span>
        ) : unreadCount > 0 ? (
          <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-bitter-lime rounded-full border-2 border-white dark:border-stone-900" />
        ) : null}
      </button>

      {open && (
        <div className="fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0 w-auto sm:w-96 top-14 sm:top-full sm:mt-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-2xl shadow-xl z-50 overflow-hidden flex flex-col max-h-[calc(100dvh-4.5rem)] sm:max-h-[80vh]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 dark:border-stone-800">
            <span className="font-bold text-stone-900 dark:text-stone-100 text-sm">
              Notifications
            </span>
            {/* Sur téléphone la fenêtre couvre l'écran : toucher à côté ne
                suffisait pas toujours à la refermer, il fallait une croix. */}
            <div className="flex items-center gap-1">
              {unreadCount > 0 && view === 'list' && (
                <button
                  onClick={handleMarkAll}
                  className="h-9 px-2 flex items-center gap-1 text-xs text-forest dark:text-bitter-lime transition-colors font-black"
                >
                  <Check size={14} strokeWidth={2.8} />
                  {t('notifications.markAllRead')}
                </button>
              )}
              {userId && view === 'list' && (
                <button
                  onClick={() => setView('settings')}
                  aria-label={t('notifCenter.settings.title')}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                >
                  <SlidersHorizontal size={17} strokeWidth={2.3} />
                </button>
              )}
              {view === 'list' && feed.length > 0 && (
                <button
                  onClick={() => setConfirmClear(true)}
                  aria-label={t('notifCenter.clear')}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                >
                  <Trash2 size={17} strokeWidth={2.3} />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                aria-label={t('common.close')}
                className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              >
                <X size={18} strokeWidth={2.5} />
              </button>
            </div>
          </div>

          {/* Activer les notifications d'ici aussi, tant que cet appareil ne les reçoit pas. */}
          {userId && <PushStatusCard variant="compact" hideWhenOn source="bell" onToast={onToast} />}

          {view === 'settings' ? (
            <div className="flex-1 min-h-0 overflow-y-auto">
              <NotificationSettings
                prefs={serverPrefs}
                statsOn={LOCAL_PREF_KEYS.some((k) => localPrefs[k])}
                spaces={spaces}
                onChange={updateServerPrefs}
                onStatsChange={(on) =>
                  updateLocalPrefs(Object.fromEntries(LOCAL_PREF_KEYS.map((k) => [k, on])) as unknown as NotificationPrefs)
                }
                onBack={() => setView('list')}
              />
            </div>
          ) : (
          <>
          {feed.length > 0 && (
            <div role="tablist" className="flex gap-1.5 px-3 pb-2.5 pt-0.5 overflow-x-auto no-scrollbar border-b border-stone-100 dark:border-stone-800 shrink-0">
              {(['all', ...NOTIF_FILTERS.filter((f) => counts[f] > 0)] as (NotifFilter | 'all')[]).map((f) => {
                const on = filter === f;
                return (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={on}
                    onClick={() => {
                      haptics.soft();
                      setFilter(f);
                      setLimit(PAGE);
                    }}
                    className={`shrink-0 h-8 px-3 rounded-full flex items-center gap-1.5 text-xs font-black transition-colors ${
                      on
                        ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {f === 'all' ? t('notifCenter.all') : t(`notifCenter.filter.${f}`)}
                    <span className="opacity-50">{f === 'all' ? feed.length : counts[f]}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto">
            {wrappedNotif && (filter === 'all' || filter === 'stats') && (
              <button
                onClick={() => openNotification(wrappedNotif)}
                className="relative w-[calc(100%-1.5rem)] mx-3 mt-3 mb-1 rounded-[20px] overflow-hidden bg-[#111] text-white p-4 flex items-center gap-3.5 text-left"
              >
                <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(217,255,0,0.35),transparent_60%)]" />
                {wrappedPosters.length > 0 && (
                  <span className="relative flex shrink-0">
                    {wrappedPosters.map((src, i) => (
                      <img
                        key={src}
                        src={src}
                        alt=""
                        className="w-[30px] h-[45px] rounded-md object-cover shadow-lg"
                        style={{ marginLeft: i ? -11 : 0, transform: `rotate(${(i - 1) * 8}deg)` }}
                      />
                    ))}
                  </span>
                )}
                <span className="relative flex-1 min-w-0">
                  <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-bitter-lime">{t('notifCenter.wrapped.pinned')}</span>
                  <span className="block mt-0.5 text-[15px] font-black tracking-tight leading-tight">
                    {t('notifCenter.wrapped.title', { year: String(wrappedYear) })}
                  </span>
                  <span className="block mt-0.5 text-[11px] font-semibold opacity-70 leading-snug">{t('notifCenter.wrapped.body')}</span>
                </span>
                <span className="relative shrink-0 h-8 px-3.5 rounded-full bg-bitter-lime text-stone-900 flex items-center text-xs font-black">
                  {t('notifCenter.wrapped.see')}
                </span>
              </button>
            )}

            {filter !== 'all' && clearable(shown, false).length > 0 && (
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-stone-50 dark:bg-stone-800/50">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-200 truncate">
                  {t('notifCenter.filterCount', { n: String(shown.length), label: t(`notifCenter.filter.${filter}`) })}
                </span>
                <button
                  onClick={() => removeMany(clearable(shown, false))}
                  className="shrink-0 h-8 px-3 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center gap-1.5 text-xs font-black text-[#C0392B] dark:text-red-400"
                >
                  <Trash2 size={13} strokeWidth={2.5} />
                  {t('notifCenter.deleteThese', { n: String(clearable(shown, false).length) })}
                </button>
              </div>
            )}

            {feed.length === 0 && !wrappedNotif ? (
              <div className="px-4 py-8 text-center text-stone-400 dark:text-stone-500 text-sm">
                Aucune notification pour le moment.
              </div>
            ) : shown.length === 0 ? (
              filter !== 'all' && filter !== 'stats' ? (
                <div className="px-4 py-8 text-center text-stone-400 dark:text-stone-500 text-sm">{t('notifCenter.emptyFilter')}</div>
              ) : null
            ) : (
              <>
                {todoEntries.length > 0 && (
                  <div className="flex items-center gap-2 px-4 pt-3.5 pb-2 bg-stone-50/70 dark:bg-stone-900">
                    <span className="text-[15px] font-black tracking-tight text-stone-900 dark:text-stone-100">{t('notifCenter.todo')}</span>
                    <span className="min-w-[20px] h-5 px-1 rounded-full bg-bitter-lime text-stone-900 text-[11px] font-black flex items-center justify-center">
                      {todoEntries.length}
                    </span>
                    <span className="ml-auto text-[11px] font-semibold text-stone-500 dark:text-stone-400">{t('notifCenter.todoHint')}</span>
                  </div>
                )}
                {todoEntries.map(renderEntry)}
                {todoEntries.length > 0 && infoEntries.length > 0 && (
                  <p className="px-4 pt-4 pb-0.5 text-[15px] font-black tracking-tight text-stone-900 dark:text-stone-100 bg-stone-50/70 dark:bg-stone-900">
                    {t('notifCenter.info')}
                  </p>
                )}
                {infoEntries.slice(0, limit).map((entry, i, list) => {
                  const group = groupOf(entry.ts, now);
                  const head = i === 0 || groupOf(list[i - 1].ts, now) !== group;
                  return (
                    <React.Fragment key={entry.key}>
                      {head && (
                        <p className="px-4 pt-3 pb-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900">
                          {t(`notifCenter.group.${group}`)}
                        </p>
                      )}
                      {renderEntry(entry)}
                    </React.Fragment>
                  );
                })}
                {infoEntries.length > limit && (
                  <button
                    onClick={() => {
                      haptics.soft();
                      setLimit((n) => n + 10);
                    }}
                    className="w-full py-3 text-xs font-black text-forest dark:text-bitter-lime hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    {t('notifications.showMore', { n: String(infoEntries.length - limit) })}
                  </button>
                )}
              </>
            )}
          </div>
          </>
          )}

          {userId && emailPref !== null && (
            <label className="flex items-center justify-between gap-3 px-4 py-3 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300 cursor-pointer">
              <span>{t('email.toggle')}</span>
              <input
                type="checkbox"
                checked={emailPref}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setEmailPrefState(next);
                  const ok = await setEmailPref(userId, next);
                  if (!ok) {
                    setEmailPrefState(!next);
                    onToast?.(t('social.failed'));
                  } else {
                    onToast?.(next ? t('email.on') : t('email.off'));
                  }
                }}
                className="w-4 h-4 accent-[#3E5238] dark:accent-lime-400"
              />
            </label>
          )}
          {(
            !userId &&
            'Notification' in window &&
            Notification.permission === 'default' && (
              <div className="px-4 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  onClick={requestBrowserPermission}
                  className="text-xs text-stone-500 dark:text-stone-400 hover:text-bitter-lime transition-colors"
                >
                  🔔 Activer les notifications navigateur
                </button>
              </div>
            )
          )}

          {(confirmClear || menuEntry) && (
            <>
              <div
                aria-hidden="true"
                onClick={() => {
                  setConfirmClear(false);
                  setMenuKey(null);
                }}
                className="absolute inset-0 z-10 bg-black/45 dark:bg-black/65"
              />
              <section
                role="dialog"
                aria-label={confirmClear ? t('notifCenter.clearTitle') : t('notifCenter.menu.label')}
                className="absolute left-0 right-0 bottom-0 z-20 bg-[#FDFCF8] dark:bg-stone-900 rounded-t-[26px] pt-2.5 pb-4 shadow-2xl"
              >
                <span aria-hidden="true" className="block mx-auto mb-3 w-10 h-1.5 rounded-full bg-stone-200 dark:bg-stone-700" />
                {confirmClear ? (
                  <div className="px-4 flex flex-col gap-2">
                    <p className="text-lg font-black tracking-tight text-stone-900 dark:text-stone-100">{t('notifCenter.clearTitle')}</p>
                    <p className="-mt-1 mb-1 text-xs font-semibold text-stone-500 dark:text-stone-400">{t('notifCenter.clearHint')}</p>
                    <button
                      disabled={clearRead.length === 0}
                      onClick={() => {
                        removeMany(clearRead);
                        setConfirmClear(false);
                      }}
                      className="h-12 rounded-2xl px-4 flex items-center justify-between text-sm font-black bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 disabled:opacity-40"
                    >
                      {t('notifCenter.clearRead')}
                      <span className="opacity-60">{clearRead.length}</span>
                    </button>
                    <button
                      disabled={clearAll.length === 0}
                      onClick={() => {
                        removeMany(clearAll);
                        setConfirmClear(false);
                        setFilter('all');
                      }}
                      className="h-12 rounded-2xl px-4 flex items-center justify-between text-sm font-black bg-[#C0392B] text-white disabled:opacity-40"
                    >
                      {t('notifCenter.clearAll')}
                      <span className="opacity-75">{clearAll.length}</span>
                    </button>
                    <button onClick={() => setConfirmClear(false)} className="h-10 text-sm font-black text-stone-500 dark:text-stone-400">
                      {t('notifCenter.cancel')}
                    </button>
                  </div>
                ) : (
                  <div>
                    {menuOptions?.map((option) => {
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.label}
                          onClick={option.run}
                          className="w-full flex items-center gap-3 px-4 py-3 border-t border-stone-100 dark:border-stone-800 text-left hover:bg-stone-50 dark:hover:bg-stone-800"
                        >
                          <Icon size={18} strokeWidth={2.2} className={option.danger ? 'text-[#C0392B] dark:text-red-400' : 'text-stone-800 dark:text-stone-100'} />
                          <span className="flex-1 min-w-0">
                            <span className={`block text-sm font-black ${option.danger ? 'text-[#C0392B] dark:text-red-400' : 'text-stone-900 dark:text-stone-100'}`}>
                              {option.label}
                            </span>
                            {option.hint && <span className="block mt-0.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">{option.hint}</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationCenter;
