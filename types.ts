export interface RatingCriteria {
  story: number;
  visuals: number;
  acting: number;
  sound: number;
}

export interface QualityMetrics {
  scenario: number;
  acting: number;
  visual: number;
  sound: number;
}

export type ThemeColor = 'orange' | 'green' | 'yellow' | 'blue' | 'purple' | 'black';

export type MovieStatus = 'watched' | 'watchlist';

export type PacingType = 'slow' | 'perfect' | 'fast';

export interface ActorInfo {
  id: number;
  name: string;
}

export interface VibeCriteria {
  story: number;
  emotion: number;
  fun: number;
  visual: number;
  tension: number;
}

export type RewatchSentiment = 'better' | 'same' | 'worse' | 'disappointed' | 'discovered' | 'nostalgic';

export type CinemaSubscriptionProvider = 'ugc' | 'pathe' | 'custom';

/**
 * Abonnement cinéma de l'utilisateur.
 *
 * Les deux tarifs sont saisis par l'utilisateur : les valeurs préremplies des
 * fournisseurs connus ne sont que des points de départ modifiables. Le modèle ne
 * conserve volontairement pas d'historique tarifaire (voir utils/cinemaSubscription).
 */
export interface CinemaSubscription {
  id: string;
  provider: CinemaSubscriptionProvider;
  name: string;
  /** Mensualité réellement payée. */
  monthlyPrice: number;
  /** Prix d'une place au tarif normal, sert à valoriser les séances. */
  referenceTicketPrice: number;
  /** Date de début, au format ISO. Les séances antérieures sont ignorées. */
  startDate: string;
  active: boolean;
  createdAt: string;
}

/**
 * Un cinéma suivi par l'utilisateur (jusqu'à cinq, voir `UserProfile.favoriteCinemas`). C'est
 * lui qu'on interroge pour savoir si un film est programmé près de chez lui.
 * L'identifiant est celui d'UGC, il vient de l'annuaire (`cinema-directory`).
 */
export interface FavoriteCinema {
  id: string;
  name: string;
  city: string;
}

/** Un horaire réel proposé par UGC, avec son lien de réservation. */
export interface CinemaShowtime {
  /** Identifiant de séance UGC, unique et réutilisable dans le lien de réservation. */
  id: string;
  /** Absent quand la séance est déjà rangée sous son film dans une programmation. */
  title?: string;
  startsAt: number;
  /** VO, VF, VOSTF… tel qu'UGC l'annonce. */
  version?: string;
  /** Publié le jour même seulement. */
  room?: string;
  endTime?: string;
  cinemaName?: string;
  bookingUrl: string;
}

/**
 * Une journée de programmation, telle qu'UGC l'a publiée.
 *
 * Les jours vides sont décrits eux aussi : le sélecteur les grise au lieu de
 * les cacher. UGC ne publie la semaine suivante qu'au basculement du mercredi,
 * et un jour sans séance doit se lire comme « rien de prévu », pas comme une panne.
 */
export interface CinemaProgrammeDay {
  /** jj/mm/aaaa — la forme qu'UGC attend. */
  date: string;
  /** aaaa-mm-jj, pour construire une date sans réinterpréter la précédente. */
  iso: string;
  showings: number;
  films: number;
}

export interface CinemaProgrammeFilm {
  /** Identifiant UGC, pas TMDB : il ne sert qu'à regrouper les séances. */
  filmId: string;
  title: string;
  posterUrl?: string;
  showtimes: CinemaShowtime[];
}

export interface CinemaProgramme {
  /** Le jour effectivement retenu, qui n'est pas toujours celui demandé. */
  date: string;
  days: CinemaProgrammeDay[];
  films: CinemaProgrammeFilm[];
}

/**
 * Une sortie prévue, avant tout lien éventuel avec la watchlist ou un film vu.
 * Un titre libre est autorisé : on ne connaît pas toujours la fiche TMDB au
 * moment où quelqu'un réserve sa séance.
 *
 * `pending` est le statut d'une séance ouverte depuis la fiche film : le lien de
 * réservation UGC a été suivi, mais rien ne dit que la réservation est allée à
 * son terme. Tant qu'elle n'est pas confirmée, **aucun rappel n'est programmé**.
 */
export type CinemaScreeningStatus = 'pending' | 'scheduled' | 'cancelled' | 'completed';

export interface CinemaScreening {
  id: string;
  profileId: string;
  tmdbId?: number;
  title: string;
  posterUrl?: string;
  startsAt: number;
  cinemaName?: string;
  cinemaAddress?: string;
  format?: string;
  notes?: string;
  status: CinemaScreeningStatus;
  /** Confirmation explicite que la note personnelle concerne cette séance. */
  ratingConfirmedAt?: number;
  reminderOffsetsMinutes: number[];
  /** Séance calée à plusieurs (« voir avec… ») : la proposition d'origine. */
  planId?: string;
  /** Lien de réservation UGC, quand la séance vient de la vraie grille. */
  bookingUrl?: string;
  /** Contenu du QR code du billet (« b:<base64> »), lisible par la seule propriétaire. */
  ticketCode?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CinemaScreeningInput {
  tmdbId?: number;
  title: string;
  posterUrl?: string;
  startsAt: number;
  cinemaName?: string;
  cinemaAddress?: string;
  format?: string;
  notes?: string;
  reminderOffsetsMinutes?: number[];
  /** Absent = 'scheduled', le statut des séances saisies à la main. */
  status?: CinemaScreeningStatus;
  bookingUrl?: string;
  /** Le QR code lu sur la capture du billet ; absent, on ne touche pas à celui qui existe. */
  ticketCode?: string;
}

export type ViewingLocationType = 'cinema' | 'home' | 'other';

export type CinemaViewingPaymentType = 'subscription' | 'paid' | 'invitation' | 'other';

/**
 * Contexte d'une séance. Porté par MovieWatch et non par Movie : un même film peut
 * être vu chez soi, puis au cinéma avec l'abonnement, puis sur invitation.
 */
export interface ViewingContext {
  locationType: ViewingLocationType;
  /** Précisions facultatives sur la séance, conservées avec le visionnage. */
  platformId?: string;
  companions?: string;
  cinemaProvider?: CinemaSubscriptionProvider | 'other';
  cinemaName?: string;
  paymentType?: CinemaViewingPaymentType;
  /** Renseigné uniquement quand paymentType vaut 'subscription'. */
  subscriptionId?: string;
  ticketPrice?: number;
}

export interface MovieWatch {
  id: string;
  watch_number: number;
  watched_at: string;
  ratings: RatingCriteria;
  review?: string;
  sentiment?: RewatchSentiment;
  adaptiveRating?: AdaptiveRatingData;
  /** Absent sur toutes les séances antérieures à la fonctionnalité abonnement. */
  viewingContext?: ViewingContext;
}

/** Une note remplacée par une modification : voir utils/ratingHistory.ts. */
export interface RatingRevision {
  /** La note telle qu'elle s'affichait, au dixième. */
  rating: number;
  /** Profil de la grille d'alors ; « standard » pour une note d'avant Bitter+. */
  profileId?: string;
  /** Moment où elle a été remplacée (ISO). */
  replacedAt: string;
}

export type CriterionGroup = 'base' | 'specific';
export type WeightLabel = 'Essentiel' | 'Important' | 'Standard' | 'Secondaire';

export interface AdaptiveRatingCriterion {
  key: string;
  label: string;
  value: number;
  weight: number;
  weightLabel: WeightLabel;
  group: CriterionGroup;
  description?: string;
}

export interface AdaptiveRatingProfileRef {
  id: string;
  label: string;
  version: number;
}

/**
 * Les traces laissées par un film. L'ordre est significatif : les trois premières
 * sont les empreintes dominantes, les suivantes des nuances.
 */
export type EmotionalImprint =
  | 'emotion'
  | 'wonder'
  | 'jubilation'
  | 'fascination'
  | 'tension'
  | 'malaise'
  | 'trouble'
  | 'shock'
  | 'haunting'
  | 'reflection'
  | 'frustration'
  | 'disappointment'
  | 'indifference';

export interface AdaptiveRatingData {
  profile: AdaptiveRatingProfileRef;
  criteria: AdaptiveRatingCriterion[];
  weightedRating: number;
  legacyRating?: number;
  /** Persisté dans le JSON Bitter+ : aucune colonne ou règle d'accès supplémentaire. */
  imprints?: EmotionalImprint[];
  /**
   * Critères de la grille que l'utilisateur a choisi de ne pas noter.
   *
   * Ils sont absents de `criteria` — c'est ce qui les sort de la note, de la
   * story, des stats et de tout ce qui lit la note détaillée, sans qu'aucun de
   * ces écrans ait à les connaître. Cette liste ne sert qu'à les rouvrir dans
   * le même état. Le critère propre au genre ne peut pas y figurer.
   */
  skipped?: string[];
  /**
   * « simple » : notation Bitter à quatre critères et moyenne simple. Absent :
   * Bitter+. Une note simple sur la grille standard sans critère écarté
   * s'enregistre toujours sans `adaptiveRating`, comme avant.
   */
  mode?: 'simple';
}

/**
 * Où en est l'utilisateur dans une série.
 *
 * Volontairement distinct de `MovieStatus` : « à jour » n'est pas « série
 * terminée ». Quelqu'un peut avoir tout regardé aujourd'hui et découvrir un
 * nouvel épisode la semaine suivante. Confondre les deux obligerait à
 * redescendre une série de `watched` à `watchlist` à chaque diffusion.
 */
export type TvWatchState = 'planned' | 'watching' | 'paused' | 'dropped' | 'completed';

export interface TvProgress {
  state: TvWatchState;
  /** Episode entries are independent of the season verdict. Dates are optional. */
  episodes?: Record<string, TvEpisodeEntry>;
  /** Marque-page : « j'en suis à la saison 2, épisode 4 ». */
  lastSeason?: number;
  lastEpisode?: number;
  /** Saisons déclarées vues en bloc, sans détail d'épisodes. */
  seasonsWatched?: number[];
  /** Notes d'épisode passées de suite. À deux, on ne la demande plus pour cette série. */
  noteSkips?: number;
  /** L'épisode marquant de chaque saison, par numéro de saison. */
  seasonBest?: Record<number, number>;
  updatedAt: number;
}

/**
 * Comment un épisode a été noté.
 *
 * `global` ne pose qu'un chiffre et n'a pas de grille : c'est le geste de
 * quelqu'un qui enchaîne les épisodes. `bitter` détaille en quatre critères,
 * `bitter_plus` les pondère selon un profil. Les trois rendent une note sur la
 * même échelle — sans quoi une moyenne d'épisodes ne voudrait rien dire.
 */
export type TvRatingMode = 'global' | 'bitter' | 'bitter_plus';

/**
 * Un épisode vu, noté, ou les deux.
 *
 * Un épisode se note avec **la même grille qu'un film** : Bitter (quatre
 * critères, moyenne simple) ou Bitter+ (profil, pondérations, critère
 * spécifique). Un simple nombre de 0 à 10 aurait été plus court à écrire, mais
 * il aurait fait cohabiter deux échelles dans la même application : la note
 * d'un épisode n'aurait pas voulu dire la même chose que celle d'un film.
 */
/** Une réaction à chaud après un épisode : 😱 🔥 😭 😂. */
export type EpisodeReaction = 'shock' | 'fire' | 'cry' | 'laugh';

export interface TvEpisodeEntry {
  seasonNumber: number;
  episodeNumber: number;
  watched: boolean;
  watchedAt?: string;
  /**
   * La note affichée : moyenne simple en Bitter, moyenne pondérée en Bitter+.
   * Redondante avec `adaptiveRating.weightedRating`, et c'est voulu — tout
   * l'affichage lit ce champ sans avoir à connaître la grille.
   */
  rating?: number;
  /**
   * La grille qui a produit `rating`, conservée pour pouvoir la rouvrir.
   * Absente sur les notes posées avant la grille complète.
   */
  adaptiveRating?: AdaptiveRatingData;
  /** Quelle grille rouvrir. Absent = note héritée, antérieure aux trois modes. */
  ratingMode?: TvRatingMode;
  review?: string;
  /** Les réactions posées en sortant de l'épisode, jamais montrées avant qu'il soit vu. */
  reactions?: EpisodeReaction[];
  runtime?: number;
  updatedAt: number;
}

/**
 * Un film, une série, ou **une saison**.
 *
 * Une saison est un `Movie` comme un autre : `mediaType: 'tv'` et un
 * `seasonNumber`. Elle hérite ainsi de la notation Bitter/Bitter+, des cartes,
 * de la synchronisation et des sauvegardes sans code dédié. La série est la
 * ligne au-dessus, sans `seasonNumber`, qui porte la progression.
 *
 * `tmdbId` d'une saison est l'identifiant TMDB DE LA SAISON, pas celui de la
 * série : c'est `seriesTmdbId` qui fait le lien. Deux saisons d'une même série
 * ont donc deux `tmdbId` différents.
 */
export interface Movie {
  id: string;
  tmdbId?: number;
  title: string;
  director: string;
  directorId?: number;
  actors: string;
  actorIds?: ActorInfo[];
  year: number;
  releaseDate?: string;
  runtime?: number;
  genre: string;
  ratings: RatingCriteria;
  review: string;
  comment?: string;
  dateAdded: number;
  dateWatched?: number;
  theme: ThemeColor;
  posterUrl?: string;
  status: MovieStatus;
  tmdbRating?: number;
  /**
   * Note IMDb, prioritaire sur `tmdbRating` à l'affichage (voir utils/publicRating).
   * Jamais écrite dans `user_movies` : elle vient du cache partagé `imdb_ratings`
   * et se recalcule sur chaque appareil, la synchro n'a donc rien à en savoir.
   */
  imdbRating?: number;
  imdbVotes?: number;
  /** Dernière consultation du cache IMDb, qu'une note ait été trouvée ou non. */
  imdbCheckedAt?: number;
  rewatch?: boolean;
  tags?: string[];
  smartphoneFactor?: number;
  vibe?: VibeCriteria;
  qualityMetrics?: QualityMetrics;
  hype?: number;
  pacing?: PacingType;
  symptoms?: string[];
  // Nouveaux champs pour Séries TV
  mediaType?: 'movie' | 'tv';
  numberOfSeasons?: number;
  /** Absent = l'œuvre entière : un film, ou la ligne-série. */
  seasonNumber?: number;
  /** Identifiant TMDB de la série parente. Porté par les lignes-saisons. */
  seriesTmdbId?: number;
  seriesTitle?: string;
  /** Porté par la ligne-série uniquement, jamais par une saison. */
  tvProgress?: TvProgress;
  // Système rewatch
  watch_count?: number;
  watches?: MovieWatch[];
  first_rating?: number;
  current_rating?: number;
  avg_rating?: number;
  preferred_display_mode?: 'latest' | 'average';
  // Système de notation adaptatif (V1)
  adaptiveRating?: AdaptiveRatingData;
  /** Notes remplacées, de la plus ancienne à la plus récente. Absent tant qu'on n'a jamais changé d'avis. */
  ratingHistory?: RatingRevision[];
  /** Faux quand l'utilisateur retire ce film du fil de ses espaces. */
  shareToFeed?: boolean;
}

export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  gender?: 'h' | 'f';
  age?: number;
  viewingPreference?: 'cinema' | 'streaming' | 'both';
  streamingPlatforms?: string[];
  movies: Movie[];
  createdAt: number;
  seenTutorials?: string[];
  severityIndex?: number;
  patienceLevel?: number; // Used as Rhythm Index in V2 Logic
  favoriteGenres?: string[];
  depthIndex?: number; // Optional: inferred from genres
  isOnboarded?: boolean;
  role?: string;
  joinedSpaceIds?: string[];
  /** Descripteur `dicebear:style:graine`, ou URL d'image. Voir utils/avatar.ts. */
  avatarUrl?: string;
  cinemaSubscription?: CinemaSubscription;
  favoriteCinema?: FavoriteCinema;
  favoriteCinemas?: FavoriteCinema[];
  /** Chaîne déclarée à l'inscription. Seul UGC a un annuaire de salles pour l'instant. */
  cinemaChain?: 'ugc' | 'pathe' | 'other';
}

export type MovieFormData = Omit<Movie, 'id' | 'dateAdded'>;

export interface TMDBSearchResult {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string;
  release_date?: string;
  first_air_date?: string;
  media_type?: 'movie' | 'tv';
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
}
