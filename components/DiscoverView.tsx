import React, { useState, useEffect, useMemo, useRef } from 'react';
import ActionSheet from './ActionSheet';
import type { DiscoverActionRequest } from '../utils/pageActions';
import { myPlatforms } from '../utils/platforms';
import DOMPurify from 'dompurify';
import { TMDB_API_KEY, TMDB_BASE_URL } from '../constants';
import { tmdbImage } from '../utils/tmdbImage';
import {
  Loader2,
  Plus,
  Star,
  Search,
  X,
  Flame,
  Calendar,
  ArrowUpAZ,
  Brain,
  Zap,
  Smile,
  Heart,
  Aperture,
  Smartphone,
  Check,
  Sparkles,
  ExternalLink,
  Globe,
  Ticket,
  Clock,
  History,
  Layers,
  Bookmark,
  SlidersHorizontal,
} from 'lucide-react';
import { UserProfile, Movie, CinemaScreening, FavoriteCinema } from '../types';
import CinemaWeekSections from './CinemaWeekSections';
import MyPlacePill from './MyPlacePill';
import { haptics } from '../utils/haptics';
import { deepMovieSearch, AISearchResult } from '../services/ai';
import MoodSearch from './MoodSearch';
import StreamingBadge from './StreamingBadge';
import JustWatchCredit from './JustWatchCredit';
import { useLanguage } from '../contexts/LanguageContext';
import FriendsFeed from './FriendsFeed';
import TvUpcoming from './TvUpcoming';
import { toTvGenreIds } from '../services/tv';
import {
  DISCOVERY_REGIONS,
  SERIES_TYPES,
  WORLD,
  getDiscoveryRegion,
  originCountriesOf,
  regionLabel,
  setDiscoveryRegion,
  watchRegionOf,
} from '../utils/discoveryRegion';
import { workKey } from '../utils/workKey';
import { isWatchedWork } from '../utils/collectionRules';
import { useImdbRatings } from '../services/imdb';
import { pickFromLookup } from '../utils/publicRating';
import PublicRatingBadge from './PublicRatingBadge';
import { autoPerson, buildFilmography, isMaker, matchPeople, type Filmography, type PersonHit } from '../utils/peopleSearch';
import PersonalShelves from './PersonalShelves';
import { Selectable, SELECTED_RING, SelectionCheck } from './SelectableWork';
import { tmdbWorkKey } from '../utils/navActions';

type SortOption = 'popularity' | 'date' | 'alpha';
type MediaType = 'movie' | 'tv';
type TimePeriod = 'this_month' | 'this_year' | 'all_time';
type SearchMode = 'title' | 'mood';

import FreeToWatchSection from './FreeToWatchSection';

interface DiscoverViewProps {
  actionRequest?: DiscoverActionRequest;
  onSelectMovie: (tmdbId: number, mediaType: MediaType) => void;
  onPreview: (tmdbId: number, mediaType: MediaType) => void;
  /** « Gratuit et légal » : ma note si le titre est noté, sinon sa fiche. */
  onOpenFilm?: (tmdbId: number, mediaType: MediaType) => void;
  /** Fil des bandes-annonces : proposer une séance, noter un film déjà vu. */
  onWatchWith?: (tmdbId: number, mediaType: MediaType) => void;
  onSeen?: (tmdbId: number, mediaType: MediaType) => void;
  onQuickWatchlist?: (tmdbId: number, mediaType: MediaType) => Promise<void>;
  userProfile: UserProfile | null;
  movies?: Movie[];
  onToast?: (message: string) => void;
  /**
   * La partie active de l'application. Cet écran garde son propre sélecteur —
   * on explore volontiers des séries depuis la partie Films — mais il s'ouvre
   * là où l'on était, plutôt que de repartir sur « Films » à chaque visite.
   */
  initialMediaType?: MediaType;
  /** Ouvre « Mes habitudes » du profil (choisir ses plateformes). */
  onEditHabits?: () => void;
  /** Ouvre l'onglet À venir du calendrier (sorties de la semaine et à venir). */
  onOpenCalendar?: () => void;
  /** Mes places déjà au calendrier, par film. */
  places?: Map<number, CinemaScreening>;
  /** « Séances » sur un film en salle. */
  onShowtimes?: (film: { tmdbId: number; title: string; posterUrl?: string; releaseDate?: string }) => void;
  favoriteCinemas?: FavoriteCinema[];
  onManageCinemas?: () => void;
}

interface TMDBItem {
  id: number;
  title?: string;
  name?: string; // For TV
  poster_path: string;
  backdrop_path: string;
  vote_average: number;
  vote_count?: number;
  release_date?: string;
  first_air_date?: string; // For TV
  popularity: number;
  genre_ids: number[];
  overview: string;
}

const PROVIDERS = [
  { id: 'all', name: 'Tous', logo: null },
  {
    id: 8,
    name: 'Netflix',
    logo: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/75/Netflix_icon.svg/500px-Netflix_icon.svg.png',
  },
  { id: 119, name: 'Prime', logo: 'https://img.icons8.com/fluent/1200/amazon-prime-video.jpg' },
  {
    id: 337,
    name: 'Disney+',
    logo: 'https://store-images.s-microsoft.com/image/apps.14187.14495311847124170.7646206e-bd82-4cf0-8b8c-d06a67bc302c.2e474878-acb7-4afb-a503-c2a1a32feaa8?h=210',
  },
  {
    id: 381,
    name: 'Canal+',
    logo: 'https://play-lh.googleusercontent.com/Z2HJDfXSpjq2liULCCujhfzmRoTOZ1z-6A4JO_SrY-Iw92FZ1owOZ_5AlDqOtAvnrw',
  },
  { id: 'cinema', name: 'Cinéma', logo: '🎬', isEmoji: true },
];

const VIBES = [
  { id: 'cerebral', label: 'Cérébral', icon: <Brain size={14} />, genres: [99, 9648, 18] },
  { id: 'tension', label: 'Tension', icon: <Zap size={14} />, genres: [53, 27, 80] },
  { id: 'fun', label: 'Fun', icon: <Smile size={14} />, genres: [35, 28, 12] },
  { id: 'emotion', label: 'Émotion', icon: <Heart size={14} />, genres: [18, 10749] },
  { id: 'visual', label: 'Visuel', icon: <Aperture size={14} />, genres: [878, 14, 16] },
  {
    id: 'distraction',
    label: 'Distraction',
    icon: <Smartphone size={14} />,
    genres: [10751, 10402, 10770],
  },
];

const RECENT_KEY = 'bitter-recent-searches';

/** Une filmographie dépasse souvent cent titres : on en montre une partie, le reste à la demande. */
const PERSON_PAGE = 24;
const PERSON_PAGE_SPLIT = 12;

const DiscoverView: React.FC<DiscoverViewProps> = ({
  onSelectMovie,
  onPreview,
  onOpenFilm,
  onWatchWith,
  onSeen,
  onQuickWatchlist,
  userProfile,
  movies,
  onToast,
  initialMediaType = 'movie',
  onEditHabits,
  onOpenCalendar,
  actionRequest,
  places,
  onShowtimes,
  favoriteCinemas,
  onManageCinemas,
}) => {
  const { t, language } = useLanguage();
  const locale = language === 'fr' ? 'fr-FR' : 'en-US';
  const [items, setItems] = useState<TMDBItem[]>([]);
  const imdbMedia = initialMediaType === 'tv' ? 'tv' : 'movie';
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('title');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moodOpen, setMoodOpen] = useState(false);
  const handledRequest = useRef(0);
  const [activeVibe, setActiveVibe] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('popularity');
  const [streamingFilter, setStreamingFilter] = useState<
    'all' | 'netflix' | 'prime' | 'disney' | 'canal' | 'cinema'
  >('all');
  const mediaType = initialMediaType;
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('all_time');
  const [region, setRegion] = useState<string>(getDiscoveryRegion);
  const [aiResult, setAiResult] = useState<AISearchResult | null>(null);
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [quickAddingId, setQuickAddingId] = useState<number | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  /** Acteurs et réalisateurs dont le nom répond à la recherche, et celui qu'on ouvre d'office. */
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [autoPersonId, setAutoPersonId] = useState<number | null>(null);
  /** Le choix fait à la main : une personne, 'titles' pour revenir aux titres, null sans choix. */
  const [personPick, setPersonPick] = useState<number | 'titles' | null>(null);
  const [filmography, setFilmography] = useState<(Filmography & { key: string }) | null>(null);
  const [expandedRoles, setExpandedRoles] = useState<string[]>([]);
  const fetchId = useRef(0);
  /** La recherche déjà validée au clavier : ouvrir un résultat n'ajoute pas une seconde entrée. */
  const confirmedQuery = useRef('');
  /** Ce que le relais a compris de l'envie en cours, ou null si aucune. */
  const [moodSummary, setMoodSummary] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });

  /**
   * « Pour toi » part de tes goûts, le fil de ce qu'ont vu tes proches. Côté séries,
   * « À venir » suit les prochaines saisons. Les sorties en salle des films vivent
   * dans le calendrier, onglet À venir.
   */
  const [surface, setSurface] = useState<'foryou' | 'free' | 'theatre' | 'feed'>('foryou');

  /** Mes films vus, indexés par TMDB : le détail compare critère par critère. */
  const myMovieByTmdb = useMemo(() => {
    const map = new Map<string, Movie>();
    for (const m of movies || []) {
      if (m.status === 'watched' && m.tmdbId != null) map.set(workKey(m), m);
    }
    return map;
  }, [movies]);

  /** Mes notes par identifiant TMDB, pour situer les verdicts du fil face aux miens. */
  const myRatingByTmdb = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movies || []) {
      if (m.status !== 'watched' || m.tmdbId == null) continue;
      const weighted = m.adaptiveRating?.weightedRating;
      const value = Number.isFinite(weighted)
        ? (weighted as number)
        : (m.ratings.story + m.ratings.visuals + m.ratings.acting + m.ratings.sound) / 4;
      map.set(workKey(m), value);
    }
    return map;
  }, [movies]);

  const isSearchActive = searchMode === 'title' && searchQuery.length > 0;
  // « Au cinéma » sans recherche ni autre réglage : les sections de la semaine.
  const cinemaWeekMode =
    streamingFilter === 'cinema' && mediaType === 'movie' && !isSearchActive && timePeriod === 'all_time' && sortBy === 'popularity';
  const activeFilterCount = [
    timePeriod !== 'all_time',
    streamingFilter !== 'all',
    sortBy !== 'popularity',
  ].filter(Boolean).length;

  // Le titre de la grille dit ce qu'elle montre : le tri, et la plateforme choisie.
  const filteredProvider = PROVIDERS.find((p) => String(p.id) === String(streamingFilter));
  const gridTitle = [
    t(sortBy === 'date' ? 'discover.gridDate' : sortBy === 'alpha' ? 'discover.gridAlpha' : 'discover.gridPop'),
    streamingFilter === 'all'
      ? sortBy === 'popularity'
        ? t('discover.gridNow')
        : ''
      : streamingFilter === 'cinema'
        ? t('discover.gridCinema')
        : t('discover.gridOn', { name: filteredProvider?.name ?? '' }),
  ]
    .filter(Boolean)
    .join(' ');

  // Collection sets for badge detection
  const { watchedIds, watchlistIds } = useMemo(() => {
    const watched = new Set<number>();
    const watchlist = new Set<number>();
    (movies || []).forEach((m) => {
      if (m.tmdbId == null || m.seasonNumber != null || (m.mediaType ?? 'movie') !== mediaType) return;
      if (isWatchedWork(m)) watched.add(m.tmdbId);
      else if (m.status === 'watchlist') watchlist.add(m.tmdbId);
    });
    return { watchedIds: watched, watchlistIds: watchlist };
  }, [movies, mediaType]);

  // La recherche permet de retrouver un film vu ; les suggestions proposent du nouveau.
  // Un film dont j'ai déjà la place n'est plus une suggestion ; « Au cinéma » le
  // garde, marqué « Ta place », parce que c'est la liste de ce qui passe.
  const visibleItems = isSearchActive
    ? items
    : items.filter(
        (item) =>
          !watchedIds.has(item.id) &&
          (streamingFilter === 'cinema' || mediaType !== 'movie' || !places?.has(item.id))
      );

  const activePerson = isSearchActive
    ? people.find((p) => p.id === (personPick ?? autoPersonId)) ?? null
    : null;
  const activePersonId = activePerson?.id ?? null;
  const filmographyKey = `${mediaType}:${activePersonId}`;
  const personCredits = activePerson && filmography?.key === filmographyKey ? filmography : null;

  // La grille : une seule liste d'ordinaire, une par rôle quand on regarde quelqu'un.
  const gridSections = (() => {
    if (!activePerson) return [{ id: 'titles', title: '', items: visibleItems, total: visibleItems.length }];
    if (!personCredits) return [];
    const sorted = (list: TMDBItem[]) => {
      if (sortBy === 'popularity') return list;
      const date = (i: TMDBItem) => i.release_date || i.first_air_date || '';
      const name = (i: TMDBItem) => i.title || i.name || '';
      return [...list].sort((a, b) => (sortBy === 'date' ? date(b).localeCompare(date(a)) : name(a).localeCompare(name(b), locale)));
    };
    const directs = isMaker(activePerson, mediaType as MediaType);
    const directed = { id: 'directed', all: personCredits.directed };
    // Un caméo ou deux ne font pas d'un réalisateur un acteur.
    const acted = { id: 'acted', all: directs && personCredits.directed.length > 0 && personCredits.acted.length < 3 ? [] : personCredits.acted };
    const roles = (directs ? [directed, acted] : [acted, directed]).filter((s) => s.all.length > 0);
    const page = roles.length > 1 ? PERSON_PAGE_SPLIT : PERSON_PAGE;
    return roles.map(({ id, all }) => ({
      id,
      title: t(
        id === 'acted' ? 'discover.personActed' : mediaType === 'tv' ? 'discover.personCreated' : 'discover.personDirected',
        { name: activePerson.name }
      ),
      items: expandedRoles.includes(id) ? sorted(all) : sorted(all).slice(0, page),
      total: all.length,
    }));
  })();
  const gridLoading = loading || (activePerson !== null && !personCredits);

  // Priorité basse : ne consomme qu'une part du quota OMDb, la collection passe avant.
  const imdbRatings = useImdbRatings(
    (activePerson ? gridSections.flatMap((s) => s.items) : items).map((item) => ({ mediaType: imdbMedia, tmdbId: item.id })),
    'low'
  );

  const saveRecentSearch = (raw: string) => {
    const query = raw.trim();
    if (query.length < 2) return;
    setRecentSearches((prev) => {
      const updated = [query, ...prev.filter((s) => s.toLowerCase() !== query.toLowerCase())].slice(0, 5);
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  /** Valider ce qui est tapé : la touche Rechercher du clavier. */
  const confirmSearch = () => {
    confirmedQuery.current = searchQuery.trim();
    saveRecentSearch(searchQuery);
  };

  /** Ouvrir ou ajouter un résultat vaut validation : on retient son nom entier, pas les lettres tapées. */
  const rememberResult = (item: TMDBItem) => {
    if (!isSearchActive || confirmedQuery.current === searchQuery.trim()) return;
    saveRecentSearch(activePerson?.name ?? item.title ?? item.name ?? '');
  };

  const pickPerson = (person: PersonHit) => {
    haptics.soft();
    setExpandedRoles([]);
    if (person.id === activePersonId) {
      setPersonPick('titles');
      return;
    }
    setPersonPick(person.id);
    if (confirmedQuery.current !== searchQuery.trim()) saveRecentSearch(person.name);
  };

  const removeRecentSearch = (s: string) => {
    setRecentSearches((prev) => {
      const updated = prev.filter((x) => x !== s);
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    localStorage.removeItem(RECENT_KEY);
  };

  const getDateRange = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    switch (timePeriod) {
      case 'this_month':
        const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
        return { gte: `${year}-${month}-01`, lte: `${year}-${month}-${lastDay}` };
      case 'this_year':
        return { gte: `${year}-01-01`, lte: `${year}-12-31` };
      case 'all_time':
        return null;
    }
  };

  const fetchItems = async () => {
    // Une réponse lente ne doit pas remplacer celle d'une recherche plus récente.
    const id = ++fetchId.current;
    setLoading(true);
    try {
      let url = '';
      const dateRange = getDateRange();
      const dateFieldGte =
        mediaType === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
      const dateFieldLte =
        mediaType === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
      const sortDate = mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';

      if (isSearchActive) {
        url = `${TMDB_BASE_URL}/search/${mediaType}?api_key=${TMDB_API_KEY}&language=fr-FR&region=FR&query=${encodeURIComponent(searchQuery)}&page=1&include_adult=false`;
      } else {
        const endpoint = mediaType === 'movie' ? 'discover/movie' : 'discover/tv';
        if (streamingFilter === 'cinema' && mediaType === 'movie') {
          const today = new Date();
          const twoMonthsAgo = new Date();
          twoMonthsAgo.setMonth(today.getMonth() - 2);
          url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=fr-FR&region=FR&${dateFieldGte}=${twoMonthsAgo.toISOString().split('T')[0]}&${dateFieldLte}=${today.toISOString().split('T')[0]}&with_release_type=2|3&sort_by=popularity.desc&page=1`;
        } else {
          url = `${TMDB_BASE_URL}/${endpoint}?api_key=${TMDB_API_KEY}&language=fr-FR&region=${watchRegionOf(region)}&watch_region=${watchRegionOf(region)}`;
          /* Le tri par popularité de TMDB est mondial. Sans ces deux filtres,
             l'onglet Séries ouvrait sur de la télé-réalité danoise et le journal
             télévisé allemand. Les films n'en ont pas besoin : leur popularité
             mondiale est déjà celle qu'on connaît ici — vérifié, le filtre ne
             changeait qu'un titre sur dix. */
          if (mediaType === 'tv') {
            url += `&with_type=${encodeURIComponent(SERIES_TYPES)}`;
            const origins = originCountriesOf(region);
            if (origins) url += `&with_origin_country=${encodeURIComponent(origins)}`;
          }
          if (dateRange)
            url += `&${dateFieldGte}=${dateRange.gte}&${dateFieldLte}=${dateRange.lte}`;
          if (streamingFilter !== 'all' && streamingFilter !== 'cinema')
            url += `&with_watch_providers=${streamingFilter}`;
          if (activeVibe) {
            const vibe = VIBES.find((v) => v.id === activeVibe);
            if (vibe) {
              /* Le vocabulaire de genres des séries est bien plus grossier : une
                 fois les identifiants rabattus, exiger leur intersection ne rend
                 presque rien. Les films gardent le cumul, les séries prennent
                 l'union. */
              const genres = mediaType === 'tv' ? toTvGenreIds(vibe.genres) : vibe.genres;
              if (genres.length)
                url += `&with_genres=${genres.join(mediaType === 'tv' ? '|' : ',')}`;
            }
          }
          const sortParam =
            sortBy === 'popularity'
              ? 'popularity.desc'
              : sortBy === 'date'
                ? sortDate
                : mediaType === 'movie'
                  ? 'title.asc'
                  : 'name.asc';
          url += `&sort_by=${sortParam}&page=1`;
        }
      }
      const [data, found] = await Promise.all([
        fetch(url).then((res) => res.json()),
        // Sans réponse côté personnes, la recherche par titre continue seule.
        isSearchActive
          ? fetch(`${TMDB_BASE_URL}/search/person?api_key=${TMDB_API_KEY}&language=fr-FR&query=${encodeURIComponent(searchQuery)}&page=1&include_adult=false`)
              .then((res) => (res.ok ? res.json() : null))
              .catch(() => null)
          : null,
      ]);
      if (id !== fetchId.current) return;
      const matched = matchPeople(found?.results ?? [], searchQuery, mediaType as MediaType);
      setPeople(matched);
      setAutoPersonId(autoPerson(matched, data.results ?? [], searchQuery)?.id ?? null);
      if (data.results) {
        // Deduplicate results by ID
        const uniqueResults = Array.from(new Map(data.results.map((m: any) => [m.id, m])).values());
        setItems(uniqueResults.filter((m: any) => m.poster_path) as TMDBItem[]);
      }
    } catch (error) {
      if (id !== fetchId.current) return;
      if (import.meta.env.DEV) console.error('Discovery error', error);
      onToast?.(t('discover.loadError'));
    } finally {
      if (id === fetchId.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (activePersonId === null) return;
    let active = true;
    fetch(`${TMDB_BASE_URL}/person/${activePersonId}/${mediaType}_credits?api_key=${TMDB_API_KEY}&language=fr-FR`)
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json();
      })
      .then((credits) => {
        if (!active) return;
        const built = buildFilmography(credits, mediaType as MediaType);
        setFilmography({ key: filmographyKey, ...built });
        // Personne ouverte d'office mais sans œuvre ici (un cinéaste côté séries) : les titres d'abord.
        if (!built.directed.length && !built.acted.length) setPersonPick((pick) => pick ?? 'titles');
      })
      .catch(() => {
        if (!active) return;
        setPersonPick('titles');
        onToast?.(t('discover.loadError'));
      });
    return () => {
      active = false;
    };
  }, [activePersonId, mediaType]);

  useEffect(() => {
    const timer = setTimeout(
      fetchItems,
      isSearchActive ? 500 : 200
    );
    return () => clearTimeout(timer);
  }, [searchQuery, searchMode, activeVibe, sortBy, streamingFilter, mediaType, timePeriod, region]);

  const handleDeepSearch = async () => {
    if (!isSearchActive) return;
    haptics.medium();
    confirmSearch();
    setIsAiSearching(true);
    setAiResult(null);
    setAiResult(await deepMovieSearch(searchQuery));
    setIsAiSearching(false);
  };

  const handleSearchModeChange = (nextMode: SearchMode) => {
    if (nextMode === searchMode) return;
    haptics.soft();
    setSearchMode(nextMode);
    setAiResult(null);

    if (nextMode === 'mood') {
      setSearchQuery('');
      setIsSearchFocused(false);
      return;
    }

    if (moodSummary) {
      setMoodSummary(null);
      fetchItems();
    }
  };

  useEffect(() => {
    if (!actionRequest || handledRequest.current === actionRequest.id) return;
    handledRequest.current = actionRequest.id;
    if (actionRequest.kind === 'platforms') { onEditHabits?.(); return; }
    setSurface('foryou');
    if (actionRequest.kind === 'filters') setFiltersOpen(true);
    else { handleSearchModeChange('mood'); setMoodOpen(true); }
  }, [actionRequest]);

  const resetFilters = () => {
    haptics.soft();
    setTimePeriod('all_time');
    setStreamingFilter('all');
    setSortBy('popularity');
  };

  return (
    <div className="space-y-5 animate-[fadeIn_0.4s_ease-out] pb-24">
      <div className="flex bg-stone-100 dark:bg-[#161616] p-1 rounded-2xl border border-stone-200/50 dark:border-white/5 w-full shadow-inner transition-colors">
        {(mediaType === 'tv' ? (['foryou', 'theatre', 'feed'] as const) : (['foryou', 'feed'] as const)).map((key) => (
          <button
            key={key}
            onClick={() => {
              haptics.soft();
              setSurface(key);
            }}
            aria-selected={surface === key}
            className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
              surface === key
                ? 'bg-white dark:bg-[#202020] text-charcoal dark:text-white shadow-sm'
                : 'text-stone-400 dark:text-stone-600'
            }`}
          >
            {t(
              key === 'foryou'
                ? 'releases.forYou'
                : key === 'free'
                  ? 'free.tab'
                  : key === 'theatre'
                  ? 'tv.upcoming'
                  : 'feed.tab'
            )}
          </button>
        ))}
      </div>

      {surface === 'feed' ? (
        <FriendsFeed
          key={mediaType}
          mediaType={mediaType}
          myRatingByTmdb={myRatingByTmdb}
          myMovieByTmdb={myMovieByTmdb}
          knownTmdbIds={new Set([...watchedIds, ...watchlistIds])}
          onSelectMovie={(tmdbId) => onPreview(tmdbId, mediaType)}
          onQuickWatchlist={(tmdbId) => {
            onQuickWatchlist?.(tmdbId, mediaType);
          }}
        />
      ) : surface === 'free' ? (
        <FreeToWatchSection
          key={mediaType}
          initialKind={mediaType === 'tv' ? 'serie' : 'doc'}
          movies={movies}
          onOpen={(id, type) => (onOpenFilm ?? onPreview)(id, type)}
        />
      ) : surface === 'theatre' && mediaType === 'tv' ? (
        <TvUpcoming followedIds={(movies ?? []).filter(m => m.seasonNumber == null && m.tmdbId != null).map(m => m.tmdbId!)} onPreview={id => onPreview(id, 'tv')} onAdd={onQuickWatchlist ? id => onQuickWatchlist(id, 'tv') : undefined} />
      ) : (
      <>
      {moodOpen && <ActionSheet title={t('discover.moodMode')} onClose={() => setMoodOpen(false)}>
        <MoodSearch mediaType={mediaType} favoriteGenres={userProfile?.favoriteGenres} activeSummary={moodSummary}
          onResults={(results, summary) => { setMoodSummary(summary); setItems(results); setLoading(false); setMoodOpen(false); }}
          onClear={() => { setMoodSummary(null); setSearchMode('title'); fetchItems(); }} />
      </ActionSheet>}
      {moodSummary && <div className="flex items-center gap-2 text-xs text-stone-500"><button type="button" onClick={() => setMoodOpen(true)} className="min-h-11 text-left">{moodSummary}</button><button type="button" aria-label={t('feed.clearFilter')} className="min-h-11 px-2" onClick={() => { setMoodSummary(null); setSearchMode('title'); setSearchQuery(''); fetchItems(); }}><X size={15} /></button></div>}

      <>
      {/* SEARCH BAR */}
      <div className="space-y-3">
        <div className="relative group">
          <div className="absolute inset-y-0 left-5 flex items-center pointer-events-none text-stone-300 dark:text-stone-700 group-focus-within:text-charcoal dark:group-focus-within:text-white transition-colors">
            <Search size={20} strokeWidth={3} />
          </div>
          <input
            data-tour="discover-search"
            type="text"
            enterKeyHint="search"
            placeholder={t(mediaType === 'tv' ? 'discover.searchTv' : 'discover.search')}
            className="w-full bg-stone-100/50 dark:bg-[#161616] hover:bg-stone-100 dark:hover:bg-[#202020] focus:bg-white dark:focus:bg-[#1a1a1a] border-2 border-transparent focus:border-stone-200 dark:focus:border-white/10 rounded-[2rem] py-5 pl-14 pr-14 text-base font-black outline-none transition-all shadow-sm placeholder:text-stone-300 dark:placeholder:text-stone-700 text-charcoal dark:text-white"
            value={searchQuery}
            onChange={(e) => { setSearchMode('title'); setMoodSummary(null); setPersonPick(null); setExpandedRoles([]); setSearchQuery(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              confirmSearch();
              e.currentTarget.blur();
            }}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setTimeout(() => setIsSearchFocused(false), 150)}
          />
          <div className="absolute inset-y-0 right-2 flex items-center gap-2">
            {isSearchActive && !isAiSearching && (
              <button
                onClick={() => {
                  haptics.soft();
                  setSearchQuery('');
                  setAiResult(null);
                }}
                className="p-2 text-stone-300 dark:text-stone-700 hover:text-charcoal dark:hover:text-white"
              >
                <X size={20} strokeWidth={3} />
              </button>
            )}
          </div>
        </div>

        {/* RECENT SEARCHES */}
        {isSearchFocused && !isSearchActive && recentSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-1 animate-[fadeIn_0.2s_ease-out]">
            <span className="text-[9px] font-black uppercase tracking-widest text-stone-300 dark:text-stone-700">
              {t('discover.recent')}
            </span>
            {recentSearches.map((s, i) => (
              <div
                key={i}
                className="flex items-center gap-1 bg-stone-100 dark:bg-[#202020] rounded-full pl-2.5 pr-1.5 py-1.5 border border-stone-200/50 dark:border-white/5"
              >
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setPersonPick(null);
                    setExpandedRoles([]);
                    confirmedQuery.current = s;
                    saveRecentSearch(s);
                    setSearchQuery(s);
                    setIsSearchFocused(false);
                  }}
                  className="text-[10px] font-bold text-stone-500 dark:text-stone-400 flex items-center gap-1.5"
                >
                  <History size={9} className="text-stone-300 dark:text-stone-600" />
                  {s}
                </button>
                <button
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    removeRecentSearch(s);
                  }}
                  className="w-4 h-4 flex items-center justify-center text-stone-300 dark:text-stone-600 hover:text-charcoal dark:hover:text-white transition-colors"
                >
                  <X size={9} strokeWidth={3} />
                </button>
              </div>
            ))}
            <button
              onMouseDown={(e) => {
                e.preventDefault();
                clearRecentSearches();
              }}
              className="text-[9px] font-black uppercase tracking-widest text-stone-300 dark:text-stone-600 hover:text-stone-400 transition-colors"
            >
              {t('feed.clearFilter')}
            </button>
          </div>
        )}

        {/* ACTEURS ET RÉALISATEURS */}
        {isSearchActive && people.length > 0 && (
          <div className="-mx-1 flex gap-2 overflow-x-auto no-scrollbar px-1 py-0.5" role="group" aria-label={t('discover.people')}>
            {people.map((p) => {
              const active = p.id === activePersonId;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickPerson(p)}
                  className={`flex min-h-12 shrink-0 items-center gap-2.5 rounded-full border py-1 pl-1 pr-4 text-left transition-colors ${active ? 'border-forest bg-forest text-white dark:border-bitter-lime dark:bg-bitter-lime dark:text-charcoal' : 'border-stone-200 bg-white text-charcoal dark:border-white/10 dark:bg-[#161616] dark:text-white'}`}
                >
                  {p.profile_path ? (
                    <img src={tmdbImage(p.profile_path, 'w185')} alt="" loading="lazy" decoding="async" className="h-10 w-10 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-100 text-sm font-black text-stone-500 dark:bg-white/10 dark:text-stone-300">{p.name.charAt(0)}</span>
                  )}
                  <span>
                    <span className="block whitespace-nowrap text-[13px] font-black leading-tight">{p.name}</span>
                    <span className="block text-[11px] font-semibold opacity-70">{t(!isMaker(p, mediaType as MediaType) ? 'discover.roleActor' : mediaType === 'tv' ? 'discover.roleCreator' : 'discover.roleDirector')}</span>
                  </span>
                  {active && <X size={14} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            haptics.soft();
            setFiltersOpen((open) => !open);
          }}
          aria-expanded={filtersOpen}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-[10px] font-black uppercase tracking-widest transition-colors ${activeFilterCount ? 'border-forest bg-forest text-white dark:border-bitter-lime dark:bg-bitter-lime dark:text-charcoal' : 'border-stone-200 bg-white text-stone-500 hover:border-stone-300 dark:border-white/10 dark:bg-[#161616] dark:text-stone-400'}`}
        >
          <SlidersHorizontal size={14} /> {t('feed.filters')}
          {activeFilterCount > 0 && <span className="opacity-75">· {activeFilterCount}</span>}
        </button>
        {isSearchActive && (
          <button
            type="button"
            onClick={handleDeepSearch}
            disabled={isAiSearching}
            className="inline-flex items-center gap-2 rounded-full px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-stone-400 transition-colors hover:bg-stone-100 hover:text-charcoal disabled:opacity-50 dark:text-stone-500 dark:hover:bg-white/5 dark:hover:text-white"
          >
            {isAiSearching ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
            Deep info
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-bold text-stone-500 dark:text-stone-400">
        {timePeriod !== 'all_time' && <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-full bg-stone-100 px-3 dark:bg-white/5" onClick={() => setTimePeriod('all_time')}>{t(timePeriod === 'this_month' ? 'discover.month' : 'discover.year')}<X size={12} /></button>}
        {streamingFilter !== 'all' && <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-full bg-stone-100 px-3 dark:bg-white/5" onClick={() => setStreamingFilter('all')}>{PROVIDERS.find(p => String(p.id) === String(streamingFilter))?.name}<X size={12} /></button>}
        {sortBy !== 'popularity' && <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-full bg-stone-100 px-3 dark:bg-white/5" onClick={() => setSortBy('popularity')}>{sortBy === 'date' ? t('discover.sortDate') : 'A–Z'}<X size={12} /></button>}
      </div>
      {/* AI RESULT */}
      {aiResult && (
        <div className="bg-stone-900 text-white rounded-[2.5rem] p-8 space-y-6 animate-[slideUp_0.4s_ease-out] border border-bitter-lime/20 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-bitter-lime/10 blur-3xl rounded-full -translate-y-1/2 translate-x-1/2" />
          <div className="flex items-center gap-3">
            <div className="p-2 bg-bitter-lime text-charcoal rounded-lg">
              <Sparkles size={16} fill="currentColor" />
            </div>
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-bitter-lime">
              Gemini Insight
            </h3>
          </div>
          <p
            className="text-sm font-medium leading-relaxed text-stone-300"
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(aiResult.text) }}
          />
        </div>
      )}

      {/* FILTERS */}
      {filtersOpen && (
        <ActionSheet title={t('pageActions.filters')} onClose={() => setFiltersOpen(false)}>
        <div className="space-y-8 rounded-[2rem] border border-stone-200/70 bg-white p-4 animate-[fadeIn_0.25s_ease-out] dark:border-white/10 dark:bg-[#161616] sm:p-5">
          {/* D'où l'on regarde. Côté films, la popularité mondiale de TMDB est
              déjà celle qu'on connaît ici : le réglage n'y changerait rien et n'a
              pas à encombrer l'écran. */}
          {mediaType === 'tv' && (
            <div>
              <h3 className="mb-3 flex items-center gap-2 px-1 text-[10px] font-black uppercase tracking-[0.2em] text-stone-300 dark:text-stone-700">
                <Globe size={12} /> {t('discover.region')}
              </h3>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
                {[...DISCOVERY_REGIONS, WORLD].map((code) => {
                  const isActive = region === code;
                  return (
                    <button
                      key={code}
                      onClick={() => {
                        haptics.soft();
                        setRegion(code);
                        setDiscoveryRegion(code);
                      }}
                      className={`shrink-0 rounded-2xl border px-4 py-3 text-xs font-bold transition-all ${
                        isActive
                          ? 'border-charcoal bg-charcoal text-white shadow-lg dark:border-forest/50 dark:bg-[#202020]'
                          : 'border-sand bg-white text-stone-600 shadow-sm dark:border-white/5 dark:bg-[#202020] dark:text-stone-500'
                      }`}
                    >
                      {code === WORLD ? t('discover.regionWorld') : regionLabel(code, locale)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 px-1 text-[11px] font-medium leading-snug text-stone-400 dark:text-stone-600">
                {t(region === WORLD ? 'discover.regionWorldHint' : 'discover.regionHint')}
              </p>
            </div>
          )}

          <div>
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-300 dark:text-stone-700 mb-4 px-1 flex items-center gap-2">
              <Clock size={12} /> {t('feed.period')}
            </h3>
            <div data-tour="discover-period" className="grid grid-cols-3 gap-3">
              {[
                { id: 'this_month', l: t('discover.month'), i: <Calendar size={18} /> },
                { id: 'this_year', l: new Date().getFullYear().toString(), i: <Zap size={18} /> },
                { id: 'all_time', l: t('discover.catalogue'), i: <Layers size={18} /> },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    haptics.soft();
                    setTimePeriod(p.id as TimePeriod);
                  }}
                  className={`flex flex-col items-center justify-center gap-1.5 px-3 py-4 rounded-[1.8rem] transition-all border-2 ${timePeriod === p.id ? 'bg-forest border-forest text-white shadow-xl shadow-forest/10' : 'bg-white dark:bg-[#202020] text-stone-400 dark:text-stone-600 border-stone-100 dark:border-white/5 hover:border-stone-200 dark:hover:border-white/10'}`}
                >
                  {p.i}
                  <span className="text-[9px] font-black uppercase tracking-widest">{p.l}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-300 dark:text-stone-700 mb-4 px-1">
              {t('discover.platform')}
            </h3>
            <div data-tour="discover-platform" className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
              {PROVIDERS.map((provider) => {
                if (mediaType === 'tv' && provider.id === 'cinema') return null;
                const isActive = streamingFilter === provider.id;
                return (
                  <button
                    key={provider.id}
                    onClick={() => {
                      haptics.soft();
                      setStreamingFilter(provider.id as any);
                    }}
                    className={`flex-shrink-0 px-4 py-3 rounded-2xl font-bold text-xs transition-all border flex items-center gap-2 ${isActive ? 'bg-charcoal dark:bg-[#202020] text-white border-charcoal dark:border-forest/50 shadow-lg scale-105' : 'bg-white dark:bg-[#202020] text-stone-600 dark:text-stone-500 border-sand dark:border-white/5 hover:border-stone-300 dark:hover:border-white/10 shadow-sm'}`}
                  >
                    {provider.isEmoji ? (
                      <span className="text-lg leading-none">{provider.logo}</span>
                    ) : provider.logo ? (
                      <img src={provider.logo} alt="" className="w-5 h-5 object-contain" />
                    ) : null}
                    {provider.id === 'all' ? t('common.all') : provider.id === 'cinema' ? t('discover.cinema') : provider.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex p-1.5 bg-stone-100 dark:bg-[#161616] rounded-2xl border border-stone-200/50 dark:border-white/5 w-full shadow-inner transition-colors">
              {(['popularity', 'date', 'alpha'] as SortOption[]).map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    haptics.soft();
                    setSortBy(opt);
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${sortBy === opt ? 'bg-white dark:bg-[#202020] text-forest dark:text-bitter-lime shadow-sm dark:shadow-black/30' : 'text-stone-400 dark:text-stone-600'}`}
                >
                  {opt === 'popularity' ? (
                    <Flame size={14} />
                  ) : opt === 'date' ? (
                    <Calendar size={14} />
                  ) : (
                    <ArrowUpAZ size={14} />
                  )}
                  {opt === 'popularity' ? t('discover.sortPop') : opt === 'date' ? t('discover.sortDate') : 'A-Z'}
                </button>
              ))}
            </div>
          </div>
          {activeFilterCount > 0 && (
            <div className="flex justify-end border-t border-stone-100 pt-4 dark:border-white/5">
              <button
                type="button"
                onClick={resetFilters}
                className="text-[10px] font-black uppercase tracking-widest text-stone-400 transition-colors hover:text-charcoal dark:hover:text-white"
              >
                {t('feed.clearFilters')}
              </button>
            </div>
          )}
          <button type="button" onClick={() => setFiltersOpen(false)} className="min-h-11 w-full rounded-xl bg-forest px-4 py-3 text-xs font-black text-white">{t('pageActions.showResults')}</button>
        </div>
        </ActionSheet>
      )}
      </>

      {/* Mes rangées : mes plateformes, le ciné de la semaine, de quoi démarrer.
          Seulement quand on flâne : un filtre ou une envie veut voir ses résultats
          tout de suite, et « Sur tes plateformes » répéterait le filtre plateforme. */}
      {userProfile && !isSearchActive && !aiResult && !moodSummary && activeFilterCount === 0 && (
        <PersonalShelves mediaType={mediaType} profile={userProfile} onPreview={onPreview} onEditHabits={onEditHabits} onOpenCalendar={onOpenCalendar} />
      )}

      {/* Au cinéma : la semaine des salles, comme dans le calendrier. */}
      {cinemaWeekMode ? (
        <CinemaWeekSections
          favoriteCinemas={favoriteCinemas}
          knownTmdbIds={new Set([...watchedIds, ...watchlistIds])}
          places={places}
          onSelectMovie={(tmdbId) => onPreview(tmdbId, 'movie')}
          onQuickWatchlist={(tmdbId) => void onQuickWatchlist?.(tmdbId, 'movie')}
          onWatchWith={onWatchWith ? (tmdbId) => onWatchWith(tmdbId, 'movie') : undefined}
          onShowtimes={onShowtimes}
          onManageCinemas={onManageCinemas}
        />
      ) : (
      /* RESULTS GRID */
      <div className="space-y-6">
        {!isSearchActive && !aiResult && !moodSummary && (
          <h2 className="px-1 text-[17px] font-black tracking-[-0.04em] text-charcoal dark:text-white">{gridTitle}</h2>
        )}
        {gridLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-6">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="flex flex-col gap-3 animate-[fadeIn_0.4s_ease-out]">
                <div className="relative aspect-[2/3] rounded-[2.5rem] bg-stone-100 dark:bg-[#161616] overflow-hidden">
                  <div className="absolute inset-0 shimmer" />
                </div>
                <div className="px-1 space-y-2">
                  <div className="h-4 bg-stone-100 dark:bg-[#161616] rounded-lg w-3/4 relative overflow-hidden">
                    <div className="absolute inset-0 shimmer" />
                  </div>
                  <div className="h-3 bg-stone-100 dark:bg-[#161616] rounded-lg w-1/2 relative overflow-hidden">
                    <div className="absolute inset-0 shimmer" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : gridSections.every((s) => s.items.length === 0) ? (
          <div className="py-24 flex flex-col items-center justify-center text-center px-8 bg-white dark:bg-[#1a1a1a] rounded-[3rem] border border-stone-100 dark:border-white/5 shadow-sm transition-all">
            <div className="w-16 h-16 bg-stone-50 dark:bg-[#202020] rounded-full flex items-center justify-center text-stone-300 dark:text-stone-700 mb-6">
              <Search size={24} />
            </div>
            <h3 className="font-black text-charcoal dark:text-white text-base mb-2">
              {t('feed.noResults')}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-600 max-w-[200px] leading-relaxed">
              {t('discover.broaden')}
            </p>
          </div>
        ) : (
          gridSections.map((section) => (
          <section key={section.id} className="space-y-6">
          {section.title && (
            <h2 className="px-1 text-[17px] font-black tracking-[-0.04em] text-charcoal dark:text-white">
              {section.title} <span className="font-bold text-stone-400 dark:text-stone-500">{section.total}</span>
            </h2>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-6">
            {section.items.map((item) => {
              const isWatched = watchedIds.has(item.id);
              const isInWatchlist = watchlistIds.has(item.id);
              const isInCollection = isWatched || isInWatchlist;
              const date = item.release_date || item.first_air_date;
              // Les gestionnaires vont sur la racine de la tuile : pendant une
              // sélection, ils captent aussi le clic du bouton plein cadre et des
              // boutons d'action, qui cochent alors au lieu d'ouvrir ou d'ajouter.
              return (
                <Selectable
                  key={item.id}
                  work={{
                    key: tmdbWorkKey(imdbMedia, item.id),
                    tmdbId: item.id,
                    mediaType: imdbMedia,
                    title: item.title ?? item.name ?? '',
                    year: date ? Number(date.slice(0, 4)) || undefined : undefined,
                    posterUrl: tmdbImage(item.poster_path, 'w500') || undefined,
                    source: 'discover',
                  }}
                >
                  {({ selected, selecting, handlers, style }) => (
                <div
                  {...handlers}
                  style={style}
                  onClick={() => {
                    haptics.medium();
                    rememberResult(item);
                    onPreview(item.id, mediaType);
                  }}
                  className={`group relative flex flex-col gap-3 animate-[fadeIn_0.4s_ease-out] cursor-pointer ${selecting && !selected ? 'opacity-80' : ''}`}
                >
                  <div className={`relative aspect-[2/3] rounded-[2.5rem] overflow-hidden shadow-sm dark:shadow-black/20 group-hover:shadow-xl dark:group-hover:shadow-black/40 group-hover:-translate-y-1 transition-all duration-500 bg-stone-100 dark:bg-[#161616] ${selected ? SELECTED_RING : ''}`}>
                    <SelectionCheck selected={selected} className="top-3 right-3" />
                    <img
                      src={tmdbImage(item.poster_path, 'w342')}
                      className={`w-full h-full object-cover ${isInCollection ? 'opacity-80' : ''}`}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                    {/* Cible clavier : la tuile était un <div onClick>, donc
                        inatteignable au clavier et invisible pour un lecteur d'écran.
                        Les boutons d'action (z-20) restent au-dessus. */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        haptics.medium();
                        rememberResult(item);
                        onPreview(item.id, mediaType);
                      }}
                      aria-label={item.title || item.name}
                      className="absolute inset-0 z-[5] rounded-[2.5rem] focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime-400 focus-visible:ring-offset-2"
                    />
                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                    <div className="absolute top-3 left-3 z-10">
                      <StreamingBadge
                        mediaId={item.id}
                        mediaType={mediaType}
                        releaseDate={item.release_date || item.first_air_date}
                        hideCinemaBadge={streamingFilter === 'cinema'}
                      />
                    </div>
                    {/* Note du public : IMDb, TMDB à défaut */}
                    {pickFromLookup(imdbRatings, imdbMedia, item.id, item.vote_average) && (
                      <PublicRatingBadge
                        rating={pickFromLookup(imdbRatings, imdbMedia, item.id, item.vote_average)}
                        className="absolute top-3 right-3 bg-black/40 backdrop-blur-md px-2 py-1 rounded-lg text-white z-10"
                      />
                    )}
                    {/* Collection badge */}
                    {isWatched && (
                      <div className="absolute bottom-3 left-3 z-20 bg-forest/90 text-white px-2 py-1 rounded-full flex items-center gap-1 text-[9px] font-black backdrop-blur-sm shadow">
                        <Check size={9} strokeWidth={3} /> {t('feed.watched')}
                      </div>
                    )}
                    {isInWatchlist && !isWatched && (
                      <div className="absolute bottom-3 left-3 z-20 bg-orange-400/90 text-white px-2 py-1 rounded-full flex items-center gap-1 text-[9px] font-black backdrop-blur-sm shadow">
                        <Bookmark size={9} fill="currentColor" /> Watchlist
                      </div>
                    )}
                    {/* Action buttons */}
                    {!isInCollection && (
                      <div className="absolute bottom-3 right-3 flex gap-2 z-20 transition-all duration-300 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:translate-y-2 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-hover:translate-y-0">
                        {onQuickWatchlist && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              haptics.soft();
                              rememberResult(item);
                              setQuickAddingId(item.id);
                              onQuickWatchlist(item.id, mediaType).finally(() =>
                                setQuickAddingId(null)
                              );
                            }}
                            disabled={quickAddingId === item.id}
                            className="w-10 h-10 bg-white/90 dark:bg-[#1a1a1a]/90 text-charcoal dark:text-white rounded-full flex items-center justify-center shadow-lg backdrop-blur-sm active:scale-95 transition-transform"
                          >
                            {quickAddingId === item.id ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <Bookmark size={16} />
                            )}
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            haptics.medium();
                            rememberResult(item);
                            onSelectMovie(item.id, mediaType);
                          }}
                          className="w-10 h-10 bg-forest dark:bg-lime-500 text-white dark:text-black rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform"
                        >
                          <Plus size={20} strokeWidth={3} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="px-1">
                    <h4 className="text-sm font-black text-charcoal dark:text-white leading-tight line-clamp-2 mb-1 group-hover:text-forest dark:group-hover:text-lime-500 transition-colors">
                      {item.title || item.name}
                    </h4>
                    {mediaType === 'movie' && places?.get(item.id) ? (
                      <MyPlacePill
                        screening={places.get(item.id)!}
                        className="mb-1.5 !h-8 max-w-full !px-3 !text-[11px]"
                        onClick={
                          selecting || !onShowtimes
                            ? undefined
                            : () => onShowtimes({ tmdbId: item.id, title: item.title ?? '', posterUrl: tmdbImage(item.poster_path, 'w500') || undefined, releaseDate: item.release_date })
                        }
                      />
                    ) : (
                      mediaType === 'movie' &&
                      streamingFilter === 'cinema' &&
                      onShowtimes && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (selecting) return;
                            haptics.soft();
                            onShowtimes({ tmdbId: item.id, title: item.title ?? '', posterUrl: tmdbImage(item.poster_path, 'w500') || undefined, releaseDate: item.release_date });
                          }}
                          aria-label={t('showtimes.open', { title: item.title ?? '' })}
                          className="mb-1.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-bitter-lime px-3 text-[11px] font-black text-charcoal shadow-sm transition active:scale-95"
                        >
                          <Ticket size={13} strokeWidth={2.4} />
                          {t('showtimes.button')}
                        </button>
                      )
                    )}
                    <p className="text-xs text-stone-500 dark:text-stone-600 font-semibold">
                      {(item.release_date || item.first_air_date)?.split('-')[0]}
                      {item.vote_count && item.vote_count > 0 ? (
                        <span className="ml-2 text-[9px] font-bold text-stone-400">
                          💬{' '}
                          {item.vote_count >= 1000
                            ? `${(item.vote_count / 1000).toFixed(1)}k`
                            : item.vote_count}{' '}
                          {t('discover.reviews')}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>
                  )}
                </Selectable>
              );
            })}
          </div>
          {section.items.length < section.total && (
            <button
              type="button"
              onClick={() => {
                haptics.soft();
                setExpandedRoles((roles) => [...roles, section.id]);
              }}
              className="min-h-12 w-full rounded-full border border-stone-200 bg-white text-[13px] font-black text-charcoal dark:border-white/10 dark:bg-[#161616] dark:text-white"
            >
              {t('discover.personAll', { count: section.total })}
            </button>
          )}
          </section>
          ))
        )}
        {/* Les badges de plateforme et le filtre « Plateforme » viennent de JustWatch. */}
        {!gridLoading && gridSections.some((s) => s.items.length > 0) && <JustWatchCredit className="text-center" />}
      </div>
      )}
      </>
      )}
    </div>
  );
};

export default DiscoverView;
