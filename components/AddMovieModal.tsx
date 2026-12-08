import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Eye,
  Clock,
  Smartphone,
  FlaskConical,
  Zap,
  Aperture,
  BrainCircuit,
  Smile,
  Heart,
  ToggleLeft,
  ToggleRight,
  Minus,
  Plus,
  Search,
  Loader2,
  Info,
  Tv,
  Film,
  Calendar,
  Gauge,
  Hourglass,
  Equal,
  FastForward,
  Check,
  PlayCircle,
  Mic,
  ScanLine,
  Ticket,
} from 'lucide-react';
import { GENRES, TMDB_API_KEY, TMDB_BASE_URL, TMDB_IMAGE_URL } from '../constants';
import {
  MovieFormData,
  Movie,
  MovieStatus,
  VibeCriteria,
  QualityMetrics,
  TMDBSearchResult,
  AdaptiveRatingData,
  AdaptiveRatingCriterion,
  CinemaSubscription,
  ViewingContext,
  EmotionalImprint,
  FavoriteCinema,
} from '../types';
import SeanceCard, { initialSeance, type SeanceChoice } from './SeanceCard';
import { inTheaters } from '../utils/seance';
import ViewingContextPicker from './ViewingContextPicker';
import ReviewComposer from './ReviewComposer';
import { formatScore } from '../utils/guidedReview';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage, tmdbImage } from '../utils/tmdbImage';
import { SharedSpace, addMovieToSpace, upsertMovieRating, markMovieAsWatched } from '../services/supabase';
import { getSeriesDetails, getSharedMovieDetails, TmdbSeriesDetails } from '../services/tmdb';
import { progressFromLastSeen } from '../utils/episodeCompanion';
import { EpisodePosition } from '../utils/upNext';
import EpisodePicker from './EpisodePicker';
import { useLanguage } from '../contexts/LanguageContext';
import {
  RatingProfileId,
  getRatingProfile,
  DEFAULT_CUSTOM_WEIGHTS,
  familyValue,
  resolveStoredProfileId,
  criterionFamily,
  type CriterionFamily,
} from '../config/ratingProfiles';
import {
  buildCriteriaForProfile,
  buildSimpleCriteria,
  calculateWeightedRating,
  detectRatingProfile,
  isStandardSimpleGrid,
} from '../utils/rating';
import { ADAPTIVE_RATING_VERSION } from '../config/ratingProfiles';
import { useDialog } from '../utils/useDialog';
import { AdaptiveRatingSection, BitterRatingSection, ProfilePicker } from './RatingGrid';
import SoundtrackRatingPanel from './soundtrack/SoundtrackRatingPanel';
import { readNavDiscovery, subscribeNavDiscovery } from '../utils/navDiscovery';
import { canDictate } from '../services/voiceReview';

interface AddMovieModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (movie: MovieFormData, viewingContext?: ViewingContext) => void;
  initialData: Movie | null;
  initialDataIsDraft?: boolean;
  tmdbIdToLoad?: number | null;
  /** « En cours » ne vaut que pour une série : un film retombe sur « Vu ». */
  initialStatus?: MovieStatus | 'watching';
  /** Le calendrier ouvre l'ajout au jour touché, sans créer un faux film brouillon. */
  initialWatchedDay?: string;
  sharedSpace?: SharedSpace | null;
  currentUserId?: string;
  onSharedMovieAdded?: () => void;
  initialMediaType?: 'movie' | 'tv';
  onToast?: (message: string) => void;
  /**
   * Visite guidée : force l'affichage de la grille Bitter+ pendant les étapes qui
   * l'expliquent. Sans ça le tuto pointerait des critères que l'utilisateur n'a
   * pas encore déverrouillés en basculant le mode lui-même.
   */
  tourForceBitterPlus?: boolean;
  /**
   * Film déjà présent dans l'espace, que l'on vient seulement noter.
   *
   * Distinct de `initialData`, qui déclenche le mode édition d'un film personnel :
   * ici la ligne `shared_movies` existe déjà, il ne faut surtout pas la recréer,
   * seulement publier le verdict dessus.
   */
  sharedMovieToRate?: {
    id: string;
    title: string;
    director?: string;
    year?: number;
    genre?: string;
    poster_url?: string;
    tmdb_id?: number;
    status?: 'watched' | 'watchlist';
    media_type?: 'movie' | 'tv';
    synopsis?: string;
    runtime?: number;
    actors?: string;
    tmdb_rating?: number;
    number_of_seasons?: number;
  } | null;
  /** Verdict déjà donné sur ce film, à restaurer dans la grille. */
  sharedRatingToEdit?: { story: number; visuals: number; acting: number; sound: number; review?: string; adaptive_rating?: AdaptiveRatingData | null } | null;
  /** Abonnement actif : active l'option « inclus dans mon abonnement ». */
  cinemaSubscription?: CinemaSubscription;
  /** Ouvert depuis le + de la barre : affiche la ligne « Autre chose ? » sous la recherche. */
  showShortcuts?: boolean;
  /** Raccourcis qui quittent la modale : App la ferme puis lance l'action. */
  onShortcut?: (kind: 'series' | 'movie' | 'ticket' | 'scan') => void;
  /** Ouvert par « Dicter un avis » : met l'avis en avant dès que le film est choisi. */
  focusReview?: boolean;
  /**
   * Film déjà noté, ouvert pour son avis seul (« Dicter » ou « Écrire » sous sa
   * note) : seule la tuile « Ton avis » s'affiche, dépliée ; « Changer ma note »
   * rend le formulaire entier. Ignoré hors modification.
   */
  reviewOnly?: 'dictate' | 'write';
  /** Ton cinéma : la séance d'un film encore en salle y est devinée. */
  favoriteCinema?: FavoriteCinema;
  /**
   * La séance au moment d'enregistrer : confirmée, App la range dans le
   * calendrier ; ignorée (`ask`), App la repose une fois, juste après.
   */
  onSeance?: (choice: SeanceChoice, film: { title: string; tmdbId?: number; posterUrl?: string; runtime?: number }) => void;
  /**
   * Zest : les notes dites à la voix (par famille de critères) et l'avis,
   * posés dans la grille une fois ce film chargé. Rien n'est enregistré avant
   * le bouton habituel ; un critère non dit reste à noter, comme le critère du genre.
   */
  prefill?: ZestPrefill | null;
}

export interface ZestPrefill {
  tmdbId: number;
  families: Partial<Record<CriterionFamily, number>>;
  comment?: string;
}

/** La sortie en salle en France (TMDB, type 3), sinon la première sortie française connue. */
function frenchRelease(data: { release_dates?: { results?: { iso_3166_1: string; release_dates: { type: number; release_date: string }[] }[] } }): string | undefined {
  const fr = data.release_dates?.results?.find((r) => r.iso_3166_1 === 'FR')?.release_dates ?? [];
  const pick = fr.filter((d) => d.type === 3).concat(fr.filter((d) => d.type === 2), fr)[0];
  return pick?.release_date?.slice(0, 10) || undefined;
}

const INITIAL_VIBE: VibeCriteria = { story: 5, emotion: 5, fun: 5, visual: 5, tension: 5 };
const INITIAL_QUALITY: QualityMetrics = { scenario: 5, acting: 5, visual: 5, sound: 5 };

const INITIAL_FORM_STATE: MovieFormData = {
  title: '',
  director: '',
  actors: '',
  year: new Date().getFullYear(),
  genre: GENRES[0],
  ratings: { story: 5, visuals: 5, acting: 5, sound: 5 },
  review: '',
  comment: '',
  theme: 'black',
  posterUrl: '',
  status: 'watched',
  dateWatched: Date.now(),
  smartphoneFactor: 0,
  vibe: INITIAL_VIBE,
  qualityMetrics: INITIAL_QUALITY,
  hype: 5,
  pacing: undefined,
  mediaType: 'movie',
  numberOfSeasons: 0,
  tmdbRating: 0,
  runtime: 0,
};

const RatingStepper: React.FC<{
  label: string;
  value: number;
  onChange: (val: number) => void;
  isBitter?: boolean;
}> = ({ label, value, onChange, isBitter }) => {
  const isHigh = value >= 7;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value.replace(',', '.'));
    if (!isNaN(val)) onChange(Math.min(10, Math.max(0, val)));
    else if (e.target.value === '') onChange(0);
  };

  return (
    <div
      className={`bg-white dark:bg-[#1a1a1a] rounded-[1.5rem] p-3 border transition-all hover:border-stone-200 dark:hover:border-white/20 flex flex-col h-full shadow-sm border-stone-100 dark:border-white/10`}
    >
      <div className="flex justify-between items-center mb-2">
        <span className="text-[8px] font-black text-stone-400 dark:text-stone-600 uppercase tracking-widest leading-none truncate pr-1">
          {label}
        </span>
        <div
          className={`w-1.5 h-1.5 rounded-full transition-all duration-500 shrink-0 ${isHigh ? (isBitter ? 'bg-bitter-lime' : 'bg-forest dark:bg-lime-500') : 'bg-stone-200 dark:bg-stone-800'}`}
        />
      </div>

      <div className="flex items-center justify-between gap-1 flex-1 min-h-[48px]">
        <button
          type="button"
          onClick={() => {
            haptics.soft();
            onChange(Math.max(0, value - 0.5));
          }}
          className="w-8 h-8 rounded-xl bg-stone-50 dark:bg-[#161616] border border-stone-200 dark:border-white/5 flex items-center justify-center active:scale-90 transition-all shadow-sm shrink-0"
        >
          <Minus size={12} strokeWidth={3} className="text-charcoal dark:text-white" />
        </button>
        <div className="flex-1 flex justify-center items-center overflow-hidden">
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            max="10"
            value={value === 0 ? '' : value}
            placeholder="0"
            onChange={handleInputChange}
            className="w-full text-center text-2xl font-black tracking-tighter text-charcoal dark:text-white bg-transparent outline-none py-0 appearance-none border-none ring-0 focus:ring-0"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            haptics.soft();
            onChange(Math.min(10, value + 0.5));
          }}
          className={`w-8 h-8 rounded-xl flex items-center justify-center active:scale-90 transition-all shadow-md shrink-0 ${isBitter ? 'bg-bitter-lime text-charcoal' : 'bg-forest dark:bg-lime-500 text-white'}`}
        >
          <Plus size={12} strokeWidth={3} />
        </button>
      </div>
    </div>
  );
};

const AddMovieModal: React.FC<AddMovieModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  initialDataIsDraft = false,
  tmdbIdToLoad,
  initialStatus = 'watched',
  initialWatchedDay,
  sharedSpace,
  currentUserId,
  onSharedMovieAdded,
  initialMediaType = 'movie',
  onToast,
  tourForceBitterPlus,
  sharedMovieToRate,
  sharedRatingToEdit,
  cinemaSubscription,
  showShortcuts = false,
  onShortcut,
  focusReview = false,
  reviewOnly,
  favoriteCinema,
  onSeance,
  prefill,
}) => {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('addMovie.newVerdict'));
  const [formData, setFormData] = useState<MovieFormData>(INITIAL_FORM_STATE);
  /**
   * « Vu » (on note), « À voir » (on range), et pour une série « En cours » :
   * on dit où on en est, sans note, et elle entre dans « À suivre ».
   */
  const [mode, setMode] = useState<MovieStatus | 'watching'>(initialStatus);
  /** « En cours » : on commence au premier épisode, ou on reprend après le dernier vu. */
  const [seriesStart, setSeriesStart] = useState<'fresh' | 'resume'>('fresh');
  const [lastSeen, setLastSeen] = useState<EpisodePosition | null>(null);
  const [seriesDetails, setSeriesDetails] = useState<TmdbSeriesDetails | null>(null);
  // Bitter+ est le parcours naturel ; la notation Bitter reste un raccourci volontaire.
  const [useBitterPlus, setUseBitterPlus] = useState(true);
  const [profileId, setProfileId] = useState<RatingProfileId>('standard');
  const [criteriaValues, setCriteriaValues] = useState<Record<string, number>>({});
  /** Critères mis « Sans objet » : hors de la note, de la story et des stats. */
  const [skippedKeys, setSkippedKeys] = useState<string[]>([]);
  const [quickRating, setQuickRating] = useState<number | null>(null);
  const [emotionalImprints, setEmotionalImprints] = useState<EmotionalImprint[]>([]);
  const [customWeights, setCustomWeights] = useState<Record<string, number>>({ ...DEFAULT_CUSTOM_WEIGHTS });
  const [profileManuallySet, setProfileManuallySet] = useState(false);
  /**
   * Le profil d'une note rouverte, posé avant toute détection par genre.
   *
   * `profileManuallySet` ne suffit pas à protéger la restauration : l'effet de
   * détection tourne dans le même rendu que celui qui restaure, avec l'état
   * d'avant l'ouverture — profil « non choisi » et genre du formulaire
   * précédent. Sa mise à jour passait après la restauration et l'écrasait :
   * un film noté en Drame se rouvrait en Action, son critère propre perdu. Un
   * ref est lu tel qu'il vient d'être écrit, lui.
   */
  const restoredProfileRef = useRef<RatingProfileId | null>(null);
  const [showProfilePicker, setShowProfilePicker] = useState(false);
  /** Contexte de la séance, facultatif : ne bloque jamais l'enregistrement. */
  const [viewingContext, setViewingContext] = useState<ViewingContext | undefined>();
  /** « Ta séance » d'un film encore en salle (voir SeanceCard). */
  const [seance, setSeance] = useState<SeanceChoice>(() => initialSeance(cinemaSubscription, favoriteCinema));
  // Un autre film, ou la fenêtre rouverte : la devinette repart de zéro.
  useEffect(() => {
    setSeance(initialSeance(cinemaSubscription, favoriteCinema));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, formData.tmdbId]);
  /**
   * Publication dans le fil des espaces. Coché par défaut, comme le réglage global :
   * la retenue porte presque toujours sur un titre précis, pas sur l'habitude.
   */
  const [shareToFeed, setShareToFeed] = useState(true);
  const [searchResults, setSearchResults] = useState<TMDBSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isEditMode = !!initialData && !initialDataIsDraft;
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [searchType, setSearchType] = useState<'movie' | 'tv'>('movie');
  /** « En cours » n'a de sens qu'à l'ajout d'une série entière, hors espace partagé. */
  const canStartSeries =
    searchType === 'tv' &&
    !isEditMode &&
    !sharedSpace &&
    !sharedMovieToRate &&
    initialData?.seasonNumber == null;
  const skipSearchRef = useRef(false);
  /**
   * Le titre posé par le choix d'un résultat. Il ne doit pas relancer de
   * recherche, même quand le drapeau ci-dessus a déjà été consommé par un autre
   * changement : ouvrir une série depuis Explorer bascule aussi le type, et la
   * liste de résultats se rouvrait alors par-dessus le formulaire.
   */
  const selectedTitleRef = useRef<string | null>(null);
  const searchTimeoutRef = useRef<number | null>(null);
  /** Le profil affiché vient de la démo du tuto et doit être rendu à la détection auto. */
  const tourPreviewRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  /**
   * « Dicter un avis » choisi dans « Autre chose ? » : même effet que la prop
   * `focusReview`, mais décidé dans la modale, donc oublié à la fermeture.
   */
  const [reviewFocus, setReviewFocus] = useState(false);
  /** L'avis seul est affiché ; « Changer ma note » repasse au formulaire entier. */
  const [reviewOnlyView, setReviewOnlyView] = useState(!!reviewOnly);
  /** Sans dictée possible, ni pastille « Dicter un avis » ni promesse d'un micro. */
  const dictationAvailable = useMemo(() => canDictate(), []);
  const opinionRef = useRef<HTMLDetailsElement>(null);
  /** Le défilement vers l'avis ne se fait qu'une fois par ouverture : ensuite, la main est à l'utilisateur. */
  const reviewScrolledRef = useRef(false);
  /** Le rappel « maintiens le + » s'efface dès que le geste est connu, même modale ouverte. */
  const [holdLearned, setHoldLearned] = useState(() => readNavDiscovery().learned);
  useEffect(
    () => subscribeNavDiscovery(() => setHoldLearned(readNavDiscovery().learned)),
    []
  );

  useEffect(() => {
    if (isOpen) {
      setQuickRating(null);
      if (initialData) {
        skipSearchRef.current = true;
        setFormData({ ...initialData, comment: initialData.comment || '' });
        setMode(initialData.status || 'watched');
        // Le verdict existant s'ouvre dans Bitter+ pour garder une seule expérience
        // de notation, tout en reprenant ses quatre valeurs historiques.
        setUseBitterPlus(true);
        setShareToFeed(initialData.shareToFeed !== false);
        setSearchType(initialData.mediaType === 'tv' ? 'tv' : 'movie');
        // Restore adaptive rating state when editing
        if (initialData.adaptiveRating) {
          // « standard_legacy » vient de la conversion des premières notes : ce
          // sont les quatre critères à poids égaux, c'est-à-dire « Standard ».
          // Un documentaire noté avant le 14 octobre 2026 garde son ancienne grille.
          const restoredProfile: RatingProfileId =
            resolveStoredProfileId(
              initialData.adaptiveRating.profile.id,
              initialData.adaptiveRating.criteria,
              initialData.adaptiveRating.profile.version,
              initialData.adaptiveRating.skipped
            ) ?? 'standard';
          restoredProfileRef.current = restoredProfile;
          setSkippedKeys(initialData.adaptiveRating.skipped ?? []);
          // Une note posée en Bitter à quatre critères se rouvre comme telle.
          if (initialData.adaptiveRating.mode === 'simple') setUseBitterPlus(false);
          setProfileId(restoredProfile);
          setProfileManuallySet(true);
          const values: Record<string, number> = {};
          for (const c of initialData.adaptiveRating.criteria) values[c.key] = c.value;
          setCriteriaValues(values);
          setEmotionalImprints(initialData.adaptiveRating.imprints ?? []);
          // Restore custom weights from stored criteria when the saved profile is custom
          if (restoredProfile === 'custom') {
            const weights: Record<string, number> = { ...DEFAULT_CUSTOM_WEIGHTS };
            for (const c of initialData.adaptiveRating.criteria) weights[c.key] = c.weight;
            setCustomWeights(weights);
          } else {
            setCustomWeights({ ...DEFAULT_CUSTOM_WEIGHTS });
          }
        } else {
          /**
           * Une note posée avant Bitter+ : quatre critères, moyenne simple.
           *
           * « Standard » est exactement cette grille — quatre critères à poids
           * égaux, sans critère propre au genre. La rouvrir dans le profil du
           * genre ajoutait un cinquième critère jamais noté et changeait la
           * note sans que rien n'ait été touché. On garde donc la grille d'origine ;
           * changer de profil reste possible, mais c'est un choix.
           *
           * Un brouillon de saison ou un film « à voir » qu'on marque vu n'a pas
           * encore de note : pour eux, la détection par genre reste la bonne.
           */
          const r = initialData.ratings;
          const alreadyRated =
            !initialDataIsDraft && !!r && r.story + r.visuals + r.acting + r.sound > 0;
          const profile: RatingProfileId = alreadyRated
            ? 'standard'
            : detectRatingProfile(initialData.genre, initialData.mediaType);
          restoredProfileRef.current = alreadyRated ? profile : null;
          setProfileId(profile);
          setProfileManuallySet(alreadyRated);
          setSkippedKeys([]);
          setCustomWeights({ ...DEFAULT_CUSTOM_WEIGHTS });
          // Seed values from existing qualityMetrics/ratings
          const qm = initialData.qualityMetrics;
          setCriteriaValues(initialDataIsDraft ? {} : {
            scenario: qm?.scenario ?? initialData.ratings.story,
            image: qm?.visual ?? initialData.ratings.visuals,
            interpretation: qm?.acting ?? initialData.ratings.acting,
            sound: qm?.sound ?? initialData.ratings.sound,
          });
          setEmotionalImprints([]);
        }
        if (initialWatchedDay) setSelectedDate(initialWatchedDay);
        // Un film de la liste n'a pas encore été vu : la date qu'il porte parfois
        // est celle de son ajout. On note donc pour aujourd'hui.
        else if (initialData.dateWatched && (initialData.status !== 'watchlist' || initialData.mediaType === 'tv'))
          setSelectedDate(new Date(initialData.dateWatched).toISOString().split('T')[0]);
        else setSelectedDate(new Date().toISOString().split('T')[0]);
      } else if (tmdbIdToLoad) {
        restoredProfileRef.current = null;
        const type: 'movie' | 'tv' = initialMediaType === 'tv' ? 'tv' : 'movie';
        setSearchType(type);
        handleSelectTMDBMovie(tmdbIdToLoad, type);
        setMode(initialStatus === 'watching' && type !== 'tv' ? 'watched' : initialStatus);
        setSelectedDate(initialWatchedDay ?? new Date().toISOString().split('T')[0]);
        setEmotionalImprints([]);
        setSkippedKeys([]);
      } else {
        // Ajout à vide : la recherche s'ouvre dans la partie d'où l'on vient.
        // C'était figé sur « movie », donc le « + » du mode Séries proposait
        // quand même des films.
        const freshType: 'movie' | 'tv' = initialMediaType === 'tv' ? 'tv' : 'movie';
        skipSearchRef.current = false;
        selectedTitleRef.current = null;
        setFormData({ ...INITIAL_FORM_STATE, mediaType: freshType });
        setMode(initialStatus === 'watching' && freshType !== 'tv' ? 'watched' : initialStatus);
        setSearchResults([]);
        setShowResults(false);
        setSearchType(freshType);
        setSelectedDate(initialWatchedDay ?? new Date().toISOString().split('T')[0]);
        restoredProfileRef.current = null;
        setProfileId('standard');
        setProfileManuallySet(false);
        setCriteriaValues({});
        setSkippedKeys([]);
        setCustomWeights({ ...DEFAULT_CUSTOM_WEIGHTS });
        setUseBitterPlus(true);
        setQuickRating(null);
        setEmotionalImprints([]);
        setViewingContext(undefined);
      }
    }
  }, [isOpen, initialData, tmdbIdToLoad, initialStatus, initialMediaType, initialWatchedDay]);

  /**
   * Zest : ce qui a été dit à la voix rejoint la grille une fois le film
   * chargé, puis à chaque changement de grille (le genre détecté après coup en
   * change les clés). Ce qui a été dit l'emporte sur une note déjà enregistrée ;
   * l'avis n'est posé qu'une fois par ouverture.
   */
  const prefillProfilesRef = useRef<Set<string>>(new Set());
  const prefillCommentRef = useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    prefillProfilesRef.current = new Set();
    prefillCommentRef.current = false;
  }, [isOpen, prefill]);
  useEffect(() => {
    if (!isOpen || !prefill || formData.tmdbId !== prefill.tmdbId) return;
    if (!prefillProfilesRef.current.has(profileId)) {
      prefillProfilesRef.current.add(profileId);
      const values: Record<string, number> = {};
      for (const criterion of buildCriteriaForProfile(profileId, undefined, customWeights)) {
        const family = criterionFamily(criterion.key);
        const value = family ? prefill.families[family] : undefined;
        if (value != null) values[criterion.key] = value;
      }
      if (Object.keys(values).length) setCriteriaValues((prev) => ({ ...prev, ...values }));
    }
    if (!prefillCommentRef.current && prefill.comment) {
      prefillCommentRef.current = true;
      setFormData((prev) => ({ ...prev, comment: prefill.comment }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefill, formData.tmdbId, profileId]);

  useEffect(() => {
    if (!isOpen) return;
    setSeriesStart('fresh');
    setLastSeen(null);
    setReviewFocus(false);
    setReviewOnlyView(!!reviewOnly);
    reviewScrolledRef.current = false;
    setHoldLearned(readNavDiscovery().learned);
  }, [isOpen]);

  /**
   * Ouvert pour dicter un avis : dès que le film est choisi, « Ton avis » se
   * déplie et vient au centre, le micro désigné. L'enregistrement attend le
   * geste de l'utilisateur (iOS refuse d'ouvrir le micro sans lui).
   */
  const reviewView = reviewOnlyView && isEditMode && mode === 'watched';
  const highlightReview =
    ((focusReview || reviewFocus) && mode === 'watched' && formData.tmdbId != null) || reviewView;
  useEffect(() => {
    if (!isOpen || !highlightReview || reviewScrolledRef.current) return;
    const details = opinionRef.current;
    if (!details) return;
    reviewScrolledRef.current = true;
    details.open = true;
    // Avis seul : il est déjà en haut, sous l'affiche et la note.
    if (reviewView) return;
    const motion = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Une image plus tard : le contenu du <details> vient d'être déplié et le
    // formulaire de notation finit de s'afficher, la position n'est juste qu'après.
    const frame = window.requestAnimationFrame(() => {
      details.scrollIntoView({ block: 'center', behavior: motion ? 'smooth' : 'auto' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, highlightReview]);

  useEffect(() => {
    setSeriesDetails(null);
    setLastSeen(null);
    if (mode !== 'watching' || formData.mediaType !== 'tv' || formData.tmdbId == null) return;
    let active = true;
    getSeriesDetails(formData.tmdbId)
      .catch(() => null)
      .then((details) => active && setSeriesDetails(details));
    return () => {
      active = false;
    };
  }, [mode, formData.mediaType, formData.tmdbId]);

  // Déclaré après l'effet de réinitialisation pour passer en dernier : à l'ouverture,
  // celui-ci remet useBitterPlus à false, celui-là le rallume si le tuto l'exige.
  useEffect(() => {
    if (tourForceBitterPlus) {
      setUseBitterPlus(true);
      // Sans film saisi, le profil détecté est « Standard » : poids tous égaux, aucun
      // critère renforcé, aucun critère spécifique — précisément ce que le tuto doit
      // montrer. On affiche donc la grille d'une comédie, seul profil où les quatre
      // niveaux de poids sont représentés. `profileManuallySet` empêche la détection
      // par genre de la réécraser pendant l'explication.
      if (!formData.title.trim()) {
        tourPreviewRef.current = true;
        setProfileManuallySet(true);
        setProfileId('comedy');
      }
      return;
    }

    // Fin des étapes Bitter+ : on rend la main à la détection par genre, sinon le
    // profil « Comédie » de démonstration resterait collé au film que l'utilisateur
    // va saisir juste après (le tuto se joue dans une modale qui reste ouverte).
    if (tourPreviewRef.current) {
      tourPreviewRef.current = false;
      setProfileManuallySet(false);
    }
    // formData.title est lu au moment du basculement uniquement : l'ajouter en
    // dépendance replacerait le profil à chaque frappe de l'utilisateur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourForceBitterPlus, isOpen]);

  /**
   * Dans un espace partagé, Bitter+ est imposé.
   *
   * Le verdict d'un groupe n'a de sens que si tous ses membres notent sur la même
   * base : mélanger une moyenne brute et une note pondérée produirait un classement
   * que personne ne pourrait interpréter. Le sélecteur de mode est masqué en
   * conséquence, plutôt que présenté puis ignoré.
   */
  useEffect(() => {
    if (isOpen && sharedSpace) setUseBitterPlus(true);
  }, [isOpen, sharedSpace]);

  /**
   * Notation d'un film déjà présent dans l'espace : on remplit le formulaire avec
   * ce que la ligne partagée sait du film, et on restaure le verdict précédent
   * s'il existe, pour que « modifier mon verdict » reparte de la note affichée.
   */
  useEffect(() => {
    if (!isOpen || !sharedMovieToRate) return;

    skipSearchRef.current = true;
    setMode('watched');
    setFormData((prev) => ({
      ...prev,
      title: sharedMovieToRate.title ?? '',
      director: sharedMovieToRate.director ?? '',
      year: sharedMovieToRate.year ?? new Date().getFullYear(),
      genre: sharedMovieToRate.genre ?? '',
      posterUrl: sharedMovieToRate.poster_url ?? undefined,
      tmdbId: sharedMovieToRate.tmdb_id ?? undefined,
      // Le verdict rejoint aussi la collection personnelle : il faut que la
      // fiche y arrive complète, et sous le bon type. Sans `mediaType`, une
      // série notée dans l'espace serait rangée parmi les films.
      mediaType: sharedMovieToRate.media_type === 'tv' ? 'tv' : 'movie',
      review: sharedMovieToRate.synopsis ?? prev.review,
      runtime: sharedMovieToRate.runtime ?? prev.runtime,
      actors: sharedMovieToRate.actors ?? prev.actors,
      tmdbRating: sharedMovieToRate.tmdb_rating ?? prev.tmdbRating,
      numberOfSeasons: sharedMovieToRate.number_of_seasons ?? prev.numberOfSeasons,
      comment: sharedRatingToEdit?.review ?? '',
    }));

    const adaptive = sharedRatingToEdit?.adaptive_rating;
    setEmotionalImprints(adaptive?.imprints ?? []);
    if (adaptive?.criteria?.length) {
      const values: Record<string, number> = {};
      for (const c of adaptive.criteria) values[c.key] = c.value;
      setCriteriaValues(values);
      setSkippedKeys(adaptive.skipped ?? []);
      const restored = resolveStoredProfileId(adaptive.profile?.id, adaptive.criteria, adaptive.profile?.version, adaptive.skipped);
      if (restored) {
        restoredProfileRef.current = restored;
        setProfileId(restored);
        setProfileManuallySet(true);
      }
    } else if (sharedRatingToEdit) {
      // Verdict antérieur à l'unification : quatre critères bruts, que l'on verse
      // dans les quatre entrées correspondantes de la grille.
      setCriteriaValues({
        scenario: Number(sharedRatingToEdit.story),
        image: Number(sharedRatingToEdit.visuals),
        interpretation: Number(sharedRatingToEdit.acting),
        sound: Number(sharedRatingToEdit.sound),
      });
      // Même raison que pour une note personnelle d'avant Bitter+ : sa grille,
      // c'est « Standard ».
      restoredProfileRef.current = 'standard';
      setProfileId('standard');
      setProfileManuallySet(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sharedMovieToRate?.id]);

  // Auto-detect profile from genre unless user manually overrode it
  useEffect(() => {
    if (profileManuallySet || restoredProfileRef.current) return;
    const detected = detectRatingProfile(formData.genre, formData.mediaType);
    setProfileId((prev) => (prev === detected ? prev : detected));
  }, [formData.genre, formData.mediaType, profileManuallySet]);

  useEffect(() => {
    if (!isOpen) return;
    if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }
    if (selectedTitleRef.current != null && formData.title === selectedTitleRef.current) return;
    if (formData.title.trim().length < 2) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }
    searchTimeoutRef.current = window.setTimeout(() => {
      searchTMDB(formData.title);
    }, 300);
    return () => {
      if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    };
  }, [formData.title, searchType]);

  const searchTMDB = async (query: string) => {
    setIsSearching(true);
    setShowResults(true);
    try {
      const endpoint = searchType === 'tv' ? 'search/tv' : 'search/movie';
      const res = await fetch(
        `${TMDB_BASE_URL}/${endpoint}?api_key=${TMDB_API_KEY}&language=fr-FR&region=FR&query=${encodeURIComponent(query)}&page=1`
      );
      const data = await res.json();
      const normalizedResults = data.results.map((item: any) => {
        if (searchType === 'tv')
          return { ...item, title: item.name, release_date: item.first_air_date };
        return item;
      });

      // Deduplicate results by ID
      const uniqueResults = Array.from(
        new Map(normalizedResults.map((m: any) => [m.id, m])).values()
      );
      setSearchResults(uniqueResults.slice(0, 5));
    } catch (e) {
      if (import.meta.env.DEV) console.error(e);
      setSearchResults([]);
      onToast?.(t('addMovie.searchError'));
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectTMDBMovie = async (id: number, explicitType?: 'movie' | 'tv') => {
    haptics.medium();
    setIsSearching(true);
    setShowResults(false);
    setSearchResults([]);
    skipSearchRef.current = true;
    const typeToUse: 'movie' | 'tv' = explicitType || searchType;
    try {
      const endpoint = typeToUse === 'tv' ? 'tv' : 'movie';
      const res = await fetch(
        `${TMDB_BASE_URL}/${endpoint}/${id}?api_key=${TMDB_API_KEY}&append_to_response=credits${typeToUse === 'movie' ? ',release_dates' : ''}&language=fr-FR`
      );
      const data = await res.json();
      let director = 'Inconnu';
      if (typeToUse === 'tv') {
        if (data.created_by?.length > 0)
          director = data.created_by.map((c: any) => c.name).join(', ');
      } else {
        director = data.credits?.crew?.find((c: any) => c.job === 'Director')?.name || 'Inconnu';
      }
      const genre = data.genres?.[0]?.name || GENRES[0];
      selectedTitleRef.current = (typeToUse === 'tv' ? data.name : data.title) ?? null;
      const yearStr = typeToUse === 'tv' ? data.first_air_date : data.release_date;
      const year = yearStr ? parseInt(yearStr.split('-')[0]) : new Date().getFullYear();
      setFormData((prev) => ({
        ...prev,
        title: typeToUse === 'tv' ? data.name : data.title,
        tmdbId: data.id,
        year,
        director,
        posterUrl: data.poster_path ? `${TMDB_IMAGE_URL}${data.poster_path}` : '',
        review: data.overview || '',
        genre,
        mediaType: typeToUse,
        numberOfSeasons: typeToUse === 'tv' ? data.number_of_seasons : undefined,
        tmdbRating: data.vote_average ? Number(data.vote_average.toFixed(1)) : 0,
        runtime: data.runtime || 0,
        releaseDate: typeToUse === 'movie' ? frenchRelease(data) ?? (data.release_date || undefined) : undefined,
      }));
    } catch (e) {
      if (import.meta.env.DEV) console.error(e);
    }
    setIsSearching(false);
    setShowResults(false);
  };

  const adaptiveCriteria: AdaptiveRatingCriterion[] = buildCriteriaForProfile(
    profileId,
    criteriaValues,
    customWeights
  );
  /** Le critère du genre ne s'écarte jamais, même si une ancienne liste le contenait. */
  const isSkipped = (c: AdaptiveRatingCriterion) => c.group !== 'specific' && skippedKeys.includes(c.key);
  const ratedAdaptiveCriteria = adaptiveCriteria.filter((c) => !isSkipped(c));
  const adaptiveWeightedRating = calculateWeightedRating(ratedAdaptiveCriteria);

  // Bitter (simple) : quatre critères à poids égaux, moyenne simple. Ceux d'un
  // documentaire ou d'un spectacle sont pris dans sa propre grille.
  const bitterCriteria: AdaptiveRatingCriterion[] = buildSimpleCriteria(profileId, criteriaValues);
  const ratedBitterCriteria = bitterCriteria.filter((c) => !isSkipped(c));
  const bitterFinalRating =
    ratedBitterCriteria.length === 0
      ? 0
      : Math.round(
          (ratedBitterCriteria.reduce((s, c) => s + c.value, 0) / ratedBitterCriteria.length) * 10
        ) / 10;
  const activeRatingCriteria = useBitterPlus ? ratedAdaptiveCriteria : ratedBitterCriteria;
  const isRatingReady =
    mode === 'watchlist' ||
    (activeRatingCriteria.length > 0 &&
      activeRatingCriteria.every((criterion) => criteriaValues[criterion.key] != null));
  const skipControl = {
    skippedKeys,
    onToggleSkip: (key: string) =>
      setSkippedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])),
  };

  /**
   * La bande originale, glissée dans la carte « Sonore » : un film seulement,
   * reconnu par TMDB. Elle n'entre pas dans la note ; l'avis rejoint les tags.
   */
  const soundtrackTmdbId =
    formData.mediaType !== 'tv' && formData.seasonNumber == null ? formData.tmdbId : undefined;
  const soundtrackExtra = (key: string) =>
    key === 'sound' && soundtrackTmdbId != null ? (
      <SoundtrackRatingPanel
        tmdbId={soundtrackTmdbId}
        title={formData.title}
        tags={formData.tags}
        onTagsChange={(tags) => setFormData((prev) => ({ ...prev, tags }))}
      />
    ) : null;

  /**
   * Ce que la note dit, pour les amorces d'avis.
   *
   * Conditionné à `criteriaValues` : tant que rien n'a été touché, les critères
   * existent déjà avec leur valeur par défaut, et proposer des amorces à partir
   * de notes que personne n'a posées reviendrait à commenter un film à sa place.
   */
  const reviewCriteria = useMemo(() => {
    if (mode !== 'watched') return [];
    const source = useBitterPlus ? ratedAdaptiveCriteria : ratedBitterCriteria;

    if (source.length === 0) return [];

    // Un critère jamais touché vaut 5 par défaut — une note que personne n'a
    // posée. Tant qu'il en reste un, la grille décrit un film que son spectateur
    // n'a pas fini de juger, et en tirer des amorces reviendrait à commenter à
    // sa place. On attend donc que tous aient été réglés.
    //
    // Une note déjà enregistrée échappe à cette attente : elle est complète par
    // construction, puisqu'elle a été validée. Exiger la même couverture de clés
    // à la réouverture bloquerait les films dont la grille a changé de profil
    // depuis — c'est-à-dire précisément les plus anciens, ceux qui attendent un
    // avis depuis le plus longtemps.
    const alreadyRated = !!initialData && !initialDataIsDraft && initialData.status !== 'watchlist';
    if (!alreadyRated && !source.every((c) => criteriaValues[c.key] != null)) return [];

    return source.map((c) => ({ label: c.label, value: c.value }));
  }, [mode, criteriaValues, useBitterPlus, ratedAdaptiveCriteria, ratedBitterCriteria, initialData]);

  const setCustomWeight = (key: string, weight: number) => {
    haptics.soft();
    setCustomWeights((prev) => ({ ...prev, [key]: weight }));
  };

  const setCriterionValue = (key: string, value: number) => {
    setQuickRating(null);
    setCriteriaValues((prev) => ({ ...prev, [key]: Math.min(10, Math.max(0, value)) }));
  };

  const applyQuickRating = (value: number) => {
    haptics.soft();
    setQuickRating(value);
    setCriteriaValues(
      Object.fromEntries(adaptiveCriteria.map((criterion) => [criterion.key, value]))
    );
  };

  const handleSelectProfile = (id: RatingProfileId) => {
    haptics.soft();
    setProfileId(id);
    if (quickRating != null) {
      setCriteriaValues(
        Object.fromEntries(
          buildCriteriaForProfile(id, undefined, id === 'custom' ? customWeights : undefined).map(
            (criterion) => [criterion.key, quickRating]
          )
        )
      );
    }
    setProfileManuallySet(true);
    setShowProfilePicker(false);
  };

  const handleSubmit = async () => {
    if (isSaving || !formData.title.trim()) return;
    haptics.medium();
    setIsSaving(true);

    /* Une série commencée : pas de verdict, une place. Elle reste « à voir »
       dans la collection tant qu'elle n'est pas notée, et c'est sa progression
       qui la fait entrer dans « À suivre ». */
    if (mode === 'watching') {
      if (!seriesDetails) {
        setIsSaving(false);
        return;
      }
      const ended =
        seriesDetails.productionStatus === 'Ended' || seriesDetails.productionStatus === 'Canceled';
      onSave({
        ...formData,
        status: 'watchlist',
        ratings: { story: 0, visuals: 0, acting: 0, sound: 0 },
        dateWatched: undefined,
        adaptiveRating: undefined,
        tvProgress: progressFromLastSeen(
          undefined,
          seriesStart === 'resume' ? lastSeen : null,
          seriesDetails.seasons,
          { ended }
        ),
        shareToFeed,
      });
      haptics.success();
      setIsSaving(false);
      return;
    }

    const isWatchlist = mode === 'watchlist';

    let finalAdaptiveRating: AdaptiveRatingData | undefined;
    let finalRatings;
    let finalQualityMetrics = formData.qualityMetrics;

    if (isWatchlist) {
      finalRatings = { story: 0, visuals: 0, acting: 0, sound: 0 };
    } else if (useBitterPlus) {
      // Bitter+ : full adaptive rating with profile, weights, specific criterion.
      const profile = getRatingProfile(profileId);
      const legacyAvg =
        ratedAdaptiveCriteria.length > 0
          ? Math.round(
              (ratedAdaptiveCriteria.reduce((s, c) => s + c.value, 0) / ratedAdaptiveCriteria.length) * 10
            ) / 10
          : 0;
      const skipped = adaptiveCriteria.filter(isSkipped).map((c) => c.key);
      finalAdaptiveRating = {
        profile: { id: profile.id, label: profile.label, version: ADAPTIVE_RATING_VERSION },
        criteria: ratedAdaptiveCriteria,
        weightedRating: adaptiveWeightedRating,
        legacyRating: legacyAvg,
        imprints: emotionalImprints.length > 0 ? emotionalImprints : undefined,
        ...(skipped.length > 0 ? { skipped } : {}),
      };
      // Par famille : « Le propos » d'un documentaire tient le rôle du scénario.
      const scenario = familyValue(ratedAdaptiveCriteria, 'scenario') ?? adaptiveWeightedRating;
      const image = familyValue(ratedAdaptiveCriteria, 'image') ?? adaptiveWeightedRating;
      const interpretation = familyValue(ratedAdaptiveCriteria, 'interpretation') ?? adaptiveWeightedRating;
      const sound = familyValue(ratedAdaptiveCriteria, 'sound') ?? adaptiveWeightedRating;
      // Use the weighted rating for the legacy ratings so display helpers reflect it
      finalRatings = {
        story: adaptiveWeightedRating,
        visuals: adaptiveWeightedRating,
        acting: adaptiveWeightedRating,
        sound: adaptiveWeightedRating,
      };
      // Keep qualityMetrics in sync with the 4 base criteria for backward compat
      finalQualityMetrics = { scenario, acting: interpretation, visual: image, sound };
    } else if (
      !isStandardSimpleGrid(profileId) ||
      ratedBitterCriteria.length < bitterCriteria.length
    ) {
      // Bitter sur une grille propre (documentaire, spectacle) ou avec un critère
      // écarté : les quatre colonnes ne savent dire ni « Le propos » ni « pas
      // noté ». La note détaillée garde les vrais critères, marquée « simple »
      // pour se rouvrir en Bitter.
      const profile = getRatingProfile(profileId);
      const skipped = bitterCriteria.filter(isSkipped).map((c) => c.key);
      finalAdaptiveRating = {
        profile: { id: profile.id, label: profile.label, version: ADAPTIVE_RATING_VERSION },
        criteria: ratedBitterCriteria,
        weightedRating: bitterFinalRating,
        mode: 'simple',
        ...(skipped.length > 0 ? { skipped } : {}),
      };
      finalRatings = {
        story: bitterFinalRating,
        visuals: bitterFinalRating,
        acting: bitterFinalRating,
        sound: bitterFinalRating,
      };
      finalQualityMetrics = {
        scenario: familyValue(ratedBitterCriteria, 'scenario') ?? bitterFinalRating,
        visual: familyValue(ratedBitterCriteria, 'image') ?? bitterFinalRating,
        acting: familyValue(ratedBitterCriteria, 'interpretation') ?? bitterFinalRating,
        sound: familyValue(ratedBitterCriteria, 'sound') ?? bitterFinalRating,
      };
    } else {
      // Bitter : 4 base criteria, simple average. No adaptiveRating, no profile.
      finalRatings = {
        story: criteriaValues.scenario ?? 5,
        visuals: criteriaValues.image ?? 5,
        acting: criteriaValues.interpretation ?? 5,
        sound: criteriaValues.sound ?? 5,
      };
      finalAdaptiveRating = undefined;
    }
    const finalDateWatched = isWatchlist ? undefined : new Date(selectedDate).getTime();
    /** Ce que reçoit la collection personnelle, d'où que vienne le geste. */
    const personalEntry: MovieFormData = {
      ...formData,
      status: mode === 'watching' ? 'watchlist' : mode,
      ratings: finalRatings,
      dateWatched: finalDateWatched,
      qualityMetrics: finalQualityMetrics,
      adaptiveRating: finalAdaptiveRating,
      shareToFeed,
    };
    // Film déjà dans l'espace : on ne touche pas à `shared_movies`, on publie
    // seulement le verdict. Le recréer produirait une seconde ligne pour le même film.
    if (sharedMovieToRate && currentUserId) {
      try {
        const published = await upsertMovieRating(sharedMovieToRate.id, currentUserId, {
          story: finalRatings.story,
          visuals: finalRatings.visuals,
          acting: finalRatings.acting,
          sound: finalRatings.sound,
          // `formData.review` porte le synopsis TMDB, pre-rempli a la selection
          // du film. L'avis ecrit par l'utilisateur est dans `comment` : c'est lui
          // que les autres membres doivent lire sous le verdict.
          review: formData.comment?.trim() || undefined,
          adaptive_rating: finalAdaptiveRating,
          rating_mode: finalAdaptiveRating ? 'bitter_plus' : 'bitter',
        });

        if (!published.rating) {
          haptics.error();
          onToast?.(published.error ?? t('shared.ratingError'));
          return;
        }

        /**
         * Poser un verdict, c'est avoir vu le film.
         *
         * Le passage en « vu » était jusqu'ici une action à part, avec sa
         * confirmation, et il fallait l'avoir faite avant de pouvoir noter. Le
         * groupe attendait donc qu'une personne pense à basculer la suggestion
         * pour que les autres puissent dire ce qu'ils en avaient pensé.
         *
         * La bascule suit maintenant la note plutôt que de la précéder. Elle
         * n'est tentée que si le film est encore en attente : la refaire à
         * chaque verdict coûterait une requête pour ne rien changer.
         */
        if (sharedMovieToRate.status === 'watchlist') {
          const moved = await markMovieAsWatched(sharedMovieToRate.id);
          // Un échec ici ne perd rien : le verdict est enregistré, et le film
          // reste dans « à voir » où quelqu'un pourra le basculer à la main.
          if (!moved.ok && import.meta.env.DEV) {
            console.warn('[Espace] Bascule en vu après le verdict :', moved.error);
          }
        }

        // Noter dans un espace, c'est noter : le verdict rejoint l'accueil. App
        // le pose sur la fiche personnelle si le film y est déjà, plutôt que de
        // créer un doublon.
        onSave(personalEntry, contextForSave(viewingContext));
        reportSeance();

        haptics.success();
        onSharedMovieAdded?.();
        onClose();
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (sharedSpace && currentUserId) {
      try {
        const tmdbDetails =
          formData.tmdbId && formData.mediaType !== 'tv'
            ? await getSharedMovieDetails(formData.tmdbId)
            : {};
        const result = await addMovieToSpace(
          sharedSpace.id,
          {
            tmdb_id: formData.tmdbId,
            title: formData.title,
            director: formData.director,
            year: formData.year,
            genre: formData.genre,
            poster_url: formData.posterUrl,
            status: mode,
            media_type: formData.mediaType,
            number_of_seasons: formData.numberOfSeasons,
            ...tmdbDetails,
          },
          currentUserId
        );
        // Il n'y avait pas de `else` ici, et `addMovieToSpace` renvoyait null au
        // lieu de lever : un refus laissait la modale ouverte, le bouton réactivé,
        // et pas un mot à l'écran. Le toast d'erreur était inatteignable.
        if (!result.movie) {
          haptics.error();
          onToast?.(result.error ?? t('addMovie.cannotAddToSpace'));
          return;
        }

        // Le verdict part avec le film, dans la grille Bitter+ imposée ici. Avant,
        // le film arrivait nu et il fallait le renoter ailleurs, sur quatre curseurs
        // bruts et une moyenne non pondérée : deux échelles pour un même film.
        if (!isWatchlist) {
          const published = await upsertMovieRating(result.movie.id, currentUserId, {
            story: finalRatings.story,
            visuals: finalRatings.visuals,
            acting: finalRatings.acting,
            sound: finalRatings.sound,
            // `formData.review` porte le synopsis TMDB, pre-rempli a la selection
          // du film. L'avis ecrit par l'utilisateur est dans `comment` : c'est lui
          // que les autres membres doivent lire sous le verdict.
          review: formData.comment?.trim() || undefined,
            adaptive_rating: finalAdaptiveRating,
            rating_mode: finalAdaptiveRating ? 'bitter_plus' : 'bitter',
          });

          if (!published.rating) {
            haptics.error();
            onToast?.(published.error ?? t('addMovie.cannotAddToSpace'));
          }
        }

        // Le film entre aussi dans la collection personnelle. La branche partagée se
        // terminait par un `return` sec : un film vu en groupe ne comptait ni dans les
        // statistiques, ni dans les économies d'abonnement, et n'existait nulle part
        // ailleurs que dans l'espace.
        onSave(personalEntry, isWatchlist ? undefined : contextForSave(viewingContext));
        if (!isWatchlist) reportSeance();

        haptics.success();
        onSharedMovieAdded?.();
        onClose();
      } catch (err) {
        haptics.error();
        onToast?.(t('addMovie.cannotAddToSpace'));
      } finally {
        setIsSaving(false);
      }
      return;
    }
    onSave(
      {
        ...formData,
        status: mode,
        ratings: finalRatings,
        dateWatched: finalDateWatched,
        qualityMetrics: finalQualityMetrics,
        adaptiveRating: finalAdaptiveRating,
        shareToFeed,
      },
      // Le contexte n'a de sens que pour une séance réellement vue.
      isWatchlist ? undefined : contextForSave(viewingContext)
    );
    if (!isWatchlist) reportSeance();
    haptics.success();
    setIsSaving(false);
  };

  /** La carte « Ta séance » : un film encore en salle, qu'on vient de voir et qu'on ajoute. */
  const showSeance =
    !!onSeance &&
    !isEditMode &&
    mode === 'watched' &&
    (formData.mediaType ?? 'movie') === 'movie' &&
    formData.tmdbId != null &&
    inTheaters(formData.releaseDate, Date.now());
  /** Le contexte enregistré suit la séance répondue ; sans réponse, celui du sélecteur. */
  function contextForSave(base?: ViewingContext): ViewingContext | undefined {
    if (!showSeance) return base;
    if (seance.state === 'home') return { locationType: 'home' };
    if (seance.state !== 'confirmed') return base;
    const pass = seance.payment === 'subscription' && cinemaSubscription?.active;
    return {
      locationType: 'cinema',
      cinemaName: seance.cinemaName,
      cinemaProvider: pass ? cinemaSubscription?.provider : undefined,
      paymentType: seance.payment,
      subscriptionId: pass ? cinemaSubscription?.id : undefined,
    };
  }
  function reportSeance() {
    if (!showSeance || !onSeance) return;
    if (seance.state !== 'confirmed' && seance.state !== 'ask') return;
    onSeance(seance, { title: formData.title, tmdbId: formData.tmdbId, posterUrl: formData.posterUrl, runtime: formData.runtime });
  }

  if (!isOpen) return null;

  return (
    <div {...dialog.props} className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0 bg-charcoal/60 dark:bg-black/80 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
      />
      <div className="bg-cream dark:bg-[#0c0c0c] w-full sm:max-w-md rounded-t-[3.5rem] sm:rounded-[3.5rem] shadow-2xl dark:shadow-black/60 relative z-10 max-h-[92vh] flex flex-col animate-[springSlideUp_0.5s_cubic-bezier(0.175,0.885,0.32,1.1)] border-t dark:border-white/10 sm:border dark:border-white/10 transition-colors will-change-transform">
        <style>{`
          @keyframes springSlideUp {
            0% { transform: translateY(100%) scale(0.95); opacity: 0; }
            50% { transform: translateY(-2%) scale(1.02); opacity: 1; }
            100% { transform: translateY(0) scale(1); opacity: 1; }
          }
        `}</style>

        <div className="flex justify-between items-center p-8 border-b border-black/5 dark:border-white/10 bg-white dark:bg-[#1a1a1a] shrink-0 transition-colors">
          <div className="min-w-0">
            {sharedSpace && (
              <p className="text-[10px] font-black uppercase tracking-widest text-forest dark:text-lime-500 mb-1 truncate">
                {sharedSpace.name}
              </p>
            )}
            <h2 className="text-2xl font-black tracking-tighter truncate text-charcoal dark:text-white">
              {reviewView ? t('addMovie.opinion') : isEditMode ? t('addMovie.edit') : formData.title || t('addMovie.newVerdict')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-3 bg-stone-100 dark:bg-[#161616] text-stone-500 rounded-full active:scale-90 transition-all ml-4 shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 sm:p-8 space-y-8 no-scrollbar flex-1 pb-32">
          <div
            data-tour="add-status"
            className={`${reviewView ? 'hidden' : 'flex'} bg-stone-100 dark:bg-[#161616] p-1.5 rounded-full border border-stone-200/50 dark:border-white/5 transition-colors`}
          >
            <button
              onClick={() => {
                haptics.soft();
                setMode('watched');
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-full text-[10px] font-black uppercase tracking-[0.2em] transition-all ${mode === 'watched' ? 'bg-white dark:bg-[#202020] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
            >
              <Eye size={16} strokeWidth={2.5} /> {t('addMovie.watched')}
            </button>
            {canStartSeries && (
              <button
                onClick={() => {
                  haptics.soft();
                  setMode('watching');
                }}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-full text-[10px] font-black uppercase tracking-[0.2em] transition-all ${mode === 'watching' ? 'bg-white dark:bg-[#202020] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
              >
                <PlayCircle size={16} strokeWidth={2.5} /> {t('addMovie.watching')}
              </button>
            )}
            <button
              onClick={() => {
                haptics.soft();
                setMode('watchlist');
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-full text-[10px] font-black uppercase tracking-[0.2em] transition-all ${mode === 'watchlist' ? 'bg-white dark:bg-[#202020] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
            >
              <Clock size={16} strokeWidth={2.5} /> {t('addMovie.toWatch')}
            </button>
          </div>

          {mode === 'watched' && !reviewView && (
            <div className="bg-stone-50 dark:bg-[#161616] border border-stone-100 dark:border-white/5 rounded-3xl p-4 flex items-center justify-between transition-colors">
              <div className="flex items-center gap-3 text-stone-400 dark:text-stone-600">
                <div className="p-2 bg-white dark:bg-[#202020] rounded-xl shadow-sm">
                  <Calendar size={16} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest">{t('addMovie.viewing')}</span>
              </div>
              <input
                type="date"
                value={selectedDate}
                max={new Date().toISOString().split('T')[0]}
                onChange={(e) => {
                  haptics.soft();
                  setSelectedDate(e.target.value);
                }}
                className="bg-transparent font-black text-sm text-charcoal dark:text-white text-right focus:outline-none uppercase tracking-wide cursor-pointer"
              />
            </div>
          )}

          {isEditMode && (
            <div className="flex gap-4 bg-white dark:bg-[#202020] rounded-[2rem] p-4 border border-stone-100 dark:border-white/10 shadow-sm transition-colors">
              {formData.posterUrl && (
                <div className={`${reviewView ? 'w-14 h-20' : 'w-20 h-28'} rounded-2xl overflow-hidden shrink-0 shadow-md`}>
                  <img
                    src={resizeTmdbImage(formData.posterUrl, 'w342')}
                    alt=""
                    className="w-full h-full object-cover"
                    decoding="async"
                  />
                </div>
              )}
              <div className="flex-1 min-w-0 flex flex-col justify-center">
                <h3 className={`font-black text-lg text-charcoal dark:text-white tracking-tight leading-tight ${reviewView ? 'line-clamp-2' : 'truncate'}`}>
                  {formData.title}
                </h3>
                <p className="text-[10px] font-bold text-stone-400 dark:text-stone-600 uppercase tracking-widest mt-1">
                  {formData.director} • {formData.year}
                </p>
              </div>
              {reviewView && (
                <div className="shrink-0 flex flex-col items-center justify-center gap-1">
                  <span className="text-3xl font-black tracking-tighter text-charcoal dark:text-white tabular-nums">
                    {formatScore(useBitterPlus ? adaptiveWeightedRating : bitterFinalRating, language)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.soft();
                      setReviewOnlyView(false);
                    }}
                    className="text-[10px] font-black text-forest dark:text-bitter-lime underline underline-offset-2"
                  >
                    {t('addMovie.changeRating')}
                  </button>
                </div>
              )}
            </div>
          )}

          {!isEditMode && (
            <div className="space-y-6 relative">
              <div className="group">
                {/* Le type d'œuvre n'est plus un choix ici : il est celui de la
                    partie d'où l'on vient. Ce sélecteur était la dernière porte
                    par laquelle une série pouvait entrer dans la collection de
                    films — et un film dans celle des séries. La bascule en haut
                    de l'application décide, et elle décide seule. */}
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600 mb-3 ml-1 flex items-center gap-2">
                  {searchType === 'tv' ? <Tv size={12} /> : <Film size={12} />}
                  {t(searchType === 'tv' ? 'addMovie.series' : 'addMovie.movies')}
                </p>

                <div className="relative">
                  <input
                    ref={searchInputRef}
                    data-tour="add-search"
                    type="text"
                    className="w-full bg-white dark:bg-[#161616] border-2 border-stone-100 dark:border-white/5 focus:border-charcoal dark:focus:border-white/20 p-5 rounded-2xl font-black text-xl outline-none transition-all shadow-sm pr-12 text-charcoal dark:text-white placeholder:text-stone-300 dark:placeholder:text-stone-700"
                    placeholder={searchType === 'tv' ? t('addMovie.seriesName') : t('addMovie.movieTitle')}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 text-stone-300 dark:text-stone-700">
                    {isSearching ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Search size={20} />
                    )}
                  </div>
                </div>

                {showResults && (
                  <div className="absolute top-full left-0 right-0 z-50 mt-2 bg-white dark:bg-[#1a1a1a] border border-stone-100 dark:border-white/10 rounded-3xl shadow-2xl dark:shadow-black/60 overflow-hidden transition-colors">
                    {searchResults.length > 0
                      ? searchResults.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => handleSelectTMDBMovie(m.id)}
                            className="w-full flex items-center gap-4 p-4 hover:bg-stone-50 dark:hover:bg-[#252525] border-b border-stone-50 dark:border-white/5 last:border-0 transition-colors text-left"
                          >
                            <div className="w-10 h-14 bg-stone-100 dark:bg-[#202020] rounded-lg shrink-0 overflow-hidden">
                              <img
                                src={tmdbImage(m.poster_path, 'w154')}
                                className="w-full h-full object-cover"
                                alt=""
                                loading="lazy"
                                decoding="async"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-black text-sm text-charcoal dark:text-white truncate">
                                {m.title}
                              </p>
                              <p className="text-[10px] font-bold text-stone-400 dark:text-stone-600 uppercase tracking-widest">
                                {m.release_date?.split('-')[0]}
                              </p>
                            </div>
                          </button>
                        ))
                      : !isSearching &&
                        formData.title.trim().length >= 2 && (
                          <div className="p-10 text-center bg-stone-50/50 dark:bg-[#161616]/50 transition-colors">
                            <p className="text-[10px] font-black uppercase text-stone-400 dark:text-stone-700">
                              {t('addMovie.noResults')}
                            </p>
                          </div>
                        )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* « Autre chose ? » : ouvert par le +, on peut encore changer d'idée
              sans refermer pour chercher le bon bouton. Seulement à l'étape de
              recherche, avant qu'un film soit choisi. */}
          {(showShortcuts || focusReview || reviewFocus) &&
            !isEditMode &&
            !sharedSpace &&
            !sharedMovieToRate &&
            formData.tmdbId == null && (
              <div className="space-y-3">
                {showShortcuts && (
                  <>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600 ml-1">
                      {t('nav.shortcuts.other')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {onShortcut && (
                        <ShortcutChip
                          icon={searchType === 'tv' ? <Film size={14} /> : <Tv size={14} />}
                          label={t(searchType === 'tv' ? 'nav.add.movie' : 'nav.add.series')}
                          onClick={() => onShortcut(searchType === 'tv' ? 'movie' : 'series')}
                        />
                      )}
                      {onShortcut && (
                        <ShortcutChip
                          icon={<Ticket size={14} />}
                          label={t('nav.add.ticket')}
                          onClick={() => onShortcut('ticket')}
                        />
                      )}
                      {onShortcut && searchType !== 'tv' && (
                        <ShortcutChip
                          icon={<ScanLine size={14} />}
                          label={t('nav.add.scan')}
                          onClick={() => onShortcut('scan')}
                        />
                      )}
                      {dictationAvailable && (
                        <ShortcutChip
                          icon={<Mic size={14} />}
                          label={t('nav.add.dictate')}
                          pressed={reviewFocus || focusReview}
                          onClick={() => {
                            setMode('watched');
                            setReviewFocus(true);
                            searchInputRef.current?.focus();
                          }}
                        />
                      )}
                    </div>
                  </>
                )}
                {dictationAvailable && (reviewFocus || focusReview) && (
                  <p className="text-[11px] font-medium leading-snug text-stone-500 dark:text-stone-400 ml-1" aria-live="polite">
                    {t('nav.shortcuts.dictateHint')}
                  </p>
                )}
                {showShortcuts && !holdLearned && (
                  <p className="flex items-center gap-2 text-[11px] font-medium leading-snug text-stone-500 dark:text-stone-400 ml-1">
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest text-white ring-2 ring-bitter-lime"
                    >
                      <Plus size={12} strokeWidth={3} />
                    </span>
                    {t('nav.discovery.faster')}
                  </p>
                )}
              </div>
            )}

          {mode === 'watching' && (
            <div className="space-y-5 animate-[fadeIn_0.3s_ease-out]">
              {formData.tmdbId == null ? (
                <p className="rounded-3xl bg-stone-50 px-5 py-4 text-[11px] leading-relaxed text-stone-500 dark:bg-[#161616] dark:text-stone-400">
                  {t('addMovie.watchingSearchFirst')}
                </p>
              ) : (
                <>
                  <div className="flex bg-stone-100 dark:bg-[#161616] p-1.5 rounded-full border border-stone-200/50 dark:border-white/5">
                    {(['fresh', 'resume'] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={seriesStart === option}
                        onClick={() => {
                          haptics.soft();
                          setSeriesStart(option);
                        }}
                        className={`flex-1 py-3 rounded-full text-[10px] font-black uppercase tracking-[0.15em] transition-all ${seriesStart === option ? 'bg-white dark:bg-[#202020] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
                      >
                        {t(option === 'fresh' ? 'addMovie.startFresh' : 'addMovie.startResume')}
                      </button>
                    ))}
                  </div>

                  {seriesStart === 'fresh' ? (
                    <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                      {t('addMovie.startFreshHint')}
                    </p>
                  ) : !seriesDetails ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="animate-spin text-stone-300" size={20} />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                        {t('bookmark.hint')}
                      </p>
                      <EpisodePicker seasons={seriesDetails.seasons} value={lastSeen} onChange={setLastSeen} />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* La grille était masquée dès qu'un espace était actif : le film partait
              sans note, et il fallait la ressaisir ailleurs sur une autre échelle.
              Elle s'affiche désormais partout, et dans un espace elle est imposée
              en Bitter+ pour que tous les membres notent sur la même base. */}
          {mode === 'watched' && (
            /* Avis seul : le reste du formulaire reste monté (ses valeurs comptent
               dans l'enregistrement) mais caché. */
            <div className={`space-y-8 animate-[fadeIn_0.3s_ease-out] ${reviewView ? '[&>*:not(.review-keep)]:hidden' : ''}`}>
              {/* Bitter / Bitter+ mode switch — Bitter is the default, Bitter+ opens the advanced grid */}
               {!sharedSpace && (
               <>
               <div className="flex items-center justify-between gap-4 rounded-[2rem] border border-bitter-lime/25 bg-charcoal p-4 text-white shadow-lg dark:bg-[#1a1a1a]">
                 <div className="min-w-0">
                   <p className="text-[10px] font-black uppercase tracking-[0.2em] text-bitter-lime">
                     {useBitterPlus ? t('addMovie.bitterPlusMode') : t('addMovie.bitterMode')}
                   </p>
                   <p className="mt-1 text-[11px] font-medium leading-snug text-stone-300">
                     {useBitterPlus ? t('addMovie.bitterPlusModeHint') : t('addMovie.bitterModeHint')}
                   </p>
                 </div>
                 <button
                   type="button"
                   onClick={() => {
                     haptics.soft();
                     setUseBitterPlus((enabled) => !enabled);
                   }}
                   className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-[9px] font-black uppercase tracking-widest text-white transition-colors hover:bg-white/15"
                 >
                   {useBitterPlus ? t('addMovie.quickMode') : t('addMovie.backToBitterPlus')}
                 </button>
               </div>
               <div
                 data-tour="add-rating-mode"
                 className="hidden"
              >
                <div className="flex items-stretch gap-1" role="tablist" aria-label="Mode de notation">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!useBitterPlus}
                    onClick={() => {
                      if (useBitterPlus) {
                        haptics.soft();
                        setUseBitterPlus(false);
                      }
                    }}
                    className={`flex-1 py-3 px-4 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all active:scale-[0.98] ${
                      !useBitterPlus
                        ? 'bg-charcoal text-white dark:bg-bitter-lime dark:text-charcoal shadow-md'
                        : 'bg-transparent text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {t('addMovie.bitterMode')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={useBitterPlus}
                    onClick={() => {
                      if (!useBitterPlus) {
                        haptics.soft();
                        setUseBitterPlus(true);
                      }
                    }}
                    className={`flex-1 py-3 px-4 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all active:scale-[0.98] ${
                      useBitterPlus
                        ? 'bg-charcoal text-white dark:bg-bitter-lime dark:text-charcoal shadow-md'
                        : 'bg-transparent text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {t('addMovie.bitterPlusMode')}
                  </button>
                </div>
                <p className="text-[11px] font-medium text-stone-500 dark:text-stone-500 mt-3 mb-1 ml-2 leading-snug">
                  {useBitterPlus ? t('addMovie.bitterPlusModeHint') : t('addMovie.bitterModeHint')}
                </p>
               </div>
               </>
               )}

              {sharedSpace && (
                <p className="text-[11px] font-medium text-stone-500 dark:text-stone-500 ml-2 leading-snug">
                  {t('addMovie.spaceForcesBitterPlus')}
                </p>
              )}

              {useBitterPlus ? (
                <div className="space-y-8">
                  <AdaptiveRatingSection
                    profileId={profileId}
                    profileLabel={getRatingProfile(profileId).label}
                    criteria={adaptiveCriteria}
                    weightedRating={adaptiveWeightedRating}
                    customWeights={customWeights}
                    quickRating={quickRating}
                    ratedKeys={criteriaValues}
                    isReady={isRatingReady}
                    onQuickRating={applyQuickRating}
                    onChange={setCriterionValue}
                    onChangeCustomWeight={setCustomWeight}
                    onOpenProfilePicker={() => {
                      haptics.soft();
                      setShowProfilePicker(true);
                    }}
                    skip={skipControl}
                    criterionExtra={soundtrackExtra}
                  />
                  <RatingDisclosure
                    title={t('addMovie.experience')}
                    description={t('addMovie.experienceHint')}
                  >
                    <div
                    data-tour="add-distraction"
                    className="bg-charcoal dark:bg-[#1a1a1a] text-white p-6 sm:p-8 rounded-[2rem] shadow-xl transition-all"
                  >
                    <div className="flex justify-between items-start gap-3 mb-2">
                      <div className="flex items-start gap-3 min-w-0">
                        <Smartphone size={20} className="text-bitter-lime shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">
                            {t('addMovie.distraction')}
                          </p>
                          <p className="text-[11px] font-medium text-stone-300 dark:text-stone-500 mt-1 leading-snug">
                            {t('addMovie.distractionDesc')}
                          </p>
                        </div>
                      </div>
                      <span className="text-2xl font-black text-bitter-lime shrink-0">
                        {formData.smartphoneFactor || 0}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="10"
                      value={formData.smartphoneFactor || 0}
                      onChange={(e) => {
                        haptics.soft();
                        setFormData({ ...formData, smartphoneFactor: Number(e.target.value) });
                      }}
                      className="w-full h-2 bg-white/10 rounded-full appearance-none slider mt-4"
                    />
                  </div>

                  {/* Hype */}
                  <div className="bg-white dark:bg-[#202020] rounded-[2rem] p-5 border border-stone-100 dark:border-white/10 shadow-sm transition-colors">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-forest/10 dark:bg-bitter-lime/10 rounded-xl">
                          <Zap size={16} className="text-forest dark:text-bitter-lime" />
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">
                            {t('addMovie.hype')}
                          </p>
                          <p className="text-[9px] font-bold text-stone-300 dark:text-stone-600">
                            {t('addMovie.hypeDesc')}
                          </p>
                        </div>
                      </div>
                      <span className="text-2xl font-black text-charcoal dark:text-white">
                        {formData.hype ?? 5}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="10"
                      step="1"
                      value={formData.hype ?? 5}
                      onChange={(e) => {
                        haptics.soft();
                        setFormData({ ...formData, hype: Number(e.target.value) });
                      }}
                      className="w-full h-2 bg-stone-100 dark:bg-white/10 rounded-full appearance-none slider"
                    />
                    <div className="flex justify-between mt-2">
                      <span className="text-[9px] font-bold text-stone-300 dark:text-stone-600">
                        {t('addMovie.noExpectations')}
                      </span>
                      <span className="text-[9px] font-bold text-stone-300 dark:text-stone-600">
                        {t('addMovie.megaHype')}
                      </span>
                    </div>
                  </div>

                  {/* Pacing */}
                  <div className="bg-white dark:bg-[#202020] rounded-[2rem] p-5 border border-stone-100 dark:border-white/10 shadow-sm transition-colors">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-2 bg-forest/10 dark:bg-bitter-lime/10 rounded-xl">
                        <Gauge size={16} className="text-forest dark:text-bitter-lime" />
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400">
                          {t('addMovie.rhythm')}
                        </p>
                        <p className="text-[9px] font-bold text-stone-300 dark:text-stone-600">
                          {t('addMovie.rhythmDesc')}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['slow', Hourglass, 'addMovie.slow'],
                          ['perfect', Equal, 'addMovie.perfect'],
                          ['fast', FastForward, 'addMovie.fast'],
                        ] as const
                      ).map(([val, Icon, labelKey]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            haptics.soft();
                            setFormData({ ...formData, pacing: val });
                          }}
                          className={`py-3 rounded-xl text-center transition-all flex flex-col items-center gap-1.5 ${
                            formData.pacing === val
                              ? 'bg-charcoal text-white dark:bg-bitter-lime/15 dark:text-bitter-lime'
                              : 'bg-stone-50 dark:bg-[#161616] text-stone-400 border border-stone-100 dark:border-white/5'
                          }`}
                        >
                          <Icon size={18} strokeWidth={2.25} />
                          <div className="text-[9px] font-black uppercase tracking-wider">
                            {t(labelKey)}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  </RatingDisclosure>

                  <RatingDisclosure
                    title={t('addMovie.feelings')}
                    description={t('addMovie.feelingsHint')}
                  >
                    <FeelingPicker
                      selected={emotionalImprints}
                      onToggle={(imprint) => {
                        setEmotionalImprints((current) => {
                          if (current.includes(imprint)) {
                            return current.filter((item) => item !== imprint);
                          }
                          return current.length < 7 ? [...current, imprint] : current;
                        });
                      }}
                    />
                  </RatingDisclosure>
                </div>
              ) : (
                <BitterRatingSection
                  criteria={bitterCriteria}
                  finalRating={bitterFinalRating}
                  onChange={setCriterionValue}
                  gridLabel={isStandardSimpleGrid(profileId) ? undefined : getRatingProfile(profileId).label}
                  skip={skipControl}
                  criterionExtra={soundtrackExtra}
                  onSwitchToBitterPlus={() => {
                    haptics.soft();
                    setUseBitterPlus(true);
                  }}
                />
              )}

              {showSeance && (
                <SeanceCard
                  title={formData.title}
                  runtime={formData.runtime}
                  favoriteCinema={favoriteCinema}
                  subscription={cinemaSubscription}
                  value={seance}
                  onChange={setSeance}
                />
              )}

              {/* Contexte de visionnage : deux rangées de puces, rien d'obligatoire. */}
              {!showSeance && (
              <RatingDisclosure title={t('addMovie.context')}>
                <ViewingContextPicker
                  value={viewingContext}
                  onChange={setViewingContext}
                  subscription={cinemaSubscription?.active ? cinemaSubscription : undefined}
                />
              </RatingDisclosure>
              )}

              <div className="review-keep">
              <RatingDisclosure
                title={t('addMovie.opinion')}
                open={highlightReview}
                detailsRef={opinionRef}
              >
                <div className="space-y-4">
                <ReviewComposer
                  highlightDictation={highlightReview && !(reviewView && reviewOnly === 'write')}
                  title={formData.title}
                  year={formData.year}
                  criteria={reviewCriteria}
                  rating={useBitterPlus ? adaptiveWeightedRating : bitterFinalRating}
                  ready={reviewCriteria.length > 0}
                  names={[formData.director || '', formData.actors || '']}
                  value={formData.comment || ''}
                  onChange={(comment) => setFormData({ ...formData, comment })}
                />

                {/* Placée après l'avis, au moment où l'on sait ce qu'on s'apprête
                    à rendre visible. La proposer avant la note serait abstrait. */}
                <button
                  type="button"
                  onClick={() => {
                    haptics.soft();
                    setShareToFeed((prev) => !prev);
                  }}
                  role="switch"
                  aria-checked={shareToFeed}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#161616] border border-stone-100 dark:border-white/10 text-left active:scale-[0.99] transition-transform"
                >
                  <span
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                      shareToFeed
                        ? 'bg-charcoal dark:bg-bitter-lime border-charcoal dark:border-bitter-lime text-white dark:text-charcoal'
                        : 'border-stone-300 dark:border-white/20'
                    }`}
                  >
                    {shareToFeed && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[11px] font-black uppercase tracking-widest text-charcoal dark:text-white">
                      {t('addMovie.shareToFeed')}
                    </span>
                    <span className="block text-[10px] font-medium text-stone-400 dark:text-stone-500 leading-snug mt-0.5">
                      {t('addMovie.shareToFeedHint')}
                    </span>
                  </span>
                </button>
                </div>
              </RatingDisclosure>
              </div>
            </div>
          )}
        </div>

        <div className="p-8 border-t border-black/5 dark:border-white/10 bg-white dark:bg-[#1a1a1a] rounded-b-[3.5rem] shrink-0 transition-colors">
          <button
            onClick={handleSubmit}
            disabled={
              isSaving ||
              (mode === 'watched' && !isRatingReady) ||
              (mode === 'watching' && (!seriesDetails || (seriesStart === 'resume' && !lastSeen)))
            }
            className="w-full bg-charcoal dark:bg-forest text-white py-6 rounded-[2rem] font-black text-xs uppercase tracking-[0.3em] active:scale-95 transition-all flex items-center justify-center gap-3 shadow-xl disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : reviewView ? (
              t('addMovie.saveReview')
            ) : mode !== 'watching' ? (
              t('addMovie.confirm')
            ) : seriesStart === 'resume' && lastSeen ? (
              t('bookmark.save', { season: lastSeen.season, episode: lastSeen.episode })
            ) : seriesStart === 'resume' ? (
              t('bookmark.pick')
            ) : (
              t('addMovie.startSeries')
            )}
          </button>
        </div>
      </div>

      {showProfilePicker && (
        <ProfilePicker
          currentProfileId={profileId}
          onSelect={handleSelectProfile}
          onClose={() => setShowProfilePicker(false)}
        />
      )}
    </div>
  );
};

const RatingDisclosure: React.FC<{
  title: string;
  description?: string;
  children: React.ReactNode;
  /**
   * Vrai : le bloc se déplie (au montage, et à chaque passage à vrai). Il reste
   * ensuite à l'utilisateur, qui peut le replier. Absent : fermé par défaut.
   */
  open?: boolean;
  detailsRef?: React.RefObject<HTMLDetailsElement>;
}> = ({ title, description, children, open = false, detailsRef }) => {
  const localRef = useRef<HTMLDetailsElement>(null);
  const ref = detailsRef ?? localRef;
  useEffect(() => {
    if (open && ref.current) ref.current.open = true;
  }, [open, ref]);
  return (
  <details ref={ref} className="group rounded-[1.75rem] border border-stone-100 bg-white shadow-sm dark:border-white/10 dark:bg-[#1a1a1a]">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 marker:content-none">
      <span className="min-w-0">
        <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-charcoal dark:text-white">
          {title}
        </span>
        {description && (
          <span className="mt-1 block text-[11px] font-medium leading-snug text-stone-500 dark:text-stone-500">
            {description}
          </span>
        )}
      </span>
      <Plus size={18} className="shrink-0 text-stone-400 transition-transform group-open:rotate-45" />
    </summary>
    <div className="space-y-4 px-4 pb-4">{children}</div>
  </details>
  );
};

/** Pastille de « Autre chose ? ». */
const ShortcutChip: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}> = ({ icon, label, onClick, pressed }) => (
  <button
    type="button"
    aria-pressed={pressed}
    onClick={() => {
      haptics.soft();
      onClick();
    }}
    className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-bitter-lime ${
      pressed
        ? 'bg-charcoal text-white dark:bg-bitter-lime dark:text-charcoal'
        : 'bg-stone-100 text-charcoal dark:bg-[#161616] dark:text-stone-200'
    }`}
  >
    <span aria-hidden="true">{icon}</span>
    {label}
  </button>
);

const FeelingPicker: React.FC<{
  selected: EmotionalImprint[];
  onToggle: (imprint: EmotionalImprint) => void;
}> = ({ selected, onToggle }) => {
  const { t } = useLanguage();
  const groups: Array<{
    title: string;
    imprints: Array<{ key: EmotionalImprint; label: string; icon: React.ReactNode }>;
  }> = [
    {
      title: t('addMovie.imprintsLifted'),
      imprints: [
        { key: 'emotion', label: t('addMovie.emotion'), icon: <Heart size={16} /> },
        { key: 'wonder', label: t('addMovie.wonder'), icon: <Aperture size={16} /> },
        { key: 'jubilation', label: t('addMovie.jubilation'), icon: <Smile size={16} /> },
        { key: 'fascination', label: t('addMovie.fascination'), icon: <Eye size={16} /> },
      ],
    },
    {
      title: t('addMovie.imprintsShaken'),
      imprints: [
        { key: 'tension', label: t('addMovie.tension'), icon: <Zap size={16} /> },
        { key: 'malaise', label: t('addMovie.malaise'), icon: <FlaskConical size={16} /> },
        { key: 'trouble', label: t('addMovie.trouble'), icon: <Info size={16} /> },
        { key: 'shock', label: t('addMovie.shock'), icon: <FastForward size={16} /> },
        { key: 'haunting', label: t('addMovie.haunting'), icon: <Clock size={16} /> },
      ],
    },
    {
      title: t('addMovie.imprintsStayed'),
      imprints: [
        { key: 'reflection', label: t('addMovie.reflection'), icon: <BrainCircuit size={16} /> },
        { key: 'frustration', label: t('addMovie.frustration'), icon: <Gauge size={16} /> },
        { key: 'disappointment', label: t('addMovie.disappointment'), icon: <X size={16} /> },
        { key: 'indifference', label: t('addMovie.indifference'), icon: <Minus size={16} /> },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <p className="text-[11px] font-medium leading-snug text-stone-500 dark:text-stone-500">
        {t('addMovie.imprintsGuidance')}
      </p>
      {groups.map(({ title, imprints }) => (
        <div key={title}>
          <p className="mb-2 text-[9px] font-black uppercase tracking-[0.18em] text-stone-400 dark:text-stone-600">
            {title}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {imprints.map(({ key, label, icon }) => {
              const position = selected.indexOf(key);
              const isSelected = position !== -1;
              const isDominant = position >= 0 && position < 3;
              const disabled = !isSelected && selected.length >= 7;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isSelected}
                  onClick={() => {
                    haptics.soft();
                    onToggle(key);
                  }}
                  className={`flex min-h-16 items-center gap-2 rounded-2xl px-3 py-3 text-left transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 ${
                    isDominant
                      ? 'bg-charcoal text-white dark:bg-bitter-lime dark:text-charcoal'
                      : isSelected
                        ? 'border border-bitter-lime/50 bg-bitter-lime/10 text-charcoal dark:bg-bitter-lime/15 dark:text-white'
                        : 'bg-stone-50 text-stone-500 dark:bg-[#161616] dark:text-stone-400'
                  }`}
                >
                  <span className={isDominant ? 'text-bitter-lime dark:text-charcoal' : isSelected ? 'text-forest dark:text-bitter-lime' : 'text-stone-400 dark:text-stone-600'}>{icon}</span>
                  <span className="min-w-0 flex-1 text-[10px] font-black uppercase tracking-wider leading-tight">{label}</span>
                  {isDominant && (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-[9px] font-black text-bitter-lime dark:bg-charcoal/10 dark:text-charcoal">
                      {position + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default AddMovieModal;
