import {
  Plus,
  Search,
  SlidersHorizontal,
  X,
  Clock,
  CheckCircle2,
  Sparkles,
  PiggyBank,
  Radar,
  Activity,
  Heart,
  User,
  LogOut,
  Clapperboard,
  Tv,
  Wand2,
  BarChart3,
  Hourglass,
  ArrowDown,
  Film,
  FlaskConical,
  Target,
  Instagram,
  Loader2,
  Star,
  Tags,
  ChevronRight,
  ChevronLeft,
  Users,
  Globe,
  Info,
  Check,
  Shuffle,
  Trash2,
  Filter,
  ChevronDown,
} from 'lucide-react';
import React, { useState, useEffect, useMemo, lazy, Suspense, memo, useRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useLanguage } from './contexts/LanguageContext';
import { GENRES, TMDB_API_KEY, TMDB_BASE_URL, TMDB_IMAGE_URL } from './constants';
import {
  TmdbSeasonSummary,
  getMovieDetailsForAdd,
  getSeriesDetails,
} from './services/tmdb';
import { avatarSrc } from './utils/avatar';
import { applyImportToCollection } from './utils/letterboxdImport';
import {
  migrateLocalStorageToSupabase,
  resyncAllMoviesToSupabase,
  syncCinemaSubscriptionToSupabase,
  isSubscriptionUnsynced,
  markSubscriptionSyncedFromServer,
  syncFavoriteCinemasToSupabase,
  syncMovieToSupabase,
  syncMoviesToSupabase,
  syncProfileFieldsToSupabase,
  saveProfileHabits,
} from './services/migration';
import {
  CinemaSubscription,
  FavoriteCinema,
  Movie,
  MovieFormData,
  MovieStatus,
  MovieWatch,
  TvProgress,
  TvWatchState,
  UserProfile,
  ViewingContext,
} from './types';
import { attachForgottenSubscriptionSessions, withFirstWatchContext } from './utils/cinemaSubscription';
import { withRatingRevision } from './utils/ratingHistory';
import { buildShowtimeSources, cinemasOf, cinemasOfRow, favoriteCinemaFields, withFavoriteCinemas } from './utils/favoriteCinemas';
import { WorkKey, isSeason, isSeries, workKey } from './utils/workKey';
import { findCollectionWork, isWatchedWork, removeCollectionWork, uniqueCollection } from './utils/collectionRules';
import { useScreeningFollowup } from './services/useScreeningFollowup';
import { screeningMovie } from './utils/screeningFollowup';
import ScreeningRatingLink from './components/ScreeningRatingLink';
import { calendarDay } from './utils/calendarAgenda';
import type { CinemaScreening, CinemaScreeningInput } from './types';
import {
  backfillProfileToSupabase,
  fetchRemoteMovies,
  hasDeclinedMerge,
  mergeRemoteAndLocal,
  rememberMergeDeclined,
  restoreDeletedMovie,
  softDeleteMovie,
} from './services/movieSync';
import RewatchModal from './components/RewatchModal';
import { MovieDisplayMode } from './utils/movieDisplay';
import { adaptiveToLegacyRatings, getDisplayWeightedRating, hasVerdict } from './utils/rating';
import { shiftCriteria } from './utils/dailyFil';
import { onOpenDailyFil } from './services/dailyFil';
import MyRatingSheet from './components/MyRatingSheet';
import { resizeTmdbImage } from './utils/tmdbImage';
import { countCustomVibes, MIN_MOVIES_FOR_VIBES, totalWatchHours } from './utils/movieStats';
import { RELEASE_HISTORY } from './constants/changelog';
import { haptics } from './utils/haptics';
import { useTheme } from './contexts/ThemeContext';
import { isHolidaySeason, readHolidayOn, writeHolidayOn, readHolidayIntroSeen, writeHolidayIntroSeen } from './utils/holiday';
import HolidaySnow from './components/holiday/HolidaySnow';
import HolidayTree from './components/holiday/HolidayTree';
import HolidayIntro from './components/holiday/HolidayIntro';
import { useAdventDate } from './components/holiday/useAdventDate';
import { adventAvailable, readAdventEntry } from './utils/adventProgress';
const AdventCalendar = lazy(() => import('./components/holiday/AdventCalendar'));
import { CompanionPhase } from './utils/episodeSession';
import type { SeriesFlowStart } from './components/SeriesFlow';
import { useEpisodeReturn } from './utils/useEpisodeSession';
import ErrorBoundary from './components/ErrorBoundary';
import { restoreBackupPreferences, TheBitterBackup } from './utils/dataBackup';
import { cinemaArchetype } from './utils/cinemaPortrait';
import {
  getSmartTonightPick,
  filterByMoodPreset,
  sortByVibeAxis,
  MoodPreset,
  VibeAxis,
} from './utils/tonightPick';
import MoodPicker from './components/MoodPicker';
import { initAnalytics, stopAnalytics, trackEvent, trackPageView } from './utils/analytics';
import ContextualNav, { NavTab } from './components/ContextualNav';
import { canDictate } from './services/voiceReview';
import DictateFilmPicker, { type FilmPick } from './components/DictateFilmPicker';
import PageActionsSheet from './components/PageActionsSheet';
import ActionSheet from './components/ActionSheet';
import { pageActionsFor, contextLabelKey, PageAction, DiscoverActionRequest, SpaceActionRequest } from './utils/pageActions';
import ShareStoryButtonSimple from './components/ShareStoryButtonSimple';
import { WorkSelection, WorkSelectionProvider } from './contexts/WorkSelectionContext';
import {
  AddMenuKind,
  OwnedStatus,
  STATS_SHARE_EVENT,
  SelectedWork,
  SelectionAction,
  addMenuFor,
  primaryActionFor,
  selectionActionsFor,
  selectionShareLines,
  toggleWork,
} from './utils/navActions';
import { readConsent, saveConsent } from './utils/consent';
import MovieCard from './components/MovieCard';
import WelcomePage from './components/WelcomePage';
import EntryFlow, { EntryAccount, NewProfileData } from './components/EntryFlow';
import ConsentModal from './components/ConsentModal';
import DeleteAccountModal from './components/DeleteAccountModal';
import { SharedSpace, supabase, getUserSpaces, joinSpaceByCode } from './services/supabase';
import { clearPendingOpen, takePendingOpen } from './utils/pendingOpen';
import NotificationCenter from './components/NotificationCenter';
import WatchWithSheet from './components/WatchWithSheet';
import SocialNudge from './components/SocialNudge';
import PushPrompt from './components/PushPrompt';
import { canOfferPush } from './services/pushNotifications';
import {
  ShareKind,
  InvitePreview,
  canShare,
  hasRating,
  isShareToken,
  savePendingInvite,
  readPendingInvite,
  clearPendingInvite,
  getInvitePreview,
  claimInvite,
  loadSpaceAndMovie,
  loadLinkedSpace,
  CommonWish,
  getCommonWishes,
  wishKey,
  answerWatchInvite,
  markNotificationsRead,
} from './services/social';
import { formatRating } from './supabase/functions/notify/messages.ts';
import {
  SpaceCopy,
  findSpacesToUpdate,
  joinSpaceNames,
  publishVerdictToSpaces,
  verdictFromMovie,
} from './services/spaceSync';
import SpaceVerdictPrompt from './components/SpaceVerdictPrompt';
import SpaceTickets from './components/SpaceTickets';
import FilmWall, { FilmViewSwitch, FILTERS as WALL_FILTERS, FILTER_KEYS as WALL_FILTER_KEYS, readWallFilter, saveWallFilter } from './components/FilmWall';
import type { WallFilter } from './utils/filmWall';
import { YearListsHost } from './components/yearLists/YearListsEntry';
import { requestWrappedFromLink, useWrapped } from './components/wrapped/WrappedEntry';
import AgendaSyncSheet from './components/AgendaSyncSheet';
import SeancePrompt from './components/SeancePrompt';
import type { SeanceChoice } from './components/SeanceCard';
import { createScreening, listUpcomingScreenings } from './services/screenings';
import { BOOKING_RETURN_EVENT, BookingReturnStep, takeBookingTrip } from './services/bookingReturn';
import { useMyPlaces, useUpcomingScreenings } from './services/myScreenings';
import { APPROX_NOTE } from './utils/seance';
import { knownCinemas as rememberedCinemas, rememberCinema } from './services/cinemaMemory';
import type { ZestPrefill } from './components/AddMovieModal';
import HomeVoteCard, { VoteRequest } from './components/HomeVoteCard';
import VoteWaitingSheet from './components/VoteWaitingSheet';
import { isUploadedAvatar, removeAvatarPhotos, uploadAvatarPhoto } from './services/avatarUpload';
import { SpaceOverview, loadSpaceOverview } from './services/spaceTodo';
import { ContextualTooltip } from './components/ContextualTooltip';
import DirectorMoviesModal from './components/DirectorMoviesModal';
import FeedbackModal from './components/FeedbackModal';
import ProblemReportPrompt from './components/ProblemReportPrompt';
import HomePushBanner from './components/HomePushBanner';
import PushCheckSheet, { pushCheckSeen } from './components/PushCheckSheet';
import OpenInAppSheet from './components/OpenInAppSheet';
import { detectPlatform, isStandalone } from './utils/pwaInstall';
import ProfileLinkingModal from './components/ProfileLinkingModal';
import GuidedTour from './components/GuidedTour';
import TourPrompt from './components/TourPrompt';
import { notifySplashReady } from './utils/splash';
import { useSupabaseWake } from './utils/useResumeRefresh';
import { fetchImdbRatings, ImdbLookup, imdbKey } from './services/imdb';
import { imdbLookupFor } from './utils/publicRating';


const AccountSyncModal = lazy(() => import('./components/AccountSyncModal'));
const EmailConsentSheet = lazy(() => import('./components/EmailConsentSheet'));
const CinemaFil = lazy(() => import('./components/CinemaFil'));
const DailyFil = lazy(() => import('./components/DailyFil'));
import { soundScore } from './utils/soundScore';
import { criterionFocus } from './utils/criterionFocus';
import HomeStories from './components/HomeStories';
import HomeHero from './components/home/HomeHero';
import { useMediaQuery } from './utils/useMediaQuery';
import MediaSwitchTitle from './components/MediaSwitchTitle';
import { CommonRating, getCommonRatings } from './services/commonFilms';
const AccountMergeModal = lazy(() => import('./components/AccountMergeModal'));
const CinemaSubscriptionSetupModal = lazy(
  () => import('./components/CinemaSubscriptionSetupModal')
);
const CinemaHistoryImportModal = lazy(() => import('./components/CinemaHistoryImportModal'));
const CinemaSubscriptionDetailsModal = lazy(
  () => import('./components/CinemaSubscriptionDetailsModal')
);
const FavoriteCinemasModal = lazy(() => import('./components/FavoriteCinemasModal'));
const ShowtimesSheet = lazy(() => import('./components/ShowtimesList'));
const TicketQrSheet = lazy(() => import('./components/TicketQrSheet'));
const BookingReturnSheet = lazy(() => import('./components/BookingReturnSheet'));
const TicketImportModal = lazy(() => import('./components/TicketImportModal'));
const PosterScanModal = lazy(() => import('./components/PosterScanModal'));
const ZestModal = lazy(() => import('./components/ZestModal'));
import {
  TOUR_STEPS,
  RATING_TOUR_STEPS,
  RATING_TOUR_SEEN_ID,
  SERIES_TOUR_SEEN_ID,
  SERIES_SHEET_TOUR_SEEN_ID,
  TourStep,
  seriesTourSteps,
  seriesSheetTourSteps,
} from './constants/tour';

/** Une note IMDb bouge peu : une vérification par semaine suffit, le serveur fait de même. */
const IMDB_RECHECK_MS = 7 * 24 * 60 * 60 * 1_000;

/**
 * Le parcours d'entrée reste à l'écran entre la connexion et le profil prêt.
 * Gardé en session : la connexion Google recharge la page au retour.
 */
const ENTRY_HOLD_KEY = 'bitter_entry_hold';

/**
 * Compte tout juste créé : ni réponses de profil ni film. Le trigger
 * `handle_new_user` a déjà posé une ligne « Utilisateur », d'où ce critère plutôt
 * que l'absence de ligne. Dans le doute (lecture en échec), on ne redemande rien.
 */
const isFreshAccount = async (userId: string, row: Record<string, any> | null): Promise<boolean> => {
  if (!supabase) return false;
  if (row && (row.age || row.viewing_preference)) return false;
  const { count, error } = await supabase
    .from('user_movies')
    .select('profile_id', { count: 'exact', head: true })
    .eq('profile_id', userId)
    .is('deleted_at', null);
  if (error) return false;
  return (count ?? 0) === 0;
};

/** Prénom et nom connus d'avance : ceux du compte Google, sinon ceux déjà en ligne. */
const entryPrefill = (user: any, row: Record<string, any> | null): EntryAccount['prefill'] => {
  const meta = user?.user_metadata ?? {};
  const fromGoogle =
    user?.app_metadata?.provider === 'google' ||
    (user?.identities ?? []).some((identity: any) => identity?.provider === 'google');
  const [first = '', ...rest] = String(meta.full_name || meta.name || '').trim().split(/\s+/);
  const rowFirst = row?.first_name && row.first_name !== 'Utilisateur' ? row.first_name : '';
  return {
    firstName: meta.given_name || first || rowFirst,
    lastName: meta.family_name || rest.join(' ') || row?.last_name || '',
    fromGoogle,
  };
};

// Lazy loading components
const AnalyticsView = lazy(() => import('./components/AnalyticsView'));
const DiscoverView = lazy(() => import('./components/DiscoverView'));
const CalendarView = lazy(() => import('./components/CalendarView'));
const TvCalendar = lazy(() => import('./components/TvCalendar'));
const MovieDeck = lazy(() => import('./components/MovieDeck'));
const AddMovieModal = lazy(() => import('./components/AddMovieModal'));
const ChangelogModal = lazy(() => import('./components/ChangelogModal'));
const OnboardingModal = lazy(() => import('./components/OnboardingModal'));
const CineAssistant = lazy(() => import('./components/CineAssistant'));
const MovieDetailModal = lazy(() => import('./components/MovieDetailModal'));
const SeriesDetailModal = lazy(() => import('./components/SeriesDetailModal'));
const UpNext = lazy(() => import('./components/UpNext'));
const SeriesFlow = lazy(() => import('./components/SeriesFlow'));
type EpisodeCompanionComponent = typeof import('./components/EpisodeCompanion').default;
/**
 * Le mode épisode, chargé à la demande mais toujours avant d'être affiché, et
 * pas par `lazy` : la transition depuis la carte « À suivre » a besoin qu'il
 * rende dès la première image, alors que `lazy` suspend au premier rendu.
 */
let episodeCompanionModule: Promise<EpisodeCompanionComponent> | null = null;
const loadEpisodeCompanion = () =>
  (episodeCompanionModule ??= import('./components/EpisodeCompanion').then((m) => m.default));

/** L'image de la carte « À suivre » d'une série, point de départ de la transition. */
const episodeHeroOf = (seriesId: string) =>
  document.querySelector<HTMLElement>(`[data-episode-hero="${CSS.escape(seriesId)}"]`);
const canMorph = () =>
  typeof document.startViewTransition === 'function' &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const SharedSpacesModal = lazy(() => import('./components/SharedSpacesModal'));
/** Code d'espace reçu par un lien « Inviter », en attente d'un compte. */
const PENDING_JOIN_KEY = 'bitter_pending_join';
/**
 * Espace reçu par un lien `?space=` (et film éventuel), gardé le temps de se
 * connecter : l'app peut se recharger pendant qu'on va chercher le code dans
 * ses e-mails, et l'adresse a déjà été nettoyée. Un jour au plus.
 */
const PENDING_SPACE_KEY = 'bitter_pending_space';
const UUID_RE = /^[0-9a-f-]{36}$/i;
type PendingSpaceLink = { id: string; movie: string | null };
const clearPendingSpace = () => {
  try {
    localStorage.removeItem(PENDING_SPACE_KEY);
  } catch {
    // Stockage indisponible : rien à effacer.
  }
};
const savePendingSpace = (link: PendingSpaceLink) => {
  try {
    localStorage.setItem(PENDING_SPACE_KEY, JSON.stringify({ ...link, at: Date.now() }));
  } catch {
    // Stockage indisponible : le lien ne vaut que pour cette ouverture.
  }
};
const readPendingSpace = (): PendingSpaceLink | null => {
  try {
    const raw = localStorage.getItem(PENDING_SPACE_KEY);
    if (!raw) return null;
    const { id, movie, at } = JSON.parse(raw) ?? {};
    if (typeof id === 'string' && UUID_RE.test(id) && typeof at === 'number' && Date.now() - at < 86_400_000) {
      return { id, movie: typeof movie === 'string' && UUID_RE.test(movie) ? movie : null };
    }
  } catch {
    // Valeur illisible : on l'efface ci-dessous.
  }
  clearPendingSpace();
  return null;
};
const SharedSpaceView = lazy(() => import('./components/SharedSpaceView'));
const NewFeaturesModal = lazy(() => import('./components/NewFeaturesModal'));
const ProfileModal = lazy(() => import('./components/ProfileModal'));
const CinemaPortraitModal = lazy(() => import('./components/CinemaPortraitModal'));
const RecommendationsModal = lazy(() => import('./components/RecommendationsModal'));
const LetterboxdImport = lazy(() => import('./components/LetterboxdImport'));

type SortOption = 'Date' | 'Rating' | 'Year' | 'Title';
type ViewMode = 'Feed' | 'Analytics' | 'Discover' | 'Calendar' | 'Deck' | 'SharedSpace';
type FeedTab = 'history' | 'queue';

/**
 * Menu de tri maison : le <select> natif ouvrait le picker système d'iOS au milieu
 * d'une interface entièrement dessinée, et n'affichait pas l'option active.
 */
const SortMenu = memo(
  ({
    value,
    onChange,
    options,
  }: {
    value: SortOption;
    onChange: (v: SortOption) => void;
    options: { value: SortOption; label: string }[];
  }) => {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!open) return;
      const onPointerDown = (e: MouseEvent) => {
        if (!ref.current?.contains(e.target as Node)) setOpen(false);
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false);
      };
      document.addEventListener('mousedown', onPointerDown);
      document.addEventListener('keydown', onKeyDown);
      return () => {
        document.removeEventListener('mousedown', onPointerDown);
        document.removeEventListener('keydown', onKeyDown);
      };
    }, [open]);

    const current = options.find((o) => o.value === value) ?? options[0];

    return (
      <div className="relative shrink-0" ref={ref}>
        <button
          onClick={() => {
            haptics.soft();
            setOpen((o) => !o);
          }}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex items-center gap-1.5 bg-stone-100 dark:bg-[#1a1a1a] px-3 py-2 rounded-full"
        >
          <SlidersHorizontal size={12} className="text-stone-400" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-charcoal dark:text-white">
            {current.label}
          </span>
          <svg
            width="8"
            height="8"
            viewBox="0 0 10 10"
            fill="none"
            className={`text-stone-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          >
            <path
              d="M2 3.5L5 6.5L8 3.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {open && (
          <div
            role="listbox"
            className="absolute right-0 top-full mt-2 z-50 min-w-[150px] bg-white dark:bg-[#1a1a1a] border border-stone-200 dark:border-white/10 rounded-2xl shadow-xl overflow-hidden animate-[fadeIn_0.15s_ease-out]"
          >
            {options.map((o) => (
              <button
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  haptics.soft();
                  onChange(o.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-4 py-2.5 text-[10px] font-black uppercase tracking-widest transition-colors ${
                  o.value === value
                    ? 'bg-stone-100 dark:bg-white/10 text-charcoal dark:text-white'
                    : 'text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-white/5'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);

const App: React.FC = () => {
  const { t, language } = useLanguage();
  // À la racine, donc valable sur tous les écrans : sans ça, le client Supabase
  // reste verrouillé après un passage en arrière-plan et plus aucune requête ne
  // part, jusqu'au redémarrage de l'application. Voir utils/useResumeRefresh.
  useSupabaseWake();
  const STORAGE_KEY = 'the_bitter_profiles_v2';
  const LAST_PROFILE_ID_KEY = 'THE_BITTER_LAST_PROFILE_ID';
  const LAST_SEEN_VERSION_KEY = 'the_bitter_last_seen_version';
  const HIDE_NEW_FEATURES_KEY = 'the_bitter_hide_new_features';
  const SEEN_TOOLTIPS_KEY = 'the_bitter_seen_tooltips';
  const MEDIA_MODE_KEY = 'bitter_media_mode';
  const linkedProfileKey = (userId: string) => `bitter_linked_profile_${userId}`;

  const [session, setSession] = useState<any | null>(null);
  /** Session lue au moment de l'exécution, pour les traitements différés. */
  const sessionRef = useRef<any | null>(null);
  sessionRef.current = session;
  const [authLoading, setAuthLoading] = useState(true);
  // Amorçage complet : vérification de session PUIS migration éventuelle. Distinct
  // de `authLoading`, qui retombe dès la session connue pour ne pas retenir l'UI
  // pendant une migration réseau. Sert uniquement à retirer le splash.
  const [bootstrapping, setBootstrapping] = useState(true);
  const [showWelcome, setShowWelcome] = useState(true);
  // Compte neuf qui n'a pas encore dit qui il est : l'app attend son profil.
  const [pendingProfileSetup, setPendingProfileSetup] = useState<{
    userId: string;
    row: Record<string, any> | null;
    prefill: EntryAccount['prefill'];
  } | null>(null);
  const [entryHold, setEntryHold] = useState(() => {
    try {
      return sessionStorage.getItem(ENTRY_HOLD_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showProfileLinking, setShowProfileLinking] = useState(false);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  /**
   * Profils lus au moment de l'exécution. L'effet de téléchargement ne dépend pas
   * de `profiles` (il bouclerait sur lui-même), il a pourtant besoin de savoir
   * si l'appareil est réellement vierge : sans ce ref il lirait une valeur figée
   * au premier rendu, donc un tableau vide, et recréerait un profil à chaque fois.
   */
  const profilesRef = useRef<UserProfile[]>([]);
  profilesRef.current = profiles;
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  /**
   * Vrai quand l'utilisateur a lui-même demandé le sélecteur de profils.
   *
   * `activeProfileId` à null ne suffit pas à distinguer les deux situations : un
   * appareil vierge et un retour volontaire au sélecteur y ressemblent trait pour
   * trait. Sans ce drapeau, l'effet de téléchargement reconstruisait un profil et
   * le réactivait aussitôt, renvoyant l'utilisateur dans le feed sans qu'il ait pu
   * changer quoi que ce soit, en ajoutant un doublon à chaque tentative.
   */
  const [choosingProfile, setChoosingProfile] = useState(false);
  const choosingProfileRef = useRef(false);
  choosingProfileRef.current = choosingProfile;
  const [viewMode, setViewMode] = useState<ViewMode>('Feed');
  const [feedTab, setFeedTab] = useState<FeedTab>('history');
  /** Les films vus en cartes ou en mur ; le choix reste sur ce téléphone. */
  const [historyView, setHistoryView] = useState<'cards' | 'wall'>(() => {
    try {
      return localStorage.getItem('bitter_history_view') === 'wall' ? 'wall' : 'cards';
    } catch {
      return 'cards';
    }
  });
  /** « Synchroniser mon agenda » : le lien d'abonnement iCal. */
  const [showAgendaSync, setShowAgendaSync] = useState(false);
  /** Le film ouvert depuis le mur : sa carte dépliée, par-dessus. */
  const [wallMovieId, setWallMovieId] = useState<string | null>(null);
  const changeHistoryView = (view: 'cards' | 'wall') => {
    setHistoryView(view);
    try {
      localStorage.setItem('bitter_history_view', view);
    } catch {
      // Sans stockage, le choix vaut pour cette visite.
    }
  };
  // null = l'utilisateur n'a pas encore tranché : on ouvre le bloc dès que la
  // collection est assez fournie pour que les stats disent quelque chose.
  const [showFeedStats, setShowFeedStats] = useState<boolean | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('Date');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
  const [tmdbIdToLoad, setTmdbIdToLoad] = useState<number | null>(null);
  const [initialStatusForAdd, setInitialStatusForAdd] = useState<MovieStatus | 'watching'>('watched');
  const [watchlistGenreFilter, setWatchlistGenreFilter] = useState<string>('all');
  const [tonightPick, setTonightPick] = useState<Movie | null>(null);
  const [isPickAnimating, setIsPickAnimating] = useState(false);
  const [historyGenreFilter, setHistoryGenreFilter] = useState<string>('all');
  /** Mode Séries, onglet « Suivies » : n'afficher qu'un état (en cours, en pause…). */
  const [seriesStateFilter, setSeriesStateFilter] = useState<TvWatchState | 'all'>('all');
  const [selectedMood, setSelectedMood] = useState<MoodPreset>(null);
  const [activeVibeSort, setActiveVibeSort] = useState<VibeAxis | null>(null);
  const [showTonightControls, setShowTonightControls] = useState(false);
  const [minRatingFilter, setMinRatingFilter] = useState(0);
  const [yearMinFilter, setYearMinFilter] = useState<number | null>(null);
  const [yearMaxFilter, setYearMaxFilter] = useState<number | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [feedPage, setFeedPage] = useState(1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  /** La loupe de l'accueil : fermée, elle n'occupe qu'un bouton dans la ligne de commandes. */
  const [searchOpen, setSearchOpen] = useState(false);
  /** Le tri du mur, choisi dans le menu « Récents ▾ ». */
  const [wallFilter, setWallFilter] = useState<WallFilter>(readWallFilter);
  const [showWallSort, setShowWallSort] = useState(false);
  /** Les billets des espaces, ouverts depuis les avatars empilés à côté du titre. */
  const [showSpacesSheet, setShowSpacesSheet] = useState(false);

  /**
   * La « stance » : l'application est-elle en mode Films ou en mode Séries ?
   *
   * Un seul état, lu par toutes les vues, plutôt qu'un sélecteur par écran :
   * basculer une fois doit reteinter le fil, la découverte, les statistiques et
   * le bouton d'ajout. La barre de navigation, elle, ne change pas — ce sont
   * deux parties sur le même squelette, pas deux applications.
   *
   * Mémorisé par appareil : quelqu'un qui suit surtout des séries retrouve sa
   * partie au lancement suivant.
   */
  const [mediaMode, setMediaMode] = useState<'movie' | 'tv'>(() => {
    try {
      return localStorage.getItem(MEDIA_MODE_KEY) === 'tv' ? 'tv' : 'movie';
    } catch {
      return 'movie';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(MEDIA_MODE_KEY, mediaMode);
    } catch {
      // Navigation privée ou stockage plein : la bascule reste utilisable, elle
      // repart simplement sur « Films » au prochain lancement.
    }
  }, [mediaMode]);

  /** La série dont la fiche est ouverte, ou null. */
  const [openSeries, setOpenSeries] = useState<Movie | null>(null);
  const [seasonToResume, setSeasonToResume] = useState<{ seriesId: string; number: number } | null>(null);
  /** Le mode épisode ouvert, sur la série et le moment voulus. */
  const [companion, setCompanion] = useState<{
    seriesId: string;
    phase: CompanionPhase;
    /** Ouvert par la transition depuis la carte : il se referme de la même façon. */
    morph?: boolean;
    image?: string;
  } | null>(null);
  /** La question ouverte sur une série : note d'épisode, place, ou saison finie. */
  const [seriesFlow, setSeriesFlow] = useState<{ seriesId: string; start: SeriesFlowStart } | null>(null);
  const [EpisodeCompanionView, setEpisodeCompanionView] = useState<EpisodeCompanionComponent | null>(null);

  // Le mode épisode demandé sans transition (retour d'un épisode) : on le charge.
  useEffect(() => {
    if (!companion || EpisodeCompanionView) return;
    let active = true;
    loadEpisodeCompanion()
      .then((view) => active && setEpisodeCompanionView(() => view))
      .catch(() => {
        /* Hors ligne : le mode épisode attendra la prochaine demande. */
      });
    return () => {
      active = false;
    };
  }, [companion, EpisodeCompanionView]);

  /**
   * Ouvre le mode épisode depuis une carte : l'image de la carte s'agrandit
   * jusqu'à devenir l'affiche de la séance (View Transitions). Sans le support
   * du navigateur, ou mouvements réduits demandés, il s'ouvre simplement.
   */
  const openCompanion = async (series: Movie, phase: CompanionPhase, image?: string) => {
    const view = await loadEpisodeCompanion().catch(() => null);
    const hero = episodeHeroOf(series.id);
    if (!view || !hero || !canMorph()) {
      setCompanion({ seriesId: series.id, phase, image });
      return;
    }
    hero.style.setProperty('view-transition-name', 'episode-hero');
    const transition = document.startViewTransition(() => {
      hero.style.removeProperty('view-transition-name');
      flushSync(() => {
        setEpisodeCompanionView(() => view);
        setCompanion({ seriesId: series.id, phase, image, morph: true });
      });
    });
    transition.finished.finally(() => hero.style.removeProperty('view-transition-name'));
  };

  /** Le chemin inverse : l'affiche redevient la carte, si la carte est toujours là. */
  const closeCompanion = () => {
    const hero = companion?.morph ? episodeHeroOf(companion.seriesId) : null;
    if (!hero || !canMorph()) {
      setCompanion(null);
      return;
    }
    const transition = document.startViewTransition(() => {
      flushSync(() => setCompanion(null));
      hero.style.setProperty('view-transition-name', 'episode-hero');
    });
    transition.finished.finally(() => hero.style.removeProperty('view-transition-name'));
  };

  /**
   * Saison à noter, préremplie mais **pas encore dans la collection**.
   *
   * Distinct d'`editingMovie` à dessein : c'est lui, et lui seul, qui fait
   * prendre à `handleSaveMovie` le chemin « modifier » plutôt que « ajouter ».
   * Une saison notée pour la première fois doit être ajoutée ; le brouillon ne
   * sert qu'à préremplir le formulaire.
   */
  const [seasonDraft, setSeasonDraft] = useState<Movie | null>(null);

  const [mediaTypeToLoad, setMediaTypeToLoad] = useState<'movie' | 'tv'>('movie');
  const [previewTmdbId, setPreviewTmdbId] = useState<number | null>(null);
  /** « Ma note » ouverte : l'identifiant, pour toujours lire la version à jour après une modification. */
  const [myRatingId, setMyRatingId] = useState<string | null>(null);
  const [previewMediaType, setPreviewMediaType] = useState<'movie' | 'tv'>('movie');
  const [previewDirector, setPreviewDirector] = useState<{ name: string; id?: number } | null>(
    null
  );
  const [showSharedSpaces, setShowSharedSpaces] = useState(false);
  const [activeSharedSpace, setActiveSharedSpace] = useState<SharedSpace | null>(null);
  const [sharedSpaceRefreshTrigger, setSharedSpaceRefreshTrigger] = useState(0);
  const [showCalibration, setShowCalibration] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  /**
   * La bannière ne s'affiche que tant que la question n'a pas été tranchée. Elle
   * réapparaissait à chaque ouverture parce que le choix n'était jamais relu.
   */
  const [showConsent, setShowConsent] = useState(() => readConsent() === null);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [showCineAssistant, setShowCineAssistant] = useState(false);
  const [deckAdvanceTrigger, setDeckAdvanceTrigger] = useState(0);
  const [showNewFeatures, setShowNewFeatures] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showPortrait, setShowPortrait] = useState(false);
  const [portraitFromAccount, setPortraitFromAccount] = useState(false);
  useEffect(() => { setShowPortrait(false); setPortraitFromAccount(false); }, [activeProfileId, session?.user?.id]);
  const [showCinemaFil, setShowCinemaFil] = useState(false);
  /** Le Fil du jour : le pari, « Tu maintiens ? », le film mystère, puis les actus. */
  const [showDailyFil, setShowDailyFil] = useState(false);
  useEffect(() => onOpenDailyFil(() => setShowDailyFil(true)), []);
  /** Calendrier ouvert depuis le bandeau ciné de Découvrir : directement sur « À venir ». */
  const [calendarTab, setCalendarTab] = useState<'upcoming' | undefined>(undefined);
  /**
   * Demandes envoyées au calendrier par la barre du bas : « Planifier une séance »
   * (le +) et « Scanner un billet » (son menu). CalendarView traite chaque valeur
   * nouvelle une fois ; on les remet à zéro en le quittant, pour qu'une demande
   * ancienne ne se rejoue pas au retour.
   */
  const [showPageActions, setShowPageActions] = useState(false);
  const [globalAddRequest, setGlobalAddRequest] = useState(0);
  const [calendarContextDay, setCalendarContextDay] = useState(() => calendarDay(Date.now()));
  const [discoverAction, setDiscoverAction] = useState<DiscoverActionRequest>();
  const [spaceAction, setSpaceAction] = useState<SpaceActionRequest>();
  const spaceInvite = useRef<(() => void) | null>(null);
  useEffect(() => {
    setShowPageActions(false);
    setShowTonightControls(false);
    if (viewMode !== 'Discover') setDiscoverAction(undefined);
    if (viewMode !== 'SharedSpace') { setSpaceAction(undefined); spaceInvite.current = null; }
  }, [viewMode, mediaMode]);
  const [calendarPlanRequest, setCalendarPlanRequest] = useState(0);
  const [calendarImportRequest, setCalendarImportRequest] = useState(0);
  useEffect(() => {
    if (viewMode !== 'Calendar' || mediaMode !== 'movie') {
      setCalendarTab(undefined);
      setCalendarPlanRequest(0);
      setCalendarImportRequest(0);
    }
  }, [viewMode, mediaMode]);
  /** Fenêtre d'ajout ouverte par la barre du bas : elle propose « Autre chose ? ». */
  const [addFromNav, setAddFromNav] = useState(false);
  /** Ouverte par « Dicter un avis » : l'avis passe au premier plan dès le film choisi. */
  const [addFocusReview, setAddFocusReview] = useState(false);
  /** Film noté ouvert pour son avis seul (« Dicter » / « Écrire » sous sa note). */
  const [addReviewOnly, setAddReviewOnly] = useState<'dictate' | 'write' | null>(null);
  /** « Dicter un avis » : le choix du film, avant la fenêtre de notation. */
  const [dictatePickerOpen, setDictatePickerOpen] = useState(false);
  const [posterScanOpen, setPosterScanOpen] = useState(false);
  /** Zest, l'agent : ouvert depuis l'en-tête ou l'appui long sur le +. */
  const [zestOpen, setZestOpen] = useState(false);
  /** Ce que Zest a préparé pour la grille de notation, posé une fois le film chargé. */
  const [zestPrefill, setZestPrefill] = useState<ZestPrefill | null>(null);
  // Toutes les fermetures (enregistrement compris) : la prochaine ouverture par
  // une fiche ou par Découvrir ne doit hériter ni de « Autre chose ? » ni de la dictée.
  useEffect(() => {
    if (!isModalOpen) {
      setAddFromNav(false);
      setAddFocusReview(false);
      setAddReviewOnly(null);
    }
  }, [isModalOpen]);
  /** Change à chaque ouverture par la barre : la fenêtre repart de zéro même si elle était ouverte. */
  const [addModalSeq, setAddModalSeq] = useState(0);
  /** Affiches cochées par appui long ; la barre du bas devient leur barre d'actions. */
  const [selection, setSelection] = useState<SelectedWork[]>([]);
  /** Story d'un film vu, ouverte par « Partager » dans la barre de sélection. */
  const [storyMovie, setStoryMovie] = useState<Movie | null>(null);
  useEffect(() => {
    trackPageView(viewMode);
  }, [viewMode]);
  /** Profil ouvert depuis Découvrir : descendre directement à « Mes habitudes ». */
  const [profileFocusHabits, setProfileFocusHabits] = useState(false);
  const [showLetterboxdImport, setShowLetterboxdImport] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    timeoutId: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [showRecommendationsModal, setShowRecommendationsModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [reportContext, setReportContext] = useState<{ message: string; where?: string } | null>(null);
  // Abonnement cinéma : configuration, rattrapage historique, détail des économies.
  const [showCinemaSetup, setShowCinemaSetup] = useState(false);
  const [showCinemaImport, setShowCinemaImport] = useState(false);
  const [showCinemaDetails, setShowCinemaDetails] = useState(false);
  // Cinéma favori : d'où viennent les séances proposées sur la fiche film.
  const [showFavoriteCinema, setShowFavoriteCinema] = useState(false);
  /** Le film « à voir » dont on regarde les séances dans ses cinémas. */
  /** Le film dont on regarde les séances : une carte « À voir », la frise des sorties, Découvrir. */
  const [showtimesMovie, setShowtimesMovie] = useState<{ tmdbId?: number; title: string; posterUrl?: string; releaseDate?: string } | null>(null);
  // Sauvegarde en ligne du profil rattaché.
  const [showAccountSync, setShowAccountSync] = useState(false);
  /**
   * Espaces de l'utilisateur, chargés seulement pour le raccourci « proposer une
   * sortie ». La modale des espaces garde sa propre lecture : elle s'ouvre bien plus
   * souvent que l'onglet des sorties, et n'a pas à dépendre de lui.
   */
  const [mySpaces, setMySpaces] = useState<SharedSpace[]>([]);
  /** Ce que montre le billet de chaque espace à l'accueil : demandes, affiches, membres. */
  const [spaceOverview, setSpaceOverview] = useState<Map<string, SpaceOverview>>(new Map());
  /** Le talon orange touché : la feuille « qui manque, relancer ». */
  const [waitingSpace, setWaitingSpace] = useState<SharedSpace | null>(null);
  /** Film arrivé par un lien de relance (`?vote=`) : sa carte passe en premier. */
  const [focusVoteId, setFocusVoteId] = useState<string | null>(null);
  /** Votes donnés depuis l'accueil, retirés de la carte sans attendre la relecture. */
  const [votedHere, setVotedHere] = useState<Set<string>>(new Set());
  /** « Plus tard » : la carte revient le lendemain. Gardé sur l'appareil. */
  const [voteLater, setVoteLater] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('bitter_vote_later') || '{}') as Record<string, number>;
    } catch {
      return {};
    }
  });
  /** Relit la liste des espaces : après en avoir créé, rejoint ou quitté un. */
  const [spacesReload, setSpacesReload] = useState(0);
  /** Incrémenté quand un lien `?join=` arrive, pour le traiter sans attendre. */
  const [pendingJoinTick, setPendingJoinTick] = useState(0);
  /** Film d'un espace que l'on vient noter, avec le verdict déjà donné s'il existe. */
  const [sharedMovieToRate, setSharedMovieToRate] = useState<any | null>(null);
  const [sharedRatingToEdit, setSharedRatingToEdit] = useState<any | null>(null);
  /** Feuille « Voir avec… » / « Demander son avis ». */
  const [shareSheet, setShareSheet] = useState<{
    kind: ShareKind;
    movie: Movie | MovieFormData;
    preselect?: string[];
    openDates?: boolean;
  } | null>(null);
  /** Pour chaque film de ma liste, les proches qui l'attendent aussi. */
  const [commonWishes, setCommonWishes] = useState<Map<string, CommonWish[]>>(new Map());
  /** Films vus que des membres de mes espaces ont notés aussi, avec leur note. */
  const [commonRatings, setCommonRatings] = useState<Map<string, CommonRating[]>>(new Map());
  /** La question posée juste après un ajout ou une note, sous forme de barre. */
  const [socialNudge, setSocialNudge] = useState<{ kind: ShareKind; movie: Movie } | null>(null);
  const dismissSocialNudge = useCallback(() => setSocialNudge(null), []);
  /** Note donnée depuis l'accueil sur un film qui est aussi dans un de mes espaces. */
  const [spacePrompt, setSpacePrompt] = useState<{ movie: Movie; copies: SpaceCopy[] } | null>(null);
  const dismissSpacePrompt = useCallback(() => setSpacePrompt(null), []);
  /** Incrémenté pour ouvrir la cloche : notification push touchée. */
  const [notifOpenSignal, setNotifOpenSignal] = useState(0);
  /** Film à ouvrir en arrivant dans un espace depuis une notification. */
  const [spaceFocusMovieId, setSpaceFocusMovieId] = useState<string | null>(null);
  /** Notification touchée : son identifiant quand on le connaît, sinon `true` (ouvrir la cloche). */
  const [pendingNotifOpen, setPendingNotifOpen] = useState<string | boolean>(false);
  /** Rappel de séance touché : la séance dont on ouvre « Quand partir ? ». */
  const [routeScreeningId, setRouteScreeningId] = useState<string | undefined>();
  /** Lien d'invitation reçu : qui attend, pour quel film. */
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const claimingRef = useRef(false);
  /** Pourquoi proposer les notifications maintenant, et d'où vient la question. */
  const [pushPrompt, setPushPrompt] = useState<{ reason: string; source: string; benefits?: string[] } | null>(null);
  /** Notifications non lues de la cloche, pour le bandeau d'accueil. */
  const [bellUnread, setBellUnread] = useState(0);
  /** « Tes notifications » : la vérification unique, à montrer quand l'accueil est libre. */
  const [pushCheckDue, setPushCheckDue] = useState(() => !pushCheckSeen());
  // Lien partagé d'un espace (`?space=`, récap du mois ou blind test).
  const [pendingSpaceLink, setPendingSpaceLink] = useState<PendingSpaceLink | null>(() => readPendingSpace());
  const [openInAppStory, setOpenInAppStory] = useState<string | null>(null);
  const pushAskedRef = useRef(false);
  /** Compte tout juste créé : la visite guidée attend que la question des notifications soit réglée. */
  const tourAfterPushRef = useRef(false);
  /**
   * Au plus une fois par session, et seulement si c'est utile (appareil pas
   * abonné, pas de refus, délai de trois jours depuis la dernière question).
   */
  const askPush = useCallback(async (reason: string, source: string, benefits?: string[]): Promise<boolean> => {
    if (pushAskedRef.current) return false;
    if (!(await canOfferPush())) return false;
    pushAskedRef.current = true;
    setPushPrompt({ reason, source, benefits });
    return true;
  }, []);

  /**
   * Fin d'inscription ou de sauvegarde : la question arrive sans contexte, il
   * faut donc dire ce qu'on y gagne. Un léger délai laisse l'accueil s'afficher
   * avant que la fenêtre ne monte.
   */
  const askPushAfterSignup = useCallback(
    (source: 'signup' | 'save', thenTour: boolean) => {
      const benefits = [t('push.benefitFriends'), t('push.benefitScreening'), t('push.benefitSeries'), t('push.benefitRelease')];
      window.setTimeout(() => {
        void askPush(t('push.reasonSignup'), source, benefits).then((asked) => {
          if (!thenTour) return;
          if (asked) tourAfterPushRef.current = true;
          else setPendingTour('main');
        });
      }, 700);
    },
    [askPush, t]
  );
  const inviteSyncPromptedRef = useRef(false);
  const [mergeChoice, setMergeChoice] = useState<{ remote: number; local: number } | null>(null);
  /** Films déjà présents sur le compte, pour savoir ce qui reste à envoyer. */
  /**
   * Œuvres déjà présentes sur le compte, par clé composite.
   *
   * Un simple `Set<number>` de tmdbId confondait une série et ses saisons, qui
   * auraient toutes compté comme « déjà synchronisée » dès que l'une l'était.
   */
  const [remoteWorkKeys, setRemoteWorkKeys] = useState<Set<WorkKey>>(new Set());
  const [rewatchMovie, setRewatchMovie] = useState<Movie | null>(null);
  const [calendarWatchedDay, setCalendarWatchedDay] = useState<string | undefined>();
  // Lu dès la création de l'état : lu dans un effet, il valait [] au premier
  // rendu, et l'effet d'enregistrement pouvait écraser la liste avant sa lecture.
  const [seenTooltips, setSeenTooltips] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SEEN_TOOLTIPS_KEY) ?? '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  // Deux visites guidées : 'main' à la création du profil (découverte des pages),
  // 'rating' à la première ouverture de l'écran d'ajout (notation et Bitter+).
  const [activeTour, setActiveTour] = useState<'main' | 'rating' | 'series' | 'seriesSheet' | null>(null);
  /** Le parcours séries ou celui de la fiche, figé à son lancement : il dépend de ce qu'il y a à montrer. */
  const [seriesSteps, setSeriesSteps] = useState<TourStep[]>([]);
  // Les deux parcours démarrent tout seuls : on demande d'abord, on n'impose pas.
  const [pendingTour, setPendingTour] = useState<'main' | 'rating' | 'series' | 'seriesSheet' | null>(null);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const tourSteps =
    activeTour === 'rating'
      ? RATING_TOUR_STEPS
      : activeTour === 'series' || activeTour === 'seriesSheet'
        ? seriesSteps
        : TOUR_STEPS;
  const tourStep = activeTour ? tourSteps[tourStepIndex] : null;
  const tourActive = activeTour !== null;
  const [activeTooltip, setActiveTooltip] = useState<{
    id: string;
    title: string;
    content: React.ReactNode;
  } | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || null,
    [profiles, activeProfileId]
  );

  // Les fêtes (1er décembre → 6 janvier) : la neige de l'accueil et le sapin doré de
  // l'en-tête, qui l'éteint ou la rallume. L'intro passe une fois par saison, sur
  // l'accueil, quand aucune visite guidée n'est en cours.
  const { theme } = useTheme();
  const holidayDate = useAdventDate();
  const holidaySeason = isHolidaySeason(holidayDate);
  const adventDays = adventAvailable(holidayDate);
  const [adventProfile, setAdventProfile] = useState<string | null>(null);
  const adventEdit = useRef<{ profileId: string; movieId: string; saved: (film: Movie) => void } | null>(null);
  const adventPending = !!activeProfile && !!adventDays && holidayDate.getDate() <= 24
    && !readAdventEntry(activeProfile.id, holidayDate.getFullYear(), adventDays)?.opened;
  const [holidayOn, setHolidayOn] = useState(readHolidayOn);
  const [holidayIntro, setHolidayIntro] = useState<'none' | 'open' | 'closing'>('none');
  /** L'accueil des films en grand. Pendant la visite guidée, l'accueil simple, dont elle éclaire les boutons. */
  const heroHome = viewMode === 'Feed' && mediaMode === 'movie' && !!activeProfile && !tourActive;
  /** Sur téléphone, l'image passe sous l'en-tête. */
  const heroBleed = useMediaQuery('(max-width: 639.98px)') && heroHome;
  // En janvier, l'année prend la place du sapin et de la neige sur l'accueil des films.
  const holidayHome = holidaySeason && viewMode === 'Feed' && !!activeProfile && !(heroHome && holidayDate.getMonth() === 0);
  useEffect(() => {
    if (!holidayHome || holidayIntro !== 'none' || tourActive || pendingTour !== null || readHolidayIntroSeen()) return;
    // Les fenêtres du démarrage (nouveautés, notifications, invitation…) arrivent dans
    // les premières secondes : on leur laisse la place, puis on attend qu'aucune ne soit
    // ouverte, sinon le sapin irait se poser sous elle.
    const tryOpen = () => {
      const busy = Array.from(document.querySelectorAll('[role="dialog"]')).some((d) => d.getClientRects().length > 0);
      if (!busy) setHolidayIntro('open');
      return !busy;
    };
    let id = 0;
    const first = window.setTimeout(() => {
      if (tryOpen()) return;
      id = window.setInterval(() => {
        if (tryOpen()) window.clearInterval(id);
      }, 1200);
    }, 2500);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [holidayHome, holidayIntro, tourActive, pendingTour]);
  const toggleHoliday = useCallback(() => {
    haptics.soft();
    const next = !holidayOn;
    writeHolidayOn(next);
    setHolidayOn(next);
    setToastMessage(t(next ? 'holiday.on' : 'holiday.off'));
  }, [holidayOn, t]);
  const holidaySnowing = holidayHome && holidayOn && holidayIntro !== 'open';


  useEffect(() => {
    const savedProfiles = localStorage.getItem(STORAGE_KEY);
    let loadedProfiles: UserProfile[] = [];
    if (savedProfiles) {
      try {
        loadedProfiles = JSON.parse(savedProfiles);
        setProfiles(loadedProfiles);
      } catch (e) {
        if (import.meta.env.DEV) console.error('Error loading profiles', e);
      }
    }
    const lastProfileId = localStorage.getItem(LAST_PROFILE_ID_KEY);
    if (lastProfileId) {
      const exists = loadedProfiles.some((p) => p.id === lastProfileId);
      if (exists) {
        setActiveProfileId(lastProfileId);
        setShowWelcome(false);
        setViewMode('Feed');
      } else {
        localStorage.removeItem(LAST_PROFILE_ID_KEY);
      }
    }
    const lastSeenVersion = localStorage.getItem(LAST_SEEN_VERSION_KEY);
    const hideNewFeatures = localStorage.getItem(HIDE_NEW_FEATURES_KEY) === '1';
    if (!hideNewFeatures && lastSeenVersion !== RELEASE_HISTORY[0].version) {
      setShowNewFeatures(true);
    }

  }, []);

  useEffect(() => {
    setProfiles((prev) =>
      prev.map((profile) => ({
        ...profile,
        movies: profile.movies.map((movie) => {
          if (movie.status === 'watched' && !movie.watches) {
            const avg =
              (movie.ratings.story +
                movie.ratings.visuals +
                movie.ratings.acting +
                movie.ratings.sound) /
              4;
            return {
              ...movie,
              watches: [
                {
                  id: crypto.randomUUID(),
                  watch_number: 1,
                  watched_at: movie.dateWatched
                    ? new Date(movie.dateWatched).toISOString()
                    : new Date(movie.dateAdded).toISOString(),
                  ratings: movie.ratings,
                  review: movie.review || undefined,
                },
              ],
              watch_count: 1,
              first_rating: avg,
              current_rating: avg,
              avg_rating: avg,
            };
          }
          return movie;
        }),
      }))
    );
  }, []);

  useEffect(() => {
    if (activeProfileId) {
      localStorage.setItem(LAST_PROFILE_ID_KEY, activeProfileId);
    }
  }, [activeProfileId]);

  useEffect(() => {
    if (profiles.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
    }
  }, [profiles]);

  /**
   * Œuvres du profil actif dont la note IMDb manque ou date de plus d'une semaine.
   *
   * Une chaîne plutôt qu'un tableau : l'effet ci-dessous ne doit repartir que si
   * la liste change vraiment, pas à chaque note modifiée ailleurs dans le profil.
   */
  const imdbPending = useMemo(() => {
    const now = Date.now();
    return (activeProfile?.movies ?? [])
      .filter((m) => !m.imdbCheckedAt || now - m.imdbCheckedAt > IMDB_RECHECK_MS)
      .map(imdbLookupFor)
      .filter((lookup): lookup is ImdbLookup => lookup !== null)
      .map((lookup) => imdbKey(lookup.mediaType, lookup.tmdbId))
      .sort()
      .join(',');
  }, [activeProfile?.movies]);

  // Notes IMDb de la collection : lues dans le cache partagé, complétées par
  // l'Edge Function. Seul l'état local change, rien ne part vers `user_movies`.
  useEffect(() => {
    if (!imdbPending || !activeProfileId) return;
    const lookups: ImdbLookup[] = imdbPending.split(',').map((key) => {
      const [mediaType, tmdbId] = key.split(':');
      return { mediaType: mediaType === 'tv' ? 'tv' : 'movie', tmdbId: Number(tmdbId) };
    });
    let cancelled = false;
    fetchImdbRatings(lookups, 'high').then((ratings) => {
      if (cancelled || ratings.size === 0) return;
      const checkedAt = Date.now();
      setProfiles((prev) =>
        prev.map((p) =>
          p.id !== activeProfileId
            ? p
            : {
                ...p,
                movies: p.movies.map((m) => {
                  const lookup = imdbLookupFor(m);
                  const found = lookup && ratings.get(imdbKey(lookup.mediaType, lookup.tmdbId));
                  if (!found) return m;
                  return {
                    ...m,
                    imdbRating: found.rating ?? undefined,
                    imdbVotes: found.votes ?? undefined,
                    imdbCheckedAt: checkedAt,
                  };
                }),
              }
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [imdbPending, activeProfileId]);

  useEffect(() => {
    localStorage.setItem(SEEN_TOOLTIPS_KEY, JSON.stringify(seenTooltips));
  }, [seenTooltips]);

  // Amorçage terminé : le splash peut s'effacer. Il gère lui-même sa durée
  // plancher, donc on signale simplement dès que possible.
  useEffect(() => {
    if (!bootstrapping) notifySplashReady();
  }, [bootstrapping]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 2500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Tooltip Logic
  const showTooltip = (id: string, title: string, content: React.ReactNode) => {
    if (!seenTooltips.includes(id)) {
      setActiveTooltip({ id, title, content });
    }
  };

  const dismissTooltip = () => {
    if (activeTooltip) {
      setSeenTooltips((prev) => [...prev, activeTooltip.id]);
      setActiveTooltip(null);
    }
  };

  // Trigger tooltips based on viewMode
  useEffect(() => {
    if (!activeProfile) return;
    // La visite guidée pilote elle-même les changements de page : sans ce garde-fou,
    // chaque saut d'étape déclencherait en plus une bulle contextuelle par-dessus.
    if (tourActive) return;

    if (viewMode === 'Analytics' && !seenTooltips.includes('analytics_intro')) {
      showTooltip(
        'analytics_intro',
        t('tooltip.analytics.title'),
        t('tooltip.analytics.content')
      );
    } else if (viewMode === 'Calendar' && !seenTooltips.includes('calendar_intro')) {
      showTooltip(
        'calendar_intro',
        t('tooltip.calendar.title'),
        t('tooltip.calendar.content')
      );
    } else if (viewMode === 'Discover' && !seenTooltips.includes('discover_intro')) {
      showTooltip(
        'discover_intro',
        t('tooltip.discover.title'),
        t('tooltip.discover.content')
      );
    } else if (
      viewMode === 'Feed' &&
      // Posée en bas de l'écran, elle cacherait les boutons de l'accueil en grand.
      !heroHome &&
      activeProfile.movies.length > 0 &&
      !seenTooltips.includes('feed_intro')
    ) {
      // Delay feed intro slightly
      const timer = setTimeout(() => {
        showTooltip(
          'feed_intro',
          t('tooltip.feed.title'),
          t('tooltip.feed.content')
        );
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [viewMode, activeProfile, seenTooltips, tourActive, heroHome]);

  // C'est l'étape courante qui décide de la page affichée : le tuto se déroule sur
  // la vraie app, pas dans un carrousel. Le parcours notation ne pilote rien — il
  // se joue dans l'écran d'ajout que l'utilisateur vient d'ouvrir lui-même.
  useEffect(() => {
    if (activeTour !== 'main') return;
    const step = TOUR_STEPS[tourStepIndex];
    if (!step) return;

    if (step.page === 'Profile') {
      setShowProfile(true);
    } else if (step.page !== 'AddMovie') {
      setShowProfile(false);
      setViewMode(step.page);
    }
  }, [activeTour, tourStepIndex]);

  // Le parcours notation se déclenche à la première ouverture de l'écran d'ajout,
  // au moment où ses explications servent vraiment. On l'écarte en édition (pas de
  // champ de recherche) et en mode « À voir » (la grille de notation n'est pas rendue).
  useEffect(() => {
    if (!isModalOpen || activeTour !== null || pendingTour !== null) return;
    if (editingMovie || initialStatusForAdd !== 'watched') return;
    // Le parcours parle de films et pointe la recherche de film : sur l'ajout
    // d'une série, il décrivait un écran qui n'était pas celui qu'on voyait.
    if (mediaTypeToLoad === 'tv') return;
    if (seenTooltips.includes(RATING_TOUR_SEEN_ID)) return;

    // La modale est chargée en lazy : on la laisse se monter avant de proposer.
    const timer = setTimeout(() => setPendingTour('rating'), 500);
    return () => clearTimeout(timer);
  }, [isModalOpen, activeTour, pendingTour, editingMovie, initialStatusForAdd, mediaTypeToLoad, seenTooltips]);

  /** Ce que le parcours séries montrera, selon la collection du moment. */
  const seriesTourShape = () => {
    const series = allMovies.filter(isSeries);
    return {
      hasSeries: series.length > 0,
      // Ce que l'écran montre vraiment : « À suivre » garde aussi les séries en
      // pause ou à jour, et peut n'avoir encore rien chargé.
      hasWatching: !!document.querySelector('[data-tour="series-upnext"]'),
    };
  };

  /** Le parcours séries se joue sur l'écran Séries, onglet « Suivies », sans filtre. */
  const startSeriesTour = () => {
    setSeriesSteps(seriesTourSteps(seriesTourShape()));
    // Une bulle d'aide ouverte passerait par-dessus le tuto.
    setActiveTooltip(null);
    setShowProfile(false);
    setViewMode('Feed');
    setMediaMode('tv');
    setFeedTab('history');
    setSeriesStateFilter('all');
    setTourStepIndex(0);
    setActiveTour('series');
  };

  // Premier passage en mode Séries : on propose le parcours qui leur est propre.
  useEffect(() => {
    if (mediaMode !== 'tv' || viewMode !== 'Feed' || showProfile || isModalOpen) return;
    // Une bulle d'aide à l'écran passe d'abord : la proposition attend qu'elle soit fermée.
    if (!activeProfile || activeTour !== null || pendingTour !== null || activeTooltip) return;
    if (seenTooltips.includes(SERIES_TOUR_SEEN_ID)) return;
    const timer = setTimeout(() => setPendingTour('series'), 800);
    return () => clearTimeout(timer);
  }, [mediaMode, viewMode, showProfile, isModalOpen, activeProfile, activeTour, pendingTour, seenTooltips, activeTooltip]);

  /** Les proches ne sont montrés que si la fiche en affiche. */
  const seriesSheetShape = () => ({ hasFriends: !!document.querySelector('[data-tour="sheet-friends"]') });

  // Première fiche de série ouverte : on propose d'en faire le tour.
  useEffect(() => {
    if (!openSeries || isModalOpen || activeTour !== null || pendingTour !== null) return;
    if (seenTooltips.includes(SERIES_SHEET_TOUR_SEEN_ID)) return;
    // Le temps que la fiche charge sa carte et ses saisons.
    const timer = setTimeout(() => setPendingTour('seriesSheet'), 1200);
    return () => clearTimeout(timer);
  }, [openSeries, isModalOpen, activeTour, pendingTour, seenTooltips]);

  // Fiche refermée : la proposition ou le parcours qui la concernait n'a plus d'objet.
  useEffect(() => {
    if (openSeries) return;
    if (pendingTour === 'seriesSheet') setPendingTour(null);
    if (activeTour === 'seriesSheet') {
      setActiveTour(null);
      setSeenTooltips((prev) => (prev.includes(SERIES_SHEET_TOUR_SEEN_ID) ? prev : [...prev, SERIES_SHEET_TOUR_SEEN_ID]));
    }
  }, [openSeries, pendingTour, activeTour]);

  const acceptTour = () => {
    const variant = pendingTour;
    setPendingTour(null);
    if (!variant) return;
    if (variant === 'seriesSheet') {
      setActiveTooltip(null);
      setSeriesSteps(seriesSheetTourSteps(seriesSheetShape()));
      setTourStepIndex(0);
      setActiveTour('seriesSheet');
      return;
    }
    if (variant === 'series') {
      setShowNewFeatures(false);
      startSeriesTour();
      return;
    }
    // « Quoi de neuf » s'ouvre aussi au tout premier lancement : les deux se
    // superposeraient sur le même écran.
    setShowNewFeatures(false);
    setTourStepIndex(0);
    setActiveTour(variant);
  };

  const declineTour = () => {
    const variant = pendingTour;
    setPendingTour(null);
    // Refuser le parcours notation le marque comme vu : sans ça, la proposition
    // reviendrait à chaque ouverture de l'écran d'ajout. Il reste relançable
    // depuis les paramètres du profil.
    if (variant === 'rating' || variant === 'series' || variant === 'seriesSheet') {
      const id =
        variant === 'rating' ? RATING_TOUR_SEEN_ID : variant === 'series' ? SERIES_TOUR_SEEN_ID : SERIES_SHEET_TOUR_SEEN_ID;
      setSeenTooltips((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
  };

  const finishTour = () => {
    const finished = activeTour;
    setActiveTour(null);

    if (finished === 'series' || finished === 'seriesSheet') {
      const id = finished === 'series' ? SERIES_TOUR_SEEN_ID : SERIES_SHEET_TOUR_SEEN_ID;
      setSeenTooltips((prev) => (prev.includes(id) ? prev : [...prev, id]));
      return;
    }

    if (finished === 'rating') {
      // On ne referme pas l'écran d'ajout : l'utilisateur était en train de s'en servir.
      setSeenTooltips((prev) =>
        prev.includes(RATING_TOUR_SEEN_ID) ? prev : [...prev, RATING_TOUR_SEEN_ID]
      );
      return;
    }

    // Ces bulles réexpliqueraient mot pour mot ce que le tuto vient de montrer :
    // on les marque comme vues plutôt que de les enchaîner en doublon.
    setSeenTooltips((prev) => {
      const covered = ['analytics_intro', 'calendar_intro', 'discover_intro'];
      const missing = covered.filter((id) => !prev.includes(id));
      return missing.length > 0 ? [...prev, ...missing] : prev;
    });
  };

  const handleTourNext = () => {
    if (tourStepIndex >= tourSteps.length - 1) {
      finishTour();
      return;
    }
    setTourStepIndex((i) => i + 1);
  };

  const handleTourPrev = () => {
    setTourStepIndex((i) => Math.max(0, i - 1));
  };

  /** Lancement explicite depuis les paramètres du profil : pas de question à poser. */
  const handleStartTour = () => {
    setShowProfile(false);
    // Au tout premier lancement, « Quoi de neuf » s'ouvre aussi : les deux se
    // superposeraient sur le même écran.
    setShowNewFeatures(false);
    setPendingTour(null);
    // Relancer le tuto réarme aussi le parcours notation, reproposé au prochain ajout.
    setSeenTooltips((prev) => prev.filter((id) => id !== RATING_TOUR_SEEN_ID));
    // Le parcours principal parle de films : les séries ont le leur.
    setMediaMode('movie');
    setTourStepIndex(0);
    setActiveTour('main');
  };

  /** Relance du parcours séries depuis le profil. */
  const handleStartSeriesTour = () => {
    setShowNewFeatures(false);
    setPendingTour(null);
    // Comme le parcours notation pour le tuto principal : la fiche sera reproposée.
    setSeenTooltips((prev) => prev.filter((id) => id !== SERIES_SHEET_TOUR_SEEN_ID));
    startSeriesTour();
  };

  const loadOrCreateProfile = async (user: any) => {
    if (!supabase) return;

    // Lire localStorage AVANT les awaits — source de vérité fiable (pas de stale closure React)
    // activeProfileId peut encore être null dans cette closure async même si Effect 1 l'a déjà restauré
    const existingLocalProfileId = localStorage.getItem(LAST_PROFILE_ID_KEY);

    try {
      // Tenter de charger le profil existant
      const { data: existingProfile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (existingProfile) {
        /**
         * L'identité vient de l'appareil, jamais du serveur.
         *
         * `profiles.first_name` porte souvent le repli « Utilisateur », écrit à la
         * création du compte alors que le prénom n'était pas encore connu. Le
         * redescendre écrasait le prénom saisi par l'utilisateur, et quand aucun
         * profil local ne portait l'identifiant du compte, il fabriquait en plus un
         * second profil vide dans le sélecteur, qui revenait à chaque connexion.
         */
        let localProfiles: UserProfile[] = [];
        try {
          localProfiles = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        } catch {
          localProfiles = [];
        }
        const linkedLocal = existingLocalProfileId
          ? localProfiles.find((p) => p.id === existingLocalProfileId)
          : undefined;

        // On remonte ce que l'utilisateur a renseigné ici plutôt que de le laisser
        // écraser : identité, mais aussi genre, âge, façon de regarder, plateformes.
        if (linkedLocal) {
          const changed = await syncProfileFieldsToSupabase(
            user.id,
            linkedLocal,
            existingProfile
          );
          if (changed.includes('first_name')) existingProfile.first_name = linkedLocal.firstName;
          if (changed.includes('last_name')) existingProfile.last_name = linkedLocal.lastName || null;
        }

        // Un abonnement réglé sur cet appareil avant que le serveur sache le
        // stocker n'y est jamais arrivé : on l'envoie (voir isSubscriptionUnsynced).
        const localForAccount = linkedLocal ?? localProfiles.find((p) => p.id === existingProfile.id);
        if (existingProfile.cinema_subscription) {
          markSubscriptionSyncedFromServer(existingProfile.cinema_subscription);
        } else if (isSubscriptionUnsynced(localForAccount?.cinemaSubscription)) {
          void syncCinemaSubscriptionToSupabase(user.id, localForAccount.cinemaSubscription);
        }

        // Un profil local est déjà rattaché à ce compte, sous un autre identifiant :
        // en créer un second ne ferait qu'encombrer le sélecteur d'un profil vide.
        if (linkedLocal && linkedLocal.id !== existingProfile.id) {
          // On récupère tout de même ce que le serveur a en plus et que cet
          // appareil ignore, typiquement un abonnement réglé ailleurs.
          if (
            (existingProfile.cinema_subscription && !linkedLocal.cinemaSubscription) ||
            (cinemasOfRow(existingProfile) && !cinemasOf(linkedLocal).length) ||
            (existingProfile.avatar_url && existingProfile.avatar_url !== linkedLocal.avatarUrl)
          ) {
            setProfiles((prev) =>
              prev.map((p) =>
                p.id === linkedLocal.id
                  ? {
                      ...p,
                      cinemaSubscription: p.cinemaSubscription ?? existingProfile.cinema_subscription,
                      ...(cinemasOf(p).length ? {} : favoriteCinemaFields(cinemasOfRow(existingProfile) ?? [])),
                      // L'avatar en ligne est celui que voient les espaces : il
                      // gagne, pour qu'un autre appareil ne montre pas l'ancien.
                      avatarUrl: existingProfile.avatar_url || p.avatarUrl,
                    }
                  : p
              )
            );
          }
          return;
        }

        // Compte neuf sur un appareil vierge : on lui demande son profil au lieu
        // de lui fabriquer un « Utilisateur » de 25 ans.
        if (!linkedLocal && localProfiles.length === 0 && (await isFreshAccount(user.id, existingProfile))) {
          setPendingProfileSetup({ userId: user.id, row: existingProfile, prefill: entryPrefill(user, existingProfile) });
          return;
        }

        // Profil trouvé → charger normalement
        setProfiles((prev) => {
          const exists = prev.find((p) => p.id === existingProfile.id);
          if (exists) {
            return prev.map((p) =>
              p.id === existingProfile.id
                ? {
                    ...p,
                    // Le local d'abord : le serveur ne sert que de repli.
                    firstName: p.firstName || existingProfile.first_name,
                    lastName: p.lastName || existingProfile.last_name || '',
                    // Réponses de création : le local gagne, le serveur comble.
                    gender: p.gender || existingProfile.gender || undefined,
                    age: p.age ?? existingProfile.age ?? undefined,
                    viewingPreference:
                      p.viewingPreference || existingProfile.viewing_preference || undefined,
                    streamingPlatforms:
                      p.streamingPlatforms?.length
                        ? p.streamingPlatforms
                        : existingProfile.streaming_platforms || undefined,
                    severityIndex: existingProfile.severity_index || p.severityIndex,
                    patienceLevel: existingProfile.patience_level || p.patienceLevel,
                    favoriteGenres: existingProfile.favorite_genres || p.favoriteGenres,
                    role: existingProfile.role || p.role,
                    isOnboarded: existingProfile.is_onboarded || p.isOnboarded,
                    // Le fallback local évite d'effacer un abonnement configuré
                    // avant l'application de la migration SQL côté Supabase.
                    cinemaSubscription:
                      existingProfile.cinema_subscription ?? p.cinemaSubscription,
                    ...favoriteCinemaFields(cinemasOfRow(existingProfile) ?? cinemasOf(p)),
                    avatarUrl: existingProfile.avatar_url || p.avatarUrl,
                    movies: p.movies,
                  }
                : p
            );
          } else {
            return [
              ...prev,
              {
                id: existingProfile.id,
                firstName:
                  existingProfile.first_name || user.user_metadata?.first_name || 'Utilisateur',
                lastName: existingProfile.last_name || '',
                movies: [],
                createdAt: new Date(existingProfile.created_at).getTime(),
                severityIndex: existingProfile.severity_index || 5,
                patienceLevel: existingProfile.patience_level || 5,
                favoriteGenres: existingProfile.favorite_genres || [],
                role: existingProfile.role,
                isOnboarded: existingProfile.is_onboarded || false,
                // Ce que l'utilisateur avait renseigné à la création, récupéré tel
                // quel. Les valeurs en dur d'avant réinventaient un homme de 25 ans
                // à chaque appareil neuf, et faussaient les recommandations.
                gender: existingProfile.gender || undefined,
                age: existingProfile.age ?? undefined,
                viewingPreference: existingProfile.viewing_preference || undefined,
                streamingPlatforms: existingProfile.streaming_platforms || undefined,
                cinemaSubscription: existingProfile.cinema_subscription ?? undefined,
                ...favoriteCinemaFields(cinemasOfRow(existingProfile) ?? []),
                avatarUrl: existingProfile.avatar_url || undefined,
              },
            ];
          }
        });
        // Ne switcher que si aucun profil local n'était déjà actif
        if (!existingLocalProfileId) {
          setActiveProfileId(user.id);
          setShowWelcome(false);
        }
      } else {
        // Profil introuvable → le créer (cas post-signup avec email vérifié)
        const firstName = user.user_metadata?.first_name || 'Utilisateur';

        const { error: insertError } = await supabase.from('profiles').insert([
          {
            id: user.id,
            first_name: firstName,
            email: user.email,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ]);

        let noLocalProfile = false;
        try {
          noLocalProfile = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').length === 0;
        } catch {
          noLocalProfile = true;
        }
        if (!insertError && noLocalProfile) {
          setPendingProfileSetup({ userId: user.id, row: null, prefill: entryPrefill(user, null) });
        } else if (!insertError) {
          // Profil créé → charger
          setProfiles((prev) => [
            ...prev,
            {
              id: user.id,
              firstName,
              lastName: '',
              movies: [],
              createdAt: Date.now(),
              severityIndex: 5,
              patienceLevel: 5,
              favoriteGenres: [],
              isOnboarded: false,
              gender: 'h',
              age: 25,
            },
          ]);
          // Ne switcher que si aucun profil local n'était déjà actif
          if (!existingLocalProfileId) {
            setActiveProfileId(user.id);
            setShowWelcome(false);
          }
        }
      }
    } catch (err) {
      if (import.meta.env.DEV) console.error('loadOrCreateProfile error:', err);
    }
  };

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      setBootstrapping(false);
      return;
    }

    // Vérifier la session existante
    (supabase.auth as any).getSession().then(async ({ data: { session } }: any) => {
      setSession(session);
      setAuthLoading(false);
      if (session?.user) {
        await loadOrCreateProfile(session.user);
        const result = await migrateLocalStorageToSupabase(session.user.id);
        console.log('[Migration]', result);
        const linkedId = localStorage.getItem(linkedProfileKey(session.user.id)) ?? undefined;
        resyncAllMoviesToSupabase(session.user.id, linkedId);
        if (!linkedId) {
          const localProfiles = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
          if (localProfiles.length === 1) {
            localStorage.setItem(linkedProfileKey(session.user.id), localProfiles[0].id);
            resyncAllMoviesToSupabase(session.user.id, localProfiles[0].id);
          } else if (localProfiles.length > 1) {
            setShowProfileLinking(true);
          }
        }
      }
    })
      // Le callback ci-dessus étant async, `finally` attend bien la fin de la
      // migration. Il se déclenche aussi en cas d'échec : le splash ne doit jamais
      // rester coincé sur une erreur réseau.
      .finally(() => setBootstrapping(false));

    // Les appels Supabase doivent se faire après le callback d'auth : le SDK
    // y tient encore son verrou de session, notamment au retour sur l'onglet.
    let authTimer: number | undefined;
    let authDisposed = false;
    // Écouter les changements d'état
    const {
      data: { subscription },
    } = (supabase.auth as any).onAuthStateChange((event: string, session: any) => {
      setSession(session);

      if (event === 'SIGNED_IN' && session?.user) {
        if (authTimer) window.clearTimeout(authTimer);
        authTimer = window.setTimeout(() => {
          if (authDisposed) return;
          void (async () => {
            await loadOrCreateProfile(session.user);
            const result = await migrateLocalStorageToSupabase(session.user.id);
            console.log('[Migration]', result);
            const linkedId = localStorage.getItem(linkedProfileKey(session.user.id)) ?? undefined;
            resyncAllMoviesToSupabase(session.user.id, linkedId);
            if (!linkedId) {
              const localProfiles = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
              if (localProfiles.length === 1) {
                localStorage.setItem(linkedProfileKey(session.user.id), localProfiles[0].id);
                resyncAllMoviesToSupabase(session.user.id, localProfiles[0].id);
              } else if (localProfiles.length > 1) {
                setShowProfileLinking(true);
              }
            }
          })().catch(error => { if (import.meta.env.DEV) console.warn('[Sync] Retour au compte impossible', error); });
        }, 0);
      }

      if (event === 'SIGNED_OUT') {
        if (authTimer) window.clearTimeout(authTimer);
        // Session expirée ou fermée depuis un autre appareil : sans l'écran
        // d'accueil, l'app restait sur une interface sans profil, donc vide.
        setPendingProfileSetup(null);
        setActiveProfileId(null);
        setActiveSharedSpace(null);
        setShowWelcome(true);
        setViewMode('Feed');
      }

      if (event === 'PASSWORD_RECOVERY') {
        // Gérer le reset de mot de passe si nécessaire
        console.log('Password recovery event');
      }
    });

    return () => { authDisposed = true; if (authTimer) window.clearTimeout(authTimer); subscription.unsubscribe(); };
  }, []);

  /*
   * L'effet `loadMySpaces` qui se trouvait ici a été retiré. Il appelait le réseau
   * à chaque montage pour remplir `mySpaces`, un état que rien ne lisait, et sa
   * dépendance `activeProfile?.joinedSpaceIds?.length` portait sur un champ jamais
   * écrit nulle part, donc figée sur undefined. La liste des espaces se charge dans
   * SharedSpacesModal, à l'ouverture, et c'est le seul endroit qui en a besoin.
   */

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setMySpaces([]);
      return;
    }
    let cancelled = false;
    getUserSpaces(userId).then((result) => {
      if (!cancelled) setMySpaces(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, spacesReload]);

  /**
   * Les billets des espaces : relus en revenant sur l'accueil, et après un
   * geste dans un espace. Les films perso passent par une ref : relire à
   * chaque note posée ne changerait presque jamais le chiffre.
   */
  const myMoviesRef = useRef<Movie[]>([]);
  myMoviesRef.current = activeProfile?.movies ?? [];
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || bootstrapping || mySpaces.length === 0 || viewMode !== 'Feed') return;
    let cancelled = false;
    loadSpaceOverview(userId, myMoviesRef.current).then((overview) => {
      if (!cancelled) setSpaceOverview(overview);
    });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, bootstrapping, mySpaces, viewMode, sharedSpaceRefreshTrigger]);

  /**
   * « X t'attend » : les films à voter, tous espaces confondus, pour la carte
   * en tête de l'accueil. Le film d'un lien de relance passe devant ; sinon,
   * ceux qui attendent depuis le plus longtemps.
   */
  const voteRequests = useMemo<VoteRequest[]>(() => {
    const now = Date.now();
    const list: VoteRequest[] = [];
    for (const space of mySpaces) {
      const info = spaceOverview.get(space.id);
      if (!info) continue;
      const nameOf = (id: string) => info.members.find((m) => m.profile_id === id)?.first_name || '';
      for (const item of info.toVote) {
        const movie = item.movie;
        if (votedHere.has(movie.id) || (voteLater[movie.id] ?? 0) > now) continue;
        const proposer = info.members.find((m) => m.profile_id === movie.added_by) ?? null;
        const waiting = info.waiting.find((w) => w.movie.id === movie.id);
        list.push({
          movie,
          space,
          proposer: proposer ? { first_name: proposer.first_name, avatar_url: proposer.avatar_url } : null,
          othersMissing: (waiting?.missing ?? []).map(nameOf).filter(Boolean),
        });
      }
    }
    return list.sort(
      (a, b) =>
        Number(b.movie.id === focusVoteId) - Number(a.movie.id === focusVoteId) ||
        (a.movie.added_at ?? '').localeCompare(b.movie.added_at ?? '')
    );
  }, [mySpaces, spaceOverview, votedHere, voteLater, focusVoteId]);

  const voteFromHome = async (request: VoteRequest, interested: boolean): Promise<boolean> => {
    const userId = session?.user?.id;
    if (!userId) return false;
    const result = await answerWatchInvite(request.movie.id, userId, interested);
    if (result.error) {
      haptics.error();
      setToastMessage(result.error);
      return false;
    }
    haptics.success();
    setVotedHere((prev) => new Set(prev).add(request.movie.id));
    const left = voteRequests.filter((r) => r.movie.id !== request.movie.id && r.space.id === request.space.id).length;
    const name = request.proposer?.first_name || t('shared.member');
    if (left === 0) {
      setToastMessage(t('votes.allDone', { space: request.space.name, name }));
      void askPush(t('push.reasonVote', { space: request.space.name }), 'vote');
    } else {
      setToastMessage(interested ? t('votes.sentYes', { name }) : t('votes.sentNo', { name }));
    }
    setSharedSpaceRefreshTrigger((n) => n + 1);
    return true;
  };

  const voteLaterFromHome = (request: VoteRequest) => {
    setVoteLater((prev) => {
      const next = { ...prev, [request.movie.id]: Date.now() + 86_400_000 };
      try {
        localStorage.setItem('bitter_vote_later', JSON.stringify(next));
      } catch {
        // Stockage indisponible : « plus tard » vaut pour la session.
      }
      return next;
    });
  };

  /**
   * Lien « Inviter » reçu : on rejoint l'espace et on l'ouvre. Sans compte, le
   * code attend dans le stockage local qu'on en ait un.
   */
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !session?.user?.email || bootstrapping) return;
    let code: string | null = null;
    try {
      code = localStorage.getItem(PENDING_JOIN_KEY);
    } catch {
      return;
    }
    if (!code) return;
    try {
      localStorage.removeItem(PENDING_JOIN_KEY);
    } catch {
      // rien à faire
    }
    joinSpaceByCode(code, userId).then((result) => {
      if (!result.success || !result.space) {
        setToastMessage(t('spaces.joinFailed'));
        return;
      }
      setSpacesReload((n) => n + 1);
      setActiveSharedSpace(result.space);
      setViewMode('SharedSpace');
      setToastMessage(t('spaces.joinedToast', { name: result.space.name }));
    });
  }, [session?.user?.id, session?.user?.email, bootstrapping, pendingJoinTick]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (viewMode === 'Feed') {
          setSearchOpen(true);
          setTimeout(() => searchInputRef.current?.focus(), 0);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode]);

  const handleCompleteCalibration = (data: {
    name: string;
    severityIndex: number;
    patienceLevel: number;
    favoriteGenres: string[];
    role: string;
  }) => {
    if (!activeProfileId) return;
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === activeProfileId
          ? {
              ...p,
              firstName: data.name,
              severityIndex: data.severityIndex,
              patienceLevel: data.patienceLevel,
              favoriteGenres: data.favoriteGenres,
              role: data.role,
              isOnboarded: true,
            }
          : p
      )
    );
    setShowCalibration(false);
    setViewMode('Deck');
    haptics.success();
  };

  /**
   * Ouvre un espace, et au besoin la notation d'un de ses films : depuis une
   * notification, ou juste après avoir rattaché un lien d'invitation.
   */
  /**
   * Toucher l'affiche d'un film, où que ce soit (hors collection, qui garde son
   * dépliage) : « Ma note » si je l'ai noté, la fiche de la série pour une série
   * suivie, sinon la fiche du film.
   */
  /**
   * Où revenir quand le film ouvert se referme : la pop-in d'où on l'a ouvert.
   *
   * Une pop-in (stats, profil d'un membre) se referme pour laisser la place au
   * film : sinon le film, puis le formulaire ou « Revoir » ouverts depuis lui,
   * s'empilaient sous elle et restaient invisibles. On la rouvre à la fin.
   */
  const filmReturnRef = useRef<(() => void) | null>(null);
  const finishFilm = () => {
    const back = filmReturnRef.current;
    filmReturnRef.current = null;
    back?.();
  };

  const openFilm = (
    tmdbId: number | null | undefined,
    mediaType: 'movie' | 'tv' = 'movie',
    known?: Movie,
    onReturn?: () => void
  ) => {
    filmReturnRef.current = onReturn ?? null;
    const mine =
      known && known.status === 'watched' && hasVerdict(known)
        ? known
        : (activeProfile?.movies ?? []).find(
            (m) =>
              tmdbId != null &&
              m.tmdbId === tmdbId &&
              (m.mediaType ?? 'movie') === mediaType &&
              m.seasonNumber == null &&
              m.status === 'watched' &&
              hasVerdict(m)
          );
    if (mine && isSeries(mine)) {
      // La fiche série a ses propres fenêtres : pas de retour automatique.
      filmReturnRef.current = null;
      setOpenSeries(mine);
      return;
    }
    if (mine) {
      setMyRatingId(mine.id);
      return;
    }
    if (tmdbId) {
      setPreviewTmdbId(tmdbId);
      setPreviewMediaType(mediaType);
    } else {
      finishFilm();
    }
  };

  const openSpaceFromNotification = async (spaceId: string, sharedMovieId: string | null, rate: boolean) => {
    const loaded = await loadSpaceAndMovie(spaceId, sharedMovieId);
    if (!loaded) {
      setToastMessage(t('social.spaceGone'));
      return;
    }
    setActiveSharedSpace(loaded.space);
    setViewMode('SharedSpace');
    setSpaceFocusMovieId(sharedMovieId);
    setSharedSpaceRefreshTrigger((n) => n + 1);
    if (rate && loaded.movie) {
      setSharedMovieToRate(loaded.movie);
      setSharedRatingToEdit(personalVerdictFor(loaded.movie));
      setIsModalOpen(true);
    }
  };

  /**
   * « Voir avec… » ouvert par une envie commune, une sortie ou une arrivée en
   * streaming : les proches qui attendent le film sont déjà cochés, et la date
   * est la question suivante. L'envie est partagée, reste le quand.
   */
  const openWatchWith = async (tmdbId: number, mediaType: 'movie' | 'tv', preselect?: string[]) => {
    // Toute la collection, pas la seule partie affichée : une série choisie dans
    // un espace pendant qu'on est côté Films doit être retrouvée.
    const known = allMovies.find(
      (m) => m.tmdbId === tmdbId && m.seasonNumber == null && (m.mediaType ?? 'movie') === mediaType
    );
    const movie = known ?? (mediaType === 'movie' ? await getMovieDetailsForAdd(tmdbId) : null);
    if (!movie) {
      setToastMessage(t('social.failed'));
      return;
    }
    const others = preselect ?? commonWishes.get(wishKey(mediaType, tmdbId))?.map((w) => w.profile_id) ?? [];
    setShareSheet({ kind: 'watch', movie: known ?? { ...movie, mediaType }, preselect: others, openDates: true });
  };

  /** « Voir avec… » depuis les sorties : la fiche de la collection si le film y est, TMDB sinon. */
  const handleWatchWithTmdb = async (tmdbId: number) => {
    const known = uniqueMovies.find(
      (m) => m.tmdbId === tmdbId && m.seasonNumber == null && (m.mediaType ?? 'movie') === 'movie'
    );
    if (known) {
      setShareSheet({ kind: 'watch', movie: known });
      return;
    }
    const details = await getMovieDetailsForAdd(tmdbId);
    if (!details) {
      setToastMessage(t('social.failed'));
      return;
    }
    setShareSheet({ kind: 'watch', movie: { ...details, mediaType: 'movie' } });
  };

  /**
   * Liens entrants : `?invite=` (lien d'invitation), `?notif=` (notification
   * touchée), `?screening=` (rappel de séance). Le service worker relaie aussi
   * ceux d'une notification touchée alors que l'app était déjà ouverte.
   */
  const handleIncomingUrl = useCallback((href: string) => {
    let url: URL;
    try {
      url = new URL(href, window.location.origin);
    } catch {
      return;
    }
    const invite = url.searchParams.get('invite');
    if (isShareToken(invite)) {
      savePendingInvite(invite);
      getInvitePreview(invite).then((preview) => preview && setInvitePreview(preview));
    }
    const notif = url.searchParams.get('notif');
    if (notif) setPendingNotifOpen(/^[0-9a-f-]{36}$/i.test(notif) ? notif : true);
    const screeningLink = url.searchParams.get('screening');
    if (screeningLink) {
      setViewMode('Calendar');
      if (/^[0-9a-f-]{36}$/i.test(screeningLink)) setRouteScreeningId(screeningLink);
    }
    // Notification du Wrapped : il se lance dès que les films sont chargés.
    if (url.searchParams.has('wrapped')) {
      setViewMode('Feed');
      requestWrappedFromLink();
    }
    // Rappel de 19 h : le Fil du jour s'ouvre directement.
    if (url.searchParams.has('fil')) {
      setViewMode('Feed');
      setShowDailyFil(true);
    }
    // Lien d'une relance de vote : la carte du film s'ouvre en tête de l'accueil.
    const vote = url.searchParams.get('vote');
    if (vote && /^[0-9a-f-]{36}$/i.test(vote)) {
      setFocusVoteId(vote);
      setViewMode('Feed');
    }
    // Lien « Inviter » d'un espace : rejoint dès qu'un compte est là (voir plus bas).
    const join = url.searchParams.get('join');
    if (join && /^[A-Za-z0-9_-]{4,32}$/.test(join)) {
      try {
        localStorage.setItem(PENDING_JOIN_KEY, join);
      } catch {
        // Stockage indisponible : le lien n'aura servi qu'à ouvrir l'app.
      }
      setPendingJoinTick((n) => n + 1);
    }
    // Retour de la connexion Spotify (public/spotify/) : la carte playlist des
    // Stats reprend d'elle-même (voir MonthPlaylist).
    if (url.searchParams.get('spotify')) setViewMode('Analytics');
    // Récap ou blind test partagé hors de l'app : l'espace s'ouvre une fois connecté.
    // Sur iPhone dans Safari, on dit aussi que l'app installée ne s'ouvre pas d'un lien.
    const spaceLink = url.searchParams.get('space');
    if (spaceLink && UUID_RE.test(spaceLink)) {
      const movieLink = url.searchParams.get('movie');
      const link = { id: spaceLink, movie: movieLink && UUID_RE.test(movieLink) ? movieLink : null };
      savePendingSpace(link);
      setPendingSpaceLink(link);
      if (detectPlatform() === 'ios' && !isStandalone()) setOpenInAppStory(url.searchParams.get('story') || '');
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const incoming = ['invite', 'notif', 'screening', 'join', 'vote', 'spotify', 'space', 'movie', 'story', 'wrapped', 'fil'].filter((key) => params.has(key));
    const hadInvite = params.has('invite');
    if (incoming.length) {
      // L'adresse est arrivée : la destination gardée par le service worker ne sert plus.
      void clearPendingOpen();
      handleIncomingUrl(window.location.href);
      // Retirés de l'adresse : un rechargement ne doit pas rejouer l'action.
      incoming.forEach((key) => params.delete(key));
      const query = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    }
    if (!hadInvite) {
      const pending = readPendingInvite();
      if (pending) getInvitePreview(pending.token).then((preview) => preview && setInvitePreview(preview));
    }
    if (!('serviceWorker' in navigator)) return;
    // iPhone : l'app installée s'ouvre souvent sans l'adresse de la notification
    // touchée. Le service worker l'a gardée (utils/pendingOpen.ts) : on la relit
    // au démarrage et à chaque retour au premier plan.
    const resumePending = () => {
      void takePendingOpen().then((pendingUrl) => pendingUrl && handleIncomingUrl(pendingUrl));
    };
    if (!incoming.length) resumePending();
    const onVisible = () => {
      if (document.visibilityState === 'visible') resumePending();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'open' && typeof event.data.url === 'string') {
        void clearPendingOpen();
        handleIncomingUrl(event.data.url);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [handleIncomingUrl]);

  // Notification touchée, une fois l'app prête : un ping d'espace (récap du mois,
  // défi au blind test) ouvre directement l'espace, rien n'y attend de réponse ;
  // les autres ouvrent la cloche, où se trouvent leurs boutons.
  useEffect(() => {
    if (!pendingNotifOpen || !session?.user?.id || !activeProfileId || bootstrapping) return;
    const notificationId = typeof pendingNotifOpen === 'string' ? pendingNotifOpen : null;
    setPendingNotifOpen(false);
    void (async () => {
      if (notificationId && supabase) {
        const { data } = await supabase.from('notifications').select('kind, space_id').eq('id', notificationId).maybeSingle();
        if (data?.kind === 'space_ping' && data.space_id) {
          void markNotificationsRead([notificationId]);
          await openSpaceFromNotification(data.space_id, null, false);
          return;
        }
      }
      setActiveSharedSpace(null);
      setViewMode('Feed');
      setNotifOpenSignal((n) => n + 1);
    })();
    // `openSpaceFromNotification` est recréée à chaque rendu ; seule l'arrivée d'une notification compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNotifOpen, session?.user?.id, activeProfileId, bootstrapping]);

  // Lien d'espace partagé, une fois l'app prête et le compte connecté. Reçu par
  // quelqu'un qui n'en est pas membre : on lui dit de demander une invitation.
  // Lecture ratée (réseau) : le lien reste gardé pour la prochaine ouverture.
  useEffect(() => {
    if (!pendingSpaceLink || !session?.user?.id || !activeProfileId || bootstrapping) return;
    const link = pendingSpaceLink;
    setPendingSpaceLink(null);
    void loadLinkedSpace(link.id).then((loaded) => {
      if (!loaded) return;
      clearPendingSpace();
      if (loaded === 'private') {
        setToastMessage(t('spaces.linkPrivate'));
        return;
      }
      setActiveSharedSpace(loaded);
      setViewMode('SharedSpace');
      setSpaceFocusMovieId(link.movie);
      setSharedSpaceRefreshTrigger((n) => n + 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSpaceLink, session?.user?.id, activeProfileId, bootstrapping]);

  /**
   * Lien d'invitation en attente et compte connecté : on le rattache.
   *
   * Le prénom part d'abord au serveur : l'espace à deux est nommé d'après ses
   * membres, et un compte tout juste créé s'appelle encore « Utilisateur ».
   */
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || bootstrapping || !activeProfile || claimingRef.current || !supabase) return;
    const pending = readPendingInvite();
    if (!pending) return;
    claimingRef.current = true;
    const client = supabase;
    (async () => {
      try {
        const { data: remote } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
        if (remote) await syncProfileFieldsToSupabase(userId, activeProfile, remote);
        const preview = invitePreview ?? (await getInvitePreview(pending.token));
        const result = await claimInvite(pending);
        if (result.error || !result.data) {
          // Lien mort : inutile de réessayer à chaque lancement. Coupure réseau : on garde.
          if (!/connexion/i.test(result.error ?? '')) clearPendingInvite();
          setToastMessage(result.error ?? t('social.failed'));
          return;
        }
        clearPendingInvite();
        setInvitePreview(null);
        const claim = result.data;
        if (claim.own) {
          setToastMessage(t('social.ownLink'));
          return;
        }
        trackEvent('social', 'invite_claimed', claim.kind);
        // Compte tout juste créé depuis un lien : le meilleur moment pour les notifications.
        window.setTimeout(
          () => askPush(t('push.reasonClaim', { name: preview?.inviter || t('push.someone') }), 'claim'),
          2500
        );
        if (claim.space_id) {
          await openSpaceFromNotification(claim.space_id, claim.shared_movie_id ?? null, claim.kind === 'verdict');
        }
        setToastMessage(
          claim.kind === 'verdict' && claim.guest_rating != null
            ? t('social.claimedVerdict', { rating: formatRating(claim.guest_rating) ?? '' })
            : t('social.claimedWatch', { name: preview?.inviter ?? '' })
        );
      } finally {
        claimingRef.current = false;
      }
    })();
  }, [session?.user?.id, bootstrapping, activeProfile?.id]);

  // Lien reçu sans compte : la création de compte est l'étape suivante, on l'ouvre.
  useEffect(() => {
    if (session?.user?.id || bootstrapping || !activeProfileId || showWelcome) return;
    if (inviteSyncPromptedRef.current || !invitePreview || invitePreview.expired) return;
    inviteSyncPromptedRef.current = true;
    setShowAccountSync(true);
  }, [session?.user?.id, bootstrapping, activeProfileId, showWelcome, invitePreview]);

  const inviteIntro =
    invitePreview && !invitePreview.expired && !session?.user?.email
      ? {
          title:
            invitePreview.kind === 'verdict'
              ? t('social.inviteBannerVerdict', { name: invitePreview.inviter })
              : t('social.inviteBannerWatch', { name: invitePreview.inviter }),
          body: t('social.inviteSyncBody', { title: invitePreview.title }),
          posterUrl: invitePreview.poster_url,
        }
      : null;

  /**
   * `opts.target` désigne la fiche à modifier quand ce n'est pas celle ouverte
   * dans le formulaire : un verdict donné dans un espace se pose sur la fiche
   * personnelle du même film. `opts.toast` remplace le message habituel.
   * `opts.quiet` tait le message et les questions qui suivent (partage, espaces) :
   * un ajout en lot depuis la barre de sélection n'affiche qu'un message, le sien.
   */
  const handleSaveMovie = (
    data: MovieFormData,
    viewingContext?: ViewingContext,
    opts: { target?: Movie | null; toast?: string; quiet?: boolean } = {}
  ) => {
    if (!activeProfileId) return;
    const requested = opts.target !== undefined ? opts.target : editingMovie;
    const editing = requested ?? findCollectionWork(profilesRef.current.find(p => p.id === activeProfileId)?.movies ?? [], data);
    const hasRatings =
      data.adaptiveRating != null || data.ratings &&
      (data.ratings.story > 0 ||
        data.ratings.visuals > 0 ||
        data.ratings.acting > 0 ||
        data.ratings.sound > 0);

    if (editing && isWatchedWork(editing) && data.status === 'watchlist' && !hasRatings) {
      setToastMessage(t('lifecycle.alreadyWatched'));
      setIsModalOpen(false); setEditingMovie(null); setTmdbIdToLoad(null);
      return;
    }

    /**
     * Noter ne termine pas une série.
     *
     * Poser un verdict vaut « je l'ai vu » pour un film, et pour une saison :
     * dans les deux cas on a fini ce qu'on note. Sur la ligne-série, non — une
     * impression après trois épisodes basculerait la série entière en « vue »,
     * alors qu'il en reste peut-être quatre saisons. C'est `tvProgress` qui dit
     * où en est la personne, et lui seul.
     */
    const ratesWholeSeries = data.mediaType === 'tv' && data.seasonNumber == null;
    const determinedStatus: MovieStatus =
      hasRatings && !ratesWholeSeries ? 'watched' : data.status || 'watchlist';
    const newMovieId = crypto.randomUUID();
    const newMovieTimestamp = Date.now();
    let finalMovie: Movie = editing
      ? { ...editing, ...data, status: determinedStatus }
      : { ...data, id: newMovieId, dateAdded: newMovieTimestamp, status: determinedStatus };
    // Changer d'avis ne doit pas effacer l'avis d'avant : la note remplacée
    // rejoint l'historique du film.
    if (editing) finalMovie.ratingHistory = withRatingRevision(editing, finalMovie);

    // Le contexte de visionnage appartient à la séance : on le pose sur la première,
    // en la créant si le film n'en a pas encore.
    finalMovie = withFirstWatchContext(finalMovie, viewingContext);

    const currentProfile = profilesRef.current.find(p => p.id === activeProfileId);
    let newRole: string | undefined;
    if (currentProfile) {
      const updatedMovies = editing
        ? currentProfile.movies.map(m => m.id === finalMovie.id ? finalMovie : m)
        : [finalMovie, ...currentProfile.movies];
      const result = cinemaArchetype(updatedMovies, currentProfile);
      if (result.confirmed && result.title !== currentProfile.role) newRole = result.title;
    }

    const applySavedMovie = (p: UserProfile) => {
      if (p.id !== activeProfileId) return p;
      const updatedMovies = editing
        ? p.movies.map((m) => (m.id === finalMovie.id ? finalMovie : m))
        : [finalMovie, ...p.movies];
      return { ...p, movies: updatedMovies, ...(newRole ? { role: newRole } : {}) };
    };
    // Deux ajouts rapides peuvent finir avant le prochain rendu React.
    // Le second doit retrouver la fiche que le premier vient d'enregistrer.
    profilesRef.current = profilesRef.current.map(applySavedMovie);
    if (adventEdit.current?.profileId === activeProfileId && adventEdit.current.movieId === finalMovie.id) {
      adventEdit.current.saved(finalMovie);
      adventEdit.current = null;
    }
    setProfiles(prev => prev.map(applySavedMovie));
    /**
     * Juste après le geste, la question qui va avec : « le voir avec quelqu'un ? »
     * pour un ajout à la liste, « demander son avis ? » pour une première note.
     * Pas dans un espace (on y est déjà à plusieurs), pas pour une saison.
     */
    const previous = editing ? activeProfile?.movies.find((m) => m.id === editing.id) : undefined;
    const firstVerdict =
      finalMovie.status === 'watched' &&
      hasRating(finalMovie) &&
      !(previous && previous.status === 'watched' && hasRating(previous));
    /* Une série qu'on commence file dans « À suivre » : on le dit, plutôt que
       « ajouté à ta watchlist », et on ne pose pas la question du partage. */
    const startedSeries = !editing && data.mediaType === 'tv' && data.tvProgress != null;
    const nudgeKind: ShareKind | null =
      !newRole && !startedSeries && session?.user?.id && viewMode !== 'SharedSpace' && canShare(finalMovie)
        ? !editing && finalMovie.status === 'watchlist'
          ? 'watch'
          : firstVerdict
            ? 'verdict'
            : null
        : null;
    /**
     * Le film est peut-être aussi dans un de mes espaces, où le groupe attend
     * mon verdict, ou en lit un ancien. La question passe alors avant « demander
     * son avis ? » : le groupe existe déjà, il est le premier concerné.
     */
    const userId = session?.user?.id;
    // Seulement quand le verdict change : retoucher la date d'un film ne doit
    // pas reposer une question à laquelle on a déjà répondu non.
    const verdictChanged =
      firstVerdict ||
      !previous ||
      getDisplayWeightedRating(previous) !== getDisplayWeightedRating(finalMovie) ||
      (previous.comment?.trim() || '') !== (finalMovie.comment?.trim() || '');
    const checkSpaces =
      !opts.quiet &&
      !!userId &&
      verdictChanged &&
      viewMode !== 'SharedSpace' &&
      mySpaces.length > 0 &&
      finalMovie.status === 'watched' &&
      hasRating(finalMovie) &&
      canShare(finalMovie);
    if (checkSpaces) {
      setSpacePrompt(null);
      void findSpacesToUpdate(finalMovie, userId).then((copies) => {
        if (copies.length) {
          setSocialNudge(null);
          setSpacePrompt({ movie: finalMovie, copies });
        } else if (nudgeKind) {
          setSocialNudge({ kind: nudgeKind, movie: finalMovie });
        }
      });
    }
    if (opts.quiet) {
      // L'appelant affiche lui-même le bilan du lot.
    } else if (nudgeKind) {
      // Avec des espaces à vérifier, la barre attend leur réponse.
      if (!checkSpaces) setSocialNudge({ kind: nudgeKind, movie: finalMovie });
    } else if (opts.toast && !newRole) {
      setToastMessage(opts.toast);
    } else {
      setToastMessage(
        newRole
          ? t('archetype.evolved', { title: newRole })
          : editing
            ? t('feed.movieEdited')
            : startedSeries
              ? t('feed.seriesStarted', { title: finalMovie.title })
              : data.status === 'watchlist'
              ? t('feed.addedToWatchlist')
              : t('feed.movieAdded')
      );
    }
    // Un lot tourne en arrière-plan : il ne referme pas la fenêtre que
    // l'utilisateur a pu ouvrir entre-temps.
    if (!opts.quiet) {
      setEditingMovie(null);
      setSeasonDraft(null);
      setTmdbIdToLoad(null);
      setIsModalOpen(false);
      setCalendarWatchedDay(undefined);
      if (viewMode === 'Deck') setDeckAdvanceTrigger((prev) => prev + 1);
    }
    if (session?.user?.id) syncMovieToSupabase(session.user.id, finalMovie);
    if (hasRating(finalMovie)) finishScreeningRating(finalMovie);
  };

  /** La fiche personnelle d'une œuvre entière, si elle est dans la collection. */
  const findPersonalWork = (tmdbId: number | undefined, mediaType: string | undefined): Movie | undefined =>
    tmdbId == null
      ? undefined
      : (activeProfile?.movies ?? []).find(
          (m) =>
            m.seasonNumber == null &&
            m.tmdbId === tmdbId &&
            (m.mediaType ?? 'movie') === (mediaType === 'tv' ? 'tv' : 'movie')
        );

  /**
   * Mon verdict personnel sur un film d'espace, pour préremplir la grille quand
   * je n'y ai pas encore noté le film : publier ce que j'en pense déjà ne doit
   * pas obliger à tout ressaisir.
   */
  const personalVerdictFor = (movie: { tmdb_id?: number; media_type?: string }) => {
    const mine = findPersonalWork(movie.tmdb_id, movie.media_type);
    return mine && mine.status === 'watched' && hasRating(mine) ? verdictFromMovie(mine) : null;
  };

  /**
   * Ce qu'un geste fait dans un espace laisse dans la collection personnelle.
   *
   * Le formulaire appelait `handleSaveMovie` comme pour un ajout : un film déjà
   * dans la collection y entrait une seconde fois. On pose donc le verdict sur
   * la fiche existante, sans toucher au reste (séances, abonnement, progression
   * d'une série). Une simple proposition ne change rien à un film déjà là.
   */
  const handleSaveFromSpace = (data: MovieFormData, viewingContext?: ViewingContext) => {
    const existing = findPersonalWork(data.tmdbId, data.mediaType);
    const verdict = data.status === 'watched' && hasRating(data);
    const toast = verdict && activeSharedSpace ? t('spaceSync.savedBoth', { space: activeSharedSpace.name }) : undefined;
    if (!existing) {
      handleSaveMovie(data, viewingContext, { target: null, toast });
      return;
    }
    if (!verdict) return;
    const alreadySeen = existing.status === 'watched' && existing.dateWatched != null;
    handleSaveMovie(
      {
        ...existing,
        // Une série notée en groupe ne se termine pas pour autant : c'est sa
        // progression qui le dit (voir `handleSaveMovie`).
        status: isSeries(existing) ? existing.status : 'watched',
        ratings: data.ratings,
        adaptiveRating: data.adaptiveRating,
        qualityMetrics: data.qualityMetrics,
        comment: data.comment?.trim() ? data.comment : existing.comment,
        // Corriger son verdict n'est pas revoir le film : la date reste celle
        // de la séance déjà enregistrée.
        dateWatched: alreadySeen ? existing.dateWatched : data.dateWatched,
      },
      alreadySeen ? undefined : viewingContext,
      { target: existing, toast }
    );
  };

  /** « Oui » à la question de la barre : la note part dans les espaces. */
  const confirmSpacePrompt = async () => {
    const userId = session?.user?.id;
    if (!spacePrompt || !userId) return;
    const done = await publishVerdictToSpaces(spacePrompt.movie, userId, spacePrompt.copies);
    setSpacePrompt(null);
    if (done.length) {
      haptics.success();
      setToastMessage(t('spaceSync.published', { spaces: joinSpaceNames(done, t('spaceSync.and')) }));
      setSharedSpaceRefreshTrigger((n) => n + 1);
    } else {
      haptics.error();
      setToastMessage(t('spaceSync.failed'));
    }
  };

  /**
   * Descente serveur : c'est le chemin qui manquait et qui explique que l'historique
   * ne revenait jamais sur un nouvel appareil.
   *
   * Trois précautions :
   * - un échec de lecture renvoie null et on ne touche à rien, une panne réseau ne
   *   doit jamais vider l'écran ;
   * - la fusion garde les films locaux absents du serveur, ils viennent peut-être
   *   d'être ajoutés hors ligne ;
   * - on ne propose de tout réunir que si les deux côtés ont vraiment de la matière,
   *   et seulement si l'utilisateur n'a pas déjà refusé sur CET appareil.
   */
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    let cancelled = false;

    (async () => {
      const result = await fetchRemoteMovies(userId);
      if (cancelled || !result) return;

      const remote = result.movies;
      setRemoteWorkKeys(new Set(remote.filter((m) => m.tmdbId != null).map(workKey)));

      // Appareil vierge : aucun profil local, mais un compte qui a de l'historique.
      // On reconstruit le profil à partir du serveur, sinon se connecter depuis
      // l'écran d'accueil ne ramènerait rien et l'app resterait vide.
      if (!activeProfileId) {
        if (remote.length === 0) return;
        // Retour volontaire au sélecteur : on ne le renvoie pas dans le feed.
        // La fusion se fera de toute façon dès qu'il aura choisi un profil.
        if (choosingProfileRef.current) return;

        // `loadOrCreateProfile` a pu créer, à la connexion, un profil vide portant
        // l'identifiant du compte. On y verse les films plutôt que d'en créer un
        // second, sinon l'utilisateur hérite d'un profil fantôme sans aucun film.
        const own = profilesRef.current.find((p) => p.id === userId);
        if (own) {
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === userId ? { ...p, movies: mergeRemoteAndLocal(remote, p.movies) } : p
            )
          );
          setActiveProfileId(userId);
          localStorage.setItem(linkedProfileKey(userId), userId);
          setShowWelcome(false);
          setToastMessage(t('accountSync.restored', { count: String(remote.length) }));
          return;
        }

        const restored: UserProfile = {
          id: crypto.randomUUID(),
          firstName: session.user.email?.split('@')[0] || 'Moi',
          lastName: '',
          movies: remote,
          createdAt: Date.now(),
        };
        setProfiles((prev) => [...prev, restored]);
        setActiveProfileId(restored.id);
        localStorage.setItem(linkedProfileKey(userId), restored.id);
        setShowWelcome(false);
        setToastMessage(t('accountSync.restored', { count: String(remote.length) }));
        return;
      }

      const localBefore = profiles.find((p) => p.id === activeProfileId)?.movies ?? [];

      setProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfileId ? { ...p, movies: mergeRemoteAndLocal(remote, p.movies) } : p
        )
      );

      const remoteIds = new Set(remote.map((m) => m.tmdbId).filter((id) => id != null));
      const localOnly = localBefore.filter(
        (m) => m.tmdbId != null && !remoteIds.has(m.tmdbId)
      ).length;

      if (remote.length > 0 && localOnly > 0 && !hasDeclinedMerge(userId)) {
        setMergeChoice({ remote: remote.length, local: localOnly });
      }
    })();

    return () => {
      cancelled = true;
    };
    // Volontairement au changement de compte ou de profil actif seulement : relancer
    // à chaque modification de `profiles` provoquerait une boucle de fusion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, activeProfileId]);

  /**
   * Séances au cinéma restées hors de l'abonnement faute d'un second geste.
   *
   * Rejoué à chaque changement de la collection, et donc après la fusion avec le
   * serveur (qui l'emporterait sur une réparation faite avant) ; il ne trouve plus
   * rien à faire dès la deuxième fois. Voir attachForgottenSubscriptionSessions.
   */
  useEffect(() => {
    const subscription = activeProfile?.cinemaSubscription;
    if (!activeProfile || !subscription?.active) return;
    const repaired = attachForgottenSubscriptionSessions(activeProfile.movies, subscription);
    if (repaired.length === 0) return;
    const byId = new Map(repaired.map((m) => [m.id, m]));
    updateActiveProfile((p) => ({ ...p, movies: p.movies.map((m) => byId.get(m.id) ?? m) }));
    if (session?.user?.id) void syncMoviesToSupabase(session.user.id, repaired);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile?.movies, activeProfile?.cinemaSubscription, session?.user?.id]);

  /** Œuvres du profil actif qui ne sont pas encore sur le compte. */
  const pendingSyncCount = useMemo(
    () =>
      (activeProfile?.movies ?? []).filter(
        (m) => m.tmdbId != null && !remoteWorkKeys.has(workKey(m))
      ).length,
    [activeProfile?.movies, remoteWorkKeys]
  );

  const runBackfill = async () => {
    const userId = session?.user?.id;
    if (!userId || !activeProfile) {
      return { pushed: 0, failed: [], skippedDeleted: 0, fatalError: 'no-session' };
    }
    const report = await backfillProfileToSupabase(userId, activeProfile.movies);
    // Le compte vient de gagner ces films : on rafraîchit ce qu'on croit distant.
    const refreshed = await fetchRemoteMovies(userId);
    if (refreshed) {
      setRemoteWorkKeys(new Set(refreshed.movies.filter((m) => m.tmdbId != null).map(workKey)));
    }
    return report;
  };

  const updateActiveProfile = (updater: (profile: UserProfile) => UserProfile) => {
    if (!activeProfileId) return;
    setProfiles((prev) => prev.map((p) => (p.id === activeProfileId ? updater(p) : p)));
  };

  /** « Mes habitudes » : enregistrées sur l'appareil, puis sur le compte. */
  const handleUpdateHabits = (patch: Pick<UserProfile, 'viewingPreference' | 'streamingPlatforms' | 'favoriteGenres'>) => {
    if (!activeProfile) return;
    const next = { ...activeProfile, ...patch };
    updateActiveProfile((p) => ({ ...p, ...patch }));
    if (session?.user?.id) {
      void saveProfileHabits(session.user.id, {
        viewingPreference: next.viewingPreference,
        streamingPlatforms: next.streamingPlatforms ?? [],
        favoriteGenres: next.favoriteGenres ?? [],
      });
    }
  };

  /**
   * Cinémas favoris : jusqu'à cinq, dans l'ordre choisi, depuis l'annuaire UGC.
   * La fiche film et les listes « à voir » y cherchent les horaires ; le premier
   * reste « le » cinéma de l'app (rappel de séance, proposition de créneaux).
   * Les retirer ne touche à aucune séance déjà planifiée.
   */
  const handleSaveFavoriteCinemas = (cinemas: FavoriteCinema[]) => {
    updateActiveProfile((p) => withFavoriteCinemas(p, cinemas));
    if (session?.user?.id) void syncFavoriteCinemasToSupabase(session.user.id, cinemas);
  };

  const handleSaveCinemaSubscription = (subscription: CinemaSubscription) => {
    updateActiveProfile((p) => ({ ...p, cinemaSubscription: subscription }));
    if (session?.user?.id) {
      void syncCinemaSubscriptionToSupabase(session.user.id, subscription);
    }
  };

  /**
   * Suppression de l'abonnement. On retire aussi le rattachement des séances : sans
   * ça, elles resteraient marquées « incluses » avec un identifiant orphelin et
   * seraient recomptées si un nouvel abonnement réutilisait le même id.
   */
  const handleDeleteCinemaSubscription = () => {
    const removedId = activeProfile?.cinemaSubscription?.id;
    updateActiveProfile((p) => {
      const profileSubscriptionId = p.cinemaSubscription?.id;
      const { cinemaSubscription: _removed, ...rest } = p;
      return {
        ...rest,
        movies: !profileSubscriptionId
          ? p.movies
          : p.movies.map((movie) =>
              !movie.watches
                ? movie
                : {
                    ...movie,
                    watches: movie.watches.map((watch) =>
                      watch.viewingContext?.subscriptionId === profileSubscriptionId
                        ? {
                            ...watch,
                            viewingContext: {
                              ...watch.viewingContext,
                              paymentType: 'other' as const,
                              subscriptionId: undefined,
                            },
                          }
                        : watch
                    ),
                  }
        ),
      };
    });
    if (session?.user?.id) {
      void syncCinemaSubscriptionToSupabase(session.user.id);
      if (removedId && activeProfile) {
        const updatedMovies = activeProfile.movies.map((movie) =>
          !movie.watches
            ? movie
            : {
                ...movie,
                watches: movie.watches.map((watch) =>
                  watch.viewingContext?.subscriptionId === removedId
                    ? {
                        ...watch,
                        viewingContext: {
                          ...watch.viewingContext,
                          paymentType: 'other' as const,
                          subscriptionId: undefined,
                        },
                      }
                    : watch
                ),
              }
        );
        void syncMoviesToSupabase(session.user.id, updatedMovies);
      }
    }
    setShowCinemaSetup(false);
    setToastMessage(t('cinemaSub.toast.deleted'));
  };

  /** Complétion de l'historique : chaque séance reçoit le contexte choisi par l'utilisateur. */
  const handleApplyCinemaHistory = (contextsByWatchId: Record<string, ViewingContext>) => {
    const applyContexts = (movies: Movie[]) =>
      movies.map((movie) => {
        if (!movie.watches) return movie;
        return {
          ...movie,
          watches: movie.watches.map((watch) =>
            contextsByWatchId[watch.id]
              ? { ...watch, viewingContext: contextsByWatchId[watch.id] }
              : watch
          ),
        };
      });

    updateActiveProfile((p) => ({
      ...p,
      movies: applyContexts(p.movies),
    }));

    // Les séances changées sont déjà disponibles ici, avant l'écriture async de localStorage.
    if (session?.user?.id && activeProfile) {
      const updatedMovies = applyContexts(activeProfile.movies);
      const changedMovies = updatedMovies.filter((movie) =>
        movie.watches?.some((watch) => !!contextsByWatchId[watch.id])
      );
      void syncMoviesToSupabase(session.user.id, changedMovies);
    }
  };

  const handleLinkProfile = async (profileId: string) => {
    if (!session?.user?.id) return;
    localStorage.setItem(linkedProfileKey(session.user.id), profileId);
    setShowProfileLinking(false);
    // Rattacher un profil est un geste explicite : sa collection fait foi.
    const count = await resyncAllMoviesToSupabase(session.user.id, profileId, 'all');
    if (count > 0) setToastMessage(`${count} film${count > 1 ? 's' : ''} synchronisé${count > 1 ? 's' : ''} avec ton compte`);
  };

  const handleUpdateTmdbRating = (movieId: string, newRating: number) => {
    setProfiles((prev) =>
      prev.map((p) =>
        p.id !== activeProfileId
          ? p
          : {
              ...p,
              movies: p.movies.map((m) => (m.id === movieId ? { ...m, tmdbRating: newRating } : m)),
            }
      )
    );
  };

  /** Les morceaux aimés depuis la fiche : rangés dans les tags du film, puis propagés au compte. */
  const handleUpdateMovieTags = (movieId: string, tags: string[]) => {
    if (!activeProfileId) return;
    const target = activeProfile?.movies.find((m) => m.id === movieId);
    if (!target) return;
    const updated: Movie = { ...target, tags };
    setProfiles((prev) =>
      prev.map((p) =>
        p.id !== activeProfileId ? p : { ...p, movies: p.movies.map((m) => (m.id === movieId ? updated : m)) }
      )
    );
    if (session?.user?.id) void syncMovieToSupabase(session.user.id, updated);
  };

  /**
   * Enregistre la progression d'une série et la propage au compte.
   *
   * La progression vit sur la ligne-série, jamais sur une saison : c'est une
   * information par série, et la dupliquer sur chaque saison créerait autant de
   * vérités concurrentes.
   */
  const handleUpdateTvProgress = (series: Movie, progress: TvProgress) => {
    if (!activeProfileId) return;
    const updated: Movie = { ...series, tvProgress: progress };

    setProfiles((prev) =>
      prev.map((p) =>
        p.id !== activeProfileId
          ? p
          : { ...p, movies: p.movies.map((m) => (m.id === series.id ? updated : m)) }
      )
    );
    // La fiche, si elle est ouverte, doit refléter ce qui vient d'être posé. Mais
    // un épisode coché depuis « À suivre » ne doit pas l'ouvrir.
    setOpenSeries((current) => (current?.id === series.id ? updated : current));
    if (session?.user?.id) void syncMovieToSupabase(session.user.id, updated);
  };

  /** Une saison prête à être notée, avec son identité propre. Elle n'entre dans la collection qu'une fois notée. */
  const seasonDraftOf = (series: Movie, season: TmdbSeasonSummary): Movie => ({
    id: crypto.randomUUID(),
    tmdbId: season.id,
    seriesTmdbId: series.tmdbId,
    seriesTitle: series.title,
    seasonNumber: season.seasonNumber,
    mediaType: 'tv',
    title: t('series.seasonTitle', { series: series.title, season: season.name }),
    director: series.director,
    directorId: series.directorId,
    actors: series.actors,
    actorIds: series.actorIds,
    year: season.airDate ? parseInt(season.airDate.split('-')[0]) : series.year,
    releaseDate: season.airDate,
    // La durée d'UNE saison : le temps d'un épisode multiplié par leur
    // nombre. C'est une estimation, et les statistiques la signalent comme
    // telle plutôt que de la présenter comme une durée relevée.
    runtime: (series.runtime || 0) * season.episodeCount,
    genre: series.genre,
    ratings: { story: 0, visuals: 0, acting: 0, sound: 0 },
    review: '',
    dateAdded: Date.now(),
    theme: series.theme,
    posterUrl: season.posterUrl || series.posterUrl,
    status: 'watched',
  });

  /**
   * La note d'une saison en une touche, à la fin de la saison.
   *
   * Un seul chiffre vaut pour les quatre critères, comme une note importée de
   * Letterboxd : la grille se rouvre ensuite pour détailler. Une grille déjà
   * remplie n'est jamais écrasée ici, le parcours ne se propose qu'aux saisons
   * sans verdict.
   */
  const handleQuickRateSeason = (series: Movie, season: TmdbSeasonSummary, rating: number) => {
    const existing = (profilesRef.current.find((p) => p.id === activeProfileId)?.movies ?? []).find(
      (m) => isSeason(m) && m.seriesTmdbId === series.tmdbId && m.seasonNumber === season.seasonNumber
    );
    handleSaveMovie(
      {
        ...(existing ?? seasonDraftOf(series, season)),
        ratings: { story: rating, visuals: rating, acting: rating, sound: rating },
        status: 'watched',
        dateWatched: existing?.dateWatched ?? Date.now(),
      },
      undefined,
      { target: existing ?? null, quiet: true }
    );
  };

  /**
   * Ouvre la grille de notation sur une saison.
   *
   * Si la saison a déjà un verdict, on le rouvre pour le corriger ; sinon on
   * prépare une nouvelle œuvre. Le `tmdbId` est celui **de la saison**, ce qui
   * lui donne une identité propre sans entrer en conflit avec la série.
   */
  const handleRateSeason = (series: Movie, season: TmdbSeasonSummary) => {
    setSeasonToResume({ seriesId: series.id, number: season.seasonNumber });
    const existing = (activeProfile?.movies ?? []).find(
      (m) => isSeason(m) && m.seriesTmdbId === series.tmdbId && m.seasonNumber === season.seasonNumber
    );

    if (existing) {
      setSeasonDraft(null);
      setEditingMovie(existing);
    } else {
      setEditingMovie(null);
      setSeasonDraft(seasonDraftOf(series, season));
    }

    setIsModalOpen(true);
  };

  /** `quiet` : ajout dans un lot, dont l'appelant affiche lui-même le bilan. */
  const handleQuickWatchlist = async (
    tmdbId: number,
    mediaType: 'movie' | 'tv',
    quiet = false
  ): Promise<boolean> => {
    if (!activeProfileId) return false;
    const known = findCollectionWork(profilesRef.current.find(p => p.id === activeProfileId)?.movies ?? [], { tmdbId, mediaType });
    if (known) {
      if (!quiet) setToastMessage(t(isWatchedWork(known) ? 'lifecycle.alreadyWatched' : 'lifecycle.alreadyInList'));
      return true;
    }
    try {
      let formData: MovieFormData | null = null;
      if (mediaType === 'movie') {
        formData = await getMovieDetailsForAdd(tmdbId);
      } else {
        // Passe par le même service que la fiche série : ce chemin construisait
        // sa requête à la main et posait `GENRES[0]`, c'est-à-dire « Action »,
        // sur toutes les séries — ce qui trompait ensuite la détection du profil
        // de notation. Il perdait aussi le nombre de saisons.
        const series = await getSeriesDetails(tmdbId);
        if (series) {
          formData = {
            title: series.title,
            tmdbId: series.tmdbId,
            director: series.creator,
            directorId: series.creatorId,
            actors: series.actors,
            actorIds: series.actorIds,
            year: series.year,
            releaseDate: series.firstAirDate || '',
            runtime: series.episodeRuntime,
            genre: series.genre,
            ratings: { story: 0, visuals: 0, acting: 0, sound: 0 },
            review: series.synopsis,
            theme: 'black',
            posterUrl: series.posterUrl || '',
            status: 'watchlist',
            dateWatched: undefined,
            tmdbRating: series.tmdbRating,
            rewatch: false,
            tags: [],
            smartphoneFactor: 0,
            hype: 5,
            mediaType: 'tv',
            numberOfSeasons: series.numberOfSeasons,
          };
        }
      }
      if (!formData) throw new Error('fetch failed');
      // Un ajout rapide ne modifie jamais le film éventuellement ouvert dans le formulaire.
      handleSaveMovie({ ...formData, status: 'watchlist' }, undefined, { target: null, quiet });
      return true;
    } catch {
      if (!quiet) setToastMessage(t('feed.cannotAddToWatchlist'));
      return false;
    }
  };

  /**
   * Propage une suppression au compte, en suppression douce.
   *
   * La session est lue au moment de l'exécution et non capturée à l'appel : une
   * suppression déclenchée juste avant la fin de la connexion aurait sinon vu une
   * session vide et ne serait jamais remontée.
   */
  const propagateDeletion = async (movie?: Movie) => {
    const userId = sessionRef.current?.user?.id;
    if (!userId || !movie || movie.tmdbId == null) return;

    const ok = await softDeleteMovie(userId, movie);
    if (!ok) {
      // Une synchro qui échoue en silence est ce qui avait masqué le bug d'origine.
      setToastMessage(t('sync.deleteFailed'));
      return;
    }
    setRemoteWorkKeys((prev) => {
      const next = new Set(prev);
      next.delete(workKey(movie));
      return next;
    });
  };

  const handleDeleteMovie = (id: string) => {
    if (!activeProfileId) return;
    haptics.medium();

    // Si une suppression est déjà en attente, l'exécuter immédiatement avant d'en créer une nouvelle
    if (pendingDelete) {
      clearTimeout(pendingDelete.timeoutId);
      const flushed = activeProfile?.movies.find((m) => m.id === pendingDelete.id);
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfileId
            ? { ...p, movies: flushed ? removeCollectionWork(p.movies, flushed) : p.movies.filter((m) => m.id !== pendingDelete.id) }
            : p
        )
      );
      // Ce chemin supprimait en local sans jamais prévenir le serveur : le film
      // serait revenu à la première remontée d'historique.
      propagateDeletion(flushed);
    }

    const movie = activeProfile?.movies.find((m) => m.id === id);
    const movieTitle = movie?.title ?? 'Film';

    // Propagation IMMÉDIATE, et non à la fin du délai d'annulation : sur mobile,
    // passer dans une autre application ou verrouiller l'écran suspend les
    // minuteurs, et la requête ne partait jamais. Si l'utilisateur annule,
    // handleUndoDelete lève la suppression côté serveur.
    propagateDeletion(movie);

    const timeoutId = setTimeout(() => {
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfileId ? { ...p, movies: movie ? removeCollectionWork(p.movies, movie) : p.movies.filter((m) => m.id !== id) } : p
        )
      );
      setPendingDelete(null);
    }, 4500);

    setPendingDelete({ id, title: movieTitle, timeoutId });
  };

  const handleUndoDelete = () => {
    if (!pendingDelete) return;
    haptics.soft();
    clearTimeout(pendingDelete.timeoutId);

    // La suppression a déjà été propagée au clic : on la lève côté compte.
    const userId = sessionRef.current?.user?.id;
    const restored = activeProfile?.movies.find((m) => m.id === pendingDelete.id);
    if (userId && restored?.tmdbId != null) {
      restoreDeletedMovie(userId, restored);
      setRemoteWorkKeys((prev) => new Set(prev).add(workKey(restored)));
    }

    setPendingDelete(null);
  };

  const handleMarkAsWatched = (movie: Movie) => {
    haptics.medium();
    // Pré-remplir le film avec status 'watched' pour forcer l'onglet "Vu"
    setEditingMovie({ ...movie, status: 'watched' });
    setIsModalOpen(true);
  };

  const handleToggleMovieDisplayMode = (movieId: string, mode: MovieDisplayMode) => {
    setProfiles((prev) =>
      prev.map((p) =>
        p.id !== activeProfileId
          ? p
          : {
              ...p,
              movies: p.movies.map((m) =>
                m.id === movieId ? { ...m, preferred_display_mode: mode } : m
              ),
            }
      )
    );
  };

  const handleSaveRewatch = (watch: MovieWatch) => {
    if (!rewatchMovie || !activeProfileId) return;
    const existingWatches = rewatchMovie.watches ?? [];
    const updatedWatches = [...existingWatches, watch];
    const avgs = updatedWatches.map(
      (item) =>
        (item.ratings.story + item.ratings.visuals + item.ratings.acting + item.ratings.sound) / 4
    );
    const updatedMovie: Movie = {
      ...rewatchMovie,
      watches: updatedWatches,
      watch_count: updatedWatches.length,
      ratings: watch.ratings,
      adaptiveRating: watch.adaptiveRating,
      dateWatched: new Date(watch.watched_at).getTime(),
      first_rating: avgs[0],
      current_rating: avgs[avgs.length - 1],
      avg_rating: avgs.reduce((total, rating) => total + rating, 0) / avgs.length,
    };

    setProfiles((prev) =>
      prev.map((profile) => {
        if (profile.id !== activeProfileId) return profile;
        return {
          ...profile,
          movies: profile.movies.map((movie) =>
            movie.id === rewatchMovie.id ? updatedMovie : movie
          ),
        };
      })
    );
    if (session?.user?.id) void syncMovieToSupabase(session.user.id, updatedMovie);
    setToastMessage('Rewatch enregistré !');
    setRewatchMovie(null);
    finishFilm();
    finishScreeningRating(updatedMovie);
  };

  /** Toutes les œuvres du profil, dédoublonnées — les deux parties confondues. */
  const allMovies = useMemo(() => {
    if (!activeProfile) return [];
    return uniqueCollection(activeProfile.movies);
  }, [activeProfile]);

  const screeningFollowup = useScreeningFollowup(session?.user?.id, allMovies);
  /** Mes places à venir, film par film : la même source pour toute l'app. */
  const myPlaces = useMyPlaces(session?.user?.id);
  const upcomingScreenings = useUpcomingScreenings(session?.user?.id);

  /** Le récap de l'année : lien de la notification, premier écran de l'accueil. */
  const wrapped = useWrapped({
    movies: allMovies,
    userId: session?.user?.id,
    firstName: activeProfile?.firstName,
    ready: viewMode === 'Feed' && !!activeProfile,
    onToast: setToastMessage,
  });

  /**
   * « Je change » du Fil du jour : la nouvelle note, enregistrée comme depuis la
   * fiche. Le détail garde sa forme (chaque critère bouge du même écart).
   */
  const handleFilChangeRating = (tmdbId: number, rating: number): boolean => {
    const movie = (profilesRef.current.find((p) => p.id === activeProfileId)?.movies ?? []).find(
      (m) => m.tmdbId === tmdbId && (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null && isWatchedWork(m)
    );
    if (!movie) return false;
    const adaptive = movie.adaptiveRating;
    if (adaptive?.criteria?.length) {
      const { criteria, weighted } = shiftCriteria(adaptive.criteria, rating);
      const next = { ...adaptive, criteria, weightedRating: weighted };
      handleSaveMovie({ ...movie, adaptiveRating: next, ratings: adaptiveToLegacyRatings(next) }, undefined, { target: movie, quiet: true });
    } else {
      const r = movie.ratings;
      const keys = ['story', 'visuals', 'acting', 'sound'] as const;
      const { criteria } = shiftCriteria(keys.map((k) => ({ key: k, value: r?.[k] || rating, weight: 1 })), rating);
      const ratings = Object.fromEntries(criteria.map((c) => [c.key, c.value])) as typeof movie.ratings;
      handleSaveMovie({ ...movie, ratings, adaptiveRating: undefined }, undefined, { target: movie, quiet: true });
    }
    return true;
  };
  /**
   * La trace des jeux solo du Fil : À voir passe par l'ajout rapide ; Vu
   * enregistre le film (avec la note donnée dans le jeu, s'il y en a une), sans
   * date de séance puisqu'on ne sait pas quand il a été vu.
   */
  const handleFilCollect = async (items: { tmdbId: number; kind: 'seen' | 'want'; rating?: number }[]) => {
    for (const item of items) {
      if (item.kind === 'want') {
        await handleQuickWatchlist(item.tmdbId, 'movie', true);
        continue;
      }
      const existing = findCollectionWork(profilesRef.current.find((p) => p.id === activeProfileId)?.movies ?? [], {
        tmdbId: item.tmdbId,
        mediaType: 'movie',
      });
      const base: MovieFormData | null = existing ?? (await getMovieDetailsForAdd(item.tmdbId));
      if (!base) continue;
      const note = item.rating;
      handleSaveMovie(
        {
          ...base,
          mediaType: 'movie',
          status: 'watched',
          ratings: note ? { story: note, visuals: note, acting: note, sound: note } : existing?.ratings ?? { story: 0, visuals: 0, acting: 0, sound: 0 },
          adaptiveRating: note ? undefined : existing?.adaptiveRating,
        },
        undefined,
        { target: existing ?? null, quiet: true }
      );
    }
  };

  /**
   * « Alors, tu as tes places ? » : au retour d'UGC, depuis la carte « à
   * confirmer » du calendrier, la pastille en pointillés ou la notification de la veille.
   */
  const [bookingReturn, setBookingReturn] = useState<{ screening: CinemaScreening; step: BookingReturnStep | 'done' } | null>(null);
  /** L'import de billet ouvert depuis cette question : à sa fermeture, on regarde si la séance est confirmée. */
  const [bookingImport, setBookingImport] = useState<CinemaScreening | null>(null);
  const openBookingFor = useCallback(
    async (screeningId: string, step: BookingReturnStep, onlyPending = false) => {
      const userId = sessionRef.current?.user?.id;
      if (!userId) return;
      const list = await listUpcomingScreenings(userId);
      const screening = list.find((s) => s.id === screeningId);
      if (!screening || screening.status === 'cancelled' || screening.status === 'completed') return;
      if (onlyPending && screening.status !== 'pending') return;
      setBookingReturn({ screening, step: screening.status === 'scheduled' ? 'done' : step });
    },
    []
  );
  useEffect(() => {
    const onAsk = (event: Event) => {
      const detail = (event as CustomEvent<{ screeningId: string; step: BookingReturnStep }>).detail;
      if (detail?.screeningId) void openBookingFor(detail.screeningId, detail.step ?? 'ask');
    };
    // Le retour au premier plan après le passage sur UGC.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const id = takeBookingTrip();
      if (id) void openBookingFor(id, 'ask', true);
    };
    window.addEventListener(BOOKING_RETURN_EVENT, onAsk);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.removeEventListener(BOOKING_RETURN_EVENT, onAsk);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [openBookingFor]);
  // Lien de la notification de la veille : `/?booking=<séance>`.
  useEffect(() => {
    if (!session?.user?.id) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get('booking');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    url.searchParams.delete('booking');
    window.history.replaceState(window.history.state, '', url.toString());
    void openBookingFor(id, 'ask');
  }, [session?.user?.id, openBookingFor]);
  // Push « Alors, ce film ? » à la sortie de la séance : `/?rate=<séance>`
  // ouvre sa notation dès que la séance est chargée, sinon l'agenda sur elle.
  const [rateLinkId, setRateLinkId] = useState<string | null>(null);
  useEffect(() => {
    if (!session?.user?.id) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get('rate');
    if (!id) return;
    url.searchParams.delete('rate');
    window.history.replaceState(window.history.state, '', url.toString());
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    setViewMode('Feed');
    setRateLinkId(id);
  }, [session?.user?.id]);
  useEffect(() => {
    if (!rateLinkId) return;
    const screening = screeningFollowup.screenings.find((row) => row.id === rateLinkId);
    if (screening) {
      setRateLinkId(null);
      rateScreening(screening);
      return;
    }
    // La liste récente ne l'a pas : l'agenda, ouvert sur la séance.
    const timer = window.setTimeout(() => {
      setRateLinkId(null);
      setViewMode('Calendar');
      setRouteScreeningId(rateLinkId);
    }, 6000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateLinkId, screeningFollowup.screenings]);
  /** Mon billet ouvert en grand depuis une carte « À voir ». */
  const [ticketOpen, setTicketOpen] = useState<{ screening: CinemaScreening; title: string; posterUrl?: string } | null>(null);
  const [linkScreening, setLinkScreening] = useState<CinemaScreening | null>(null);
  const [ratingScreening, setRatingScreening] = useState<CinemaScreening | null>(null);
  /** La séance laissée sans réponse dans la notation : reposée une fois, après. */
  const [seancePrompt, setSeancePrompt] = useState<{ choice: SeanceChoice; film: { title: string; tmdbId?: number; posterUrl?: string; runtime?: number } } | null>(null);
  /** Une séance confirmée rejoint le calendrier, comme vue. */
  const saveSeance = async (choice: SeanceChoice, film: { title: string; tmdbId?: number; posterUrl?: string }) => {
    const userId = session?.user?.id;
    if (!userId || !choice.cinemaName || choice.startsAt == null) return;
    const result = await createScreening(userId, {
      title: film.title,
      tmdbId: film.tmdbId,
      posterUrl: film.posterUrl,
      startsAt: choice.startsAt,
      cinemaName: choice.cinemaName,
      format: choice.version,
      notes: choice.approximate ? APPROX_NOTE : undefined,
      status: 'completed',
    });
    if (result.ok) rememberCinema(choice.cinemaName);
    setToastMessage(result.ok ? t('seance.saved') : t('seance.saveError'));
  };
  const handleSeance = (choice: SeanceChoice, film: { title: string; tmdbId?: number; posterUrl?: string; runtime?: number }) => {
    if (choice.state === 'confirmed') void saveSeance(choice, film);
    else if (choice.state === 'ask') setSeancePrompt({ choice, film });
  };
  const promptMovie = screeningFollowup.prompt ? screeningMovie(screeningFollowup.prompt, allMovies) : undefined;
  const linkMovie = linkScreening ? screeningMovie(linkScreening, allMovies) : undefined;
  const ratingScreeningRef = useRef<CinemaScreening | null>(null);
  useEffect(() => {
    setLinkScreening(null); setRatingScreening(null); ratingScreeningRef.current = null;
  }, [session?.user?.id, activeProfileId]);
  const finishScreeningRating = (movie: Movie) => {
    const target = ratingScreeningRef.current;
    ratingScreeningRef.current = null; setRatingScreening(null);
    if (target) {
      void screeningFollowup.confirm(target.id).then(ok => {
        if (!ok && sessionRef.current?.user?.id === target.profileId) setLinkScreening(target);
      });
    } else {
      const candidate = screeningFollowup.due.find(row => screeningMovie(row, [movie]));
      if (candidate) setLinkScreening(candidate);
    }
  };
  const openScreeningRating = (screening: CinemaScreening) => {
    const movie = screeningMovie(screening, allMovies);
    setMediaMode('movie');
    if (!screening.tmdbId && !movie) { setViewMode('Calendar'); return; }
    ratingScreeningRef.current = screening; setRatingScreening(screening);
    if (movie && isWatchedWork(movie) && hasRating(movie)) { setRewatchMovie(movie); return; }
    setEditingMovie(movie ? { ...movie, status: 'watched', dateWatched: screening.startsAt } : null);
    setTmdbIdToLoad(movie ? null : screening.tmdbId ?? null);
    setMediaTypeToLoad('movie');
    setInitialStatusForAdd('watched');
    setCalendarWatchedDay(calendarDay(screening.startsAt));
    setIsModalOpen(true);
  };
  const rateScreening = (screening: CinemaScreening) => {
    const movie = screeningMovie(screening, allMovies);
    if (movie && isWatchedWork(movie) && hasRating(movie)) setLinkScreening(screening);
    else openScreeningRating(screening);
  };
  /**
   * « Garder 7/10 » : la note à chaud de la carte d'accueil est
   * enregistrée tout de suite (le film passe dans les vus, la séance est
   * confirmée), puis la notation par critères s'ouvre avec cette note posée.
   * La refermer garde le 7/10.
   */
  const [quickRating, setQuickRating] = useState(false);
  const quickRateScreening = async (screening: CinemaScreening, note: number) => {
    if (quickRating) return;
    setQuickRating(true);
    try {
      const movie = screeningMovie(screening, allMovies);
      const base: MovieFormData | null = movie ?? (screening.tmdbId ? await getMovieDetailsForAdd(screening.tmdbId) : null);
      if (!base) {
        openScreeningRating(screening);
        return;
      }
      const cinema = screening.cinemaName ?? '';
      ratingScreeningRef.current = screening;
      setRatingScreening(screening);
      handleSaveMovie(
        {
          ...base,
          status: 'watched',
          ratings: { story: note, visuals: note, acting: note, sound: note },
          adaptiveRating: undefined,
          dateWatched: screening.startsAt,
        },
        {
          locationType: 'cinema',
          cinemaName: screening.cinemaName,
          cinemaProvider: /ugc/i.test(cinema) ? 'ugc' : /path[eé]/i.test(cinema) ? 'pathe' : 'other',
        },
        { target: movie ?? null, quiet: true }
      );
      setToastMessage(t('lifecycle.hotSaved', { title: screening.title, n: note }));
      // Affiner : la fiche qu'on vient d'enregistrer, rouverte dans la notation.
      const tmdbId = movie?.tmdbId ?? screening.tmdbId;
      const saved = profilesRef.current
        .find((p) => p.id === activeProfileId)
        ?.movies.find((m) => m.tmdbId === tmdbId && (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null);
      if (saved) {
        ratingScreeningRef.current = screening;
        setRatingScreening(screening);
        setEditingMovie(saved);
        setTmdbIdToLoad(null);
        setMediaTypeToLoad('movie');
        setInitialStatusForAdd('watched');
        setCalendarWatchedDay(calendarDay(screening.startsAt));
        setIsModalOpen(true);
      }
    } finally {
      setQuickRating(false);
    }
  };

  /* Au retour d'un épisode lancé depuis l'app, lui demander comment c'était.
     Seulement pour une série du profil ouvert, et sans chasser un mode épisode
     déjà à l'écran. */
  useEpisodeReturn((session) => {
    if (!allMovies.some((m) => m.id === session.seriesId)) return;
    setCompanion((current) => current ?? { seriesId: session.seriesId, phase: 'after' });
  }, allMovies.length > 0);

  /**
   * Ce que la partie courante donne à voir. **Le seul point de filtrage.**
   *
   * Tout ce qui découle de `uniqueMovies` — statistiques du fil, genres, tri,
   * Deck — suit la bascule sans une ligne de plus. C'est ce qui permet d'avoir
   * deux parties sans dupliquer une seule vue.
   *
   * En mode Séries, on liste les SÉRIES et non leurs saisons : une saison est
   * un objet de notation, pas une entrée de bibliothèque. Elle s'atteint depuis
   * la fiche de sa série.
   */
  const uniqueMovies = useMemo(() => {
    if (mediaMode === 'tv') return allMovies.filter(isSeries);
    return allMovies.filter((m) => (m.mediaType ?? 'movie') !== 'tv');
  }, [allMovies, mediaMode]);

  // « Pour toi » dans le résumé des avis : le critère qui pèse le plus dans mes notes.
  const myCriterionFocus = useMemo(() => criterionFocus(allMovies), [allMovies]);

  // Envies communes : relues quand la liste « à voir » change, pas à chaque rendu.
  const watchlistKey = useMemo(
    () =>
      uniqueMovies
        .filter((m) => m.status === 'watchlist' && m.tmdbId && m.seasonNumber == null)
        .map((m) => wishKey(m.mediaType, m.tmdbId))
        .sort()
        .join('|'),
    [uniqueMovies]
  );
  useEffect(() => {
    if (!session?.user?.id || bootstrapping) {
      setCommonWishes(new Map());
      return;
    }
    // Laisse la synchronisation écrire le film ajouté avant de relire.
    const timer = setTimeout(() => getCommonWishes().then(setCommonWishes), 2500);
    return () => clearTimeout(timer);
  }, [session?.user?.id, bootstrapping, watchlistKey]);

  // Notes des proches sur mes films vus : relues quand je note un film, ou quand
  // la liste de mes espaces change (un espace rejoint, des films ajoutés).
  const watchedKey = useMemo(
    () =>
      uniqueMovies
        .filter((m) => m.status === 'watched' && m.tmdbId && m.seasonNumber == null)
        .map((m) => wishKey(m.mediaType, m.tmdbId))
        .sort()
        .join('|'),
    [uniqueMovies]
  );
  useEffect(() => {
    if (!session?.user?.id || bootstrapping) {
      setCommonRatings(new Map());
      return;
    }
    const timer = setTimeout(() => getCommonRatings().then(setCommonRatings), 3000);
    return () => clearTimeout(timer);
  }, [session?.user?.id, bootstrapping, watchedKey, spacesReload]);

  /**
   * Les films, quelle que soit la partie ouverte.
   *
   * Le cinéma ne connaît que des films : une séance, un abonnement, un historique
   * UGC. Ces écrans ne suivent donc pas la bascule — ils n'ont simplement jamais
   * à voir une série.
   */
  const cinemaMovies = useMemo(
    () => allMovies.filter((m) => (m.mediaType ?? 'movie') !== 'tv'),
    [allMovies]
  );

  // Films de la watchlist dont l'ambiance a réellement été renseignée : en dessous
  // du seuil, les moods ne peuvent rien classer et restent verrouillés.
  const watchlistVibeCount = useMemo(
    () => countCustomVibes(uniqueMovies.filter((m) => (m.status || 'watched') === 'watchlist')),
    [uniqueMovies]
  );

  const historyGenres = useMemo(() => {
    return [
      ...new Set(
        uniqueMovies
          .filter((m) => (m.status || 'watched') === 'watched')
          .map((m) => m.genre)
          .filter(Boolean)
      ),
    ];
  }, [uniqueMovies]);

  /* Les genres proposés au filtre viennent de la partie courante. Ils lisaient la
     collection entière : la liste des films offrait alors des genres qu'aucun film
     ne porte, et un filtre qui ne rend rien passe pour une panne. */
  const watchlistGenres = useMemo(() => {
    return [
      ...new Set(
        uniqueMovies
          .filter((m) => (m.status || 'watched') === 'watchlist')
          .map((m) => m.genre)
          .filter(Boolean)
      ),
    ];
  }, [uniqueMovies]);

  /**
   * Où ranger une œuvre dans la collection.
   *
   * Pour un film, c'est son statut. Pour une série, c'est aussi sa progression :
   * une série commencée est enregistrée « à voir » tant qu'on ne l'a pas notée,
   * et elle se retrouvait dans « À voir » alors qu'on la regarde. En cours, en
   * pause ou terminée, elle va avec les séries suivies.
   */
  const collectionStatus = (m: Movie): MovieStatus =>
    mediaMode === 'tv' && m.tvProgress && ['watching', 'paused', 'completed'].includes(m.tvProgress.state)
      ? 'watched'
      : m.status || 'watched';

  /** En mode Séries, l'en-tête compte ce qui compte : en cours, terminées, à voir. */
  const seriesCounts = useMemo(() => {
    if (mediaMode !== 'tv') return null;
    const current = uniqueMovies.filter((m) => m.tvProgress?.state === 'watching' || m.tvProgress?.state === 'paused').length;
    const done = uniqueMovies.filter(
      (m) => m.tvProgress?.state === 'completed' || (!m.tvProgress && m.status === 'watched')
    ).length;
    return { current, done, queue: uniqueMovies.length - current - done };
  }, [uniqueMovies, mediaMode]);

  /**
   * L'état d'une série, pour le tri des séries suivies. Une série ajoutée avant
   * le suivi de progression n'a que son statut : vue, elle est terminée.
   */
  const seriesState = (m: Movie): TvWatchState =>
    m.tvProgress?.state ?? (m.status === 'watched' ? 'completed' : 'planned');

  const seriesStateCounts = useMemo(() => {
    const counts: Record<TvWatchState, number> = { watching: 0, planned: 0, paused: 0, dropped: 0, completed: 0 };
    if (mediaMode === 'tv') uniqueMovies.forEach((m) => counts[seriesState(m)]++);
    return counts;
  }, [uniqueMovies, mediaMode]);

  const feedStats = useMemo(() => {
    if (!activeProfile) return null;
    const watched = uniqueMovies.filter((m) => collectionStatus(m) === 'watched');
    const watchedCount = watched.length;
    if (watchedCount === 0) return null;
    const avgRating =
      watched.reduce(
        (acc, m) =>
          acc + (m.ratings.story + m.ratings.visuals + m.ratings.acting + m.ratings.sound) / 4,
        0
      ) / watchedCount;
    const totalHours = totalWatchHours(watched);
    const queueCount = uniqueMovies.filter((m) => collectionStatus(m) === 'watchlist').length;
    return { watchedCount, avgRating, totalHours, queueCount };
    // `collectionStatus` ne dépend que de `mediaMode`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniqueMovies, activeProfile, mediaMode]);

  const sortOptions = useMemo(
    () =>
      [
        { value: 'Date' as SortOption, label: t('feed.sortRecent') },
        ...(feedTab === 'history'
          ? [{ value: 'Rating' as SortOption, label: t('feed.sortRating') }]
          : []),
        { value: 'Year' as SortOption, label: t('feed.sortYear') },
        { value: 'Title' as SortOption, label: t('feed.sortAlpha') },
      ],
    [feedTab, t]
  );

  const AUTO_OPEN_STATS_FROM = 5;
  const feedStatsOpen = showFeedStats ?? (feedStats?.watchedCount ?? 0) >= AUTO_OPEN_STATS_FROM;

  // Stats de la file d'attente : sur l'onglet « À voir », le nombre d'heures déjà
  // vues et la moyenne des notes n'ont rien à y faire.
  const queueStats = useMemo(() => {
    const queue = uniqueMovies.filter((m) => collectionStatus(m) === 'watchlist');
    if (queue.length === 0) return null;
    const oldest = queue.reduce((min, m) => Math.min(min, m.dateAdded), Date.now());
    return {
      count: queue.length,
      totalHours: totalWatchHours(queue),
      waitingDays: Math.max(0, Math.floor((Date.now() - oldest) / 86400000)),
    };
  }, [uniqueMovies]);

  const isAIUnlocked = (feedStats?.watchedCount ?? 0) >= 10;
  const lastWatchedMovie = useMemo(() => {
    const watched = uniqueMovies.filter((m) => m.status === 'watched' && m.tmdbId);
    return watched.sort((a, b) => (b.dateWatched ?? 0) - (a.dateWatched ?? 0))[0] ?? null;
  }, [uniqueMovies]);

  const yearBounds = useMemo(() => {
    const years = uniqueMovies.map((m) => m.year).filter(Boolean);
    if (years.length === 0) return { min: 1970, max: new Date().getFullYear() };
    return { min: Math.min(...years), max: Math.max(...years) };
  }, [uniqueMovies]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (minRatingFilter > 0) count++;
    if (yearMinFilter !== null) count++;
    if (yearMaxFilter !== null) count++;
    return count;
  }, [minRatingFilter, yearMinFilter, yearMaxFilter]);

  const activeCollectionFilterCount =
    activeAdvancedFilterCount +
    ((feedTab === 'history' ? historyGenreFilter !== 'all' : watchlistGenreFilter !== 'all') ? 1 : 0) +
    (sortBy !== 'Date' ? 1 : 0);

  const resetCollectionFilters = () => {
    haptics.soft();
    setHistoryGenreFilter('all');
    setWatchlistGenreFilter('all');
    setMinRatingFilter(0);
    setYearMinFilter(null);
    setYearMaxFilter(null);
    setSortBy('Date');
  };

  const filteredAndSortedMovies = useMemo(() => {
    if (!activeProfile) return [];
    const targetStatus: MovieStatus = feedTab === 'history' ? 'watched' : 'watchlist';

    // Un état choisi dans « Suivies » montre toutes les séries de cet état,
    // y compris celles à voir ou abandonnées, rangées ailleurs par défaut.
    const byState = mediaMode === 'tv' && feedTab === 'history' && seriesStateFilter !== 'all';
    let result = uniqueMovies.filter((m) => {
      if (byState ? seriesState(m) !== seriesStateFilter : collectionStatus(m) !== targetStatus) return false;
      if (feedTab === 'queue' && watchlistGenreFilter !== 'all' && m.genre !== watchlistGenreFilter)
        return false;
      if (feedTab === 'history' && historyGenreFilter !== 'all' && m.genre !== historyGenreFilter)
        return false;

      // Recherche étendue : titre, réalisateur, acteurs, genre — mots-clés multiples
      if (debouncedSearch) {
        const fields = [m.title, m.director, m.actors || '', m.genre].map((f) =>
          f.toLowerCase()
        );
        const words = debouncedSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
        if (!words.every((word) => fields.some((field) => field.includes(word)))) return false;
      }

      // Filtres avancés
      if (minRatingFilter > 0) {
        const avg =
          (m.ratings.story + m.ratings.visuals + m.ratings.acting + m.ratings.sound) / 4;
        if (avg < minRatingFilter) return false;
      }
      if (yearMinFilter !== null && m.year < yearMinFilter) return false;
      if (yearMaxFilter !== null && m.year > yearMaxFilter) return false;

      return true;
    });

    // 🎯 Appliquer les filtres Vibes (watchlist uniquement)
    if (feedTab === 'queue') {
      if (selectedMood) {
        result = filterByMoodPreset(result, selectedMood);
      }
      if (activeVibeSort) {
        result = sortByVibeAxis(result, activeVibeSort);
        // Skip le tri standard si on trie par vibe
        return result;
      }
    }

    // Tri standard
    return result.sort((a, b) => {
      if (sortBy === 'Date') return (b.dateWatched || b.dateAdded) - (a.dateWatched || a.dateAdded);
      if (sortBy === 'Year') return b.year - a.year;
      if (sortBy === 'Title') return a.title.localeCompare(b.title);
      if (sortBy === 'Rating') {
        const ra = (a.ratings.story + a.ratings.visuals + a.ratings.acting + a.ratings.sound) / 4;
        const rb = (b.ratings.story + b.ratings.visuals + b.ratings.acting + b.ratings.sound) / 4;
        return rb - ra;
      }
      return 0;
    });
  }, [
    uniqueMovies,
    sortBy,
    debouncedSearch,
    feedTab,
    watchlistGenreFilter,
    historyGenreFilter,
    selectedMood,
    activeVibeSort,
    minRatingFilter,
    yearMinFilter,
    yearMaxFilter,
    mediaMode,
    seriesStateFilter,
  ]);

  const visibleMovies = useMemo(
    () => filteredAndSortedMovies.slice(0, feedPage * 20),
    [filteredAndSortedMovies, feedPage]
  );

  // « Note » n'est proposé que sur l'historique : sans ça, passer sur la file
  // laissait un tri actif absent du menu.
  useEffect(() => {
    if (feedTab === 'queue' && sortBy === 'Rating') setSortBy('Date');
  }, [feedTab, sortBy]);

  useEffect(() => {
    setFeedPage(1);
  }, [feedTab, debouncedSearch, historyGenreFilter, watchlistGenreFilter, minRatingFilter, yearMinFilter, yearMaxFilter, sortBy, selectedMood, activeVibeSort, seriesStateFilter]);

  const handleTonightPick = () => {
    if (!activeProfile) return;
    // La roulette tire dans la partie courante. Elle lisait la collection
    // entière : en Films, elle pouvait proposer une série pour ce soir.
    const watchlist = uniqueMovies.filter((m) => (m.status || 'watched') === 'watchlist');
    if (watchlist.length === 0) return;
    haptics.medium();
    setIsPickAnimating(true);

    // Animation de roulette (inchangée visuellement)
    let count = 0,
      maxCycles = 12;
    const interval = setInterval(() => {
      setTonightPick(watchlist[Math.floor(Math.random() * watchlist.length)]);
      if (++count >= maxCycles) {
        clearInterval(interval);
        // 🎯 Le pick final utilise l'algorithme intelligent
        const smartPick = getSmartTonightPick(watchlist, uniqueMovies, selectedMood);
        setTonightPick(smartPick);
        setTimeout(() => setIsPickAnimating(false), 300);
      }
    }, 120);
  };

  /** Une carte de la collection ; `opened` : dépliée d'emblée, ouverte depuis le mur. */
  const renderFeedCard = (movie: Movie, index: number, opened = false) => (
    <MovieCard
      key={movie.id}
      movie={movie}
      index={index}
      defaultExpanded={opened}
      onDelete={(id) => {
        if (opened) setWallMovieId(null);
        handleDeleteMovie(id);
      }}
      onEdit={(m) => {
        if (opened) setWallMovieId(null);
        // Sur une série, « ouvrir » veut dire gérer sa
        // progression et ses saisons — pas corriger son
        // titre. C'est la fiche série qui répond à ça.
        if (isSeries(m)) {
          setOpenSeries(m);
          return;
        }
        setAddReviewOnly(null);
        setEditingMovie(m);
        setIsModalOpen(true);
      }}
      onWriteReview={(m, how) => {
        if (opened) setWallMovieId(null);
        openReviewOnly(m, how);
      }}
      onMarkAsWatched={(movie) => isSeries(movie) ? setOpenSeries(movie) : handleMarkAsWatched(movie)}
      onViewDetails={(id, type) => {
        setPreviewTmdbId(id);
        setPreviewMediaType(type);
      }}
      onViewDirector={(name, id) => setPreviewDirector({ name, id })}
      onRewatch={(m) => setRewatchMovie(m)}
      onToggleDisplayMode={handleToggleMovieDisplayMode}
      onShare={
        session?.user?.id
          ? (m, kind) => {
              const also = commonWishes.get(wishKey(m.mediaType, m.tmdbId));
              setShareSheet({
                kind,
                movie: m,
                preselect: kind === 'watch' ? also?.map((w) => w.profile_id) : undefined,
                openDates: kind === 'watch' && !!also?.length,
              });
            }
          : undefined
      }
      alsoWants={commonWishes.get(wishKey(movie.mediaType, movie.tmdbId))}
      alsoRated={commonRatings.get(wishKey(movie.mediaType, movie.tmdbId))}
      onShowtimes={(m) => setShowtimesMovie(m)}
      place={movie.tmdbId && (movie.mediaType ?? 'movie') === 'movie' ? myPlaces.get(movie.tmdbId) : undefined}
      onShowTicket={(screening, m) => setTicketOpen({ screening, title: m.title, posterUrl: m.posterUrl })}
    />
  );
  const renderHomeStories = () =>
    activeProfile && (
      <HomeStories
      profileId={session?.user?.id || activeProfile.id}
      onOpenFil={() => setShowDailyFil(true)}
      spaces={session?.user?.email ? mySpaces : []}
      overview={spaceOverview}
      onOpenSpace={(space) => {
        setActiveSharedSpace(space);
        setViewMode('SharedSpace');
        haptics.medium();
      }}
      onOpenWaiting={setWaitingSpace}
      onCreate={session?.user?.email ? () => setShowSharedSpaces(true) : undefined}
    />
    );
  const renderHomeSpaces = () => (
    session?.user?.email && mySpaces.length > 0 && (
                <SpaceTickets
                  spaces={mySpaces}
                  overview={spaceOverview}
                  currentUserId={session.user.id}
                  onOpen={(space) => {
                    setActiveSharedSpace(space);
                    setViewMode('SharedSpace');
                    haptics.medium();
                  }}
                  onOpenWaiting={setWaitingSpace}
                  onCreate={() => setShowSharedSpaces(true)}
                />
              )
  );

  const handleBackToFeed = () => {
    haptics.soft();
    if (viewMode === 'SharedSpace') {
      setActiveSharedSpace(null);
      // L'espace a pu être quitté, renommé ou supprimé : les bulles se relisent.
      setSpacesReload((n) => n + 1);
    }
    setViewMode('Feed');
  };

  // ── Barre du bas contextuelle ─────────────────────────────────────────────

  /** Changer d'onglet depuis un espace referme l'espace, comme le bouton retour. */
  const handleNavNavigate = useCallback(
    (page: NavTab) => {
      if (viewMode === 'SharedSpace') {
        setActiveSharedSpace(null);
        setSpacesReload((n) => n + 1);
      }
      setViewMode(page);
    },
    [viewMode]
  );

  /**
   * Ouvre la fenêtre d'ajout à neuf. `initialStatusForAdd` et `mediaTypeToLoad`
   * ne sont jamais remis à zéro à la fermeture : chaque entrée doit les poser.
   */
  const openAddModal = (
    status: MovieStatus | 'watching',
    mediaType: 'movie' | 'tv',
    opts: { fromNav?: boolean; focusReview?: boolean } = {}
  ) => {
    setEditingMovie(null);
    setSeasonDraft(null);
    setTmdbIdToLoad(null);
    setSharedMovieToRate(null);
    setSharedRatingToEdit(null);
    setCalendarWatchedDay(undefined);
    setInitialStatusForAdd(status);
    setMediaTypeToLoad(mediaType);
    setAddFromNav(opts.fromNav ?? false);
    setAddFocusReview(opts.focusReview ?? false);
    setAddReviewOnly(null);
    setZestPrefill(null);
    setAddModalSeq((n) => n + 1);
    setIsModalOpen(true);
  };

  /** Un film déjà noté, ouvert sur « Ton avis » seul, déplié. */
  const openReviewOnly = (movie: Movie, how: 'dictate' | 'write') => {
    setSeasonDraft(null);
    setTmdbIdToLoad(null);
    setSharedMovieToRate(null);
    setSharedRatingToEdit(null);
    setCalendarWatchedDay(undefined);
    setAddFromNav(false);
    setAddFocusReview(false);
    setEditingMovie(movie);
    setAddReviewOnly(how);
    setAddModalSeq((n) => n + 1);
    setIsModalOpen(true);
  };

  const closeAddModal = () => {
    adventEdit.current = null;
    setZestPrefill(null);
    setIsModalOpen(false);
    ratingScreeningRef.current = null;
    setRatingScreening(null);
    setCalendarWatchedDay(undefined);
    setEditingMovie(null);
    setSeasonDraft(null);
    setTmdbIdToLoad(null);
    setSharedMovieToRate(null);
    setSharedRatingToEdit(null);
    setAddFromNav(false);
    setAddFocusReview(false);
  };

  const watchedCount = useMemo(() => uniqueMovies.filter((m) => m.status === 'watched').length, [uniqueMovies]);
  // Même seuil que la page Stats elle-même (AnalyticsView, 5 films vus).
  const navPrimary = primaryActionFor({ page: viewMode, feedTab, mediaMode, statsUnlocked: watchedCount >= 5 });
  // Sans micro, sans MediaRecorder ou sans serveur, « Dicter un avis » promettrait un bouton absent.
  const dictationAvailable = useMemo(() => canDictate(), []);
  const navAddMenu = useMemo(
    () => addMenuFor(mediaMode, viewMode === 'SharedSpace').filter((kind) => kind !== 'dictate' || dictationAvailable),
    [mediaMode, viewMode, dictationAvailable]
  );

  /** Billets : leur import vit dans le calendrier des films. */
  const openTicketImport = () => {
    if (viewMode === 'SharedSpace') {
      setActiveSharedSpace(null);
      setSpacesReload((n) => n + 1);
    }
    if (mediaMode !== 'movie') setMediaMode('movie');
    setViewMode('Calendar');
    setCalendarImportRequest((n) => n + 1);
  };

  const paletteActions = pageActionsFor({ page: viewMode, feedTab, mediaMode, statsUnlocked: watchedCount >= 5, pastDay: calendarContextDay <= calendarDay(Date.now()) }).filter((action) => (action !== 'dictate' || dictationAvailable) && (action !== 'recos' || isAIUnlocked));
  const paletteLabel = t(contextLabelKey(viewMode, feedTab));
  const paletteSubtitle = viewMode === 'Calendar' && mediaMode === 'movie'
    ? new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(calendarContextDay + 'T12:00:00'))
    : viewMode === 'SharedSpace' ? activeSharedSpace?.name : undefined;
  const handlePageAction = (action: PageAction) => {
    setShowPageActions(false);
    if (action === 'share') { window.dispatchEvent(new Event(STATS_SHARE_EVENT)); return; }
    if (action === 'recalibrate') { setShowCalibration(true); return; }
    if (action === 'recos') { setShowRecommendationsModal(true); return; }
    if (action === 'mood' || action === 'filters' || action === 'platforms') {
      setDiscoverAction(previous => ({ id: (previous?.id ?? 0) + 1, kind: action })); return;
    }
    if (action === 'invite') { spaceInvite.current?.(); return; }
    if (action === 'organize') { setSpaceAction(previous => ({ id: (previous?.id ?? 0) + 1, kind: 'organize' })); return; }
    if (action === 'propose') {
      // Dans un espace, on recommande un film vu et noté ; ailleurs, le formulaire habituel.
      if (viewMode === 'SharedSpace') { setSpaceAction(previous => ({ id: (previous?.id ?? 0) + 1, kind: 'recommend' })); return; }
      openAddModal('watchlist', mediaMode, { fromNav: true }); return;
    }
    if (action === 'plan') { setCalendarPlanRequest(n => n + 1); return; }
    if (action === 'ticket') { openTicketImport(); return; }
    if (action === 'agenda') { setShowAgendaSync(true); return; }
    if (action === 'rateDay') {
      if (calendarContextDay > calendarDay(Date.now())) return;
      openAddModal('watched', 'movie', { fromNav: true }); setCalendarWatchedDay(calendarContextDay); return;
    }
    if (action === 'tonight') {
      const choices = uniqueMovies.filter(m => (m.status || 'watched') === 'watchlist');
      if (choices.length) setShowTonightControls(true);
      else { setViewMode('Discover'); setDiscoverAction(previous => ({ id: (previous?.id ?? 0) + 1, kind: 'mood' })); }
      return;
    }
    handleNavAddMenu(action === 'series' ? 'series' : action === 'watchlist' ? 'watchlist' : action === 'dictate' ? 'dictate' : 'watched');
  };

  const handleNavAddMenu = (kind: AddMenuKind | 'series' | 'movie' | 'ticket') => {
    // Les ajouts globaux appartiennent à la collection personnelle.
    if (viewMode === 'SharedSpace') handleBackToFeed();
    switch (kind) {
      case 'watched':
        openAddModal('watched', mediaMode, { fromNav: true });
        return;
      case 'watchlist':
        openAddModal('watchlist', mediaMode, { fromNav: true });
        return;
      case 'series':
        // Une série rejoint la partie Séries : on y passe, comme avec la bascule.
        if (mediaMode !== 'tv') setMediaMode('tv');
        openAddModal('watching', 'tv', { fromNav: true });
        return;
      case 'movie':
        if (mediaMode !== 'movie') setMediaMode('movie');
        openAddModal('watched', 'movie', { fromNav: true });
        return;
      case 'ticket':
        closeAddModal();
        openTicketImport();
        return;
      case 'dictate':
        closeAddModal();
        setDictatePickerOpen(true);
        return;
      case 'scan':
        closeAddModal();
        setPosterScanOpen(true);
        return;
    }
  };

  /** Le film choisi pour dicter : son avis seul s'il est noté, sinon la notation complète puis l'avis. */
  const handleDictatePick = (pick: FilmPick) => {
    setDictatePickerOpen(false);
    if (pick.kind === 'screening') {
      openScreeningRating(pick.screening);
      setAddFocusReview(true);
      return;
    }
    if (pick.kind === 'tmdb') {
      openAddModal('watched', mediaMode, { focusReview: true });
      setTmdbIdToLoad(pick.tmdbId);
      return;
    }
    const movie = pick.movie;
    if (isWatchedWork(movie) && hasRating(movie)) {
      openReviewOnly(movie, 'dictate');
      return;
    }
    openAddModal('watched', mediaMode, { focusReview: true });
    setEditingMovie({ ...movie, status: 'watched', dateWatched: movie.dateWatched ?? Date.now() });
  };

  /** Un raccourci « Autre chose ? » de la fenêtre d'ajout : on la quitte pour l'autre parcours. */
  const handleAddShortcut = (kind: 'series' | 'movie' | 'ticket' | 'scan') => {
    if (kind === 'ticket') {
      closeAddModal();
      openTicketImport();
      return;
    }
    handleNavAddMenu(kind);
  };

  // ── Zest ──────────────────────────────────────────────────────────────────
  const zestCinemas = useMemo(() => {
    const names = [
      ...(activeProfile?.favoriteCinemas ?? []).map((c) => c.name),
      ...(activeProfile?.favoriteCinema ? [activeProfile.favoriteCinema.name] : []),
      ...rememberedCinemas(),
    ];
    return names.filter((name, i) => name && names.indexOf(name) === i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile?.favoriteCinemas, activeProfile?.favoriteCinema, zestOpen]);

  const openZest = () => {
    haptics.soft();
    if (viewMode === 'SharedSpace') handleBackToFeed();
    setZestOpen(true);
  };

  /** La note préparée par Zest : la grille habituelle s'ouvre sur ce film, remplie. */
  const handleZestRate = (prefill: ZestPrefill) => {
    setZestOpen(false);
    if (mediaMode !== 'movie') setMediaMode('movie');
    const known = findCollectionWork(activeProfile?.movies ?? [], { tmdbId: prefill.tmdbId, mediaType: 'movie' });
    openAddModal('watched', 'movie');
    if (known) {
      // Déjà vu : on modifie la note (l'ancienne rejoint l'historique) ; dans la liste : on la note.
      setEditingMovie(isWatchedWork(known) ? known : { ...known, status: 'watched', dateWatched: Date.now() });
    } else {
      setTmdbIdToLoad(prefill.tmdbId);
    }
    setZestPrefill(prefill);
  };

  const handleZestSeance = async (input: CinemaScreeningInput): Promise<boolean> => {
    const userId = session?.user?.id;
    if (!userId) {
      setToastMessage(t('agenda.loginSessions'));
      return false;
    }
    const result = await createScreening(userId, input);
    if (!result.ok) {
      setToastMessage(t('zest.seanceError'));
      return false;
    }
    if (input.cinemaName) rememberCinema(input.cinemaName);
    haptics.success();
    setToastMessage(t('zest.seanceAdded', { title: input.title }));
    return true;
  };

  const ownedStatusOf = (work: SelectedWork): OwnedStatus => {
    if (work.tmdbId == null) return null;
    const known = findCollectionWork(activeProfile?.movies ?? [], { tmdbId: work.tmdbId, mediaType: work.mediaType });
    return known ? (isWatchedWork(known) ? 'watched' : 'watchlist') : null;
  };
  const selectionOwned = selection.map(ownedStatusOf);
  const navSelectionActions = selectionActionsFor(selection, selectionOwned, !!session?.user?.id);

  const shareSelectionAsText = async (items: SelectedWork[]) => {
    const lines = selectionShareLines(items);
    const text =
      items.length === 1
        ? t('nav.selection.shareOne', { title: lines[0] })
        : [t('nav.selection.shareTitle'), ...lines.map((line) => `• ${line}`)].join('\n');
    const full = `${text}\nhttps://thebitter.watch`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: t('nav.selection.shareTitle'), text: full });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(full);
      setToastMessage(t('nav.selection.copied'));
    } catch {
      setToastMessage(t('social.failed'));
    }
  };

  const handleSelectionAction = async (action: SelectionAction) => {
    const items = selection;
    if (!items.length || !navSelectionActions[action]) return;
    const single = items.length === 1 ? items[0] : null;
    setSelection([]);

    if (action === 'share') {
      const known =
        single?.tmdbId != null
          ? findCollectionWork(activeProfile?.movies ?? [], { tmdbId: single.tmdbId, mediaType: single.mediaType })
          : undefined;
      // Un film vu et noté a sa story ; le reste part en texte.
      if (known && known.status === 'watched' && hasRating(known) && !isSeries(known)) {
        setStoryMovie(known);
        return;
      }
      await shareSelectionAsText(items);
      return;
    }

    if (action === 'watchWith') {
      if (single?.tmdbId != null) void openWatchWith(single.tmdbId, single.mediaType);
      return;
    }

    if (action === 'rate') {
      if (!single) return;
      if (single.source === 'space' && single.spaceMovie) {
        // Dans un espace, la note va à l'espace, sur la même échelle pour tous.
        setEditingMovie(null);
        setTmdbIdToLoad(null);
        setSharedMovieToRate(single.spaceMovie);
        setSharedRatingToEdit(single.spaceRating ?? personalVerdictFor(single.spaceMovie));
        setIsModalOpen(true);
        return;
      }
      if (single.tmdbId == null) return;
      const known = findCollectionWork(activeProfile?.movies ?? [], { tmdbId: single.tmdbId, mediaType: single.mediaType });
      if (known && isSeries(known)) {
        setOpenSeries(known);
        return;
      }
      if (known) {
        setSeasonDraft(null);
        setTmdbIdToLoad(null);
        handleMarkAsWatched(known);
        return;
      }
      setEditingMovie(null);
      setSeasonDraft(null);
      setTmdbIdToLoad(single.tmdbId);
      setMediaTypeToLoad(single.mediaType);
      setInitialStatusForAdd(single.mediaType === 'tv' ? 'watching' : 'watched');
      setIsModalOpen(true);
      return;
    }

    // À voir : un seul bilan pour tout le lot, au lieu d'un message par titre.
    const targets = items.filter((work, i) => work.tmdbId != null && !selectionOwned[i]);
    if (!targets.length) {
      setToastMessage(t('nav.selection.nothingToAdd'));
      return;
    }
    let added = 0;
    let failed = 0;
    for (const work of targets) {
      // En série : chaque ajout relit la collection que le précédent vient d'écrire.
      if (await handleQuickWatchlist(work.tmdbId as number, work.mediaType, true)) added++;
      else failed++;
    }
    if (failed) {
      setToastMessage(t('nav.selection.addFailed', { count: failed }));
    } else {
      haptics.success();
      setToastMessage(
        added === 1
          ? t('nav.selection.addedOne', { title: targets[0].title })
          : t('nav.selection.added', { count: added })
      );
    }
  };

  const clearSelection = useCallback(() => setSelection([]), []);
  const selectionEnabled = !tourActive && pendingTour === null;
  const selectedKeys = useMemo(() => new Set(selection.map((work) => work.key)), [selection]);
  const workSelection = useMemo<WorkSelection>(
    () => ({
      enabled: selectionEnabled,
      active: selection.length > 0,
      items: selection,
      isSelected: (key) => selectedKeys.has(key),
      begin: (work) => setSelection([work]),
      toggle: (work) => setSelection((items) => toggleWork(items, work)),
      clear: () => setSelection([]),
    }),
    [selection, selectedKeys, selectionEnabled]
  );
  // La sélection appartient à l'écran où elle a commencé.
  useEffect(() => {
    setSelection([]);
  }, [viewMode, mediaMode, tourActive]);

  const handleSignOut = () => {
    setShowProfile(false);
    setShowSignOutConfirm(true);
  };

  const handleImportBackup = async (backup: TheBitterBackup) => {
    if (!activeProfileId) return;

    // Le profil importé remplace le profil local actif. On conserve son ID local :
    // il peut être lié à un compte Supabase et ne fait pas partie des données cinéma à restaurer.
    const restoredProfile: UserProfile = { ...backup.profile, id: activeProfileId };
    const nextProfiles = profiles.map((profile) =>
      profile.id === activeProfileId ? restoredProfile : profile
    );

    restoreBackupPreferences(backup.preferences);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextProfiles));
    localStorage.setItem(LAST_PROFILE_ID_KEY, activeProfileId);
    setProfiles(nextProfiles);
    setShowProfile(false);

    // Le backup contient déjà cinemaSubscription, favoriteCinema et watches (avec
    // viewingContext). On attend l'écriture distante avant le rechargement pour ne
    // pas perdre ces données si l'utilisateur est connecté.
    if (session?.user?.id) {
      await Promise.all([
        syncCinemaSubscriptionToSupabase(session.user.id, restoredProfile.cinemaSubscription),
        syncFavoriteCinemasToSupabase(session.user.id, cinemasOf(restoredProfile)),
        syncMoviesToSupabase(session.user.id, restoredProfile.movies),
      ]);
    }

    // Thème et langue sont initialisés par leurs Contexts : un rechargement les applique
    // immédiatement avec toutes les autres préférences restaurées.
    window.setTimeout(() => window.location.reload(), 0);
  };

  /**
   * Un accord donné lors d'une visite précédente doit rearmer les traceurs sans
   * reposer la question. Sans cela, le choix était mémorisé mais jamais appliqué.
   */
  useEffect(() => {
    if (readConsent() === 'granted') void initAnalytics();
  }, []);

  /**
   * Le compte serveur est supprimé : il reste à effacer la session et l'état
   * local, puis à rendre l'application à son écran d'accueil.
   */
  const handleAccountDeleted = async () => {
    setShowDeleteAccount(false);
    setShowProfile(false);
    try {
      await (supabase?.auth as any)?.signOut();
    } catch {
      // L'identité n'existe plus côté serveur : l'échec local est sans portée.
    }
    setSession(null);
    setActiveProfileId(null);
    setActiveSharedSpace(null);
    setViewMode('Feed');
    localStorage.removeItem(LAST_PROFILE_ID_KEY);
    setToastMessage(t('deleteAccount.done'));
    setShowWelcome(true);
  };

  const handleSignOutConfirmed = async () => {
    haptics.medium();
    setShowSignOutConfirm(false);
    if (session) await (supabase?.auth as any).signOut();
    setActiveProfileId(null);
    setSession(null);
    setShowWelcome(true);
    setViewMode('Feed');
    setActiveSharedSpace(null);
    setShowProfile(false);
    localStorage.removeItem(LAST_PROFILE_ID_KEY);
  };

  if (authLoading)
    return (
      <div className="min-h-screen bg-cream dark:bg-[#0c0c0c] flex items-center justify-center transition-colors">
        <Loader2 size={32} className="animate-spin text-forest" />
      </div>
    );

  /*
   * Le compte est obligatoire. Sans session e-mail ou Google (une session anonyme
   * ne compte pas), on ne passe pas le parcours d'entrée. Il reste aussi affiché
   * juste après la connexion, le temps de remplir le profil ou de dire bonjour.
   */
  const realSession = !!session?.user?.email && !session.user.is_anonymous;
  if (supabase && (!realSession || entryHold || pendingProfileSetup)) {
    const linkedIds = new Set<string>();
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key?.startsWith('bitter_linked_profile_')) {
          const value = localStorage.getItem(key);
          if (value) linkedIds.add(value);
        }
      }
    } catch {
      // Stockage illisible : tous les profils passent pour non sauvegardés.
    }
    const unsaved = profiles.filter((p) => p.movies.length > 0 && !linkedIds.has(p.id));
    const saveCandidate =
      profiles.find((p) => p.id === activeProfileId && unsaved.includes(p)) ??
      [...unsaved].sort((a, b) => b.movies.length - a.movies.length)[0];
    const unsavedCount = unsaved.reduce((sum, p) => sum + p.movies.length, 0);
    const postersOf = (movies: Movie[]) =>
      movies
        .filter((m) => m.posterUrl)
        .slice(-4)
        .reverse()
        .map((m) => m.posterUrl as string);

    const releaseEntry = () => {
      setEntryHold(false);
      try {
        sessionStorage.removeItem(ENTRY_HOLD_KEY);
      } catch {
        // Rien à nettoyer.
      }
    };

    const entryAccount: EntryAccount = !realSession
      ? { status: 'none' }
      : pendingProfileSetup
        ? { status: 'needsProfile', prefill: pendingProfileSetup.prefill }
        : activeProfile
          ? {
              status: 'ready',
              firstName: activeProfile.firstName,
              filmCount: activeProfile.movies.length,
              posters: postersOf(activeProfile.movies),
            }
          : { status: 'loading' };

    const createProfileFromEntry = (data: NewProfileData) => {
      if (!pendingProfileSetup) return;
      const { userId, row } = pendingProfileSetup;
      const newP: UserProfile = {
        id: userId,
        firstName: data.firstName,
        lastName: data.lastName,
        gender: data.gender,
        age: data.age,
        viewingPreference: data.viewingPreference,
        streamingPlatforms: data.streamingPlatforms,
        ...favoriteCinemaFields(data.favoriteCinema ? [data.favoriteCinema] : []),
        cinemaChain: data.cinemaChain,
        movies: [],
        createdAt: Date.now(),
        isOnboarded: false,
      };
      setProfiles((prev) => [...prev.filter((p) => p.id !== userId), newP]);
      localStorage.setItem(linkedProfileKey(userId), userId);
      localStorage.setItem(LAST_PROFILE_ID_KEY, userId);
      setChoosingProfile(false);
      setActiveProfileId(userId);
      setShowWelcome(false);
      setViewMode('Feed');
      void syncProfileFieldsToSupabase(userId, newP, row ?? {});
      if (data.favoriteCinema) void syncFavoriteCinemasToSupabase(userId, [data.favoriteCinema]);
      setPendingProfileSetup(null);
      releaseEntry();
      setToastMessage(t('entry.createdToast'));
      // Arrivé par un lien d'invitation, la suite est l'invitation : pas de tuto
      // devant, et la question des notifications viendra avec elle, mieux motivée.
      if (!readPendingInvite()) askPushAfterSignup('signup', true);
    };

    return (
      <div className="relative min-h-screen">
        <EntryFlow
          mode={unsaved.length > 0 && !realSession ? 'save' : 'welcome'}
          localFilmCount={unsavedCount}
          localPosters={saveCandidate ? postersOf(saveCandidate.movies) : []}
          localName={
            saveCandidate
              ? `${saveCandidate.firstName}${saveCandidate.lastName ? ` ${saveCandidate.lastName[0]}.` : ''}`
              : undefined
          }
          account={entryAccount}
          invite={
            invitePreview && !invitePreview.expired
              ? {
                  inviter: invitePreview.inviter,
                  title: invitePreview.title,
                  posterUrl: invitePreview.poster_url,
                  kind: invitePreview.kind,
                }
              : null
          }
          onAuthStarted={() => {
            setEntryHold(true);
            try {
              sessionStorage.setItem(ENTRY_HOLD_KEY, '1');
            } catch {
              // Sans stockage de session, le retour de Google ira droit dans l'app.
            }
            // Les films à sauver doivent être ceux du profil rattaché au compte :
            // loadOrCreateProfile lit le dernier profil actif à la connexion.
            if (saveCandidate && !activeProfileId) {
              localStorage.setItem(LAST_PROFILE_ID_KEY, saveCandidate.id);
              setActiveProfileId(saveCandidate.id);
            }
          }}
          onCreateProfile={createProfileFromEntry}
          onFinish={() => {
            if (unsavedCount > 0 && realSession) {
              setToastMessage(t('entry.savedToast', { count: String(unsavedCount) }));
              if (!readPendingInvite()) askPushAfterSignup('save', false);
            }
            setShowWelcome(false);
            releaseEntry();
          }}
        />
        {showConsent && (
          <ConsentModal
            onAccept={() => {
              haptics.success();
              setShowConsent(false);
              saveConsent('granted');
              void initAnalytics();
            }}
            onDecline={() => {
              haptics.soft();
              setShowConsent(false);
              saveConsent('denied');
              stopAnalytics();
            }}
          />
        )}
      </div>
    );
  }
  // Plus d'écran de connexion : l'app est 100% locale, on arrive directement sur
  // le choix / la création de profil. AuthScreen est conservé pour le jour où la
  // synchronisation de comptes sera de nouveau au point.
  if (showWelcome && !activeProfileId)
    return (
      <div className="relative min-h-screen">
        <WelcomePage
          invite={
            invitePreview && !invitePreview.expired
              ? {
                  inviter: invitePreview.inviter,
                  title: invitePreview.title,
                  posterUrl: invitePreview.poster_url,
                  kind: invitePreview.kind,
                }
              : null
          }
          existingProfiles={profiles}
          onSelectProfile={(id) => {
            setChoosingProfile(false);
            setActiveProfileId(id);
            setShowWelcome(false);
            setViewMode('Feed');
            haptics.medium();
          }}
          onCreateProfile={(f, l, g, a, vp, sp) => {
            const newP: UserProfile = {
              id: crypto.randomUUID(),
              firstName: f,
              lastName: l,
              gender: g,
              age: a,
              viewingPreference: vp,
              streamingPlatforms: sp,
              movies: [],
              createdAt: Date.now(),
              isOnboarded: false,
            };
            setProfiles((p) => [...p, newP]);
            setChoosingProfile(false);
            setActiveProfileId(newP.id);
            setShowWelcome(false);
            // Uniquement à la création : sélectionner un profil existant ne propose rien.
            // Arrivé par un lien d'invitation, l'étape suivante est le compte : le
            // tuto passerait devant et ferait perdre le fil.
            if (!readPendingInvite()) setPendingTour('main');
          }}
          onOpenAccountSync={() => setShowAccountSync(true)}
          onDeleteProfile={(id) => {
            setProfiles((prev) => {
              const updated = prev.filter((x) => x.id !== id);
              if (activeProfileId === id) {
                setActiveProfileId(null);
                localStorage.removeItem(LAST_PROFILE_ID_KEY);
              }
              return updated;
            });
          }}
        />
        {showDeleteAccount && (
          <DeleteAccountModal
            onClose={() => setShowDeleteAccount(false)}
            onDeleted={handleAccountDeleted}
          />
        )}

        {showConsent && (
          <ConsentModal
            onAccept={() => {
              haptics.success();
              setShowConsent(false);
              saveConsent('granted');
              void initAnalytics();
            }}
            onDecline={() => {
              haptics.soft();
              setShowConsent(false);
              saveConsent('denied');
              stopAnalytics();
            }}
          />
        )}

        {/* L'écran d'accueil est un retour anticipé : la modale doit être rendue
            ici aussi, sinon « J'ai déjà un compte » n'ouvrirait rien. */}
        <Suspense fallback={null}>
          {showAccountSync && (
            <AccountSyncModal
              intro={inviteIntro}
              accountEmail={session?.user?.email ?? null}
              accountId={session?.user?.id ?? null}
              isAnonymous={!!session?.user && !session.user.email}
              pendingCount={0}
              onBackfill={runBackfill}
              onClose={() => setShowAccountSync(false)}
            />
          )}
        </Suspense>
      </div>
    );

  return (
    <div
      className={`app-root min-h-[100dvh] flex flex-col text-charcoal dark:text-white font-sans relative bg-cream dark:bg-[#0c0c0c] transition-colors ${holidayHome ? 'hol-snow' : ''} ${holidaySnowing ? 'hol-sky' : ''}`}
    >
      <style>{`@keyframes shimmer { 0%, 100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }`}</style>
      {/* La neige des fêtes, derrière tout le contenu de l'accueil. */}
      {holidayHome && <HolidaySnow on={holidaySnowing} />}

      {viewMode !== 'SharedSpace' && (
        <div className={heroBleed ? 'dark contents' : 'contents'}>
        <header
          className={`px-6 z-40 transition-colors ${
            heroBleed ? 'absolute inset-x-0 top-0' : 'relative bg-cream/95 dark:bg-[#0c0c0c]/95 backdrop-blur-xl border-b border-sand/40 dark:border-white/10'
          } ${
            /* En mode sombre, les statistiques sont une salle obscure : l'en-tête s'y fond. */
            viewMode === 'Analytics' && uniqueMovies.filter((m) => m.status === 'watched').length >= 5 ? 'dark:!border-transparent' : ''
          }`}
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.25rem)' }}
        >
          <div className="relative flex items-center justify-between h-14 max-w-2xl mx-auto w-full">
            {/* En décembre le sapin ouvre le calendrier ; un appui long règle la neige. */}
            {holidayHome && (
              <HolidayTree
                on={holidayOn}
                hidden={holidayIntro === 'open'}
                dark={theme === 'dark'}
                onToggle={toggleHoliday}
                pending={adventPending}
                onCalendar={adventDays ? () => setAdventProfile(activeProfile.id) : undefined}
              />
            )}
            <div className="flex flex-col justify-center">
              <div className="flex items-center gap-2">
                {viewMode === 'Deck' && (
                  <button
                    onClick={handleBackToFeed}
                    aria-label={t('nav.back')}
                    className="w-8 h-8 bg-white dark:bg-[#1a1a1a] border border-sand dark:border-white/10 rounded-xl flex items-center justify-center shadow-soft dark:shadow-none active:scale-90 transition-all mr-1"
                  >
                    <ChevronLeft
                      size={16}
                      strokeWidth={3}
                      className="text-charcoal dark:text-white"
                    />
                  </button>
                )}
                {viewMode === 'Feed' ? (
                  <MediaSwitchTitle
                    mode={mediaMode}
                    count={uniqueMovies.length}
                    onChange={(mode) => setMediaMode(mode)}
                  />
                ) : (
                  <h1 className="text-lg font-black tracking-tighter leading-none text-charcoal dark:text-white">
                    The Bitter
                  </h1>
                )}
              </div>

            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Zest, l'agent : sur chaque page, avant la cloche. */}
              {session?.user && (
                <button
                  type="button"
                  onClick={openZest}
                  aria-label={t('zest.open')}
                  data-testid="zest-header"
                  className={`w-9 h-9 rounded-full grid place-items-center ${heroBleed ? 'bg-[#f3efe6]' : 'bg-bitter-lime'} text-charcoal shadow-md active:scale-90 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest`}
                >
                  <svg viewBox="0 0 24 24" width={19} height={19} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                    <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
                  </svg>
                </button>
              )}
              {/* Le Fil du jour : sur l'accueil, avant la cloche. */}
              {/* Les notifications suivent la partie ouverte : leurs libellés
                  parlent de films, et une série n'a rien à y faire. */}
              <NotificationCenter
                movies={uniqueMovies}
                screenings={mediaMode === 'movie' ? screeningFollowup.due : []}
                onRateScreening={rateScreening}
                onOpenScreening={(id) => {
                  setViewMode('Calendar');
                  setRouteScreeningId(id);
                }}
                userId={session?.user?.id ?? null}
                openSignal={notifOpenSignal}
                onOpenSpace={openSpaceFromNotification}
                onToast={setToastMessage}
                onWatchWith={openWatchWith}
                onOpenSeries={(tmdbId) => {
                  // Suivie, donc dans la collection : sa fiche. Sinon, l'aperçu TMDB.
                  const series = allMovies.find((m) => isSeries(m) && m.tmdbId === tmdbId);
                  if (series) {
                    setMediaMode('tv');
                    setOpenSeries(series);
                  } else {
                    setPreviewTmdbId(tmdbId);
                    setPreviewMediaType('tv');
                  }
                }}
                onEngaged={(source) => askPush(t('push.reasonAnswer'), source)}
                onPending={(count) => askPush(t('push.reasonPending', { count: String(count) }), 'pending')}
                onUnreadChange={setBellUnread}
                spaces={mySpaces}
              />
              {/* Le feedback vit dans les paramètres du profil : le header n'a de
                  place que pour les actions vraiment fréquentes. */}
              <button
                data-tour="nav-profile"
                onClick={() => {
                  haptics.soft();
                  setShowProfile(true);
                }}
                aria-label={t('nav.profile')}
                /* Un avatar apporte son propre fond : le cercle vert le rognerait
                   et jurerait avec lui. Il ne sert qu'au repli sur l'initiale. */
                className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shadow-md active:scale-90 transition-all overflow-hidden ${
                  avatarSrc(activeProfile?.avatarUrl)
                    ? 'bg-stone-100 dark:bg-[#252525]'
                    : 'bg-forest text-white shadow-forest/20'
                }`}
              >
                {avatarSrc(activeProfile?.avatarUrl) ? (
                  <img
                    src={avatarSrc(activeProfile?.avatarUrl) as string}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (activeProfile?.firstName?.[0]?.toUpperCase() ?? '?')
                )}
              </button>
            </div>
          </div>

          {/* La bascule Films ⇄ Séries.
              Dans l'en-tête et non dans la barre du bas : celle-ci dit OÙ l'on
              est (fil, découverte, statistiques), celle-ci dit CE QUE l'on
              regarde. Deux questions différentes, deux commandes séparées.
              Absente des espaces partagés, qui ont leur propre contenu. */}
          {/* Sur l'accueil, c'est le titre « Films · Séries » qui fait la bascule. */}
          {viewMode !== 'Feed' && (
          <div className="max-w-2xl mx-auto w-full pb-3">
            <div
              role="tablist"
              data-tour="media-switch"
              aria-label={t('nav.modeMovies') + ' / ' + t('nav.modeSeries')}
              className="relative flex bg-sand/60 dark:bg-[#1a1a1a] rounded-full p-1 w-fit"
            >
              {/* Le curseur glissant est purement décoratif : les deux boutons
                  restent des cibles à part entière pour le clavier et la
                  synthèse vocale. */}
              <div
                aria-hidden="true"
                className="absolute top-1 bottom-1 w-[calc(50%-0.25rem)] bg-white dark:bg-[#2a2a2a] rounded-full shadow-sm transition-transform duration-300 ease-out"
                style={{
                  transform: mediaMode === 'movie' ? 'translateX(0)' : 'translateX(100%)',
                }}
              />
              {(['movie', 'tv'] as const).map((mode) => (
                <button
                  key={mode}
                  role="tab"
                  aria-selected={mediaMode === mode}
                  onClick={() => {
                    if (mediaMode === mode) return;
                    haptics.soft();
                    setMediaMode(mode);
                  }}
                  className={`relative z-10 flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-colors duration-300 ${
                    mediaMode === mode
                      ? 'text-charcoal dark:text-white'
                      : 'text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-400'
                  }`}
                >
                  {mode === 'movie' ? <Clapperboard size={13} /> : <Tv size={13} />}
                  {mode === 'movie' ? t('nav.modeMovies') : t('nav.modeSeries')}
                </button>
              ))}
            </div>
          </div>
          )}
        </header>
        </div>
      )}

      {/* En mode espace partagé le header n'est pas rendu, donc plus personne ne
          réserve la hauteur de l'encoche : le bouton retour se retrouvait dessous,
          hors d'atteinte. C'est ici qu'il faut compenser, pas dans la vue. */}
      <WorkSelectionProvider value={workSelection}>
      <main
        className="flex-1 px-6 pb-32"
        style={{
          paddingTop:
            viewMode === 'SharedSpace'
              ? 'calc(env(safe-area-inset-top, 0px) + 1.5rem)'
              : heroBleed
                ? 0
                : '1.5rem',
        }}
      >
        {/* Une erreur de rendu effaçait jusqu'ici tout l'écran, sans message ni
            moyen de repartir. La frontière est posée ici plutôt qu'à la racine :
            l'en-tête et la navigation restent debout, donc on peut toujours
            quitter l'écran fautif au lieu d'être coincé dedans.

            La clé sur `viewMode` la remet à zéro à chaque changement de vue :
            sans elle, une erreur survenue une fois resterait affichée même après
            avoir navigué ailleurs. */}
        <ErrorBoundary key={viewMode} where={viewMode === 'SharedSpace' ? 'Espace partagé' : undefined}>
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center py-20">
              <Loader2 className="animate-spin text-stone-300" size={32} />
            </div>
          }
        >
          {viewMode === 'SharedSpace' && activeSharedSpace ? (
            <SharedSpaceView
              onOpenFilm={(tmdbId, mediaType, onReturn) => openFilm(tmdbId, mediaType, undefined, onReturn)}
              space={activeSharedSpace}
              actionRequest={spaceAction}
              onInviteReady={(handler) => { spaceInvite.current = handler; }}
              currentUserId={session?.user?.id || ''}
              onBack={handleBackToFeed}
              onAddMovie={() => openAddModal('watchlist', mediaMode)}
              onRateMovie={(movie, existingRating) => {
                setSharedMovieToRate(movie);
                setSharedRatingToEdit(existingRating ?? personalVerdictFor(movie));
                setIsModalOpen(true);
              }}
              myMovies={activeProfile?.movies ?? []}
              refreshTrigger={sharedSpaceRefreshTrigger}
              favoriteCinema={activeProfile?.favoriteCinema}
              favoriteCinemas={cinemasOf(activeProfile)}
              onManageCinemas={() => setShowFavoriteCinema(true)}
              focusMovieId={spaceFocusMovieId}
              onFocusHandled={() => setSpaceFocusMovieId(null)}
              onToast={setToastMessage}
            />
          ) : viewMode === 'Analytics' ? (
            <AnalyticsView
              movies={uniqueMovies.filter((m) => m.status === 'watched')}
              userProfile={activeProfile}
              onNavigateToCalendar={() => setViewMode('Calendar')}
              onRecalibrate={() => setShowCalibration(true)}
              onOpenPortrait={() => { setPortraitFromAccount(false); setShowPortrait(true); }}
              onViewDirector={(name, id) => setPreviewDirector({ name, id })}
              onViewMovie={(movie, onReturn) => openFilm(movie.tmdbId, movie.mediaType ?? 'movie', movie, onReturn)}
              onConfigureCinemaSubscription={() => setShowCinemaSetup(true)}
              onOpenCinemaDetails={() => setShowCinemaDetails(true)}
              onRateFilm={() => openAddModal('watched', 'movie', { fromNav: true })}
              onOpenSpaces={() => setShowSharedSpaces(true)}
              currentUserId={session?.user?.id}
              onPreview={(tmdbId) => {
                setPreviewTmdbId(tmdbId);
                setPreviewMediaType('movie');
              }}
              onOpenSpace={(spaceId) => {
                const space = mySpaces.find((s) => s.id === spaceId);
                if (!space) {
                  setShowSharedSpaces(true);
                  return;
                }
                setActiveSharedSpace(space);
                setViewMode('SharedSpace');
              }}
            />
          ) : viewMode === 'Discover' ? (
            <DiscoverView
              key={mediaMode}
              actionRequest={discoverAction}
              onSelectMovie={(id, type) => {
                setTmdbIdToLoad(id);
                setMediaTypeToLoad(type);
                setInitialStatusForAdd(type === 'tv' ? 'watching' : 'watched');
                setIsModalOpen(true);
              }}
              onPreview={(id, type) => {
                setPreviewTmdbId(id);
                setPreviewMediaType(type);
              }}
              onOpenFilm={(id, type) => openFilm(id, type)}
              onWatchWith={session?.user?.id ? (id, type) => void openWatchWith(id, type) : undefined}
              onSeen={(id, type) => {
                setTmdbIdToLoad(id);
                setMediaTypeToLoad(type);
                setInitialStatusForAdd(type === 'tv' ? 'watching' : 'watched');
                setIsModalOpen(true);
              }}
              onQuickWatchlist={(id, type) => handleQuickWatchlist(id, type)}
              userProfile={activeProfile}
              /* Cet écran ne montre plus qu'une moitié du catalogue à la fois :
                 l'onglet Films n'y propose que des films, l'onglet Séries que des
                 séries. Lui passer la collection entière n'aurait servi qu'à lui
                 faire signaler « déjà chez toi » sur des œuvres qu'il n'affiche
                 pas. */
              movies={allMovies.filter((m) => (m.mediaType ?? 'movie') === mediaMode)}
              onToast={setToastMessage}
              onEditHabits={() => {
                setProfileFocusHabits(true);
                setShowProfile(true);
              }}
              places={myPlaces}
              onShowtimes={(film) => setShowtimesMovie(film)}
              favoriteCinemas={cinemasOf(activeProfile)}
              onManageCinemas={() => setShowFavoriteCinema(true)}
              onOpenCalendar={() => {
                setCalendarTab('upcoming');
                setViewMode('Calendar');
              }}
              initialMediaType={mediaMode}
            />
          ) : viewMode === 'Calendar' && mediaMode === 'tv' ? (
            <TvCalendar
              movies={allMovies.filter((m) => m.mediaType === 'tv')}
              onOpen={setOpenSeries}
              onPreview={(id) => {
                setPreviewTmdbId(id);
                setPreviewMediaType('tv');
              }}
              onAdd={(id) => handleQuickWatchlist(id, 'tv')}
            />
          ) : viewMode === 'Calendar' ? (
            <CalendarView
              initialTab={calendarTab}
              planRequest={calendarPlanRequest}
              onContextDay={setCalendarContextDay}
              importRequest={calendarImportRequest}
              onRequestHandled={() => {
                setCalendarPlanRequest(0);
                setCalendarImportRequest(0);
              }}
              onNavShortcut={handleNavAddMenu}
              routeScreeningId={routeScreeningId}
              onRouteHandled={() => setRouteScreeningId(undefined)}
              movies={uniqueMovies}
              profileId={session?.user?.id}
              favoriteCinema={activeProfile?.favoriteCinema}
              favoriteCinemas={cinemasOf(activeProfile)}
              onManageCinemas={() => setShowFavoriteCinema(true)}
              firstName={activeProfile?.firstName}
              subscription={activeProfile?.cinemaSubscription}
              onAddToWatchlist={(tmdbId) => handleQuickWatchlist(tmdbId, 'movie')}
              onRewatch={setRewatchMovie}
              onReview={(movie) => openReviewOnly(movie, 'write')}
              onAddWatched={(day) => { setEditingMovie(null); setTmdbIdToLoad(null); setMediaTypeToLoad('movie'); setInitialStatusForAdd('watched'); setCalendarWatchedDay(day); setIsModalOpen(true); }}
              onRateWatched={(tmdbId, day) => { setEditingMovie(null); setTmdbIdToLoad(tmdbId); setMediaTypeToLoad('movie'); setInitialStatusForAdd('watched'); setCalendarWatchedDay(day); setIsModalOpen(true); }}
              onToast={setToastMessage}
              onPreviewMovie={(id) => {
                setPreviewTmdbId(id);
                setPreviewMediaType('movie');
              }}
              onOpenFilm={(movie) => openFilm(movie.tmdbId, movie.mediaType ?? 'movie', movie)}
              onWatchWith={session?.user?.id ? handleWatchWithTmdb : undefined}
              onShowtimes={(film) => setShowtimesMovie(film)}
            />
          ) : viewMode === 'Deck' ? (
            <MovieDeck
              onRate={(id) => {
                setTmdbIdToLoad(id);
                setMediaTypeToLoad('movie');
                setIsModalOpen(true);
              }}
              onClose={() => setViewMode('Feed')}
              favoriteGenres={activeProfile?.favoriteGenres}
              advanceTrigger={deckAdvanceTrigger}
            />
          ) : (
            <>
            {heroHome && (
              <HomeHero
                key={activeProfile.id}
                movies={allMovies}
                userId={session?.user?.id}
                recap={wrapped.fresh}
                onRecap={wrapped.open}
                rating={
                  screeningFollowup.prompt
                    ? {
                        screening: screeningFollowup.prompt,
                        mode: promptMovie && hasRating(promptMovie) ? 'link' : screeningFollowup.prompt.tmdbId || promptMovie ? 'rate' : 'calendar',
                        busy: quickRating,
                        cancelling: screeningFollowup.cancelling,
                        cancelError: screeningFollowup.cancelError,
                        onKeep: (note) => void quickRateScreening(screeningFollowup.prompt!, note),
                        onOpen: () => rateScreening(screeningFollowup.prompt!),
                        onLater: () => screeningFollowup.snooze(screeningFollowup.prompt!.id),
                        // La séance n'était qu'à confirmer : « je n'y suis pas allé » n'a pas de sens.
                        onCancel: screeningFollowup.prompt.status === 'scheduled' ? () => void screeningFollowup.cancel(screeningFollowup.prompt!.id) : undefined,
                      }
                    : undefined
                }
                screenings={upcomingScreenings}
                onScreening={(screening) => {
                  haptics.soft();
                  setViewMode('Calendar');
                  setRouteScreeningId(screening.id);
                }}
                onTicket={(screening) => setTicketOpen({ screening, title: screening.title, posterUrl: screening.posterUrl })}
                onInvite={session?.user?.email ? (tmdbId) => void handleWatchWithTmdb(tmdbId) : undefined}
                votes={session?.user?.email ? voteRequests : []}
                onVote={voteFromHome}
                onVoteLater={voteLaterFromHome}
                onFilm={(tmdbId, known) => openFilm(tmdbId, 'movie', known)}
                onSearch={() => {
                  setEditingMovie(null);
                  setTmdbIdToLoad(null);
                  setMediaTypeToLoad('movie');
                  setInitialStatusForAdd('watched');
                  setIsModalOpen(true);
                }}
                onCollect={handleFilCollect}
                onToast={setToastMessage}
              >
                {renderHomeStories()}
              </HomeHero>
            )}
            <div className="max-w-md mx-auto w-full space-y-5 animate-[fadeIn_0.3s_ease-out]">
              {session?.user?.id && <HomePushBanner unread={bellUnread} onToast={setToastMessage} />}
              {session?.user?.email && activeProfile?.isOnboarded && (
                <Suspense fallback={null}>
                  <EmailConsentSheet userId={session.user.id} onToast={setToastMessage} />
                </Suspense>
              )}
              {!heroHome && session?.user?.email && voteRequests.length > 0 && (
                <HomeVoteCard requests={voteRequests} onVote={voteFromHome} onLater={voteLaterFromHome} />
              )}
              {!heroHome && uniqueMovies.length === 0 && renderHomeSpaces()}
              {waitingSpace && session?.user?.id && spaceOverview.get(waitingSpace.id) && (
                <VoteWaitingSheet
                  space={waitingSpace}
                  overview={spaceOverview.get(waitingSpace.id) as SpaceOverview}
                  currentUserId={session.user.id}
                  onClose={() => setWaitingSpace(null)}
                  onChanged={() => setSharedSpaceRefreshTrigger((n) => n + 1)}
                  onToast={setToastMessage}
                />
              )}
              {!activeProfile || uniqueMovies.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="w-24 h-24 bg-white dark:bg-[#1a1a1a] rounded-[2.5rem] border border-sand dark:border-white/5 flex items-center justify-center text-stone-300 dark:text-stone-700 mb-8 shadow-sm transition-colors transition-all animate-bounce">
                    {mediaMode === 'tv' ? <Tv size={40} /> : <Film size={40} />}
                  </div>
                  <h2 className="text-2xl font-black mb-3 tracking-tighter">
                    {t(mediaMode === 'tv' ? 'tv.startCollection' : 'feed.startCollection')}
                  </h2>
                  <p className="text-stone-400 dark:text-stone-500 font-medium mb-10 max-w-xs mx-auto text-sm leading-relaxed">
                    {t(mediaMode === 'tv' ? 'tv.startCollectionDesc' : 'feed.startCollectionDesc')}
                  </p>

                  {/* Le tuto éclaire les boutons et non tout l'écran vide : plus haut
                      que la place laissée par sa carte, celui-ci la faisait déborder. */}
                  <div data-tour="feed-empty" className="flex flex-col gap-3 w-full max-w-xs">
                    <button
                      onClick={() => {
                        // En mode Séries, on cherche une série et on la commence.
                        setMediaTypeToLoad(mediaMode);
                        setInitialStatusForAdd(mediaMode === 'tv' ? 'watching' : 'watched');
                        setIsModalOpen(true);
                      }}
                      data-tour={mediaMode === 'tv' ? 'series-add' : undefined}
                      className="bg-charcoal dark:bg-forest text-white px-8 py-5 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl flex items-center justify-center gap-3 active:scale-95 transition-all hover:scale-105"
                    >
                      <Plus size={18} strokeWidth={3} /> {t(mediaMode === 'tv' ? 'tv.addFirstSeries' : 'feed.addMovie')}
                    </button>
                    <button
                      onClick={() => setViewMode('Discover')}
                      className="bg-stone-100 dark:bg-[#1a1a1a] text-charcoal dark:text-white px-8 py-5 rounded-2xl font-black text-xs uppercase tracking-widest border border-stone-200 dark:border-white/5 flex items-center justify-center gap-3 active:scale-95 transition-all hover:scale-105"
                    >
                      <Clapperboard size={18} /> {t('common.explore')}
                    </button>
                    {activeProfile && !activeProfile.isOnboarded && (
                      <button
                        onClick={() => { haptics.medium(); setShowCalibration(true); }}
                        className="bg-lime-400 text-black px-8 py-5 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-lime-400/20 flex items-center justify-center gap-3 active:scale-95 transition-all hover:scale-105"
                      >
                        <Sparkles size={18} strokeWidth={2.5} /> {t('feed.completeProfile')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-3">
                    {/* Le titre fait la bascule Films ⇄ Séries : le mot blanc est ouvert,
                        toucher le mot gris bascule. Les espaces se rangent à sa droite. */}
                    {activeProfile && !heroHome && renderHomeStories()}
                  </div>
                  {mediaMode === 'tv' && (
                    <Suspense fallback={null}>
                      <UpNext
                        /* Une série en cours de suppression quitte « À suivre » tout
                           de suite, sans attendre la fin du délai d'annulation. */
                        movies={pendingDelete ? allMovies.filter((m) => m.id !== pendingDelete.id) : allMovies}
                        onUpdateProgress={handleUpdateTvProgress}
                        onOpenSeries={setOpenSeries}
                        onOpenFlow={(series, start) => setSeriesFlow({ seriesId: series.id, start })}
                        onOpenCompanion={(series, phase, image) => void openCompanion(series, phase, image)}
                        onDeleteSeries={(series) => handleDeleteMovie(series.id)}
                      />
                    </Suspense>
                  )}
                  <div className="space-y-2">
                    {false && (feedTab === 'history' ? feedStats : queueStats) && (
                    <div className="flex flex-col items-center">
                      <button
                        onClick={() => {
                          haptics.soft();
                          setShowFeedStats(!feedStatsOpen);
                        }}
                        aria-expanded={feedStatsOpen}
                        className="flex items-center gap-1.5 py-1 px-3 text-stone-400 dark:text-stone-600 hover:text-stone-600 dark:hover:text-stone-400 transition-colors"
                      >
                        <span className="text-[9px] font-black uppercase tracking-widest">
                          {t('feed.myStats')}
                        </span>
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 10 10"
                          fill="none"
                          className={`transition-transform duration-300 ${feedStatsOpen ? 'rotate-180' : ''}`}
                        >
                          <path
                            d="M2 3.5L5 6.5L8 3.5"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                      <div
                        className={`w-full overflow-hidden transition-all duration-300 ease-in-out ${feedStatsOpen ? 'max-h-32 opacity-100 mt-1' : 'max-h-0 opacity-0'}`}
                      >
                        <div className="flex justify-center items-center gap-6 py-3 px-5 bg-stone-50 dark:bg-[#161616] rounded-t-2xl border border-b-0 border-stone-100 dark:border-white/5">
                          {feedTab === 'history' && feedStats ? (
                            <>
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {feedStats.watchedCount}
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t(mediaMode === 'tv' ? 'tv.seriesLabel' : 'feed.filmsLabel')}
                                </p>
                              </div>
                              <div className="w-px h-8 bg-stone-200 dark:bg-white/10" />
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {feedStats.avgRating.toFixed(1)}
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t('feed.avgLabel')}
                                </p>
                              </div>
                              <div className="w-px h-8 bg-stone-200 dark:bg-white/10" />
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {feedStats.totalHours}h
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t('feed.watchedHours')}
                                </p>
                              </div>
                            </>
                          ) : queueStats ? (
                            <>
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {queueStats.count}
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t(mediaMode === 'tv' ? 'tv.seriesLabel' : 'feed.filmsLabel')}
                                </p>
                              </div>
                              <div className="w-px h-8 bg-stone-200 dark:bg-white/10" />
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {queueStats.totalHours}h
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t('feed.queueHours')}
                                </p>
                              </div>
                              <div className="w-px h-8 bg-stone-200 dark:bg-white/10" />
                              <div className="text-center">
                                <p className="text-base font-black tracking-tight text-charcoal dark:text-white">
                                  {queueStats.waitingDays}j
                                </p>
                                <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">
                                  {t('feed.queueOldest')}
                                </p>
                              </div>
                            </>
                          ) : null}
                        </div>
                        <button
                          onClick={() => {
                            haptics.soft();
                            setViewMode('Analytics');
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-2 px-5 bg-stone-100 dark:bg-[#111] rounded-b-2xl border border-stone-100 dark:border-white/5 text-[9px] font-black uppercase tracking-widest text-stone-400 dark:text-stone-600 hover:text-stone-600 dark:hover:text-stone-400 transition-colors"
                        >
                          {t('feed.fullStats')}
                          <ChevronRight size={10} strokeWidth={3} />
                        </button>
                      </div>
                    </div>
                  )}
                  {/* Une seule ligne de commandes : Vus / À voir en onglets, le tri du mur,
                      la loupe (qui s'ouvre au toucher) et les filtres. */}
                  {searchOpen ? (
                    <div className="flex h-11 items-center gap-2 animate-[fadeIn_0.2s_ease-out]">
                      <div className="relative flex-1">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
                        <input
                          ref={searchInputRef}
                          type="search"
                          autoFocus
                          placeholder={t(mediaMode === 'tv' ? 'tv.search' : 'feed.search')}
                          className="h-11 w-full rounded-full border border-transparent bg-stone-100 pl-10 pr-4 text-[14px] font-medium text-charcoal outline-none transition-all focus:border-stone-200 dark:bg-[#1a1a1a] dark:text-white dark:focus:border-white/10"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          haptics.soft();
                          setSearchQuery('');
                          setSearchOpen(false);
                        }}
                        className="h-11 shrink-0 px-2 text-[13px] font-bold text-stone-500 dark:text-stone-400"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-11 items-center gap-1.5">
                      <div role="tablist" data-tour="series-tabs" className="mr-auto flex min-w-0 items-center gap-4">
                        {(['history', 'queue'] as const).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={feedTab === tab}
                            onClick={() => {
                              if (feedTab === tab) return;
                              haptics.soft();
                              setFeedTab(tab);
                              if (tab === 'history') {
                                setHistoryGenreFilter('all');
                                setSelectedMood(null);
                                setActiveVibeSort(null);
                              } else {
                                setWatchlistGenreFilter('all');
                              }
                            }}
                            className={`flex h-11 shrink-0 items-center gap-1 border-b-2 text-[15px] font-bold tracking-[-0.01em] transition-colors ${
                              feedTab === tab
                                ? 'border-charcoal text-charcoal dark:border-white dark:text-white'
                                : 'border-transparent text-stone-400 dark:text-stone-500'
                            }`}
                          >
                            {tab === 'history' ? t(mediaMode === 'tv' ? 'tv.followedTab' : 'home.tabWatched') : t('feed.toWatch')}
                            {feedStats && (
                              <span className="text-[13px] font-medium text-stone-400 dark:text-stone-500">
                                {tab === 'history' ? feedStats.watchedCount : feedStats.queueCount}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                      {mediaMode === 'movie' && feedTab === 'history' && historyView === 'wall' && (
                        <button
                          type="button"
                          onClick={() => {
                            haptics.soft();
                            setShowWallSort(true);
                          }}
                          aria-label={t('home.sortLabel')}
                          className="flex h-9 shrink-0 items-center gap-0.5 rounded-full pl-2 pr-1 text-[13px] font-bold text-stone-500 dark:text-stone-400"
                        >
                          {t(WALL_FILTER_KEYS[wallFilter])}
                          <ChevronDown size={14} strokeWidth={2.6} className="text-stone-400" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          haptics.soft();
                          setSearchOpen(true);
                        }}
                        aria-label={t('home.searchLabel')}
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${searchQuery ? 'bg-forest text-white dark:bg-bitter-lime dark:text-charcoal' : 'text-charcoal dark:text-stone-200'}`}
                      >
                        <Search size={19} strokeWidth={2.2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          haptics.soft();
                          setShowAdvancedFilters((open) => !open);
                        }}
                        aria-expanded={showAdvancedFilters}
                        aria-label={t('feed.filters')}
                        className={`flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11px] font-black transition-colors ${showAdvancedFilters || activeCollectionFilterCount > 0 ? 'bg-forest text-white dark:bg-bitter-lime dark:text-charcoal' : 'text-charcoal dark:text-stone-200'}`}
                      >
                        <SlidersHorizontal size={19} strokeWidth={2.2} />
                        {activeCollectionFilterCount > 0 && <span>{activeCollectionFilterCount}</span>}
                      </button>
                    </div>
                  )}
                  </div>
                  {feedTab === 'queue' &&
                    activeProfile &&
                    uniqueMovies.filter((m) => (m.status || 'watched') === 'watchlist')
                      .length === 0 && (
                      <div className="flex flex-col items-center justify-center py-10 text-center animate-[fadeIn_0.3s_ease-out]">
                        <div className="w-16 h-16 bg-white dark:bg-[#1a1a1a] rounded-2xl border border-sand dark:border-white/5 flex items-center justify-center text-stone-300 dark:text-stone-700 mb-5 shadow-sm transition-colors">
                          <Clock size={28} />
                        </div>
                        <h3 className="text-base font-black tracking-tight mb-2">
                          {t('feed.emptyWatchlist')}
                        </h3>
                        <p className="text-stone-400 dark:text-stone-500 font-medium text-sm max-w-xs mx-auto leading-relaxed mb-6">
                          {t('feed.emptyWatchlistDesc')}
                        </p>
                        <button
                          onClick={() => setViewMode('Discover')}
                          className="bg-stone-100 dark:bg-[#1a1a1a] text-charcoal dark:text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest border border-stone-200 dark:border-white/5 active:scale-95 transition-all"
                        >
                          {t('common.explore')}
                        </button>
                      </div>
                    )}
                  {/* Séries suivies : le tri par état, dans l'ordre où on les regarde. */}
                  {mediaMode === 'tv' && feedTab === 'history' && (
                    <div data-tour="series-states" className="-mx-6 flex gap-2 overflow-x-auto no-scrollbar px-6 pb-1 animate-[fadeIn_0.3s_ease-out]">
                      {(['all', 'watching', 'planned', 'paused', 'dropped', 'completed'] as const).map((state) => (
                        <button
                          key={state}
                          onClick={() => {
                            haptics.soft();
                            setSeriesStateFilter(state);
                          }}
                          aria-pressed={seriesStateFilter === state}
                          className={`flex-shrink-0 px-4 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all border ${seriesStateFilter === state ? 'bg-charcoal dark:bg-forest text-white border-charcoal shadow-md' : 'bg-white dark:bg-[#1a1a1a] text-stone-400 dark:text-stone-600 border-stone-200 dark:border-white/5'}`}
                        >
                          {state === 'all' ? t('tv.followedTab') : t(`series.state.${state}`)}
                          {state !== 'all' && (
                            <span className="ml-1.5 tabular-nums opacity-60">{seriesStateCounts[state]}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  {false && feedTab === 'history' && historyGenres.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 animate-[fadeIn_0.3s_ease-out]">
                      <button
                        onClick={() => setHistoryGenreFilter('all')}
                        className={`flex-shrink-0 px-4 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all border ${historyGenreFilter === 'all' ? 'bg-charcoal dark:bg-forest text-white border-charcoal shadow-md' : 'bg-white dark:bg-[#1a1a1a] text-stone-400 dark:text-stone-600 border-stone-200 dark:border-white/5'}`}
                      >
                        {t('common.all')}
                      </button>
                      {historyGenres.map((genre) => (
                        <button
                          key={genre}
                          onClick={() => setHistoryGenreFilter(genre)}
                          className={`flex-shrink-0 px-4 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all border ${historyGenreFilter === genre ? 'bg-charcoal dark:bg-forest text-white border-charcoal shadow-md' : 'bg-white dark:bg-[#1a1a1a] text-stone-400 dark:text-stone-600 border-stone-200 dark:border-white/5'}`}
                        >
                          {genre}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="space-y-4 empty:hidden">
                    {/* ── FILTRES AVANCÉS ── */}
                    <div className="hidden">
                      <button
                        onClick={() => setShowAdvancedFilters((p) => !p)}
                        className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest transition-all ${showAdvancedFilters || activeAdvancedFilterCount > 0 ? 'text-forest dark:text-bitter-lime' : 'text-stone-400 hover:text-stone-600 dark:hover:text-stone-300'}`}
                      >
                        <Filter size={11} />
                        {t('feed.filters')}
                        {activeAdvancedFilterCount > 0 && (
                          <span className="w-4 h-4 bg-forest dark:bg-lime-500 text-white dark:text-black rounded-full text-[8px] flex items-center justify-center font-black">
                            {activeAdvancedFilterCount}
                          </span>
                        )}
                      </button>
                      {activeAdvancedFilterCount > 0 && (
                        <button
                          onClick={() => {
                            setMinRatingFilter(0);
                            setYearMinFilter(null);
                            setYearMaxFilter(null);
                          }}
                          className="text-[10px] font-black uppercase tracking-widest text-stone-400 hover:text-red-400 transition-colors"
                        >
                          {t('feed.clearFilter')}
                        </button>
                      )}
                    </div>

                    {activeCollectionFilterCount > 0 && (
                      <div className="flex flex-wrap items-center gap-2 animate-[fadeIn_0.2s_ease-out]">
                        {(feedTab === 'history' ? historyGenreFilter : watchlistGenreFilter) !== 'all' && (
                          <span className="rounded-full bg-stone-100 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-stone-500 dark:bg-[#1a1a1a] dark:text-stone-400">
                            {feedTab === 'history' ? historyGenreFilter : watchlistGenreFilter}
                          </span>
                        )}
                        {minRatingFilter > 0 && <span className="rounded-full bg-stone-100 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-stone-500 dark:bg-[#1a1a1a] dark:text-stone-400">{minRatingFilter}+</span>}
                        {(yearMinFilter !== null || yearMaxFilter !== null) && <span className="rounded-full bg-stone-100 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-stone-500 dark:bg-[#1a1a1a] dark:text-stone-400">{yearMinFilter ?? yearBounds.min}–{yearMaxFilter ?? yearBounds.max}</span>}
                        {sortBy !== 'Date' && <span className="rounded-full bg-stone-100 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-stone-500 dark:bg-[#1a1a1a] dark:text-stone-400">{sortOptions.find((option) => option.value === sortBy)?.label}</span>}
                        <button type="button" onClick={resetCollectionFilters} className="grid h-7 w-7 place-items-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-charcoal dark:hover:bg-white/10 dark:hover:text-white" aria-label={t('feed.clearFilters')}><X size={13} strokeWidth={3} /></button>
                      </div>
                    )}

                    {showAdvancedFilters && (
                      <div className="bg-white dark:bg-[#1a1a1a] border border-sand dark:border-white/5 rounded-2xl p-4 space-y-5 animate-[fadeIn_0.2s_ease-out]">
                        {/* Cartes ou mur : un réglage qu'on fait une fois, rangé avec les filtres. */}
                        {mediaMode === 'movie' && feedTab === 'history' && (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[10px] font-black uppercase tracking-widest text-stone-400">{t('feed.viewLabel')}</span>
                            <FilmViewSwitch view={historyView} onChange={changeHistoryView} />
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-3">
                          <label className="space-y-2">
                            <span className="block text-[10px] font-black uppercase tracking-widest text-stone-400">
                              {t('profileModal.genre')}
                            </span>
                            <select
                              value={feedTab === 'history' ? historyGenreFilter : watchlistGenreFilter}
                              onChange={(event) => {
                                if (feedTab === 'history') setHistoryGenreFilter(event.target.value);
                                else setWatchlistGenreFilter(event.target.value);
                              }}
                              className="w-full appearance-none rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs font-bold text-charcoal outline-none focus:border-forest dark:border-white/10 dark:bg-[#111] dark:text-white dark:focus:border-bitter-lime"
                            >
                              <option value="all">{t('common.all')}</option>
                              {(feedTab === 'history' ? historyGenres : watchlistGenres).map((genre) => (
                                <option key={genre} value={genre}>{genre}</option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-2">
                            <span className="block text-[10px] font-black uppercase tracking-widest text-stone-400">
                              {t('feed.sortRecent')}
                            </span>
                            <select
                              value={sortBy}
                              onChange={(event) => setSortBy(event.target.value as SortOption)}
                              className="w-full appearance-none rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs font-bold text-charcoal outline-none focus:border-forest dark:border-white/10 dark:bg-[#111] dark:text-white dark:focus:border-bitter-lime"
                            >
                              {sortOptions.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                        {/* Note minimum */}
                        <div>
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                              {t('feed.minRating')}
                            </span>
                            <span className="text-xs font-black text-charcoal dark:text-white">
                              {minRatingFilter > 0 ? `${minRatingFilter}+` : t('feed.allRatings')}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={9}
                            step={1}
                            value={minRatingFilter}
                            onChange={(e) => setMinRatingFilter(Number(e.target.value))}
                            className="w-full accent-forest dark:accent-lime-500 cursor-pointer"
                          />
                          <div className="flex justify-between mt-1 px-0.5">
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => (
                              <span
                                key={v}
                                className={`text-[8px] font-bold transition-colors ${v === minRatingFilter ? 'text-forest dark:text-lime-500' : 'text-stone-300 dark:text-stone-700'}`}
                              >
                                {v}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Période */}
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-widest text-stone-400 block mb-2">
                            {t('feed.period')}
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              placeholder={String(yearBounds.min)}
                              min={yearBounds.min}
                              max={yearBounds.max}
                              value={yearMinFilter ?? ''}
                              onChange={(e) =>
                                setYearMinFilter(e.target.value ? Number(e.target.value) : null)
                              }
                              className="flex-1 bg-stone-100 dark:bg-[#111] border border-transparent focus:border-stone-200 dark:focus:border-white/10 rounded-xl py-2 px-3 text-xs font-bold text-charcoal dark:text-white outline-none text-center"
                            />
                            <span className="text-stone-300 dark:text-stone-700 text-xs font-bold">
                              -
                            </span>
                            <input
                              type="number"
                              placeholder={String(yearBounds.max)}
                              min={yearBounds.min}
                              max={yearBounds.max}
                              value={yearMaxFilter ?? ''}
                              onChange={(e) =>
                                setYearMaxFilter(e.target.value ? Number(e.target.value) : null)
                              }
                              className="flex-1 bg-stone-100 dark:bg-[#111] border border-transparent focus:border-stone-200 dark:focus:border-white/10 rounded-xl py-2 px-3 text-xs font-bold text-charcoal dark:text-white outline-none text-center"
                            />
                          </div>
                        </div>
                        {activeCollectionFilterCount > 0 && (
                          <div className="flex justify-end border-t border-stone-100 pt-4 dark:border-white/5">
                            <button
                              type="button"
                              onClick={resetCollectionFilters}
                              className="text-[10px] font-black uppercase tracking-widest text-stone-400 transition-colors hover:text-charcoal dark:hover:text-white"
                            >
                              {t('feed.clearFilters')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {filteredAndSortedMovies.length === 0 &&
                  (searchQuery ||
                    watchlistGenreFilter !== 'all' ||
                    historyGenreFilter !== 'all' ||
                    (mediaMode === 'tv' && feedTab === 'history' && seriesStateFilter !== 'all') ||
                    activeAdvancedFilterCount > 0) ? (
                    <div className="flex flex-col items-center justify-center py-10 text-center animate-[fadeIn_0.3s_ease-out]">
                      <div className="w-16 h-16 bg-white dark:bg-[#1a1a1a] rounded-2xl border border-sand dark:border-white/5 flex items-center justify-center text-stone-300 dark:text-stone-700 mb-5 shadow-sm transition-colors">
                        <Search size={28} />
                      </div>
                      <h3 className="text-base font-black tracking-tight mb-2">{t('feed.noResults')}</h3>
                      <p className="text-stone-400 dark:text-stone-500 font-medium text-sm max-w-xs mx-auto leading-relaxed mb-4">
                        {t('feed.noResultsDesc')}
                      </p>
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setWatchlistGenreFilter('all');
                          setHistoryGenreFilter('all');
                          setSeriesStateFilter('all');
                          setMinRatingFilter(0);
                          setYearMinFilter(null);
                          setYearMaxFilter(null);
                        }}
                        className="text-xs font-black uppercase tracking-widest text-forest dark:text-bitter-lime underline underline-offset-4 active:scale-95 transition-all"
                      >
                        {t('feed.clearFilters')}
                      </button>
                    </div>
                  ) : historyView === 'wall' && mediaMode === 'movie' && feedTab === 'history' && activeProfile ? (
                    <FilmWall
                      movies={filteredAndSortedMovies}
                      profileId={activeProfile.id}
                      filter={wallFilter}
                      onOpen={(m) => setWallMovieId(m.id)}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-8">
                      {visibleMovies.map((movie, index) => renderFeedCard(movie, index))}
                      {visibleMovies.length < filteredAndSortedMovies.length && (
                        <button
                          onClick={() => setFeedPage((p) => p + 1)}
                          className="w-full py-3 text-xs font-black uppercase tracking-widest text-stone-400 dark:text-stone-600 border border-stone-200 dark:border-white/5 rounded-2xl active:scale-95 transition-all"
                        >
                          {t('feed.loadMore')} · {filteredAndSortedMovies.length - visibleMovies.length}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            </>
          )}
        </Suspense>
        </ErrorBoundary>
      </main>
      {wallMovieId && (() => {
        const opened = uniqueMovies.find((m) => m.id === wallMovieId);
        if (!opened) return null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={opened.title}
            onClick={() => setWallMovieId(null)}
            className="fixed inset-0 z-[70] overflow-y-auto bg-black/60 px-5 pb-10 pt-[calc(env(safe-area-inset-top,0px)+64px)] backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]"
          >
            <button
              type="button"
              onClick={() => setWallMovieId(null)}
              aria-label={t('common.close')}
              className="fixed right-5 top-[calc(env(safe-area-inset-top,0px)+14px)] flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md"
            >
              <X size={18} />
            </button>
            <div onClick={(event) => event.stopPropagation()} className="mx-auto max-w-md">
              {renderFeedCard(opened, 0, true)}
            </div>
          </div>
        );
      })()}
      </WorkSelectionProvider>

      <ContextualNav
        viewMode={viewMode}
        mediaMode={mediaMode}
        primary={navPrimary}
        onNavigate={handleNavNavigate}
        onPrimary={() => setShowPageActions(true)}
        contextLabel={paletteLabel}
        contextKey={`${viewMode}:${mediaMode}:${viewMode === 'Feed' ? feedTab : ''}`}
        globalAddRequest={globalAddRequest}
        paletteOpen={showPageActions}
        addMenu={navAddMenu}
        onAddMenu={handleNavAddMenu}
        onZest={session?.user ? openZest : undefined}
        emphasize={uniqueMovies.length < 3}
        discoveryBlocked={tourActive || pendingTour !== null || activeTooltip !== null}
        selection={selection}
        selectionActions={navSelectionActions}
        onSelectionAction={(action) => void handleSelectionAction(action)}
        onClearSelection={clearSelection}
      />
      {showAgendaSync && <AgendaSyncSheet onClose={() => setShowAgendaSync(false)} />}
      {seancePrompt && (
        <SeancePrompt
          film={seancePrompt.film}
          initial={seancePrompt.choice}
          favoriteCinema={activeProfile?.favoriteCinema}
          subscription={activeProfile?.cinemaSubscription}
          onConfirm={(choice) => {
            const film = seancePrompt.film;
            setSeancePrompt(null);
            void saveSeance(choice, film);
          }}
          onClose={() => setSeancePrompt(null)}
        />
      )}
      {showPageActions && <PageActionsSheet title={paletteLabel} subtitle={paletteSubtitle} actions={paletteActions} onAction={handlePageAction} onClose={() => setShowPageActions(false)} onAllAdd={() => { setShowPageActions(false); setGlobalAddRequest(n => n + 1); }} series={mediaMode === 'tv'} />}
      {wrapped.viewer}
      <YearListsHost movies={allMovies} userId={session?.user?.id} firstName={activeProfile?.firstName} onToast={setToastMessage} />
      {showWallSort && (
        <ActionSheet title={t('home.sortTitle')} onClose={() => setShowWallSort(false)}>
          <div className="space-y-2">
            {WALL_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  haptics.soft();
                  setWallFilter(f);
                  saveWallFilter(f);
                  setShowWallSort(false);
                }}
                aria-pressed={wallFilter === f}
                className={`flex h-12 w-full items-center justify-between rounded-2xl px-4 text-[15px] font-bold ${
                  wallFilter === f
                    ? 'bg-charcoal text-white dark:bg-white dark:text-charcoal'
                    : 'bg-white text-charcoal dark:bg-[#1a1a1a] dark:text-white'
                }`}
              >
                {t(WALL_FILTER_KEYS[f])}
                {wallFilter === f && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </ActionSheet>
      )}
      {showSpacesSheet && session?.user?.id && (
        <ActionSheet title={t('spaces.bubblesTitle')} onClose={() => setShowSpacesSheet(false)}>
          <SpaceTickets
            bare
            spaces={mySpaces}
            overview={spaceOverview}
            currentUserId={session.user.id}
            onOpen={(space) => {
              setShowSpacesSheet(false);
              setActiveSharedSpace(space);
              setViewMode('SharedSpace');
              haptics.medium();
            }}
            onOpenWaiting={(space) => {
              setShowSpacesSheet(false);
              setWaitingSpace(space);
            }}
            onCreate={() => {
              setShowSpacesSheet(false);
              setShowSharedSpaces(true);
            }}
          />
        </ActionSheet>
      )}
      {showTonightControls && <ActionSheet title={t('pageActions.tonight')} onClose={() => setShowTonightControls(false)}><div className="space-y-4 rounded-[1.7rem] border border-stone-200/70 bg-white p-4 animate-[fadeIn_0.25s_ease-out] dark:border-white/10 dark:bg-[#161616]">
                            {isPickAnimating && <Loader2 size={20} className="animate-spin" />}
                            <MoodPicker
                              selectedMood={selectedMood}
                              onSelectMood={setSelectedMood}
                              activeVibeSort={activeVibeSort}
                              onSelectVibeSort={setActiveVibeSort}
                              matchCount={filteredAndSortedMovies.length}
                              vibeCount={watchlistVibeCount}
                              minVibes={MIN_MOVIES_FOR_VIBES}
                            />
                            <button
                              type="button"
                              onClick={handleTonightPick}
                              disabled={isPickAnimating}
                              className="w-full rounded-2xl bg-bitter-lime py-3.5 text-[10px] font-black uppercase tracking-[0.16em] text-charcoal shadow-lg shadow-lime-400/20 active:scale-[0.98] transition-all"
                            >
                              {selectedMood ? t('feed.tonightMood', { mood: t(`mood.${selectedMood}`) }) : t('feed.tonight')}
                            </button>
                        {tonightPick && !isPickAnimating && (
                          <div className="bg-charcoal dark:bg-[#1a1a1a] text-white p-5 rounded-[2rem] shadow-2xl flex gap-4 items-center border border-white/5 animate-[slideUp_0.4s_cubic-bezier(0.16,1,0.3,1)]">
                            {tonightPick.posterUrl && (
                              <div className="w-16 h-24 rounded-2xl overflow-hidden shrink-0 shadow-lg">
                                <img
                                  src={resizeTmdbImage(tonightPick.posterUrl, 'w185')}
                                  alt={tonightPick.title}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-[9px] font-black uppercase tracking-widest text-bitter-lime mb-1">
                                {selectedMood
                                  ? `🎯 ${t('feed.moodActive')} : ${t(`mood.${selectedMood}`)}`
                                  : t('feed.suggestion')}
                              </p>
                              <h4 className="font-black text-lg tracking-tight truncate">
                                {tonightPick.title}
                              </h4>
                              <p className="text-[10px] text-stone-400 font-bold mt-1">
                                {tonightPick.director} • {tonightPick.year}
                              </p>
                            </div>
                            <button
                              onClick={() => setTonightPick(null)}
                              aria-label={t('common.close')}
                              className="p-2 text-stone-500 hover:text-white transition-colors"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        )}
                          </div></ActionSheet>}
      {storyMovie && (
        <ShareStoryButtonSimple movie={storyMovie} autoOpen onClose={() => setStoryMovie(null)} />
      )}

      {/* Cine Assistant Button removed for now */}

      {pendingDelete && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[200] animate-[slideUp_0.3s_cubic-bezier(0.16,1,0.3,1)]">
          <div className="bg-charcoal dark:bg-[#1a1a1a] text-white pl-5 pr-3 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/10">
            <Trash2 size={14} className="text-stone-400 shrink-0" />
            <span className="text-sm font-bold tracking-tight truncate max-w-[140px]">
              {pendingDelete.title}
            </span>
            <button
              onClick={handleUndoDelete}
              className="ml-2 px-4 py-2 bg-bitter-lime text-charcoal rounded-xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all shrink-0"
            >
              {t('app.undoDelete')}
            </button>
          </div>
        </div>
      )}

      {/* Jamais par-dessus une autre fenêtre : la question attend qu'elles soient refermées. */}
      {openInAppStory !== null && <OpenInAppSheet story={openInAppStory} onClose={() => setOpenInAppStory(null)} />}

      {/* « Tes notifications » : une fois par appareil, quand rien d'autre n'occupe l'écran. */}
      {pushCheckDue && session?.user?.id && !bootstrapping && !pushPrompt && !activeTour && !shareSheet && !showNewFeatures && !showAccountSync && !showConsent && !isModalOpen && !showProfile && (
        <PushCheckSheet onClose={() => setPushCheckDue(false)} onToast={setToastMessage} />
      )}

      {pushPrompt && !(pushCheckDue && session?.user?.id) && !shareSheet && !showNewFeatures && !showAccountSync && !showConsent && !isModalOpen && !showProfile && (
        <PushPrompt
          reason={pushPrompt.reason}
          source={pushPrompt.source}
          benefits={pushPrompt.benefits}
          onClose={() => {
            setPushPrompt(null);
            if (tourAfterPushRef.current) {
              tourAfterPushRef.current = false;
              setPendingTour('main');
            }
          }}
          onToast={setToastMessage}
        />
      )}
      {spacePrompt && !shareSheet && (
        <SpaceVerdictPrompt
          title={spacePrompt.movie.title}
          copies={spacePrompt.copies}
          onConfirm={confirmSpacePrompt}
          onDismiss={dismissSpacePrompt}
        />
      )}
      {socialNudge && !shareSheet && !spacePrompt && (
        <SocialNudge
          kind={socialNudge.kind}
          title={socialNudge.movie.title}
          onOpen={() => {
            setShareSheet({ kind: socialNudge.kind, movie: socialNudge.movie });
            setSocialNudge(null);
          }}
          onDismiss={dismissSocialNudge}
        />
      )}
      {shareSheet && (
        <WatchWithSheet
          kind={shareSheet.kind}
          movie={shareSheet.movie}
          onClose={() => {
            setShareSheet(null);
            finishFilm();
          }}
          onDone={setToastMessage}
          favoriteCinema={activeProfile?.favoriteCinema}
          preselect={shareSheet.preselect}
          openDates={shareSheet.openDates}
        />
      )}

      {toastMessage && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-[200] animate-[slideUp_0.3s_cubic-bezier(0.16,1,0.3,1)] ${pendingDelete ? 'bottom-44' : 'bottom-28'}`}
        >
          <div className="bg-charcoal dark:bg-forest text-white px-6 py-3.5 rounded-2xl shadow-2xl flex items-center gap-2.5 border border-white/10">
            <Check size={12} strokeWidth={3} />
            <span className="text-sm font-bold tracking-tight">{toastMessage}</span>
          </div>
        </div>
      )}

      <Suspense
        fallback={
          <div className="fixed inset-0 z-[200] bg-charcoal/20 backdrop-blur-sm flex items-center justify-center">
            <Loader2 className="animate-spin text-white" size={48} />
          </div>
        }
      >
        {activeTooltip && (
          <ContextualTooltip
            id={activeTooltip.id}
            title={activeTooltip.title}
            content={activeTooltip.content}
            onDismiss={dismissTooltip}
          />
        )}
        {showNewFeatures && (
          <NewFeaturesModal
            onClose={() => {
              setShowNewFeatures(false);
              localStorage.setItem(LAST_SEEN_VERSION_KEY, RELEASE_HISTORY[0].version);
            }}
            onNeverShowAgain={() => {
              setShowNewFeatures(false);
              localStorage.setItem(LAST_SEEN_VERSION_KEY, RELEASE_HISTORY[0].version);
              // Opt-out durable : plus aucune ouverture automatique, y compris aux
              // prochaines versions (le tutoriel reste accessible depuis le profil).
              localStorage.setItem(HIDE_NEW_FEATURES_KEY, '1');
            }}
          />
        )}
        {linkScreening && linkMovie && <ScreeningRatingLink
          screening={linkScreening} movie={linkMovie}
          busy={screeningFollowup.linking} error={screeningFollowup.linkError}
          onClose={() => setLinkScreening(null)}
          onConfirm={() => { const target = linkScreening; void screeningFollowup.confirm(target.id).then(ok => { if (ok) setLinkScreening(current => current?.id === target.id ? null : current); }); }}
          onOther={() => { setLinkScreening(null); openScreeningRating(linkScreening); }}
          onLater={() => { screeningFollowup.snooze(linkScreening.id); setLinkScreening(null); }}
        />}
        {rewatchMovie && (
          <RewatchModal
            movie={rewatchMovie}
            screeningStartsAt={ratingScreening?.startsAt}
            onClose={() => {
              setRewatchMovie(null);
              ratingScreeningRef.current = null; setRatingScreening(null);
              finishFilm();
            }}
            onSave={handleSaveRewatch}
            cinemaSubscription={activeProfile?.cinemaSubscription}
          />
        )}
        {dictatePickerOpen && (
          <DictateFilmPicker
            movies={allMovies}
            dueScreenings={mediaMode === 'movie' ? screeningFollowup.due : []}
            mediaType={mediaMode}
            onPick={handleDictatePick}
            onClose={() => setDictatePickerOpen(false)}
          />
        )}
        {zestOpen && (
          <ZestModal
            movies={allMovies}
            knownCinemas={zestCinemas}
            onClose={() => setZestOpen(false)}
            onRate={handleZestRate}
            onWatchlist={(tmdbId) => handleQuickWatchlist(tmdbId, 'movie')}
            onSeance={handleZestSeance}
            onScan={() => {
              setZestOpen(false);
              setPosterScanOpen(true);
            }}
          />
        )}
        {posterScanOpen && (
          <PosterScanModal
            movies={allMovies}
            onClose={() => setPosterScanOpen(false)}
            onPick={(tmdbId) => {
              // La fiche habituelle : « À voir » et « Vu » y sont déjà, sans nouveau chemin d'enregistrement.
              setPosterScanOpen(false);
              openFilm(tmdbId, 'movie');
            }}
          />
        )}
        {isModalOpen && (
          <AddMovieModal
            key={addModalSeq}
            isOpen={isModalOpen}
            onClose={closeAddModal}
            showShortcuts={addFromNav}
            onShortcut={handleAddShortcut}
            focusReview={addFocusReview}
            reviewOnly={editingMovie && addReviewOnly ? addReviewOnly : undefined}
            onSave={viewMode === 'SharedSpace' ? handleSaveFromSpace : handleSaveMovie}
            /* Le brouillon de saison ne fait que préremplir : c'est
               `editingMovie` qui décide si l'on modifie ou si l'on ajoute. */
            initialData={editingMovie ?? seasonDraft}
            initialDataIsDraft={!!seasonDraft && !editingMovie}
            prefill={zestPrefill}
            tmdbIdToLoad={tmdbIdToLoad}
            initialMediaType={mediaTypeToLoad}
            initialStatus={initialStatusForAdd}
            initialWatchedDay={calendarWatchedDay}
            sharedSpace={viewMode === 'SharedSpace' ? activeSharedSpace : null}
            sharedMovieToRate={sharedMovieToRate}
            sharedRatingToEdit={sharedRatingToEdit}
            currentUserId={session?.user?.id}
            onSharedMovieAdded={() => setSharedSpaceRefreshTrigger((prev) => prev + 1)}
            onToast={setToastMessage}
            cinemaSubscription={activeProfile?.cinemaSubscription}
            favoriteCinema={activeProfile?.favoriteCinema}
            onSeance={ratingScreening ? undefined : handleSeance}
            tourForceBitterPlus={
              activeTour === 'rating' && !!tourStep?.id.startsWith('bitterplus')
            }
          />
        )}
        {openSeries && !isModalOpen && (
          <Suspense fallback={null}>
            <SeriesDetailModal
              series={openSeries}
              initialSeason={seasonToResume?.seriesId === openSeries.id ? seasonToResume.number : undefined}
              allMovies={allMovies}
              onClose={() => setOpenSeries(null)}
              onRateSeason={(season) => handleRateSeason(openSeries, season)}
              onUpdateProgress={(progress) => handleUpdateTvProgress(openSeries, progress)}
              onDelete={() => {
                const id = openSeries.id;
                setOpenSeries(null);
                handleDeleteMovie(id);
              }}
              onLaunch={() => {
                const series = openSeries;
                setOpenSeries(null);
                void openCompanion(series, 'before');
              }}
            />
          </Suspense>
        )}

        {(() => {
          const series = companion && allMovies.find((m) => m.id === companion.seriesId);
          return (
            series &&
            !isModalOpen &&
            EpisodeCompanionView && (
              <EpisodeCompanionView
                key={`${series.id}:${companion.phase}`}
                series={series}
                allMovies={allMovies}
                phase={companion.phase}
                morph={companion.morph}
                initialImage={companion.image}
                onClose={closeCompanion}
                onRateSeason={(season) => {
                  setCompanion(null);
                  setSeriesFlow({ seriesId: series.id, start: { kind: 'season', season: season.seasonNumber } });
                }}
                onUpdateProgress={(progress) => handleUpdateTvProgress(series, progress)}
              />
            )
          );
        })()}

        {(() => {
          const series = seriesFlow && allMovies.find((m) => m.id === seriesFlow.seriesId);
          return (
            series && (
              <Suspense fallback={null}>
                <SeriesFlow
                  key={series.id}
                  series={series}
                  allMovies={allMovies}
                  start={seriesFlow.start}
                  onUpdateProgress={(progress) => handleUpdateTvProgress(series, progress)}
                  onQuickRateSeason={(season, rating) => handleQuickRateSeason(series, season, rating)}
                  onDetailSeason={(season) => {
                    setSeriesFlow(null);
                    handleRateSeason(series, season);
                  }}
                  onClose={() => setSeriesFlow(null)}
                />
              </Suspense>
            )
          );
        })()}

        {(() => {
          const movie = myRatingId ? (activeProfile?.movies ?? []).find((m) => m.id === myRatingId) : null;
          if (!movie) return null;
          return (
            <MyRatingSheet
              movie={movie}
              userId={session?.user?.id}
              onClose={() => {
                setMyRatingId(null);
                finishFilm();
              }}
              // Le formulaire s'ouvre par-dessus : en revenant, la feuille montre la note à jour.
              onEdit={(m) => {
                setEditingMovie(m);
                setIsModalOpen(true);
              }}
              onRewatch={(m) => {
                setMyRatingId(null);
                setRewatchMovie(m);
              }}
              onShare={
                session?.user?.id
                  ? (m) => {
                      setMyRatingId(null);
                      setShareSheet({ kind: 'verdict', movie: m });
                    }
                  : undefined
              }
              onDetails={(id, type) => {
                setMyRatingId(null);
                setPreviewTmdbId(id);
                setPreviewMediaType(type);
              }}
              onOpenSpace={(spaceId, sharedMovieId) => {
                // On part vers l'espace : la pop-in d'origine ne revient pas.
                filmReturnRef.current = null;
                setMyRatingId(null);
                void openSpaceFromNotification(spaceId, sharedMovieId, false);
              }}
            />
          );
        })()}

        {previewTmdbId &&
          (() => {
            const collectionMovie = uniqueMovies.find((m) => m.tmdbId === previewTmdbId);
            return (
              <MovieDetailModal
                tmdbId={previewTmdbId}
                mediaType={previewMediaType}
                isOpen={!!previewTmdbId}
                onClose={() => {
                  setPreviewTmdbId(null);
                  finishFilm();
                }}
                onAction={(id, status) => {
                  /* « Commencer » une série déjà dans la collection : pas de
                     seconde fiche, elle passe simplement en cours. */
                  const existingSeries =
                    status === 'watching'
                      ? allMovies.find(
                          (m) => m.mediaType === 'tv' && m.seasonNumber == null && m.tmdbId === id
                        )
                      : undefined;
                  // On passe à l'ajout : la pop-in d'origine ne revient pas.
                  filmReturnRef.current = null;
                  if (existingSeries) {
                    setPreviewTmdbId(null);
                    haptics.success();
                    handleUpdateTvProgress(existingSeries, {
                      ...existingSeries.tvProgress,
                      state: 'watching',
                      updatedAt: Date.now(),
                    });
                    setToastMessage(t('feed.seriesStarted', { title: existingSeries.title }));
                    return;
                  }
                  setPreviewTmdbId(null);
                  setTmdbIdToLoad(id);
                  setMediaTypeToLoad(previewMediaType);
                  setInitialStatusForAdd(status);
                  setTimeout(() => setIsModalOpen(true), 100);
                }}
                onViewDirector={(name, id) => setPreviewDirector({ name, id })}
                criterionFocus={myCriterionFocus}
                collectionMovieId={collectionMovie?.id}
                collectionTmdbRating={collectionMovie?.tmdbRating}
                collectionUserRating={
                  collectionMovie?.ratings
                    ? (collectionMovie.ratings.story +
                        collectionMovie.ratings.visuals +
                        collectionMovie.ratings.acting +
                        collectionMovie.ratings.sound) /
                      4
                    : undefined
                }
                onUpdateTmdbRating={handleUpdateTmdbRating}
                collectionTags={collectionMovie?.tags}
                onUpdateTags={handleUpdateMovieTags}
                collectionSound={collectionMovie ? soundScore(collectionMovie) : null}
                collectionReview={collectionMovie?.comment || undefined}
                profileId={session?.user?.id}
                favoriteCinema={activeProfile?.favoriteCinema}
                favoriteCinemas={cinemasOf(activeProfile)}
                onManageCinemas={() => setShowFavoriteCinema(true)}
                myPlatformIds={activeProfile?.streamingPlatforms}
                onToast={setToastMessage}
              />
            );
          })()}
        {previewDirector && (
          <DirectorMoviesModal
            directorName={previewDirector.name}
            directorId={previewDirector.id}
            onClose={() => setPreviewDirector(null)}
            onSelectMovie={(tmdbId) => {
              setPreviewTmdbId(tmdbId);
              setPreviewMediaType('movie');
              setPreviewDirector(null);
            }}
          />
        )}
        {showChangelog && (
          <ChangelogModal isOpen={showChangelog} onClose={() => setShowChangelog(false)} />
        )}
        {showSharedSpaces && activeProfile && (
          <SharedSpacesModal
            isOpen={showSharedSpaces}
            onClose={() => {
              setShowSharedSpaces(false);
              setSpacesReload((n) => n + 1);
            }}
            userId={session?.user?.id || ''}
            onSelectSpace={(space) => {
              setActiveSharedSpace(space);
              setShowSharedSpaces(false);
              setViewMode('SharedSpace');
              haptics.medium();
            }}
          />
        )}
        {showCineAssistant && activeProfile && (
          <CineAssistant
            isOpen={showCineAssistant}
            onClose={() => setShowCineAssistant(false)}
            userProfile={activeProfile}
            onAddToWatchlist={(id) => {
              setTmdbIdToLoad(id);
              setInitialStatusForAdd('watchlist');
              setIsModalOpen(true);
              setShowCineAssistant(false);
            }}
          />
        )}
        {showDailyFil && activeProfile && (
          <Suspense fallback={null}>
            <DailyFil
              onClose={() => setShowDailyFil(false)}
              onOpenNews={() => {
                setShowDailyFil(false);
                setShowCinemaFil(true);
              }}
              onChangeRating={handleFilChangeRating}
              movies={allMovies}
              onCollect={(items) => void handleFilCollect(items)}
            />
          </Suspense>
        )}
        {showCinemaFil && activeProfile && (
          <Suspense fallback={null}>
            <CinemaFil
              key={session?.user?.id || activeProfile.id}
              profileId={session?.user?.id || activeProfile.id}
              movies={pendingDelete ? allMovies.filter(movie => movie.id !== pendingDelete.id) : allMovies}
              onClose={() => setShowCinemaFil(false)}
              onAdd={(id, media) => handleQuickWatchlist(id, media)}
              platformIds={activeProfile.streamingPlatforms}
              onAction={(id, media, status) => {
                if (status === 'watchlist') { void handleQuickWatchlist(id, media); return; }
                setTmdbIdToLoad(id);
                setMediaTypeToLoad(media);
                setInitialStatusForAdd(status);
                setIsModalOpen(true);
              }}
            />
          </Suspense>
        )}
        {showCalibration && activeProfile && (
          <OnboardingModal
            initialName={activeProfile.firstName}
            onClose={activeProfile.isOnboarded ? () => setShowCalibration(false) : undefined}
            userId={session?.user?.id || activeProfile.id}
            onComplete={handleCompleteCalibration}
          />
        )}
        {showRecommendationsModal && (
          <RecommendationsModal
            isOpen={showRecommendationsModal}
            onClose={() => setShowRecommendationsModal(false)}
            sourceMovie={lastWatchedMovie}
            onAddMovie={(movieData) => {
              handleSaveMovie(movieData);
              setShowRecommendationsModal(false);
            }}
            existingTmdbIds={new Set([...(uniqueMovies.map((m) => m.tmdbId).filter(Boolean) as number[]), ...myPlaces.keys()])}
            movies={uniqueMovies}
          />
        )}
        {showPortrait && activeProfile && <CinemaPortraitModal
          movies={allMovies} profile={activeProfile}
          onClose={() => { setShowPortrait(false); if (portraitFromAccount) setShowProfile(true); }}
          onFilm={movie => { setShowPortrait(false); openFilm(movie.tmdbId, 'movie', movie, () => setShowPortrait(true)); }}
          onDiscovery={id => { setShowPortrait(false); openFilm(id, 'movie', undefined, () => setShowPortrait(true)); }}
          onWatchlist={id => handleQuickWatchlist(id, 'movie')}
        />}
        {showProfile && activeProfile && (
          <ProfileModal
            profile={activeProfile}
            onOpenChangelog={() => { setShowProfile(false); setShowChangelog(true); }}
            session={session}
            onOpenPortrait={() => { setShowProfile(false); setPortraitFromAccount(true); setShowPortrait(true); }}
            onClose={() => { setShowProfile(false); setProfileFocusHabits(false); }}
            onSwitchProfile={() => {
              setShowProfile(false);
              setChoosingProfile(true);
              setActiveProfileId(null);
              localStorage.removeItem(LAST_PROFILE_ID_KEY);
              setShowWelcome(true);
              setViewMode('Feed');
            }}
            onRecalibrate={() => {
              setShowProfile(false);
              setShowCalibration(true);
            }}
            onSignOut={handleSignOut}
            onDeleteAccount={session ? () => { setShowProfile(false); setShowDeleteAccount(true); } : undefined}
            onUpdateHabits={handleUpdateHabits}
            focusHabits={profileFocusHabits}
            onImportBackup={handleImportBackup}
            onOpenSpaces={() => { setShowProfile(false); setShowSharedSpaces(true); }}
            onLetterboxdImport={() => { setShowProfile(false); setShowLetterboxdImport(true); }}
            onReplayTour={handleStartTour}
            onReplaySeriesTour={handleStartSeriesTour}
            onSendFeedback={() => {
              setShowProfile(false);
              setShowFeedbackModal(true);
            }}
            accountEmail={session?.user?.email ?? null}
            isSignedIn={!!session?.user}
            pendingSyncCount={pendingSyncCount}
            onOpenAccountSync={() => {
              setShowProfile(false);
              setShowAccountSync(true);
            }}
            onAvatarChange={async (descriptor) => {
              // Local d'abord : l'avatar doit changer à l'écran même sans compte,
              // et même si l'écriture distante échoue.
              updateActiveProfile((p) => ({ ...p, avatarUrl: descriptor ?? undefined }));

              const userId = session?.user?.id;
              if (!userId || !supabase) return;
              await supabase
                .from('profiles')
                .update({ avatar_url: descriptor, updated_at: new Date().toISOString() })
                .eq('id', userId);
              // Revenir à un dessin ou à l'initiale : l'ancienne photo n'a plus à
              // rester en ligne.
              if (!isUploadedAvatar(descriptor)) void removeAvatarPhotos(userId);
            }}
            onUploadAvatar={session?.user ? uploadAvatarPhoto : undefined}
            cinemaSubscription={activeProfile.cinemaSubscription}
            onManageCinemaSubscription={() => {
              setShowProfile(false);
              setShowCinemaSetup(true);
            }}
            favoriteCinema={activeProfile.favoriteCinema}
            favoriteCinemas={cinemasOf(activeProfile)}
            onManageFavoriteCinema={() => {
              setShowProfile(false);
              setShowFavoriteCinema(true);
            }}
          />
        )}

        {showLetterboxdImport && activeProfile && (
          <LetterboxdImport
            userId={session?.user?.id || activeProfile.id}
            onImportMovies={(importedMovies) => {
              let addedCount = 0;
              setProfiles((prev) =>
                prev.map((p) => {
                  if (p.id !== activeProfileId) return p;
                  // Mêmes règles que la base : un film déjà présent, vu ou
                  // à voir, n'est jamais modifié.
                  const { movies, changed } = applyImportToCollection(p.movies, importedMovies);
                  addedCount = changed;
                  return { ...p, movies };
                })
              );
              setToastMessage(`${addedCount} film${addedCount !== 1 ? 's' : ''} importé${addedCount !== 1 ? 's' : ''} depuis Letterboxd !`);
            }}
            onClose={() => setShowLetterboxdImport(false)}
          />
        )}
      </Suspense>

      {showSignOutConfirm && (
        <div
          className="fixed inset-0 z-[500] flex flex-col justify-end"
          onClick={() => setShowSignOutConfirm(false)}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]" />

          {/* Sheet */}
          <div
            className="relative bg-white dark:bg-[#1a1a1a] rounded-t-[2.5rem] p-8 pb-12 shadow-2xl animate-[slideUp_0.35s_cubic-bezier(0.16,1,0.3,1)] border-t border-stone-100 dark:border-white/10"
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)' }}
          >
            {/* Drag indicator */}
            <div className="w-12 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-full mx-auto mb-8" />

            <div className="mb-8">
              <h3 className="text-2xl font-black tracking-tighter text-charcoal dark:text-white mb-2">
                {t('app.signOutTitle')}
              </h3>
              <p className="text-sm font-medium text-stone-500 dark:text-stone-400 leading-relaxed">
                {t('app.signOutDesc')}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={handleSignOutConfirmed}
                className="w-full py-5 rounded-[1.8rem] font-black text-sm uppercase tracking-widest bg-red-500 text-white shadow-xl shadow-red-500/20 active:scale-[0.98] transition-all"
              >
                {t('app.signOutConfirm')}
              </button>
              <button
                onClick={() => {
                  haptics.soft();
                  setShowSignOutConfirm(false);
                }}
                className="w-full py-5 rounded-[1.8rem] font-black text-sm uppercase tracking-widest bg-stone-100 dark:bg-[#202020] text-charcoal dark:text-white active:scale-[0.98] transition-all"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showFeedbackModal && (
        <FeedbackModal
          isOpen
          context={reportContext ?? undefined}
          onClose={() => {
            setShowFeedbackModal(false);
            setReportContext(null);
          }}
        />
      )}

      {/* « Un souci ? » : chaque message d'erreur affiché propose d'être signalé. */}
      <ProblemReportPrompt
        onReport={(problem) => {
          setReportContext({ message: problem.message, where: problem.where ?? viewMode });
          setShowFeedbackModal(true);
        }}
      />

      <Suspense fallback={null}>
        {showAccountSync && (
          <AccountSyncModal
            intro={inviteIntro}
            accountEmail={session?.user?.email ?? null}
            accountId={session?.user?.id ?? null}
            isAnonymous={!!session?.user && !session.user.email}
            pendingCount={pendingSyncCount}
            onBackfill={runBackfill}
            onClose={() => setShowAccountSync(false)}
          />
        )}

        {mergeChoice && (
          <AccountMergeModal
            remoteCount={mergeChoice.remote}
            localCount={mergeChoice.local}
            onMerge={runBackfill}
            onKeepSeparate={() => {
              if (session?.user?.id) rememberMergeDeclined(session.user.id);
              setMergeChoice(null);
            }}
            onDone={() => setMergeChoice(null)}
          />
        )}

        {showCinemaSetup && (
          <CinemaSubscriptionSetupModal
            existing={activeProfile?.cinemaSubscription}
            onSave={handleSaveCinemaSubscription}
            onDelete={
              activeProfile?.cinemaSubscription ? handleDeleteCinemaSubscription : undefined
            }
            onClose={() => setShowCinemaSetup(false)}
            onImportHistory={() => {
              setShowCinemaSetup(false);
              setShowCinemaImport(true);
            }}
          />
        )}

        {showCinemaImport && activeProfile?.cinemaSubscription && (
          <CinemaHistoryImportModal
            movies={cinemaMovies}
            subscription={activeProfile.cinemaSubscription}
            onConfirm={handleApplyCinemaHistory}
            onClose={() => setShowCinemaImport(false)}
            onSeeStats={() => {
              setShowCinemaImport(false);
              setViewMode('Analytics');
            }}
          />
        )}

        {bookingReturn && session?.user?.id && (
          <BookingReturnSheet
            key={bookingReturn.screening.id}
            screening={bookingReturn.screening}
            initialStep={bookingReturn.step === 'done' ? 'ask' : bookingReturn.step}
            profileId={session.user.id}
            spaces={mySpaces}
            onImportTicket={() => setBookingImport(bookingReturn.screening)}
            onPickAnother={(film) => setShowtimesMovie(film)}
            onOpenCalendar={() => setViewMode('Calendar')}
            onClose={() => setBookingReturn(null)}
            onToast={setToastMessage}
          />
        )}
        {bookingImport && session?.user?.id && (
          <TicketImportModal
            profileId={session.user.id}
            favoriteCinema={activeProfile?.favoriteCinema}
            existingScreenings={upcomingScreenings}
            onClose={() => {
              const target = bookingImport;
              setBookingImport(null);
              // Billet importé : la séance est confirmée, on enchaîne sur « C'est noté ».
              void listUpcomingScreenings(session.user.id).then((list) => {
                const now = list.find((s) => s.id === target.id);
                if (now?.status === 'scheduled') setBookingReturn({ screening: now, step: 'done' });
              });
            }}
            onImported={() => undefined}
            onAddToWatchlist={(id) => void handleQuickWatchlist(id, 'movie')}
            onToast={setToastMessage}
          />
        )}
        {ticketOpen && (
          <TicketQrSheet
            screening={ticketOpen.screening}
            title={ticketOpen.title}
            posterUrl={ticketOpen.posterUrl}
            onClose={() => setTicketOpen(null)}
          />
        )}
        {showtimesMovie?.tmdbId && (
          <ShowtimesSheet
            title={showtimesMovie.title}
            tmdbId={showtimesMovie.tmdbId}
            titles={[showtimesMovie.title]}
            posterUrl={showtimesMovie.posterUrl}
            profileId={session?.user?.id}
            sources={buildShowtimeSources(cinemasOf(activeProfile))}
            releaseDate={showtimesMovie.releaseDate}
            onManageCinemas={() => {
              setShowtimesMovie(null);
              setShowFavoriteCinema(true);
            }}
            onToast={setToastMessage}
            onClose={() => setShowtimesMovie(null)}
          />
        )}

        {showFavoriteCinema && (
          <FavoriteCinemasModal
            cinemas={cinemasOf(activeProfile)}
            onChange={handleSaveFavoriteCinemas}
            onClose={() => setShowFavoriteCinema(false)}
          />
        )}

        {showCinemaDetails && activeProfile?.cinemaSubscription && (
          <CinemaSubscriptionDetailsModal
            movies={cinemaMovies}
            subscription={activeProfile.cinemaSubscription}
            onClose={() => setShowCinemaDetails(false)}
            onManage={() => {
              setShowCinemaDetails(false);
              setShowCinemaSetup(true);
            }}
          />
        )}
      </Suspense>

      {showProfileLinking && session && (
        <ProfileLinkingModal
          profiles={profiles}
          onLink={handleLinkProfile}
          onSkip={() => setShowProfileLinking(false)}
        />
      )}

      {pendingTour && !activeTour && !pushPrompt && (
        <TourPrompt
          variant={pendingTour}
          stepCount={
            (pendingTour === 'rating'
              ? RATING_TOUR_STEPS
              : pendingTour === 'series'
                ? seriesTourSteps(seriesTourShape())
                : pendingTour === 'seriesSheet'
                  ? seriesSheetTourSteps(seriesSheetShape())
                  : TOUR_STEPS
            ).length
          }
          onAccept={acceptTour}
          onDecline={declineTour}
        />
      )}

      {holidayHome && adventDays > 0 && !isModalOpen && !showFavoriteCinema && activeProfile && adventProfile === activeProfile.id && (
        <Suspense fallback={null}><AdventCalendar key={activeProfile.id + ':' + holidayDate.getFullYear()} date={holidayDate}
          profile={activeProfile} dark={theme === 'dark'} snow={holidayOn} userId={session?.user?.id} spaces={mySpaces}
          onToggleSnow={toggleHoliday} onClose={() => setAdventProfile(null)} onToast={setToastMessage}
          actions={{
            review: (movie, how, saved) => {
              adventEdit.current = { profileId: activeProfile.id, movieId: movie.id, saved };
              setAdventProfile(activeProfile.id);
              openReviewOnly(movie, how);
            },
            firstFilm: () => { setAdventProfile(activeProfile.id); openAddModal('watched', 'movie'); },
            edit: (movie, saved) => {
              adventEdit.current = { profileId: activeProfile.id, movieId: movie.id, saved };
              setAdventProfile(activeProfile.id); setSeasonDraft(null); setTmdbIdToLoad(null);
              setAddReviewOnly(null); setAddFocusReview(false); setEditingMovie(movie);
              setAddModalSeq(n => n + 1); setIsModalOpen(true);
            },
            update: (id, change) => {
              const current = profilesRef.current.find(p => p.id === activeProfile.id)?.movies.find(m => m.id === id);
              if (!current) return;
              const next = change(current);
              const apply = (p: UserProfile) => p.id === activeProfile.id ? { ...p, movies: p.movies.map(m => m.id === id ? next : m) } : p;
              profilesRef.current = profilesRef.current.map(apply);
              setProfiles(prev => prev.map(apply));
              if (session?.user?.id) void syncMovieToSupabase(session.user.id, next);
            },
            platforms: streamingPlatforms => handleUpdateHabits({ streamingPlatforms }),
            add: id => handleQuickWatchlist(id, 'movie'),
            details: film => openFilm(film.tmdbId, 'movie', activeProfile.movies.find(m => m.id === film.id)),
            invite: id => { void openWatchWith(id, 'movie'); },
            cinemas: () => { setAdventProfile(activeProfile.id); setShowFavoriteCinema(true); },
            programme: () => { setMediaMode('movie'); setViewMode('Calendar'); setCalendarPlanRequest(n => n + 1); },
            ticket: openTicketImport,
            space: (id, movieId) => { void openSpaceFromNotification(id, movieId, false); },
          }} /></Suspense>
      )}

      {holidayIntro !== 'none' && (
        <HolidayIntro
          onLanded={() => {
            writeHolidayIntroSeen();
            setHolidayIntro('closing');
          }}
          onClosed={() => setHolidayIntro('none')}
        />
      )}

      {tourStep && (
        <GuidedTour
          step={tourStep}
          stepIndex={tourStepIndex}
          totalSteps={tourSteps.length}
          onNext={handleTourNext}
          onPrev={handleTourPrev}
          onSkip={finishTour}
        />
      )}
    </div>
  );
};

export default App;
