import ActionSheet from './ActionSheet';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Plus,
  Users,
  Star,
  Loader2,
  Film,
  Trash2,
  X,
  Copy,
  Check,
  History,
  Bookmark,
  CheckCircle2,
  Ticket,
  UserCheck,
  UserMinus,
  AlertTriangle,
  BarChart3,
  ChevronRight,
  Settings,
  Flag,
  UserPlus,
} from 'lucide-react';
import {
  SharedSpace,
  SharedMovie,
  SpaceMember,
  MovieRating,
  getSpaceMovies,
  getSpaceMembers,
  getSpaceRatings,
  getSpaceMovieVotes,
  setMovieVote,
  markMovieAsWatched,
  deleteSharedMovie,
  leaveSharedSpace,
  subscribeToSpace,
  MovieVote,
  MemberFilm,
  addMovieToSpace,
} from '../services/supabase';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage } from '../utils/tmdbImage';
import SpacePitchPanel, { MemberTaste } from './SpacePitchPanel';
import PlanPanel from './PlanPanel';
import { ShowtimesSheet } from './ShowtimesList';
import { fetchFavoriteCinemasOf } from '../services/cinemaDirectory';
import { buildShowtimeSources } from '../utils/favoriteCinemas';
import { SlotDraft, WatchPlan, acceptSlot, chosenSlotOf, currentPlanFor, getSpacePlans, proposePlan, subscribeToPlans } from '../services/plans';
import SpaceTodoStack from './SpaceTodoStack';
import SwipeRow from './SwipeRow';
import { SELECTED_RING, Selectable, SelectionCheck } from './SelectableWork';
import { useWorkSelection } from '../contexts/WorkSelectionContext';
import { longPressStyle } from '../utils/useLongPress';
import type { SelectedWork } from '../utils/navActions';
import { backdropKey, useBackdrops } from '../services/backdrops';
import { monogramOf, tintOf } from '../utils/spaceLook';
import { TodoItem, buildTodo, personalVerdicts as personalWorks, readSkipped, skipTodo } from '../services/spaceTodo';
import { publishVerdictToSpaces } from '../services/spaceSync';
import { formatRating, formatSlot } from '../supabase/functions/notify/messages.ts';
import { getDisplayWeightedRating, hasVerdict } from '../utils/rating';
import { useLanguage } from '../contexts/LanguageContext';
import { CinemaScreening, FavoriteCinema, Movie } from '../types';
import { SCREENINGS_CHANGED, linkScreeningToPlan, listSpaceScreeningMatches, listUpcomingScreenings } from '../services/screenings';
import { isSameScreening, myScreeningFor, slotFromScreening } from '../utils/myPlace';
import MyPlaceTicket, { PlacePerson } from './MyPlaceTicket';
import PlanInvitation from './PlanInvitation';
import TicketQrSheet from './TicketQrSheet';
import { cachedTicketCode } from '../utils/ticketCode';
import { useResumeRefresh } from '../utils/useResumeRefresh';
import { avatarSrc } from '../utils/avatar';
import MemberProfileModal from './MemberProfileModal';
import SpaceSettingsModal from './SpaceSettingsModal';
import SharingNotice from './SharingNotice';
import PublicRatingBadge from './PublicRatingBadge';
import { shareSpaceInvite } from '../services/spaceInvite';
import { CommonFilmsPreview, addCommonFilms, commonFilmsAsked, commonFilmsPreview, markCommonFilmsAsked } from '../services/commonFilms';
import CommonFilmsSheet from './CommonFilmsSheet';
import PushStatusCard from './PushStatusCard';
import RecommendSheet from './RecommendSheet';
import ArrivalSeenSheet from './ArrivalSeenSheet';
import { Recommendable, arrivalPending, markArrivalDone, recommendFilms, recommendable, unansweredFilms } from '../services/recommendations';
import { setSkipped } from '../services/verdicts';
import ReportSheet from './ReportSheet';
import { ReportTarget, useBlockedUsers } from '../services/moderation';
import { ImdbLookup, useImdbRatings } from '../services/imdb';
import { pickFromLookup, pickPublicRating } from '../utils/publicRating';
import VerdictSheet from './verdict/VerdictSheet';
import MonthlyRecap from './verdict/MonthlyRecap';
import SpaceGames from './SpaceGames';
import SpaceStatsView from './verdict/SpaceStatsView';
import { Avatar, Poster, ProgressRing, VerdictPerson } from './verdict/VerdictBits';
import { VerdictExtras, emptyExtras, loadVerdictExtras, subscribeToVerdicts } from '../services/verdicts';
import { membersWithPush } from '../services/voteReminders';
import { SpaceSuggestion, getSpaceSuggestions, proposeSuggestion } from '../services/spaceSuggestions';
import { agreementOf, expectedRaters, fmt1, guessLeaderboard, mean, notesNeeded, spreadOf, verdictState } from '../utils/verdict';
import { MEMBER_INK, memberColorMap } from '../utils/memberColors';

interface SharedSpaceViewProps {
  actionRequest?: import('../utils/pageActions').SpaceActionRequest;
  onInviteReady?: (handler: (() => void) | null) => void;
  space: SharedSpace;
  currentUserId: string;
  onBack: () => void;
  onAddMovie: () => void;
  /**
   * Ouvre le formulaire de notation habituel sur un film déjà présent dans l'espace.
   * Il vit dans App, comme pour la collection personnelle : c'est ce qui garantit
   * que les deux chemins passent par la même grille.
   */
  onRateMovie: (movie: SharedMovie, existingRating: MovieRating | null) => void;
  /** Collection personnelle, pour comparer ses verdicts a ceux d'un membre. */
  myMovies: Movie[];
  refreshTrigger?: number;
  /** Cinéma favori, pour proposer les vraies séances d'un film. */
  favoriteCinema?: FavoriteCinema;
  /** Mes cinémas, dans l'ordre : la feuille des séances y ajoute ceux des membres. */
  favoriteCinemas?: FavoriteCinema[];
  onManageCinemas?: () => void;
  /** Film à ouvrir d'emblée : celui d'une notification touchée. */
  focusMovieId?: string | null;
  onFocusHandled?: () => void;
  onToast?: (message: string) => void;
  /** Un film hors de l'espace (profil d'un membre) : « Ma note » ou sa fiche. */
  /** `onReturn` rouvre le profil du membre une fois le film refermé. */
  onOpenFilm?: (tmdbId: number, mediaType: 'movie' | 'tv', onReturn?: () => void) => void;
}

/** Teintes des membres, dans l'ordre de la liste ; la mienne est l'anthracite. */

/** Avatar d'un membre : sa photo, sinon son initiale sur sa teinte. */
/** Invitations écartées (« Pas cette fois ») : elles ne reviennent pas sur cet appareil. */
const DISMISSED_INVITES_KEY = 'bitter:dismissed-invites';
const readDismissedInvites = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DISMISSED_INVITES_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
};
const writeDismissedInvites = (ids: Set<string>) => {
  try {
    localStorage.setItem(DISMISSED_INVITES_KEY, JSON.stringify([...ids].slice(-100)));
  } catch {
    /* stockage indisponible : l'invitation reviendra, sans plus */
  }
};

const MemberDot: React.FC<{ member: SpaceMember; color?: string; isMe: boolean; className?: string }> = ({
  member,
  color,
  className = '',
}) => {
  const src = avatarSrc(member.profile?.avatar_url);
  return (
    <span
      className={`rounded-full overflow-hidden flex items-center justify-center font-black shrink-0 ${className}`}
      style={{ background: color ?? '#78716C', color: MEMBER_INK }}
    >
      {src ? (
        <img src={src} alt="" className="w-full h-full object-cover" />
      ) : (
        (member.profile?.first_name || '?')[0].toUpperCase()
      )}
    </span>
  );
};

/** Une affiche introuvable laisse voir le fond plutôt qu'une icône d'image cassée. */
const hideBroken = (e: React.SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.visibility = 'hidden';
};

/** Affiche d'une ligne de film. */
const MoviePoster: React.FC<{ url?: string }> = ({ url }) => (
  <span className="w-11 h-[66px] shrink-0 rounded-[10px] overflow-hidden bg-stone-200 dark:bg-[#161616] flex items-center justify-center">
    {url ? (
      <img src={resizeTmdbImage(url, 'w185')} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" onError={hideBroken} />
    ) : (
      <Film size={14} className="text-stone-400" />
    )}
  </span>
);

const SharedSpaceView: React.FC<SharedSpaceViewProps> = ({
  space: initialSpace,
  currentUserId,
  onBack,
  onAddMovie,
  onRateMovie,
  myMovies,
  refreshTrigger,
  favoriteCinema,
  favoriteCinemas,
  onManageCinemas,
  focusMovieId,
  onFocusHandled,
  onToast,
  onOpenFilm,
  actionRequest,
  onInviteReady,
}) => {
  const { t } = useLanguage();
  /** La liste des membres, ouverte depuis la rangée d'avatars de l'en-tête. */
  const [showMembers, setShowMembers] = useState(false);
  const [movies, setMovies] = useState<SharedMovie[]>([]);
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [votes, setVotes] = useState<MovieVote[]>([]);
  /** Séances proposées ou calées, par film. */
  const [plans, setPlans] = useState<WatchPlan[]>([]);
  const reloadPlans = () => getSpacePlans(initialSpace.id).then(setPlans);
  // Notes IMDb des films de l'espace. Les saisons, qu'IMDb ne note pas, gardent TMDB.
  const imdbRatings = useImdbRatings(
    movies
      .filter((m) => m.tmdb_id && (m as { season_number?: number | null }).season_number == null)
      .map((m): ImdbLookup => ({ mediaType: m.media_type === 'tv' ? 'tv' : 'movie', tmdbId: m.tmdb_id! })),
    'high'
  );
  const [loading, setLoading] = useState(true);
  const [expandedMovie, setExpandedMovie] = useState<string | null>(null);
  /** Film d'une notification touchée, en attente de ses séances proposées. */
  const pendingInviteFocus = useRef<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const [selectedMember, setSelectedMember] = useState<SpaceMember | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const blocked = useBlockedUsers();

  /**
   * Ce qui manquait à tout l'écran : de quoi dire que ça a raté.
   *
   * `loadError` distingue un espace refusé d'un espace vide, les deux affichaient
   * jusqu'ici le même « c'est encore calme ici ». `actionError` porte l'échec d'une
   * écriture, qui passait totalement inaperçu.
   */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  /** Vrai quand le chargement dépasse dix secondes. */
  const [slow, setSlow] = useState(false);
  /** Toutes les notes de l'espace, pour raisonner sur le groupe et non film par film. */
  const [allRatings, setAllRatings] = useState<MovieRating[]>([]);
  /** Ce qui entoure les verdicts : pas vus, paris, réactions, débat, relances. */
  const [extras, setExtras] = useState<VerdictExtras>(emptyExtras);
  const reloadExtras = () => loadVerdictExtras(initialSpace.id).then(setExtras);
  /** Fiche verdict ouverte, et vue « Nos stats ». */
  const [openVerdictId, setOpenVerdictId] = useState<string | null>(null);
  const [showStats, setShowStats] = useState(false);
  /** Palmarès déplié au-delà du 4e, et verdicts en cours dépliés. */
  const [showAllRanked, setShowAllRanked] = useState(false);
  const [showOngoing, setShowOngoing] = useState(false);
  /** Co-membres qui reçoivent les notifications : les autres sont relancés par message. */
  const [pushIds, setPushIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    void membersWithPush().then(setPushIds);
  }, []);
  /** L'espace peut être renommé pendant la session : on garde la version à jour. */
  const [space, setSpace] = useState(initialSpace);
  const [choosingPlan, setChoosingPlan] = useState(false);
  const handledAction = useRef(0);
  const handleInvite = async () => {
    haptics.medium();
    const result = await shareSpaceInvite(t('spaces.inviteText', { name: space.name, code: space.invite_code }), space.invite_code);
    if (result === 'copied') onToast?.(t('spaces.inviteCopied'));
    else if (result === 'failed') setActionError(t('shared.copyFailed', { code: space.invite_code }));
  };
  useEffect(() => {
    onInviteReady?.(() => { void handleInvite(); });
    return () => onInviteReady?.(null);
  }, [onInviteReady, space, t]);
  useEffect(() => {
    if (!actionRequest || actionRequest.id === handledAction.current) return;
    handledAction.current = actionRequest.id;
    if (actionRequest.kind === 'recommend') setRecommending(true);
    else setChoosingPlan(true);
  }, [actionRequest]);
  /**
   * Bandeau de première ouverture.
   *
   * Par espace ET par personne : quelqu'un peut être membre de plusieurs espaces,
   * et l'avertissement porte sur ce qu'il expose à CE groupe. Le stockage local
   * suffit, se tromper coûte un bandeau vu deux fois, pas une donnée exposée.
   */
  const noticeKey = `bitter_space_notice_${initialSpace.id}_${currentUserId}`;
  const [noticeSeen, setNoticeSeen] = useState(
    () => localStorage.getItem(noticeKey) === '1'
  );

  useEffect(() => {
    setSpace(initialSpace);
  }, [initialSpace]);

  useEffect(() => {
    loadData();
  }, [space.id, refreshTrigger]);

  /**
   * Temps réel. `subscribeToSpace` était écrit depuis le début et importé nulle part :
   * un membre ne voyait jamais l'action d'un autre sans quitter l'espace et y revenir,
   * ce qui vidait la fonctionnalité de sa raison d'être.
   *
   * Les canaux des notes et des votes ne peuvent pas être filtrés par espace, ces
   * tables n'ayant pas de `space_id`. On regroupe donc les rafales dans un court
   * délai plutôt que de relancer trois lectures à chaque évènement reçu.
   */
  /**
   * Compteur de reprise.
   *
   * Il sert de dépendance à l'abonnement temps réel : l'incrémenter démonte les
   * canaux et les rouvre. Un canal suspendu par iOS ne se réveille pas tout seul,
   * et rien ne le signale : sans cette reconstruction, l'écran restait branché sur
   * une connexion morte tout en paraissant à jour.
   */
  const [resumeTick, setResumeTick] = useState(0);

  useResumeRefresh(() => {
    setResumeTick((n) => n + 1);
    loadData(true);
  });

  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;

    const scheduleReload = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        pending = null;
        loadData(true);
      }, 400);
    };

    const unsubscribe = subscribeToSpace(space.id, scheduleReload, scheduleReload);
    const unsubscribePlans = subscribeToPlans(space.id, () => {
      reloadPlans();
    });
    const unsubscribeVerdicts = subscribeToVerdicts(space.id, scheduleReload);

    return () => {
      if (pending) clearTimeout(pending);
      unsubscribe();
      unsubscribePlans();
      unsubscribeVerdicts();
    };
  }, [space.id, resumeTick]);

  /**
   * `silent` sert aux rafraîchissements déclenchés par un autre membre : remettre
   * l'écran en chargement ferait clignoter la liste à chaque vote reçu.
   */
  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    setSlow(false);
    setLoadError(null);
    const slowTimer = setTimeout(() => setSlow(true), 10000);

    // `finally` plutôt qu'une simple ligne en fin de fonction : une exception
    // laissée passer bloquerait l'indicateur pour de bon, et le bouton actualiser
    // tournerait dans le vide sans plus jamais s'arrêter.
    try {
      const [movies, members, votes, ratings] = await Promise.all([
        getSpaceMovies(space.id),
        getSpaceMembers(space.id),
        getSpaceMovieVotes(space.id),
        getSpaceRatings(space.id),
      ]);

      // La première erreur suffit : les trois lectures échouent pour la même raison
      // quand c'est le RLS ou le réseau qui refuse.
      const failure = movies.error || members.error || votes.error;
      if (failure) setLoadError(failure);

      // Deduplicate movies and members
      const uniqueMovies = Array.from(new Map(movies.data.map((m) => [m.id, m])).values());
      const uniqueMembers = Array.from(new Map(members.data.map((m) => [m.id, m])).values());

      setMovies(uniqueMovies);
      setMembers(uniqueMembers);
      setVotes(votes.data);
      setAllRatings(ratings.data);
      reloadPlans();
      void reloadExtras();
    } catch (e) {
      console.warn('[Espaces] Chargement interrompu :', e);
      setLoadError(t('shared.loadFailedTitle'));
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setLoading(false);
    }
  };

  /**
   * Films en commun : à l'arrivée (dès qu'on est deux), les films que tu as
   * notés et qu'un autre membre a notés aussi. On demande une fois, puis de
   * nouveau seulement quand quelqu'un rejoint l'espace. Oui : ajout groupé côté
   * serveur, sans notification, puis « Nos stats » pour voir où vous en êtes.
   */
  const [commonOffer, setCommonOffer] = useState<CommonFilmsPreview | null>(null);
  const pushNudgeKey = `bitter_space_push_nudge_${currentUserId}`;
  const [pushNudgeHidden, setPushNudgeHidden] = useState(() => {
    try {
      return Number(localStorage.getItem(pushNudgeKey)) > Date.now();
    } catch {
      return false;
    }
  });
  const hidePushNudge = () => {
    setPushNudgeHidden(true);
    try {
      localStorage.setItem(pushNudgeKey, String(Date.now() + 30 * 86_400_000));
    } catch {
      // Stockage indisponible : la carte reviendra à la prochaine visite, sans plus.
    }
  };
  /** « Je recommande » ouvert depuis l'espace, et l'arrivée en deux étapes. */
  const [recommending, setRecommending] = useState(false);
  const [arrival, setArrival] = useState<'seen' | 'recommend' | null>(null);
  const [recoBusy, setRecoBusy] = useState(false);
  const arrivalChecked = useRef(false);
  const [addingCommon, setAddingCommon] = useState(false);
  const activeCount = members.filter((m) => m.is_active !== false).length;
  useEffect(() => {
    if (loading || loadError || activeCount < 2 || !currentUserId) return;
    if (commonFilmsAsked(space.id, currentUserId, activeCount)) return;
    let alive = true;
    void commonFilmsPreview(space.id).then((preview) => {
      if (alive && preview && preview.count > 0) setCommonOffer(preview);
    });
    return () => {
      alive = false;
    };
  }, [space.id, currentUserId, activeCount, loading, loadError]);
  const answerCommonFilms = async (yes: boolean) => {
    markCommonFilmsAsked(space.id, currentUserId, activeCount);
    if (!yes) {
      setCommonOffer(null);
      return;
    }
    haptics.medium();
    setAddingCommon(true);
    const result = await addCommonFilms(space.id);
    setAddingCommon(false);
    setCommonOffer(null);
    if ('error' in result) {
      haptics.error();
      setActionError(result.error);
      return;
    }
    haptics.success();
    onToast?.(result.added === 1 ? t('commonFilms.addedOne') : t('commonFilms.added', { count: String(result.added) }));
    await loadData(true);
    if (result.added > 0) setShowStats(true);
  };

  /**
   * L'arrivée : une fois, dans les 30 jours qui suivent, « Lesquels as-tu vus ? »
   * puis « Que leur recommandes-tu ? ». Une étape sans matière est sautée.
   */
  const myRecommendable = useMemo(() => recommendable(myMovies, movies), [myMovies, movies]);
  const unanswered = useMemo(
    () => unansweredFilms(movies, allRatings, extras.skips, currentUserId),
    [movies, allRatings, extras.skips, currentUserId]
  );
  const myJoinedAt = members.find((m) => m.profile_id === currentUserId)?.joined_at;
  useEffect(() => {
    if (arrivalChecked.current || loading || loadError || activeCount < 2 || !currentUserId || !myJoinedAt) return;
    arrivalChecked.current = true;
    if (!arrivalPending(space.id, currentUserId, myJoinedAt)) return;
    if (unanswered.length > 0) setArrival('seen');
    else if (myRecommendable.length > 0) setArrival('recommend');
    else markArrivalDone(space.id, currentUserId);
  }, [loading, loadError, activeCount, currentUserId, myJoinedAt, space.id, unanswered.length, myRecommendable.length]);

  const finishArrival = () => {
    markArrivalDone(space.id, currentUserId);
    setArrival(null);
  };
  /** Étape 1 : les films non cochés passent en « pas vu », plus personne ne les demande. */
  const answerArrivalSeen = async (seenIds: string[]) => {
    setRecoBusy(true);
    const notSeen = unanswered.filter((m) => !seenIds.includes(m.id));
    await Promise.all(notSeen.map((m) => setSkipped(m.id, currentUserId, true)));
    setRecoBusy(false);
    void reloadExtras();
    haptics.success();
    if (myRecommendable.length > 0) setArrival('recommend');
    else finishArrival();
  };
  const submitRecommendations = async (films: Recommendable[]) => {
    haptics.medium();
    setRecoBusy(true);
    const result = await recommendFilms(space.id, films);
    setRecoBusy(false);
    if ('error' in result) {
      haptics.error();
      setActionError(result.error);
      return;
    }
    haptics.success();
    onToast?.(result.added === 1 ? t('spaceReco.addedOne') : t('spaceReco.addedMany', { n: String(result.added) }));
    setRecommending(false);
    if (arrival) finishArrival();
    await loadData(true);
  };
  const openRecommend = () => {
    haptics.medium();
    setRecommending(true);
  };

  const handleExpandMovie = (movieId: string) => {
    if (expandedMovie === movieId) {
      setExpandedMovie(null);
    } else {
      setExpandedMovie(movieId);
    }
    haptics.soft();
  };

  const handleLeaveSpace = () => {
    // Le fondateur qui partait laissait un espace sans propriétaire actif : plus
    // personne ne pouvait le renommer, le supprimer, ni même y rentrer. Deux des
    // cinq espaces de production sont morts exactement comme ça.
    if (isOwner && members.length > 1) {
      haptics.error();
      setActionError(t('shared.leaveOwnerBlocked'));
      setShowSettings(true);
      return;
    }

    setConfirmAction({
      message: t('shared.leaveConfirm', { name: space.name }),
      onConfirm: async () => {
        setIsLeaving(true);
        setActionError(null);
        haptics.medium();

        const result = await leaveSharedSpace(space.id, currentUserId);
        setIsLeaving(false);

        if (!result.ok) {
          haptics.error();
          setActionError(result.error ?? t('shared.leaveFailed'));
          return;
        }
        haptics.success();
        onBack();
      },
    });
  };

  const handleVote = async (e: React.MouseEvent, movieId: string, interested: boolean) => {
    e.stopPropagation();
    haptics.medium();
    setActionError(null);

    const result = await setMovieVote(movieId, currentUserId, interested);
    if (!result.ok) {
      haptics.error();
      setActionError(result.error ?? t('shared.voteFailed'));
      return;
    }

    const refreshed = await getSpaceMovieVotes(space.id);
    if (refreshed.error) setActionError(refreshed.error);
    setVotes(refreshed.data);
  };

  const handleMarkAsWatched = (e: React.MouseEvent, movieId: string) => {
    e.stopPropagation();
    setConfirmAction({
      message: t('shared.watchedConfirm'),
      onConfirm: async () => {
        setActionError(null);
        const result = await markMovieAsWatched(movieId);

        if (!result.ok) {
          haptics.error();
          setActionError(result.error ?? t('shared.watchedFailed'));
          return;
        }
        haptics.success();
        loadData();
      },
    });
  };

  const handleDeleteMovie = (e: React.MouseEvent, movieId: string) => {
    e.stopPropagation();
    setConfirmAction({
      message: t('shared.deleteConfirm'),
      onConfirm: async () => {
        setActionError(null);
        // Retrait optimiste : on remet la liste d'aplomb si le serveur refuse.
        setMovies((prev) => prev.filter((m) => m.id !== movieId));

        const result = await deleteSharedMovie(movieId);
        if (!result.ok) {
          haptics.error();
          setActionError(result.error ?? t('shared.deleteFailed'));
          loadData();
          return;
        }
        haptics.error();
      },
    });
  };

  /**
   * Les membres chargés sont uniquement les actifs, alors que les notes et les votes
   * sont lus sans filtre. Compter les uns contre les autres produisait des « 3 sur 2 »,
   * des barres au-delà de cent pour cent, et un consensus testé sur une égalité stricte
   * qu'un ancien membre rendait définitivement inatteignable.
   */
  const activeMemberIds = new Set<string>(members.map((m) => m.profile_id));

  const isOwner = members.some((m) => m.profile_id === currentUserId && m.role === 'owner');

  /**
   * Ce que le groupe dit, par opposition à ce que chacun dit.
   *
   * Un film ne compte que s'il a été noté par au moins deux membres actifs : à un
   * seul avis il n'y a ni consensus ni désaccord, seulement une opinion. L'écart
   * type serait plus juste qu'une amplitude, mais l'amplitude se lit sans
   * explication, et c'est elle qui fait discuter.
   */
  /**
   * Note d'un membre sur un film.
   *
   * La note pondérée de Bitter+ prime dès qu'elle existe : c'est celle que son
   * auteur a réellement vue à l'écran. On ne retombe sur la moyenne simple des
   * quatre critères que pour les notes posées avant l'unification, ou en mode
   * Bitter. Moyenner les deux formes sans distinction fausserait le verdict du
   * groupe, une note pondérée n'étant presque jamais égale à la moyenne brute.
   *
   * Déclarée AVANT `groupStats`, et cet ordre n'est pas cosmétique : le corps
   * d'un `useMemo` s'exécute au moment où on l'écrit, pas plus tard. Placée en
   * dessous, cette fonction était encore dans sa zone morte quand `groupStats`
   * l'appelait — « Cannot access uninitialized variable », et tout l'écran
   * disparaissait.
   *
   * Le défaut a dormi depuis le premier jour : `groupStats` n'atteint cet appel
   * qu'en parcourant les notes du groupe, et il n'y en avait aucune. La toute
   * première note posée dans l'espace l'a réveillé.
   */
  const ratingValue = (r: MovieRating): number => {
    const weighted = r.adaptive_rating?.weightedRating;
    if (typeof weighted === 'number' && Number.isFinite(weighted)) return weighted;
    return (Number(r.story) + Number(r.visuals) + Number(r.acting) + Number(r.sound)) / 4;
  };

  const groupStats = useMemo(() => {
    if (members.length < 2) return null;

    const byMovie = new Map<string, { value: number; profile: string }[]>();
    for (const r of allRatings) {
      if (!activeMemberIds.has(r.profile_id)) continue;
      const list = byMovie.get(r.movie_id) ?? [];
      list.push({ value: ratingValue(r), profile: r.profile_id });
      byMovie.set(r.movie_id, list);
    }

    const judged = [...byMovie.entries()]
      .filter(([, list]) => list.length >= 2)
      .map(([movieId, list]) => {
        const values = list.map((v) => v.value);
        const high = Math.max(...values);
        const low = Math.min(...values);
        return {
          movie: movies.find((m) => m.id === movieId),
          low,
          high,
          spread: high - low,
          average: values.reduce((a, b) => a + b, 0) / values.length,
          voters: list.length,
        };
      })
      .filter((entry) => entry.movie);

    if (judged.length === 0) return null;

    const bySpread = [...judged].sort((a, b) => a.spread - b.spread);

    // Le plus sévère et le plus généreux : moyenne personnelle sur les seuls films
    // que la personne a réellement notés dans cet espace.
    const byMember = new Map<string, number[]>();
    for (const r of allRatings) {
      if (!activeMemberIds.has(r.profile_id)) continue;
      const list = byMember.get(r.profile_id) ?? [];
      list.push(ratingValue(r));
      byMember.set(r.profile_id, list);
    }

    const averages = [...byMember.entries()]
      .filter(([, values]) => values.length > 0)
      .map(([profileId, values]) => ({
        name:
          members.find((m) => m.profile_id === profileId)?.profile?.first_name ??
          t('shared.member'),
        average: values.reduce((a, b) => a + b, 0) / values.length,
      }))
      .sort((a, b) => a.average - b.average);

    /**
     * À qui se fier quand il conseille un film.
     *
     * On compare, film par film, sa note à la mienne dans cet espace, et on retient
     * celui dont l'écart moyen est le plus faible. C'est la question qu'un groupe se
     * pose vraiment, et elle ne se lit sur aucune moyenne générale : deux personnes
     * peuvent noter pareil en moyenne et n'être jamais d'accord sur un film donné.
     */
    const myRatings = new Map<string, number>();
    for (const r of allRatings) {
      if (r.profile_id === currentUserId) myRatings.set(r.movie_id, ratingValue(r));
    }

    const affinity = [...byMember.keys()]
      .filter((profileId) => profileId !== currentUserId)
      .map((profileId) => {
        const gaps = allRatings
          .filter((r) => r.profile_id === profileId && myRatings.has(r.movie_id))
          .map((r) => Math.abs(ratingValue(r) - (myRatings.get(r.movie_id) as number)));
        return {
          id: profileId,
          name:
            members.find((m) => m.profile_id === profileId)?.profile?.first_name ??
            t('shared.member'),
          shared: gaps.length,
          gap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : Infinity,
        };
      })
      // Un seul film en commun ne fait pas une affinité, c'est une coïncidence.
      .filter((entry) => entry.shared >= 2)
      .sort((a, b) => a.gap - b.gap);

    return {
      companion: affinity[0] ?? null,
      judged: judged.length,
      average: judged.reduce((sum, e) => sum + e.average, 0) / judged.length,
      consensus: bySpread[0],
      divisive: bySpread[bySpread.length - 1],
      harshest: averages[0],
      kindest: averages[averages.length - 1],
      /** Sans écart réel, désigner un film consensuel et un film clivant n'a pas de sens. */
      meaningful: bySpread[bySpread.length - 1].spread >= 1 && averages.length >= 2,
    };
  }, [allRatings, movies, members, activeMemberIds, currentUserId, t]);




  /**
   * Mes verdicts personnels, par œuvre entière. Le bouton de notation d'un film
   * que j'ai déjà noté seul propose de publier cette note, préremplie, plutôt
   * que de la redemander.
   */
  const personalVerdicts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of myMovies) {
      if (m.tmdbId == null || m.seasonNumber != null || m.status !== 'watched' || !hasVerdict(m)) continue;
      map.set(`${m.mediaType === 'tv' ? 'tv' : 'movie'}:${m.tmdbId}`, getDisplayWeightedRating(m));
    }
    return map;
  }, [myMovies]);

  const calculateAverageRating = (ratings: MovieRating[]) => {
    if (ratings.length === 0) return null;
    const total = ratings.reduce((acc, r) => acc + ratingValue(r), 0);
    return (total / ratings.length).toFixed(1);
  };

  /**
   * Postgres rend ses colonnes `numeric` sous forme de texte, pour ne pas perdre
   * de précision en route. Les notes arrivent donc en « 6.1 » et non en 6.1,
   * alors que le type TypeScript annonce un nombre — le compilateur ne peut rien
   * voir, et l'addition devient une concaténation.
   *
   * Toute valeur venue de la base passe donc par ici avant le moindre calcul.
   */
  const asNumber = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };

  const publicRatingOf = (movie: SharedMovie) =>
    movie.tmdb_id && (movie as { season_number?: number | null }).season_number == null
      ? pickFromLookup(imdbRatings, movie.media_type === 'tv' ? 'tv' : 'movie', movie.tmdb_id, asNumber(movie.tmdb_rating))
      : pickPublicRating(null, asNumber(movie.tmdb_rating));

  const calculateCriteriaAverages = (ratings: MovieRating[]) => {
    if (ratings.length === 0) return null;
    return {
      story: ratings.reduce((acc, r) => acc + asNumber(r.story), 0) / ratings.length,
      visuals: ratings.reduce((acc, r) => acc + asNumber(r.visuals), 0) / ratings.length,
      acting: ratings.reduce((acc, r) => acc + asNumber(r.acting), 0) / ratings.length,
      sound: ratings.reduce((acc, r) => acc + asNumber(r.sound), 0) / ratings.length,
    };
  };

  /**
   * Les membres à qui un film peut être proposé.
   *
   * Leur goût est laissé vide ici : il sera lu dans leur collection au moment
   * où quelqu'un demande l'argumentaire. Une première version le calculait à
   * partir des verdicts posés dans l'espace — élégant, aucune requête, données
   * déjà en mémoire — mais l'espace n'en contenait aucun, donc personne n'avait
   * de goût et le panneau se masquait lui-même. Or un espace qui démarre est
   * exactement celui où l'on a le plus besoin qu'on nous dise si un film nous
   * concerne.
   */
  const memberTastes = useMemo<MemberTaste[]>(
    () =>
      members
        .filter((member) => activeMemberIds.has(member.profile_id))
        .map((member) => ({
          profileId: member.profile_id,
          name: member.profile?.first_name || t('shared.unknown'),
          taste: '',
        })),
    [members, activeMemberIds, t]
  );

  const feedMovies = useMemo(() => movies.filter((m) => m.status === 'watched'), [movies]);

  /** Prénoms des membres, pour dire qui vient à la séance. */
  const memberNames = useMemo(
    () => Object.fromEntries(members.map((m) => [m.profile_id, m.profile?.first_name || ''])),
    [members]
  );

  /** Demandes écartées (« Pas vu », « Pas dispo ») : elles ne reviennent pas. */
  const [skipped, setSkipped] = useState<Set<string>>(() => readSkipped(currentUserId));
  const myWorks = useMemo(() => personalWorks(myMovies), [myMovies]);
  /** « À toi de jouer » : ce que le groupe attend de moi, une carte par demande. */
  const todo = useMemo(
    () =>
      buildTodo({
        movies,
        votes,
        ratings: allRatings,
        plans,
        userId: currentUserId,
        personal: myWorks,
        skipped,
        blocked,
      }),
    [movies, votes, allRatings, plans, currentUserId, myWorks, skipped, blocked]
  );

  const answerWatch = async (item: TodoItem, interested: boolean): Promise<boolean> => {
    setActionError(null);
    const result = await setMovieVote(item.movie.id, currentUserId, interested);
    if (!result.ok) {
      setActionError(result.error ?? t('shared.voteFailed'));
      return false;
    }
    onToast?.(interested ? t('todo.answeredYes') : t('social.answeredNo'));
    const refreshed = await getSpaceMovieVotes(space.id);
    if (!refreshed.error) setVotes(refreshed.data);
    return true;
  };

  const publishMine = async (item: TodoItem): Promise<boolean> => {
    if (!item.mine) return false;
    setActionError(null);
    const done = await publishVerdictToSpaces(item.mine, currentUserId, [
      {
        sharedMovieId: item.movie.id,
        spaceId: space.id,
        spaceName: space.name,
        status: item.movie.status,
        myRating: null,
      },
    ]);
    if (!done.length) {
      setActionError(t('spaceSync.failed'));
      return false;
    }
    onToast?.(t('todo.published'));
    void loadData(true);
    return true;
  };

  const acceptPlanSlot = async (_item: TodoItem, slotId: string): Promise<boolean> => {
    setActionError(null);
    const result = await acceptSlot(slotId);
    if (!result.ok) {
      setActionError(result.error ?? t('social.failed'));
      void reloadPlans();
      return false;
    }
    onToast?.(t('todo.planAgreed'));
    void reloadPlans();
    return true;
  };

  const skipItem = (item: TodoItem) => {
    skipTodo(currentUserId, item.key);
    setSkipped((prev) => new Set(prev).add(item.key));
  };

  /**
   * Notification touchée : on ouvre l'espace sur SON film, dans le bon onglet,
   * déplié. Sinon la personne arrive sur un espace et doit chercher de quoi il
   * s'agissait.
   */
  useEffect(() => {
    if (!focusMovieId || movies.length === 0) return;
    const target = movies.find((m) => m.id === focusMovieId);
    onFocusHandled?.();
    if (!target) return;
    if (target.status === 'watched') {
      setOpenVerdictId(target.id);
      return;
    }
    setExpandedMovie(target.id);
    // Une invitation derrière la notification : elle s'ouvrira dès que les séances proposées seront là.
    pendingInviteFocus.current = target.id;
    window.setTimeout(() => {
      document.getElementById(`space-movie-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
  }, [focusMovieId, movies]);
  /**
   * « À voir ensemble », classé par envie : le nombre de partants d'abord, puis
   * le plus récent. Les « pas envie » comptaient jusqu'ici comme des voix.
   */
  const watchlistMovies = useMemo(() => {
    const keen = (id: string) =>
      votes.filter((v) => v.movie_id === id && v.interested && activeMemberIds.has(v.profile_id)).length;
    return movies
      .filter((m) => m.status === 'watchlist')
      .sort((a, b) => keen(b.id) - keen(a.id) || (b.added_at ?? '').localeCompare(a.added_at ?? ''));
  }, [movies, votes, members]);

  /**
   * Depuis la fiche d'un membre : un film que vous avez vu tous les deux entre
   * dans les « vus ensemble ». Vos deux notes perso suivent, posées par le
   * serveur (trigger `shared_movies_collect_verdicts`).
   */
  const addWatchedTogether = async (film: MemberFilm): Promise<boolean> => {
    if (!currentUserId || film.tmdbId == null) return false;
    const { movie, error } = await addMovieToSpace(
      space.id,
      {
        tmdb_id: film.tmdbId,
        title: film.title,
        director: film.director,
        year: film.year,
        genre: film.genre ?? '',
        poster_url: film.posterUrl,
        status: 'watched',
        media_type: film.mediaType,
      },
      currentUserId
    );
    if (!movie) {
      onToast?.(error ?? t('member.bothSeenFailed'));
      return false;
    }
    onToast?.(t('member.bothSeenToast', { title: film.title, space: space.name }));
    void loadData(true);
    return true;
  };

  /** Les notes de chaque film, déjà toutes chargées avec l'espace. */
  const ratingsByMovie = useMemo(() => {
    const map = new Map<string, MovieRating[]>();
    for (const r of allRatings) map.set(r.movie_id, [...(map.get(r.movie_id) ?? []), r]);
    return map;
  }, [allRatings]);

  /**
   * Affiches sélectionnables par appui long : la barre du bas devient alors la
   * barre d'actions. On joint la fiche d'espace et ma note, pour que « Noter »
   * rouvre la même grille que depuis le verdict.
   */
  const selection = useWorkSelection();
  const workOf = (movie: SharedMovie): SelectedWork => ({
    key: `space:${movie.id}`,
    tmdbId: movie.tmdb_id ?? undefined,
    mediaType: movie.media_type ?? 'movie',
    title: movie.title,
    year: movie.year ? Number(movie.year) : undefined,
    posterUrl: movie.poster_url ?? undefined,
    source: 'space',
    spaceMovie: movie,
    spaceRating: (ratingsByMovie.get(movie.id) ?? []).find((r) => r.profile_id === currentUserId) ?? null,
  });

  /** Films qu'on attend que je note : leurs notes restent floutées pour moi. */
  const rateTodoIds = useMemo(
    () => new Set(todo.filter((i) => i.kind === 'rate').map((i) => i.movie.id)),
    [todo]
  );

  /** Images de fond TMDB des films de l'espace (voir `services/backdrops`). */
  const backdrops = useBackdrops(movies.map((m) => ({ tmdbId: m.tmdb_id, mediaType: m.media_type })));

  /** Une couleur par membre, par ordre d'arrivée, la même pour tout le monde (utils/memberColors). */
  const memberColors = useMemo(() => memberColorMap(members), [members]);

  /**
   * Les membres tels que les verdicts et « Nos stats » les dessinent : moi
   * d'abord, puis les autres dans l'ordre de l'espace, chacun avec sa couleur de
   * membre (la même que sur ses pastilles).
   */
  const people = useMemo<VerdictPerson[]>(() => {
    const ordered = [...members.filter((m) => m.profile_id === currentUserId), ...members.filter((m) => m.profile_id !== currentUserId)];
    return ordered.map((m) => ({
      id: m.profile_id,
      name: m.profile?.first_name || t('shared.member'),
      avatarUrl: m.profile?.avatar_url,
      color: memberColors[m.profile_id],
      isMe: m.profile_id === currentUserId,
    }));
  }, [members, currentUserId, memberColors, t]);

  /**
   * « Et maintenant ? » : les trois suggestions, calculées une fois par visite.
   * Le goût de chacun, c'est son genre le mieux noté dans l'espace ; le goût
   * commun, le film dont la plus basse note du groupe est la plus haute.
   */
  const suggestionsRef = useRef<Promise<SpaceSuggestion[]> | null>(null);
  const loadSuggestions = () => {
    if (!suggestionsRef.current) {
      const tastes = people
        .map((person) => {
          const byGenre = new Map<string, number[]>();
          for (const r of allRatings) {
            if (r.profile_id !== person.id) continue;
            const film = movies.find((m) => m.id === r.movie_id);
            for (const g of film?.genres ?? []) byGenre.set(g, [...(byGenre.get(g) ?? []), ratingValue(r)]);
          }
          const best = [...byGenre.entries()].sort((a, b) => (mean(b[1]) ?? 0) - (mean(a[1]) ?? 0) || b[1].length - a[1].length)[0];
          return best ? { name: person.isMe ? t('spaces.you') : person.name, genre: best[0] } : null;
        })
        .filter((x): x is { name: string; genre: string } => !!x);
      const common = movies
        .filter((m) => m.status === 'watched' && m.tmdb_id && m.media_type !== 'tv')
        .map((m) => {
          const values = allRatings.filter((r) => r.movie_id === m.id && activeMemberIds.has(r.profile_id)).map(ratingValue);
          return { m, low: values.length >= 2 ? Math.min(...values) : -1 };
        })
        .filter((x) => x.low >= 7)
        .sort((a, b) => b.low - a.low)[0];
      suggestionsRef.current = getSpaceSuggestions({
        // Ni ce qui est déjà dans l'espace, ni un film dont j'ai déjà ma place.
        existing: new Set([
          ...movies.map((m) => m.tmdb_id).filter((id): id is number => typeof id === 'number'),
          ...myScreenings.map((sc) => sc.tmdbId).filter((id): id is number => typeof id === 'number'),
        ]),
        tastes,
        common: common ? { tmdbId: common.m.tmdb_id!, title: common.m.title } : null,
      });
    }
    return suggestionsRef.current;
  };

  const proposeFromSuggestion = async (suggestion: SpaceSuggestion): Promise<boolean> => {
    const { movie, error } = await proposeSuggestion(space.id, currentUserId, suggestion);
    if (!movie) {
      haptics.error();
      onToast?.(error ?? t('verdict.proposeFailed'));
      return false;
    }
    haptics.success();
    onToast?.(t('verdict.proposedToast', { title: suggestion.title }));
    void loadData(true);
    return true;
  };

  /** Le film dont on regarde les séances, dans mes salles et celles des membres. */
  const [showtimesFor, setShowtimesFor] = useState<SharedMovie | null>(null);
  /** Cinémas favoris des autres membres, lus à la première ouverture de la feuille. */
  const [memberCinemas, setMemberCinemas] = useState<Record<string, FavoriteCinema[]> | null>(null);
  /** Un horaire choisi dans la feuille : il attend dans « On y va » du film. */
  const [planPrefill, setPlanPrefill] = useState<{ movieId: string; slot: SlotDraft; nonce: number } | null>(null);

  // Avant tout `return` anticipé : ces hooks doivent tourner à chaque rendu.
  const openShowtimes = (movie: SharedMovie) => {
    haptics.soft();
    setShowtimesFor(movie);
    if (memberCinemas) return;
    const others = members.filter((m) => m.profile_id !== currentUserId).map((m) => m.profile_id);
    void fetchFavoriteCinemasOf(others).then(setMemberCinemas);
  };

  const showtimeSources = useMemo(
    () =>
      buildShowtimeSources(
        favoriteCinemas ?? (favoriteCinema ? [favoriteCinema] : []),
        members
          .filter((m) => m.profile_id !== currentUserId)
          .map((m) => ({
            name: memberNames[m.profile_id] || t('shared.member'),
            color: memberColors[m.profile_id],
            cinemas: memberCinemas?.[m.profile_id] ?? [],
          }))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [favoriteCinemas, favoriteCinema, members, memberCinemas, currentUserId]
  );

  /** Mes séances du calendrier, pour « Ta place » sur les films de l'espace. */
  const [myScreenings, setMyScreenings] = useState<CinemaScreening[]>([]);
  /** Séances des autres membres qui sont aussi les miennes : « Vous y allez ensemble ». */
  const [screeningMatches, setScreeningMatches] = useState<{ tmdbId: number; profileId: string; startsAt: number }[]>([]);
  /** Le film dont l'invitation reçue est ouverte en plein écran. */
  const [invitationFor, setInvitationFor] = useState<string | null>(null);
  /** Mon billet ouvert en grand, avec son QR code. */
  const [ticketOpen, setTicketOpen] = useState<{ screening: CinemaScreening; title: string; posterUrl?: string } | null>(null);
  const [placeBusy, setPlaceBusy] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState<'join' | 'ticket' | null>(null);
  const [dismissedInvites, setDismissedInvites] = useState<Set<string>>(readDismissedInvites);

  const reloadPlaces = () => {
    if (!currentUserId) return;
    void listUpcomingScreenings(currentUserId).then(setMyScreenings);
    void listSpaceScreeningMatches(initialSpace.id).then(setScreeningMatches);
  };
  useEffect(() => {
    reloadPlaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, initialSpace.id, refreshTrigger]);
  // Un billet scanné ou une séance ajoutée ailleurs : « Ta place » suit sans recharger.
  useEffect(() => {
    const onChange = () => reloadPlaces();
    window.addEventListener(SCREENINGS_CHANGED, onChange);
    return () => window.removeEventListener(SCREENINGS_CHANGED, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, initialSpace.id]);

  /** Une invitation pour moi : un créneau unique, proposé par un autre, auquel je n'ai pas répondu. */
  const invitationOf = (plan: WatchPlan | null) => {
    if (!plan || plan.status !== 'open' || plan.proposer_id === currentUserId) return null;
    if (plan.participant_ids.includes(currentUserId) || dismissedInvites.has(plan.id)) return null;
    const upcoming = plan.slots.filter((slot) => new Date(slot.starts_at).getTime() > Date.now());
    return upcoming.length === 1 ? upcoming[0] : null;
  };

  useEffect(() => {
    const id = pendingInviteFocus.current;
    if (!id || plans.length === 0) return;
    pendingInviteFocus.current = null;
    if (invitationOf(currentPlanFor(plans, id))) setInvitationFor(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, focusMovieId]);

  if (loading && movies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="animate-spin text-forest" size={32} />
        <p className="text-[10px] font-black uppercase text-stone-300 dark:text-stone-700 tracking-[0.2em]">
          {t('shared.syncing')}
        </p>
        {/* Cet écran ne proposait aucune sortie : quand le serveur tardait, relancer
            l'application était le seul recours. */}
        {slow && (
          <div className="text-center space-y-3 px-8">
            <p className="text-[11px] font-medium text-stone-400 dark:text-stone-500 max-w-[240px] leading-relaxed mx-auto">
              {t('spaces.slow')}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => {
                  haptics.soft();
                  loadData();
                }}
                className="px-5 py-2.5 rounded-2xl bg-white dark:bg-[#202020] border border-stone-200 dark:border-white/10 text-charcoal dark:text-white font-black text-[10px] uppercase tracking-[0.2em] active:scale-95 transition-all"
              >
                {t('shared.retry')}
              </button>
              <button
                onClick={onBack}
                className="px-5 py-2.5 rounded-2xl text-stone-400 dark:text-stone-600 font-black text-[10px] uppercase tracking-[0.2em] active:scale-95 transition-all"
              >
                {t('common.back')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const tint = tintOf(space);
  /** Les cinq dernières affiches de l'espace, pour le bandeau de l'en-tête. */
  const bandPosters: (string | null)[] = [
    ...[...movies]
      .filter((m) => m.poster_url)
      .sort((a, b) => (b.added_at ?? '').localeCompare(a.added_at ?? ''))
      .slice(0, 5)
      .map((m) => m.poster_url as string),
    null,
    null,
    null,
    null,
    null,
  ].slice(0, 5);

  /** « Léa, Tom et toi ». */
  const membersLabel = (() => {
    const others = members
      .filter((m) => m.profile_id !== currentUserId)
      .map((m) => m.profile?.first_name || t('shared.member'));
    if (!others.length) return t('spaces.youAlone');
    const names = [...others, t('spaces.you')];
    return `${names.slice(0, -1).join(', ')} ${t('spaceSync.and')} ${names[names.length - 1]}`;
  })();

  const personalScoreOf = (movie: SharedMovie) =>
    personalVerdicts.get(`${movie.media_type === 'tv' ? 'tv' : 'movie'}:${movie.tmdb_id}`);

  const rateLabel = (myRating: MovieRating | undefined, mine: number | undefined, fallback: string) =>
    myRating
      ? t('shared.editVerdict')
      : mine != null
        ? t('shared.publishMine', { rating: formatRating(mine) ?? '' })
        : fallback;

  /**
   * Glisser un film de la liste : répondre, ou changer d'avis. Redonner la même
   * réponse ne fait rien (`setMovieVote` l'annulerait). Le vote s'affiche tout
   * de suite, la relecture confirme.
   */
  const swipeVote = async (movieId: string, interested: boolean) => {
    const current = votes.find((v) => v.movie_id === movieId && v.profile_id === currentUserId);
    if (current?.interested === interested) return;
    haptics.medium();
    setActionError(null);
    setVotes((prev) => [
      ...prev.filter((v) => !(v.movie_id === movieId && v.profile_id === currentUserId)),
      {
        id: current?.id ?? `pending-${movieId}`,
        movie_id: movieId,
        profile_id: currentUserId,
        interested,
        created_at: new Date().toISOString(),
      },
    ]);
    const result = await setMovieVote(movieId, currentUserId, interested);
    if (!result.ok) {
      haptics.error();
      setActionError(result.error ?? t('shared.voteFailed'));
    } else {
      onToast?.(interested ? t('todo.answeredYes') : t('social.answeredNo'));
    }
    const refreshed = await getSpaceMovieVotes(space.id);
    if (!refreshed.error) setVotes(refreshed.data);
  };

  /** « On se le fait ? » : la séance se propose dans le panneau du film, qu'on ouvre. */
  const openPlan = (movieId: string) => {
    haptics.medium();
    setExpandedMovie(movieId);
    window.setTimeout(() => {
      document.getElementById(`space-plan-${movieId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
  };

  const watchContext = (movie: SharedMovie) => {
    const movieVotes = votes.filter((v) => v.movie_id === movie.id && activeMemberIds.has(v.profile_id));
    const keenIds = movieVotes.filter((v) => v.interested).map((v) => v.profile_id);
    const myVote = movieVotes.find((v) => v.profile_id === currentUserId) ?? null;
    const everyone = members.length > 1 && keenIds.length >= members.length;
    const plan = currentPlanFor(plans, movie.id);
    const planSlot = plan?.status === 'agreed' ? chosenSlotOf(plan) : null;
    const myRating = (ratingsByMovie.get(movie.id) ?? []).find((r) => r.profile_id === currentUserId);
    const status = planSlot
      ? formatSlot(planSlot)
      : plan
        ? t('plan.pending', { count: String(plan.slots.length) })
        : everyone
          ? t('spaces.everyoneKeen')
          : myVote?.interested === false
            ? t('spaces.notForYou')
            : keenIds.length
              ? t(keenIds.length === 1 ? 'spaces.keenOne' : 'spaces.keenCount', {
                  count: String(keenIds.length),
                  total: String(members.length),
                })
              : t('spaces.noKeenYet');
    const action = planSlot ? null : everyone && !plan ? (
      <button
        onClick={() => openPlan(movie.id)}
        className="shrink-0 h-11 px-3.5 rounded-2xl bg-bitter-lime text-charcoal text-[11px] font-black whitespace-nowrap active:scale-95 transition-transform"
      >
        {t('spaces.letsGo')}
      </button>
    ) : !myVote ? (
      <button
        onClick={(e) => handleVote(e, movie.id, true)}
        className="shrink-0 h-11 px-3.5 rounded-2xl border-[1.5px] border-charcoal dark:border-white text-charcoal dark:text-white text-[11px] font-black whitespace-nowrap active:scale-95 transition-transform"
      >
        {t('spaces.keenQ')}
      </button>
    ) : null;
    // « Ta place » : une séance de mon calendrier sur ce film.
    // Une séance « à confirmer » (passage sur UGC sans réponse) n'est pas encore une place :
    // on ne la montre pas aux autres et on ne la leur propose pas.
    const place = myScreeningFor(myScreenings.filter((sc) => sc.status !== 'pending'), movie.tmdb_id);
    const others = members.filter((m) => m.profile_id !== currentUserId);
    const slotTime = (slot: { starts_at: string; cinema_name?: string | null }) => ({
      startsAt: new Date(slot.starts_at).getTime(),
      cinemaName: slot.cinema_name,
    });
    const placePlan =
      place && plan && (place.planId === plan.id || plan.slots.some((slot) => isSameScreening(slotTime(slot), place)))
        ? plan
        : null;
    const comingIds = new Set<string>([
      ...(place
        ? screeningMatches.filter((m) => m.tmdbId === movie.tmdb_id && isSameScreening(m, place)).map((m) => m.profileId)
        : []),
      ...(placePlan?.status === 'agreed' ? placePlan.participant_ids : []),
    ]);
    comingIds.delete(currentUserId);
    const invitedIds =
      placePlan?.status === 'open' && placePlan.proposer_id === currentUserId
        ? others.filter((o) => !comingIds.has(o.profile_id)).map((o) => o.profile_id)
        : [];
    const notYet = others.filter((o) => !comingIds.has(o.profile_id) && !invitedIds.includes(o.profile_id));
    const allComing = others.length > 0 && notYet.length === 0 && invitedIds.length === 0;
    const nameOf = (id: string) => memberNames[id] || t('shared.member');
    const otherAgreed = !!planSlot && !placePlan && new Date(planSlot.starts_at).getTime() > Date.now();
    const inviteLabel =
      place && notYet.length > 0 && !otherAgreed
        ? notYet.length === 1
          ? t('place.invite', { name: nameOf(notYet[0].profile_id) })
          : t('place.inviteAll')
        : undefined;
    const placeStatus = !place
      ? null
      : allComing
        ? t('place.together')
        : invitedIds.length
          ? t('place.invited', { names: invitedIds.map(nameOf).join(', ') })
          : notYet.length
            ? t('place.youGo', { names: notYet.map((o) => nameOf(o.profile_id)).join(', ') })
            : t('place.youGoAlone');
    const invitation = invitationOf(plan);
    return {
      keenIds,
      myVote,
      everyone,
      plan,
      planSlot,
      status: placeStatus ?? status,
      action,
      myRating,
      mine: personalScoreOf(movie),
      place,
      placePlan,
      comingIds,
      invitedIds,
      allComing,
      inviteLabel,
      invitation,
    };
  };

  /** « Inviter Marie » : ma séance devient la proposition de l'espace, rattachée à mon calendrier. */
  const inviteToMyPlace = async (movie: SharedMovie, place: CinemaScreening) => {
    if (placeBusy) return;
    setPlaceBusy(movie.id);
    haptics.medium();
    const result = await proposePlan(movie.id, [slotFromScreening(place)]);
    // Rattachée avant toute réponse : quand l'invitation sera acceptée, le
    // serveur reconnaîtra ma séance au lieu de m'en inscrire une seconde.
    if (result.ok && result.planId) await linkScreeningToPlan(place.id, result.planId);
    setPlaceBusy(null);
    if (!result.ok) {
      haptics.error();
      onToast?.(result.error ?? t('social.failed'));
      return;
    }
    haptics.success();
    onToast?.(t('place.sent'));
    reloadPlans();
    reloadPlaces();
  };

  /** Réponse à une invitation reçue. */
  const answerInvitation = async (
    movie: SharedMovie,
    plan: WatchPlan,
    slot: WatchPlan['slots'][number],
    hasTicket: boolean
  ) => {
    if (inviteBusy) return;
    // Avant tout `await` : sinon le navigateur bloque l'onglet de réservation.
    if (!hasTicket && slot.booking_url) window.open(slot.booking_url, '_blank', 'noopener,noreferrer');
    setInviteBusy(hasTicket ? 'ticket' : 'join');
    const mine = myScreeningFor(myScreenings, movie.tmdb_id);
    if (mine && isSameScreening(mine, { startsAt: new Date(slot.starts_at).getTime(), cinemaName: slot.cinema_name })) {
      await linkScreeningToPlan(mine.id, plan.id);
    }
    const result = await acceptSlot(slot.id);
    setInviteBusy(null);
    if (!result.ok) {
      haptics.error();
      onToast?.(result.error ?? t('social.failed'));
      return;
    }
    haptics.success();
    setInvitationFor(null);
    onToast?.(hasTicket ? t('invite.joinedWithTicket') : t('invite.joined'));
    reloadPlans();
    reloadPlaces();
    void loadData(true);
  };

  const declineInvitation = (plan: WatchPlan) => {
    const next = new Set<string>(dismissedInvites);
    next.add(plan.id);
    writeDismissedInvites(next);
    setDismissedInvites(next);
    setInvitationFor(null);
    haptics.soft();
    onToast?.(t('invite.declined'));
  };

  const seenContext = (movie: SharedMovie) => {
    const ratings = ratingsByMovie.get(movie.id) ?? [];
    const activeRatings = ratings.filter((r) => activeMemberIds.has(r.profile_id));
    const myRating = ratings.find((r) => r.profile_id === currentUserId);
    const plan = currentPlanFor(plans, movie.id);
    const skipIds = extras.skips.filter((sk) => sk.movie_id === movie.id && activeMemberIds.has(sk.profile_id)).map((sk) => sk.profile_id);
    const raterIds = activeRatings.map((r) => r.profile_id);
    // Même calcul que le serveur (private.expected_raters).
    const expected = expectedRaters({
      activeIds: Array.from(activeMemberIds),
      planParticipants: plan?.status === 'agreed' ? plan.participant_ids : null,
      raterIds,
      skipIds,
    });
    const groupSize = activeMemberIds.size;
    const planSize = plan?.status === 'agreed' ? plan.participant_ids.filter((id) => activeMemberIds.has(id)).length : null;
    const state = verdictState({ me: currentUserId, expected, raterIds, skipIds, groupSize, planSize });
    /** Notes qu'il faut pour le verdict : plus de la moitié du groupe, ou toute la séance. */
    const needed = notesNeeded(groupSize, planSize);
    const verdictRaters = activeRatings.filter((r) => expected.includes(r.profile_id));
    const spread = spreadOf(verdictRaters.map(ratingValue));
    /**
     * Tant que je n'ai pas noté un film qu'on attend de moi, les notes des autres
     * restent scellées : c'est ce qui donne envie de noter, et ce qui garde ma
     * note à moi.
     */
    const hideOthers = state === 'turn' || (!myRating && rateTodoIds.has(movie.id));
    const scores = [...activeRatings]
      .sort((a, b) => Number(a.profile_id === currentUserId) - Number(b.profile_id === currentUserId))
      .map((r) => {
        const isMe = r.profile_id === currentUserId;
        return {
          id: r.id,
          name: isMe ? t('spaces.you') : r.profile?.first_name || t('shared.member'),
          value: formatRating(ratingValue(r)) ?? '',
          hidden: hideOthers && !isMe,
        };
      });
    const averageValue = verdictRaters.length
      ? verdictRaters.reduce((sum, r) => sum + ratingValue(r), 0) / verdictRaters.length
      : null;
    const average = averageValue == null ? null : fmt1(averageValue);
    return {
      ratings,
      activeRatings,
      myRating,
      mine: personalScoreOf(movie),
      hideOthers,
      scores,
      average,
      averageValue,
      plan,
      skipIds,
      expected,
      state,
      raterIds: verdictRaters.map((r) => r.profile_id),
      missing: expected.filter((id) => !raterIds.includes(id)),
      needed,
      spread,
      agreement: agreementOf(spread),
    };
  };

  /** L'image d'un bandeau : le fond TMDB, sinon l'affiche recadrée. */
  const imageOf = (movie: SharedMovie): { src?: string; poster: boolean } => {
    const backdrop = backdrops.get(backdropKey({ tmdbId: movie.tmdb_id, mediaType: movie.media_type }));
    if (backdrop) return { src: backdrop, poster: false };
    return { src: resizeTmdbImage(movie.poster_url, 'w500'), poster: true };
  };

  /** Tête d'affiche : seulement si au moins deux membres le veulent, sinon « N°1 » ne veut rien dire. */
  const isHeadliner = (movie: SharedMovie) => {
    const ctx = watchContext(movie);
    return ctx.everyone || ctx.keenIds.length >= 2;
  };

  /** Un film de « À voir ensemble » : en tête d'affiche ou en bandeau, toujours à glisser. */
  const renderWatchItem = (movie: SharedMovie, headliner: boolean) => {
    const ctx = watchContext(movie);
    const isExpanded = expandedMovie === movie.id;
    const image = imageOf(movie);
    const recoNote = movie.recommended_rating != null ? formatRating(Number(movie.recommended_rating)) : null;
    const proposer = recoNote
      ? movie.added_by === currentUserId
        ? t('spaceReco.byYou', { note: recoNote })
        : t('spaceReco.by', { name: memberNames[movie.added_by ?? ''] || t('shared.member'), note: recoNote })
      : movie.added_by === currentUserId
        ? t('spaces.proposedByYou')
        : t('todo.proposedBy', { name: memberNames[movie.added_by ?? ''] || t('shared.member') });
    const placeWhen = ctx.place
      ? new Intl.DateTimeFormat(t('place.locale'), { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(
          new Date(ctx.place.startsAt)
        )
      : '';
    // « tous partants » est déjà dit sous le titre : le surtitre n'a pas à le répéter.
    // Ma place, elle, se lit en premier : sur un bandeau, elle prend le surtitre.
    const kicker = ctx.place && !headliner ? t('place.badge', { when: placeWhen }) : headliner ? t('spaces.topWish') : proposer;
    const baseCta = ctx.planSlot ? null : ctx.everyone && !ctx.plan ? (
      <button
        onClick={() => openPlan(movie.id)}
        className="h-11 px-4 rounded-full bg-bitter-lime text-charcoal text-xs font-black whitespace-nowrap active:scale-95 transition-transform"
      >
        {t('spaces.letsGo')}
      </button>
    ) : !ctx.myVote ? (
      <button
        onClick={(e) => handleVote(e, movie.id, true)}
        className="h-11 px-4 rounded-full border-[1.5px] border-white/80 text-white text-xs font-black whitespace-nowrap active:scale-95 transition-transform"
      >
        {t('spaces.keenQ')}
      </button>
    ) : null;
    // Une invitation reçue passe avant tout ; ma place appelle « Inviter » ; sinon le vote.
    const cta = ctx.invitation ? (
      <button
        onClick={() => {
          haptics.soft();
          setInvitationFor(movie.id);
        }}
        className="h-11 px-4 rounded-full bg-bitter-lime text-charcoal text-xs font-black whitespace-nowrap active:scale-95 transition-transform"
      >
        {t('invite.cardCta', { name: memberNames[ctx.plan?.proposer_id ?? ''] || t('shared.member') })}
      </button>
    ) : ctx.place ? (
      ctx.inviteLabel ? (
        <button
          onClick={() => void inviteToMyPlace(movie, ctx.place!)}
          disabled={placeBusy === movie.id}
          className="h-11 px-4 rounded-full bg-cream text-charcoal text-xs font-black whitespace-nowrap active:scale-95 transition-transform disabled:opacity-60 flex items-center gap-1.5"
        >
          {placeBusy === movie.id && <Loader2 size={13} className="animate-spin" />}
          {ctx.inviteLabel}
        </button>
      ) : null
    ) : (
      baseCta
    );
    // Les séances du film dans nos cinémas : un film, pas une série.
    const showtimesButton =
      movie.media_type === 'tv' || !movie.tmdb_id ? null : headliner ? (
        <button
          onClick={() => openShowtimes(movie)}
          aria-label={t('showtimes.openSpace', { title: movie.title })}
          className="h-11 px-3.5 rounded-full border-[1.5px] border-white/80 text-white text-xs font-black whitespace-nowrap flex items-center gap-1.5 active:scale-95 transition-transform"
        >
          <Ticket size={14} strokeWidth={2.4} /> {t('showtimes.button')}
        </button>
      ) : (
        <button
          onClick={() => openShowtimes(movie)}
          aria-label={t('showtimes.openSpace', { title: movie.title })}
          className="w-11 h-11 rounded-full border-[1.5px] border-white/80 text-white flex items-center justify-center active:scale-95 transition-transform"
        >
          <Ticket size={16} strokeWidth={2.4} />
        </button>
      );
    return (
      <Selectable key={movie.id} work={workOf(movie)}>
      {({ selected, selecting, handlers, style }) => (
      <div
        id={`space-movie-${movie.id}`}
        className={`rounded-[1.6rem] overflow-hidden bg-charcoal shadow-[0_18px_30px_-22px_rgba(26,26,26,0.7)] transition-transform duration-200 motion-reduce:transition-none ${selected ? SELECTED_RING : ''}`}
      >
        {/* Pendant une sélection, un appui court coche : le glissé ne vote plus. */}
        <SwipeRow
          rightLabel={t('todo.keen')}
          leftLabel={t('todo.notKeen')}
          onSwipeRight={() => void swipeVote(movie.id, true)}
          onSwipeLeft={() => void swipeVote(movie.id, false)}
          surfaceClassName="bg-charcoal"
          disabled={selection.active}
        >
          <div className={`relative text-white ${headliner ? 'h-[280px]' : 'h-[136px]'}`}>
            {image.src && (
              <img
                src={image.src}
                alt=""
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover"
                style={image.poster ? { objectPosition: 'center 22%' } : undefined}
                loading="lazy"
                decoding="async"
                onError={hideBroken}
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background: headliner
                  ? 'linear-gradient(180deg, rgba(12,12,12,0) 25%, rgba(12,12,12,0.92) 100%)'
                  : 'linear-gradient(90deg, rgba(12,12,12,0.9) 0%, rgba(12,12,12,0.55) 58%, rgba(12,12,12,0.15) 100%)',
              }}
            />
            {ctx.place && headliner && (
              <span className="pointer-events-none absolute left-4 top-4 flex h-[34px] items-center gap-2 rounded-full border border-white/30 bg-white/15 pl-1.5 pr-3.5 text-xs font-extrabold tracking-[-0.01em] text-white backdrop-blur-xl">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-bitter-lime">
                  <Ticket size={12} strokeWidth={2.6} className="text-charcoal" />
                </span>
                {t('place.badge', { when: placeWhen })}
              </span>
            )}
            {ctx.myVote?.interested && !headliner && (
              <span className="absolute left-0 top-[18px] bottom-[18px] w-1 rounded-r bg-bitter-lime" />
            )}
            <button
              {...handlers}
              style={style}
              onClick={() => handleExpandMovie(movie.id)}
              aria-expanded={selecting ? undefined : isExpanded}
              aria-pressed={selecting ? selected : undefined}
              aria-label={t('spaces.openFilm', { title: movie.title })}
              className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bitter-lime"
            />
            <SelectionCheck selected={selected} className="top-3 right-3" />
            <div
              className={`pointer-events-none absolute left-5 right-4 bottom-4 top-[18px] flex flex-col ${headliner ? 'justify-end' : 'justify-between'}`}
            >
              <div>
                <p
                  className={`text-[10px] font-black uppercase tracking-[0.18em] truncate ${headliner || ctx.everyone || ctx.place ? 'text-bitter-lime' : 'text-stone-200'}`}
                >
                  {kicker}
                </p>
                <p
                  className={`mt-1.5 font-black tracking-[-0.05em] leading-none line-clamp-2 ${headliner ? 'text-[34px]' : 'text-[24px]'}`}
                >
                  {movie.title}
                </p>
              </div>
              <div className={`flex items-center justify-between gap-3 ${headliner ? 'mt-3.5' : ''}`}>
                <span className="flex items-center gap-2 min-w-0">
                  {(ctx.place ? true : ctx.keenIds.length > 0) && (
                    <span className="flex shrink-0">
                      {members
                        .filter((m) =>
                          ctx.place
                            ? m.profile_id === currentUserId || ctx.comingIds.has(m.profile_id)
                            : ctx.keenIds.includes(m.profile_id)
                        )
                        .map((member, i) => (
                          <MemberDot
                            key={member.id}
                            member={member}
                            color={memberColors[member.profile_id]}
                            isMe={member.profile_id === currentUserId}
                            className={`w-6 h-6 text-[10px] border-2 border-charcoal ${i ? '-ml-2' : ''}`}
                          />
                        ))}
                    </span>
                  )}
                  <span className="truncate text-[11px] font-extrabold text-stone-200">{ctx.status}</span>
                </span>
                {/* Mêmes gestionnaires que l'affiche : pendant une sélection, « Partant ? »
                    ou « On y va » cochent la carte au lieu de voter ou d'ouvrir la séance. */}
                {(cta || showtimesButton) && (
                  <span {...handlers} style={style} className="pointer-events-auto shrink-0 flex items-center gap-2">
                    {showtimesButton}
                    {cta}
                  </span>
                )}
              </div>
            </div>
          </div>
        </SwipeRow>
        {isExpanded && <div className="bg-cream dark:bg-[#0c0c0c]">{renderWatchDetail(movie, ctx)}</div>}
      </div>
      )}
      </Selectable>
    );
  };

  const renderWatchDetail = (movie: SharedMovie, ctx: ReturnType<typeof watchContext>) => (
      <div className="border-t border-sand dark:border-white/5 p-5 bg-stone-50/60 dark:bg-[#141414] animate-[fadeIn_0.3s_ease-out] space-y-4">
        {ctx.place && (
          <MyPlaceTicket
            title={movie.title}
            posterUrl={movie.poster_url}
            screening={ctx.place}
            people={[
              ...members.filter((m) => m.profile_id === currentUserId),
              ...members.filter((m) => m.profile_id !== currentUserId),
            ].map(
              (m): PlacePerson => ({
                id: m.profile_id,
                name: memberNames[m.profile_id] || t('shared.member'),
                color: memberColors[m.profile_id],
                avatarUrl: avatarSrc(m.profile?.avatar_url) || undefined,
                state:
                  m.profile_id === currentUserId
                    ? 'me'
                    : ctx.comingIds.has(m.profile_id)
                      ? 'coming'
                      : ctx.invitedIds.includes(m.profile_id)
                        ? 'invited'
                        : 'none',
              })
            )}
            inviteLabel={ctx.inviteLabel}
            inviting={placeBusy === movie.id}
            onInvite={() => void inviteToMyPlace(movie, ctx.place!)}
            onShowTicket={
              ctx.place.ticketCode || cachedTicketCode(ctx.place.id)
                ? () => setTicketOpen({ screening: ctx.place!, title: movie.title, posterUrl: movie.poster_url })
                : undefined
            }
            note={
              ctx.allComing
                ? t('place.together')
                : ctx.invitedIds.length
                  ? t('place.invitedNote', { names: ctx.invitedIds.map((id) => memberNames[id] || t('shared.member')).join(', ') })
                  : undefined
            }
          />
        )}
        <div id={`space-plan-${movie.id}`}>
          {!(ctx.place && (!ctx.plan || ctx.placePlan)) && (
          <PlanPanel
            plan={ctx.plan}
            sharedMovieId={movie.id}
            title={movie.title}
            currentUserId={currentUserId}
            names={memberNames}
            favoriteCinema={movie.media_type === 'tv' ? undefined : favoriteCinema}
            prefill={planPrefill?.movieId === movie.id ? planPrefill : undefined}
            onPrefillHandled={() => setPlanPrefill(null)}
            onChanged={() => {
              reloadPlans();
              loadData(true);
            }}
            onToast={onToast}
          />
          )}
        </div>
        {/* Avant de demander un avis, dire à qui le film
            s'adresse. Un titre posé sans un mot ne dit pas
            s'il nous concerne, et dans le doute on passe. */}
        <SpacePitchPanel
          film={{
            title: movie.title,
            year: movie.year ?? undefined,
            // `synopsis`, et non `review` : c'est le nom de la
            // colonne dans shared_movies.
            overview: movie.synopsis ?? undefined,
          }}
          members={memberTastes}
        />

        {/* Deux réponses possibles. Réappuyer sur son propre
            choix l'annule. */}
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={(e) => handleVote(e, movie.id, true)}
            aria-pressed={ctx.myVote?.interested === true}
            className={`flex items-center justify-center gap-2 h-12 rounded-2xl border-2 transition-all active:scale-95 ${
              ctx.myVote?.interested === true
                ? 'bg-forest border-forest text-white'
                : 'bg-white dark:bg-[#202020] border-stone-200 dark:border-white/10 text-stone-500 dark:text-stone-400'
            }`}
          >
            <UserCheck size={16} />
            <span className="font-black text-[11px]">{t('todo.keen')}</span>
          </button>
          <button
            onClick={(e) => handleVote(e, movie.id, false)}
            aria-pressed={ctx.myVote?.interested === false}
            className={`flex items-center justify-center gap-2 h-12 rounded-2xl border-2 transition-all active:scale-95 ${
              ctx.myVote?.interested === false
                ? 'bg-stone-500 border-stone-500 dark:bg-stone-700 dark:border-stone-700 text-white'
                : 'bg-white dark:bg-[#202020] border-stone-200 dark:border-white/10 text-stone-500 dark:text-stone-400'
            }`}
          >
            <UserMinus size={16} />
            <span className="font-black text-[11px]">{t('todo.notKeen')}</span>
          </button>
        </div>

        {/* Noter fait passer le film dans « Vus ensemble » : la
            bascule suit la note. */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            haptics.medium();
            onRateMovie(movie, ctx.myRating ?? null);
          }}
          className="w-full h-12 bg-bitter-lime text-charcoal rounded-2xl font-black text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
        >
          <Star size={16} strokeWidth={2.5} fill="currentColor" />
          {rateLabel(ctx.myRating, ctx.mine, t('shared.seenAndRate'))}
        </button>

        {/* Pour un film vu ensemble et noté plus tard. */}
        <button
          onClick={(e) => handleMarkAsWatched(e, movie.id)}
          className="w-full h-11 rounded-2xl font-black text-[11px] text-stone-500 dark:text-stone-400 active:scale-95 transition-all flex items-center justify-center gap-2"
        >
          <Ticket size={13} strokeWidth={2.5} />
          {t('shared.markWatchedOnly')}
        </button>

        {movie.added_by === currentUserId && (
          <button
            onClick={(e) => handleDeleteMovie(e, movie.id)}
            className="w-full h-11 rounded-2xl text-stone-500 dark:text-stone-500 font-black text-[11px] flex items-center justify-center gap-2 active:scale-95 transition-all hover:text-orange-500"
          >
            <Trash2 size={13} />
            {t('shared.removeSuggestion')}
          </button>
        )}
      </div>
  );

  /**
   * « Vus ensemble », en trois temps : ce qu'on attend de moi, le palmarès des
   * verdicts complets, puis les verdicts qui attendent encore des notes. Une
   * moyenne partielle ne classe plus un film : une seule note n'est pas un verdict.
   */
  const seenList = feedMovies.map((movie) => ({ movie, ctx: seenContext(movie) }));
  const ranked = seenList
    .filter(({ ctx }) => ctx.state === 'done' && ctx.averageValue != null)
    .sort((a, b) => (b.ctx.averageValue ?? 0) - (a.ctx.averageValue ?? 0));
  const podium = ranked.slice(0, 3);
  const turnList = seenList.filter(({ ctx }) => ctx.state === 'turn');
  const waitList = seenList.filter(({ ctx }) => ctx.state === 'wait' || ctx.state === 'skip');
  const doneIds = new Set(ranked.map(({ movie }) => movie.id));
  const openVerdict = (movieId: string) => {
    haptics.soft();
    setOpenVerdictId(movieId);
  };
  const agreementChip = (ctx: ReturnType<typeof seenContext>) => (
    <span
      className={`inline-block mt-2 px-2 py-1 rounded-[10px] text-[10px] font-black uppercase tracking-wide ${
        ctx.agreement === 'split'
          ? 'bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-300'
          : 'bg-forest/10 text-forest dark:bg-bitter-lime/10 dark:text-bitter-lime'
      }`}
    >
      {t(`verdict.agree.${ctx.agreement}`)}
    </span>
  );
  /** Qui connaît le mieux qui : l'erreur moyenne des paris résolus, par binôme. */
  const guessBoard = guessLeaderboard(extras.guesses, (movieId, profileId) => {
    if (!activeMemberIds.has(profileId)) return null;
    const r = allRatings.find((x) => x.movie_id === movieId && x.profile_id === profileId);
    return r ? ratingValue(r) : null;
  });
  const personOf = (id: string) => people.find((p) => p.id === id);
  /** Une ligne de film en attente : « à toi de noter » ou « en attente du verdict ». */
  const renderVerdictRow = (movie: SharedMovie, ctx: ReturnType<typeof seenContext>, kind: 'turn' | 'wait') => {
    const others = ctx.raterIds.filter((id) => id !== currentUserId);
    const names = (ids: string[]) => {
      const list = ids.map((id) => (id === currentUserId ? t('spaces.you') : personOf(id)?.name || t('shared.member')));
      return list.length <= 1 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} ${t('spaceSync.and')} ${list[list.length - 1]}`;
    };
    const line =
      kind === 'turn'
        ? others.length
          ? t(others.length > 1 ? 'verdict.rowTurnMany' : 'verdict.rowTurnOne', { names: names(others) })
          : t('verdict.rowTurnFirst')
        : ctx.state === 'skip'
          ? t('verdict.rowSkipped')
          : (() => {
              // Il manque moins de notes que de personnes : n'importe lesquelles suffisent.
              const left = Math.max(0, ctx.needed - ctx.raterIds.length);
              if (left < ctx.missing.length) return t(left > 1 ? 'verdict.needMany' : 'verdict.needOne', { n: String(left) });
              return ctx.myRating
                ? t('verdict.rowWaitMine', { names: names(ctx.missing) })
                : t('verdict.rowWait', { names: names(ctx.missing) });
            })();
    return (
      <Selectable key={movie.id} work={workOf(movie)}>
      {({ selected, selecting, handlers, style }) => (
      <button
        {...handlers}
        style={style}
        id={`space-movie-${movie.id}`}
        onClick={() => openVerdict(movie.id)}
        aria-pressed={selecting ? selected : undefined}
        className={`relative w-full flex items-center gap-3 rounded-[1.4rem] bg-white dark:bg-[#161616] border border-sand dark:border-white/10 p-2.5 pr-3.5 text-left active:scale-[0.99] transition-transform motion-reduce:transition-none ${selected ? SELECTED_RING : ''}`}
      >
        <SelectionCheck selected={selected} className="-top-1.5 -right-1.5" />
        <Poster url={movie.poster_url} className="w-[46px] aspect-[2/3] rounded-[10px] shrink-0" />
        <span className="flex-1 min-w-0">
          <b className="block text-[14px] font-black leading-tight text-charcoal dark:text-white truncate">{movie.title}</b>
          <small className="block mt-0.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400 leading-snug line-clamp-2">{line}</small>
          <span
            className={`inline-block mt-1.5 px-2 py-0.5 rounded-lg text-[9.5px] font-black uppercase tracking-wide ${
              kind === 'turn'
                ? 'bg-bitter-lime text-charcoal'
                : 'bg-sand text-stone-600 dark:bg-white/10 dark:text-stone-300'
            }`}
          >
            {kind === 'turn' ? t('verdict.chipTurn') : ctx.state === 'skip' ? t('verdict.chipSkipped') : t('verdict.chipWait')}
          </span>
        </span>
        {kind === 'turn' ? (
          <span className="flex shrink-0">
            {others.slice(0, 3).map((id, i) => {
              const person = personOf(id);
              return person ? <Avatar key={id} person={person} size={26} className={`border-2 border-white dark:border-[#161616] ${i ? '-ml-2' : ''}`} /> : null;
            })}
          </span>
        ) : (
          <ProgressRing done={ctx.raterIds.length} total={ctx.needed} />
        )}
      </button>
      )}
      </Selectable>
    );
  };

  /**
   * « Inviter » envoie un lien qui fait rejoindre l'espace d'un appui
   * (`?join=`), le code reste dans le texte pour qui l'ouvre ailleurs.
   */


  return (
    <div className="max-w-2xl mx-auto w-full pb-48 animate-[fadeIn_0.3s_ease-out]">
      <style>{`
        .slider::-webkit-slider-thumb {
          appearance: none;
          width: 24px;
          height: 24px;
          background: #3E5238;
          border: 3px solid white;
          border-radius: 50%;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
        }
        @keyframes celebrate {
            0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(217, 255, 0, 0.7); }
            70% { transform: scale(1); box-shadow: 0 0 0 10px rgba(217, 255, 0, 0); }
            100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(217, 255, 0, 0); }
        }
      `}</style>

      {/* En-tête : le bandeau des dernières affiches, puis qui est là. Le code
          d'invitation n'occupe plus le haut de l'écran à chaque visite : il
          vit dans les réglages, « Inviter » envoie un lien. */}
      <header className="mb-5 animate-[slideUp_0.4s_cubic-bezier(0.16,1,0.3,1)]">
        <div className="relative h-[90px] rounded-[1.5rem] overflow-hidden grid grid-cols-5 gap-[3px]" style={{ background: tint }}>
          {bandPosters.map((poster, i) =>
            poster ? (
              <img
                key={i}
                src={resizeTmdbImage(poster, 'w185')}
                alt=""
                className="w-full h-full object-cover"
                loading="lazy"
                decoding="async"
                onError={hideBroken}
              />
            ) : (
              <div key={i} style={{ background: tint }} className="opacity-80" />
            )
          )}
          <div className="absolute inset-x-0 top-0 p-4 flex justify-between">
            <button
              onClick={onBack}
              aria-label={t('common.back')}
              className="w-11 h-11 rounded-2xl bg-cream dark:bg-[#0c0c0c] flex items-center justify-center active:scale-90 transition-transform shadow-sm"
            >
              <ArrowLeft size={20} strokeWidth={3} className="text-charcoal dark:text-white" />
            </button>
            <span className="flex gap-2">
            {members.length > 1 && (
              <button
                onClick={() => {
                  haptics.soft();
                  setShowStats(true);
                }}
                aria-label={t('stats.title')}
                className="w-11 h-11 rounded-2xl bg-cream dark:bg-[#0c0c0c] flex items-center justify-center active:scale-90 transition-transform shadow-sm text-charcoal dark:text-white"
              >
                <BarChart3 size={18} />
              </button>
            )}
            <button
              onClick={() => {
                haptics.soft();
                setShowSettings(true);
              }}
              aria-label={t('spaceSettings.open')}
              className="w-11 h-11 rounded-2xl bg-cream dark:bg-[#0c0c0c] flex items-center justify-center active:scale-90 transition-transform shadow-sm text-charcoal dark:text-white"
            >
              {loading ? <Loader2 size={17} className="animate-spin" /> : <Settings size={18} />}
            </button>
            </span>
          </div>
        </div>

        <div className="px-1 -mt-5 relative">
          <span
            className="w-[48px] h-[48px] rounded-full border-4 border-cream dark:border-[#0c0c0c] flex items-center justify-center text-white text-[16px] font-black tracking-tight"
            style={{ background: tint }}
          >
            {monogramOf(space.name)}
          </span>
          <h1 className="mt-2 text-[26px] leading-tight font-black tracking-tighter text-charcoal dark:text-white break-words">
            {space.name}
          </h1>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <button
              onClick={() => {
                haptics.soft();
                setShowMembers(true);
              }}
              aria-label={t('spaces.seeMembers')}
              className="min-w-0 h-11 flex items-center gap-2.5 active:scale-[0.98] transition-transform"
            >
              <span className="flex shrink-0">
                {members.slice(0, 4).map((member, i) => (
                  <MemberDot
                    key={member.id}
                    member={member}
                    color={memberColors[member.profile_id]}
                    isMe={member.profile_id === currentUserId}
                    className={`w-[30px] h-[30px] text-xs border-2 border-cream dark:border-[#0c0c0c] ${i ? '-ml-2.5' : ''}`}
                  />
                ))}
              </span>
              <span className="truncate text-xs font-bold text-stone-500 dark:text-stone-400">{membersLabel}</span>
            </button>
            {/* Seul dans l'espace : la carte ci-dessous porte l'invitation. */}
            {members.length > 1 && (
              <button
                onClick={() => void handleInvite()}
                className="shrink-0 h-11 px-4 rounded-2xl bg-white dark:bg-[#1a1a1a] border border-sand dark:border-white/10 text-charcoal dark:text-white text-xs font-black flex items-center gap-2 active:scale-95 transition-transform"
              >
                <UserPlus size={15} strokeWidth={2.6} />
                {t('spaces.invite')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Espace tout juste créé, ou que tout le monde a quitté : l'invitation
          d'abord, c'est ce qui le fait vivre. Le lien fait entrer directement. */}
      {!loading && !loadError && members.length < 2 && (
        <section className="mb-8 rounded-[1.5rem] bg-white dark:bg-[#1a1a1a] border border-sand dark:border-white/10 p-5">
          <h2 className="text-lg font-black tracking-tight text-charcoal dark:text-white">{t('spaces.inviteCardTitle')}</h2>
          <p className="mt-1 text-[13px] font-medium leading-snug text-stone-500 dark:text-stone-400">{t('spaces.inviteCardBody')}</p>
          <button
            onClick={() => void handleInvite()}
            className="mt-4 w-full h-12 rounded-2xl bg-bitter-lime text-charcoal text-sm font-black flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <UserPlus size={16} strokeWidth={2.6} />
            {t('spaces.inviteSend')}
          </button>
        </section>
      )}

      <div className="space-y-8">
        {!loadError && (
          <SpaceTodoStack
            items={todo}
            currentUserId={currentUserId}
            memberNames={memberNames}
            votes={votes}
            ratings={allRatings}
            onWatch={answerWatch}
            onPublish={publishMine}
            onRate={(item) => onRateMovie(item.movie, null)}
            onAcceptSlot={acceptPlanSlot}
            onSkip={skipItem}
          />
        )}

        {!loadError && members.length > 1 && (
          <MonthlyRecap
            spaceId={space.id}
            spaceName={space.name}
            monogram={monogramOf(space.name)}
            tint={tint}
            currentUserId={currentUserId}
            people={people}
            movies={movies}
            ratings={allRatings.filter((r) => activeMemberIds.has(r.profile_id))}
            plans={plans}
            messages={extras.messages}
            guesses={extras.guesses}
            doneIds={doneIds}
            watchlist={watchlistMovies}
            loadSuggestions={loadSuggestions}
            onPropose={proposeFromSuggestion}
            onOpenWatchlist={() => document.getElementById('space-watchlist')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          />
        )}


        {/* Sans push, un film entré dans l'espace ou une séance proposée se
            découvrent des jours après. Masquée, la carte revient dans 30 jours. */}
        {!loadError && members.length > 1 && !pushNudgeHidden && (
          <PushStatusCard
            source="space"
            hideWhenOn
            onlyWhenOff
            offTitle={t('spaces.pushNudgeTitle')}
            offBody={t('spaces.pushNudgeBody', { space: space.name })}
            onToast={onToast}
            onDismiss={hidePushNudge}
          />
        )}

        {!noticeSeen && (
          <div className="space-y-3">
            <SharingNotice />
            <button
              onClick={() => {
                haptics.soft();
                localStorage.setItem(noticeKey, '1');
                setNoticeSeen(true);
              }}
              className="w-full py-3 rounded-2xl bg-charcoal dark:bg-bitter-lime text-white dark:text-charcoal font-black text-[10px] uppercase tracking-[0.2em] active:scale-95 transition-all"
            >
              {t('spaces.noticeAck')}
            </button>
          </div>
        )}

        {/* Un espace refusé et un espace vide se ressemblaient trait pour trait.
            Ces deux bandeaux sont la seule chose qui les sépare. */}
        {loadError && (
          <div role="alert" className="flex items-start gap-3 bg-orange-400/5 border border-orange-400/30 rounded-2xl p-4">
            <AlertTriangle size={15} className="text-orange-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-orange-400">
                {t('shared.loadFailedTitle')}
              </p>
              <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 leading-relaxed mt-1">
                {loadError}
              </p>
            </div>
            <button
              onClick={() => loadData()}
              className="shrink-0 text-[10px] font-black uppercase tracking-widest text-charcoal dark:text-white underline underline-offset-2"
            >
              {t('shared.retry')}
            </button>
          </div>
        )}

        {actionError && (
          <div role="alert" className="flex items-start gap-3 bg-orange-400/5 border border-orange-400/30 rounded-2xl p-4">
            <AlertTriangle size={15} className="text-orange-400 shrink-0 mt-0.5" />
            <p className="flex-1 min-w-0 text-[11px] font-medium text-stone-500 dark:text-stone-400 leading-relaxed">
              {actionError}
            </p>
            <button
              onClick={() => setActionError(null)}
              aria-label={t('common.close')}
              className="shrink-0 text-stone-400 hover:text-charcoal dark:hover:text-white transition-colors"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {movies.length === 0 && !loadError ? (
          <div className="py-16 px-6 text-center bg-white dark:bg-[#1a1a1a] rounded-[2rem] border border-stone-100 dark:border-white/5 flex flex-col items-center">
            <div className="w-16 h-16 bg-stone-50 dark:bg-[#202020] rounded-full flex items-center justify-center text-stone-300 dark:text-stone-700 mb-6">
              <Film size={24} />
            </div>
            <h3 className="font-black text-charcoal dark:text-white text-base mb-1">{t('shared.emptyTitle')}</h3>
            <p className="text-xs text-stone-500 dark:text-stone-500 max-w-[220px] leading-relaxed">
              {t('spaces.emptyBody')}
            </p>
            {/* Espace vide : l'invitation à proposer le premier film reste sur
                place, sans compter sur la découverte du + de la barre. */}
            <button
              onClick={openRecommend}
              className="mt-6 h-12 pl-5 pr-6 rounded-full bg-charcoal dark:bg-white text-white dark:text-charcoal text-[13px] font-black flex items-center gap-2.5 active:scale-95 transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime focus-visible:ring-offset-2"
            >
              <Plus size={18} strokeWidth={3} className="text-bitter-lime dark:text-forest" />
              {t('spaces.addFilm')}
            </button>
          </div>
        ) : (
          <>
            {/* ─── À voir ensemble ─────────────────────────────────────────
                Le film le plus attendu en tête d'affiche, les autres en
                bandeaux sur leur image de fond. Tous se glissent : à droite
                partant, à gauche pas envie. */}
            <section id="space-watchlist" aria-label={t('spaces.toWatchTogether')} className="space-y-3 scroll-mt-4">
              <div className="px-1 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[22px] font-black tracking-tighter text-charcoal dark:text-white">{t('spaces.toWatchTogether')}</h2>
                  <p className="mt-0.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                    {watchlistMovies.length > 0 ? t('spaces.swipeRowHint') : t('spaceReco.emptyHint')}
                  </p>
                </div>
                <button
                  onClick={openRecommend}
                  className="shrink-0 h-11 pl-3.5 pr-4 rounded-full bg-bitter-lime text-[#111] text-[12px] font-black flex items-center gap-1.5 active:scale-95 transition-transform"
                >
                  <Plus size={15} strokeWidth={3} />
                  {t('spaceReco.cta')}
                </button>
              </div>
              {watchlistMovies.length > 0 && (
                <div className="space-y-2.5">
                  {watchlistMovies.map((movie, index) => renderWatchItem(movie, index === 0 && isHeadliner(movie)))}
                </div>
              )}
            </section>

            {/* ─── Vus ensemble ────────────────────────────────────────────
                Le palmarès des films que j'ai notés, puis les autres, puis
                ceux qui attendent ma note. */}
            {feedMovies.length > 0 && (
              <section aria-label={t('spaces.seenTogether')} className="space-y-4">
                {turnList.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="px-1 text-[10px] font-black uppercase tracking-[0.2em] text-stone-500 dark:text-stone-400">
                      {t('verdict.listTurn')}
                    </p>
                    {turnList.map(({ movie, ctx }) => renderVerdictRow(movie, ctx, 'turn'))}
                  </div>
                )}

                <div className="flex items-baseline justify-between px-1">
                  <h2 className="text-[22px] font-black tracking-tighter text-charcoal dark:text-white">
                    {podium.length ? t('spaces.palmares') : t('spaces.seenTogether')}
                  </h2>
                  <span className="text-[11px] font-extrabold text-stone-500 dark:text-stone-400">
                    {podium.length
                      ? t(ranked.length > 1 ? 'verdict.verdictCountMany' : 'verdict.verdictCountOne', { count: String(ranked.length) })
                      : t('spaces.seenCount', { count: String(feedMovies.length) })}
                  </span>
                </div>
                {podium.length === 0 && (
                  <p className="px-1 -mt-2 text-[12px] font-semibold text-stone-500 dark:text-stone-400">{t('verdict.noVerdictYet')}</p>
                )}

                {podium.length > 0 && (
                  <div className="space-y-4">
                    {podium.slice(0, 1).map(({ movie, ctx }, i) => {
                      return (
                        <Selectable key={movie.id} work={workOf(movie)}>
                        {({ selected, selecting, handlers, style }) => (
                        <div id={`space-movie-${movie.id}`}>
                          <button
                            {...handlers}
                            style={style}
                            onClick={() => openVerdict(movie.id)}
                            aria-pressed={selecting ? selected : undefined}
                            aria-label={t('spaces.openFilm', { title: movie.title })}
                            className="w-full flex items-end gap-1 text-left active:scale-[0.99] transition-transform"
                          >
                            <span
                              aria-hidden
                              className="w-[58px] shrink-0 text-[84px] font-black leading-[0.8] tracking-[-0.08em] text-cream dark:text-[#0c0c0c] [-webkit-text-stroke:2px_#1A1A1A] dark:[-webkit-text-stroke:2px_#FFFFFF]"
                            >
                              {i + 1}
                            </span>
                            <span
                              className={`relative w-[104px] aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-stone-200 dark:bg-[#1a1a1a] shadow-[0_14px_24px_-14px_rgba(26,26,26,0.6)] transition-transform duration-200 motion-reduce:transition-none ${selected ? SELECTED_RING : ''}`}
                            >
                              <SelectionCheck selected={selected} />
                              {(movie.poster_url || imageOf(movie).src) && (
                                <img
                                  src={movie.poster_url ? resizeTmdbImage(movie.poster_url, 'w342') : imageOf(movie).src}
                                  alt=""
                                  draggable={false}
                                  style={longPressStyle}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                  onError={hideBroken}
                                />
                              )}
                            </span>
                            <span className="flex-1 min-w-0 pl-3.5 pb-1">
                              <span className="block text-[44px] font-black tracking-[-0.06em] leading-[0.9] tabular-nums text-charcoal dark:text-white">
                                {ctx.average}
                              </span>
                              <span className="block mt-2 text-sm font-black leading-tight line-clamp-2 text-charcoal dark:text-white">
                                {movie.title}
                              </span>
                              <span className="block mt-1.5 text-[11px] font-bold text-stone-500 dark:text-stone-400 truncate">
                                {ctx.scores.map((s) => `${s.name} ${s.value}`).join(' · ')}
                              </span>
                              {agreementChip(ctx)}
                            </span>
                          </button>
                        </div>
                        )}
                        </Selectable>
                      );
                    })}
                  </div>
                )}

                {ranked.length > 1 && (
                  <ol start={2} className="flex flex-col">
                    {ranked.slice(1, showAllRanked ? undefined : 4).map(({ movie, ctx }, i) => (
                      <li key={movie.id} className="border-t border-sand dark:border-white/10">
                        <Selectable work={workOf(movie)}>
                          {({ selected, selecting, handlers, style }) => (
                            <button
                              {...handlers}
                              style={style}
                              id={`space-movie-${movie.id}`}
                              onClick={() => openVerdict(movie.id)}
                              aria-pressed={selecting ? selected : undefined}
                              aria-label={t('spaces.openFilm', { title: movie.title })}
                              className={`relative w-full flex items-center gap-3.5 py-2.5 px-1 text-left active:scale-[0.99] transition-transform rounded-2xl ${selected ? SELECTED_RING : ''}`}
                            >
                              <SelectionCheck selected={selected} className="-top-1 right-0" />
                              <span className="w-5 shrink-0 text-[15px] font-black tabular-nums text-stone-500 dark:text-stone-400">{i + 2}</span>
                              <Poster url={movie.poster_url} className="w-10 aspect-[2/3] rounded-lg shrink-0" />
                              <span className="flex-1 min-w-0">
                                <b className="block text-[14px] font-extrabold leading-tight text-charcoal dark:text-white truncate">{movie.title}</b>
                                <small className="block mt-1 text-[11px] font-bold text-stone-500 dark:text-stone-400">
                                  {t('verdict.countOf', { n: String(ctx.raterIds.length), total: String(activeMemberIds.size) })}
                                </small>
                              </span>
                              <b className="shrink-0 text-[26px] font-black tracking-[-0.05em] tabular-nums text-charcoal dark:text-white">{ctx.average}</b>
                            </button>
                          )}
                        </Selectable>
                      </li>
                    ))}
                  </ol>
                )}
                {!showAllRanked && ranked.length > 4 && (
                  <button
                    onClick={() => {
                      haptics.soft();
                      setShowAllRanked(true);
                    }}
                    className="w-full h-12 rounded-full border border-stone-300 dark:border-white/15 text-[13px] font-extrabold text-charcoal dark:text-white active:scale-[0.98] transition-transform"
                  >
                    {t('spaces.seeMoreRanked', { n: String(ranked.length - 4) })}
                  </button>
                )}

                {waitList.length > 0 && (
                  <div className="space-y-2.5">
                    <button
                      onClick={() => {
                        haptics.soft();
                        setShowOngoing((v) => !v);
                      }}
                      aria-expanded={showOngoing}
                      className="w-full flex items-center gap-3.5 p-3.5 rounded-[20px] bg-sand dark:bg-[#1a1a1a] text-left active:scale-[0.99] transition-transform"
                    >
                      <span className="flex shrink-0" aria-hidden>
                        {waitList.slice(0, 3).map(({ movie }, i) => (
                          <Poster
                            key={movie.id}
                            url={movie.poster_url}
                            size="w92"
                            className={`w-[30px] aspect-[2/3] rounded-md ring-2 ring-sand dark:ring-[#1a1a1a] ${i ? '-ml-3' : ''}`}
                          />
                        ))}
                      </span>
                      <span className="flex-1 min-w-0">
                        <b className="block text-[14px] font-extrabold text-charcoal dark:text-white">
                          {t(waitList.length > 1 ? 'verdict.ongoingMany' : 'verdict.ongoingOne', { n: String(waitList.length) })}
                        </b>
                        <small className="block mt-0.5 text-[12px] font-semibold text-stone-500 dark:text-stone-400">{t('verdict.ongoingHint')}</small>
                      </span>
                      <ChevronRight size={18} className={`shrink-0 text-charcoal dark:text-white transition-transform ${showOngoing ? 'rotate-90' : ''}`} />
                    </button>
                    {showOngoing && waitList.map(({ movie, ctx }) => renderVerdictRow(movie, ctx, 'wait'))}
                  </div>
                )}

                {guessBoard.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="px-1 pt-2 text-[10px] font-black uppercase tracking-[0.2em] text-stone-500 dark:text-stone-400">
                      {t('verdict.boardTitle')}
                    </p>
                    <div className="rounded-[1.4rem] bg-white dark:bg-[#161616] border border-sand dark:border-white/10 p-3.5 space-y-3">
                      {guessBoard.slice(0, 5).map((row, i) => {
                        const a = personOf(row.guesser);
                        const b = personOf(row.target);
                        const text =
                          row.guesser === currentUserId
                            ? t('verdict.boardYou', { name: b?.name ?? '' })
                            : row.target === currentUserId
                              ? t('verdict.boardOnYou', { name: a?.name ?? '' })
                              : t('verdict.boardOthers', { a: a?.name ?? '', b: b?.name ?? '' });
                        return (
                          <div key={`${row.guesser}-${row.target}`} className="flex items-center gap-3">
                            <span className="w-4 text-[13px] font-black text-charcoal dark:text-white">{i + 1}</span>
                            <span className="flex shrink-0">
                              {a && <Avatar person={a} size={26} />}
                              {b && <Avatar person={b} size={26} className="-ml-2 border-2 border-white dark:border-[#161616]" />}
                            </span>
                            <span className="flex-1 min-w-0">
                              <b className="block text-[12.5px] font-black leading-tight text-charcoal dark:text-white">{text}</b>
                              <small className="block text-[10.5px] font-semibold text-stone-500 dark:text-stone-400">
                                {t(row.count > 1 ? 'verdict.boardBetsMany' : 'verdict.boardBetsOne', { n: String(row.count) })}
                              </small>
                            </span>
                            <span className="text-[15px] font-black tabular-nums text-charcoal dark:text-white">±{fmt1(row.error)}</span>
                          </div>
                        );
                      })}
                      <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">{t('verdict.boardHint')}</p>
                    </div>
                  </div>
                )}

              </section>
            )}
          </>
        )}

        {/* ─── Entre vous ────────────────────────────────────────────────
            Le meilleur repère en une ligne, les jeux en deux boutons, le lien
            vers « Nos stats ». */}
        {!loadError && members.length > 1 && (
          <section aria-label={t('spaces.between')} className="space-y-2.5">
            <h2 className="px-1 text-[22px] font-black tracking-tighter text-charcoal dark:text-white">{t('spaces.between')}</h2>
            {groupStats?.companion && (
              <button
                onClick={() => {
                  haptics.soft();
                  setShowStats(true);
                }}
                className="w-full flex items-center gap-3.5 p-3.5 rounded-[20px] bg-white dark:bg-[#161616] border border-sand dark:border-white/10 text-left active:scale-[0.99] transition-transform"
              >
                <span className="flex shrink-0" aria-hidden>
                  {[people.find((p) => p.isMe), people.find((p) => p.id === groupStats.companion!.id)].map((person, i) =>
                    person ? <Avatar key={person.id} person={person} size={40} className={`border-2 border-white dark:border-[#161616] ${i ? '-ml-3' : ''}`} /> : null
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <b className="block text-[14px] font-extrabold text-charcoal dark:text-white truncate">
                    {t('spaces.companionRow', { name: groupStats.companion.name })}
                  </b>
                  <small className="block mt-0.5 text-[12px] font-semibold text-stone-500 dark:text-stone-400">
                    {formatRating(groupStats.companion.gap)} {t('spaces.companionNote', { count: String(groupStats.companion.shared) })}
                  </small>
                </span>
                <ChevronRight size={18} className="shrink-0 text-charcoal dark:text-white" />
              </button>
            )}
            <SpaceGames
              compact
              spaceId={space.id}
              spaceName={space.name}
              currentUserId={currentUserId}
              movies={movies}
              ratings={allRatings.filter((r) => activeMemberIds.has(r.profile_id))}
              people={people}
            />
            <button
              onClick={() => {
                haptics.soft();
                setShowStats(true);
              }}
              className="mx-auto flex items-center gap-1.5 h-11 px-4 text-[12px] font-extrabold text-stone-500 dark:text-stone-400 underline underline-offset-4 decoration-stone-300 dark:decoration-stone-700"
            >
              <BarChart3 size={14} />
              {t('stats.link')}
            </button>
          </section>
        )}
      </div>

      {/* Plus de bouton flottant : dans un espace, le + de la barre du bas
          devient « Proposer un film ». */}

      {/* Les membres : ouverts depuis la rangée d'avatars de l'en-tête. */}
      {showMembers && (
        <div
          className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setShowMembers(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('shared.tabMembers')}
            className="w-full sm:max-w-md max-h-[85vh] overflow-y-auto bg-cream dark:bg-[#0c0c0c] rounded-t-[2rem] sm:rounded-[2rem] p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] animate-[slideUp_0.3s_cubic-bezier(0.16,1,0.3,1)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-black tracking-tight text-charcoal dark:text-white">{t('shared.tabMembers')}</h2>
              <button
                onClick={() => setShowMembers(false)}
                aria-label={t('common.close')}
                className="w-10 h-10 rounded-full bg-sand dark:bg-[#1a1a1a] flex items-center justify-center text-charcoal dark:text-white"
              >
                <X size={16} />
              </button>
            </div>
            {groupStats?.meaningful && (
              <p className="mb-4 text-xs font-semibold text-stone-500 dark:text-stone-400 leading-relaxed">
                {t('group.harshestKindest', { harsh: groupStats.harshest.name, kind: groupStats.kindest.name })}
              </p>
            )}
            <div className="space-y-2.5">
              {members.map((member) => (
                <button
                  key={member.id}
                  onClick={() => {
                    haptics.medium();
                    setShowMembers(false);
                    setSelectedMember(member);
                  }}
                  className="w-full flex items-center gap-4 bg-white dark:bg-[#1a1a1a] border border-sand dark:border-white/10 p-3.5 rounded-[1.4rem] text-left active:scale-[0.98] transition-transform"
                >
                  <MemberDot
                    member={member}
                    color={memberColors[member.profile_id]}
                    isMe={member.profile_id === currentUserId}
                    className="w-11 h-11 text-sm"
                  />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-black text-charcoal dark:text-white truncate">{member.profile?.first_name}</span>
                      {member.role === 'owner' && (
                        <span className="text-[8px] bg-forest/10 dark:bg-forest/20 text-forest dark:text-lime-500 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                          {t('shared.founder')}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-medium text-stone-500 dark:text-stone-500">
                      {member.role === 'owner' ? t('shared.roleOwner') : t('shared.roleMember')}
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-stone-400 dark:text-stone-600" />
                </button>
              ))}
            </div>
            <button
              onClick={handleInvite}
              className="mt-5 w-full h-12 rounded-2xl bg-bitter-lime text-charcoal text-xs font-black flex items-center justify-center gap-2 active:scale-95 transition-transform"
            >
              <UserPlus size={15} strokeWidth={2.6} />
              {t('spaces.invite')}
            </button>
          </div>
        </div>
      )}

      {/* Modal Fiche Profil */}
      {selectedMember && (
        <MemberProfileModal
          member={selectedMember}
          myMovies={myMovies}
          currentUserId={currentUserId}
          space={{ name: space.name, movies, ratings: allRatings }}
          onAddWatchedTogether={addWatchedTogether}
          onOpenSpaceMovie={(id) => {
            setSelectedMember(null);
            openVerdict(id);
          }}
          onOpenFilm={
            onOpenFilm &&
            ((tmdbId, mediaType) => {
              // Le profil s'efface le temps du film, puis revient.
              const member = selectedMember;
              setSelectedMember(null);
              onOpenFilm(tmdbId, mediaType, () => setSelectedMember(member));
            })
          }
          onClose={() => setSelectedMember(null)}
        />
      )}

      {reporting && <ReportSheet target={reporting} onClose={() => setReporting(null)} />}

      {(() => {
        const movie = openVerdictId ? movies.find((m) => m.id === openVerdictId) : null;
        if (!movie || movie.status !== 'watched') return null;
        const ctx = seenContext(movie);
        return (
          <VerdictSheet
            movie={movie}
            currentUserId={currentUserId}
            spaceName={space.name}
            people={people}
            ratings={ctx.activeRatings}
            expected={ctx.expected}
            needed={ctx.needed}
            skipIds={ctx.skipIds}
            state={ctx.state}
            extras={extras}
            publicRating={publicRatingOf(movie)}
            blocked={blocked}
            pushIds={pushIds}
            canDelete={movie.added_by === currentUserId}
            onRate={() => {
              haptics.medium();
              onRateMovie(movie, ctx.myRating ?? null);
            }}
            onDelete={() => {
              setOpenVerdictId(null);
              handleDeleteMovie({ stopPropagation: () => {} } as React.MouseEvent, movie.id);
            }}
            onReport={setReporting}
            onChanged={() => void reloadExtras()}
            onToast={onToast}
            onClose={() => setOpenVerdictId(null)}
          />
        );
      })()}

      {choosingPlan && <ActionSheet title={t('pageActions.organize')} subtitle={space.name} onClose={() => setChoosingPlan(false)}>
        <div className="space-y-2">
          {watchlistMovies.map(movie => <button key={movie.id} type="button" onClick={() => { setChoosingPlan(false); openPlan(movie.id); }} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-sand bg-white p-3 text-left dark:border-white/10 dark:bg-white/5"><MoviePoster url={movie.poster_url ?? undefined} /><span className="text-sm font-black">{movie.title}</span></button>)}
          {watchlistMovies.length === 0 && <><p className="text-sm text-stone-500">{t('pageActions.noSpaceFilm')}</p><button type="button" onClick={() => { setChoosingPlan(false); setRecommending(true); }} className="mt-3 min-h-11 w-full rounded-xl bg-forest px-4 text-sm font-black text-white">{t('pageActions.propose')}</button></>}
        </div>
      </ActionSheet>}
      {arrival === 'seen' && (
        <ArrivalSeenSheet
          films={unanswered}
          names={(() => {
            const ids = [...new Set(allRatings.filter((r) => unanswered.some((m) => m.id === r.movie_id) && r.profile_id !== currentUserId).map((r) => r.profile_id))];
            const names = ids.map((id) => memberNames[id] || t('shared.member'));
            return names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} ${t('spaceSync.and')} ${names[names.length - 1]}`;
          })()}
          step={t('arrival.step', { n: '1', total: myRecommendable.length > 0 ? '2' : '1' })}
          busy={recoBusy}
          onSubmit={(ids) => void answerArrivalSeen(ids)}
          onLater={finishArrival}
        />
      )}
      {(arrival === 'recommend' || recommending) && (
        <RecommendSheet
          films={myRecommendable}
          spaceName={space.name}
          step={arrival === 'recommend' ? t('arrival.step', { n: unanswered.length > 0 ? '2' : '1', total: unanswered.length > 0 ? '2' : '1' }) : undefined}
          busy={recoBusy}
          onSubmit={(films) => void submitRecommendations(films)}
          onClose={() => (arrival ? finishArrival() : setRecommending(false))}
        />
      )}
      {commonOffer && !arrival && (
        <CommonFilmsSheet
          preview={commonOffer}
          spaceName={space.name}
          busy={addingCommon}
          onAnswer={(yes) => void answerCommonFilms(yes)}
        />
      )}

      {showStats && (
        <SpaceStatsView
          spaceName={space.name}
          currentUserId={currentUserId}
          people={people}
          movies={movies}
          ratings={allRatings.filter((r) => activeMemberIds.has(r.profile_id))}
          votes={votes}
          plans={plans}
          publicRatingOf={publicRatingOf}
          onOpenFilm={openVerdict}
          onClose={() => setShowStats(false)}
        />
      )}

      {showSettings && (
        <SpaceSettingsModal
          space={space}
          members={members}
          currentUserId={currentUserId}
          isOwner={isOwner}
          isLeaving={isLeaving}
          onRefresh={() => loadData()}
          onLeave={() => {
            setShowSettings(false);
            handleLeaveSpace();
          }}
          onChanged={(updated) => {
            setSpace(updated);
            loadData();
          }}
          onDeleted={() => {
            setShowSettings(false);
            onBack();
          }}
          onClose={() => setShowSettings(false)}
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

      {invitationFor &&
        (() => {
          const movie = movies.find((m) => m.id === invitationFor);
          const plan = movie ? currentPlanFor(plans, movie.id) : null;
          const slot = invitationOf(plan);
          if (!movie || !plan || !slot) return null;
          return (
            <PlanInvitation
              title={movie.title}
              posterUrl={movie.poster_url}
              proposerName={memberNames[plan.proposer_id] || t('shared.member')}
              proposerColor={memberColors[plan.proposer_id]}
              slot={slot}
              busy={inviteBusy}
              onJoin={(hasTicket) => void answerInvitation(movie, plan, slot, hasTicket)}
              onDecline={() => declineInvitation(plan)}
              onClose={() => setInvitationFor(null)}
            />
          );
        })()}

      {showtimesFor?.tmdb_id && (
        <ShowtimesSheet
          title={showtimesFor.title}
          tmdbId={showtimesFor.tmdb_id}
          titles={[showtimesFor.title]}
          posterUrl={showtimesFor.poster_url}
          profileId={currentUserId}
          sources={showtimeSources}
          space
          onManageCinemas={
            onManageCinemas
              ? () => {
                  setShowtimesFor(null);
                  onManageCinemas();
                }
              : undefined
          }
          onPick={(showtime, source) => {
            const movie = showtimesFor;
            setShowtimesFor(null);
            setPlanPrefill({
              movieId: movie.id,
              nonce: Date.now(),
              slot: {
                starts_at: new Date(showtime.startsAt).toISOString(),
                cinema_name: source.cinema.name,
                cinema_id: source.cinema.id,
                showtime_id: showtime.id,
                version: showtime.version,
                booking_url: showtime.bookingUrl,
              },
            });
            openPlan(movie.id);
          }}
          onToast={onToast}
          onClose={() => setShowtimesFor(null)}
        />
      )}

      {/* Modale de confirmation custom (remplace window.confirm) */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[200] flex items-end justify-center p-6 bg-black/40 backdrop-blur-sm"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#1a1a1a] rounded-[2rem] p-6 shadow-2xl border border-stone-100 dark:border-white/10 animate-[slideUp_0.3s_cubic-bezier(0.16,1,0.3,1)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-4 mb-6">
              <div className="w-10 h-10 bg-red-50 dark:bg-red-900/20 rounded-xl flex items-center justify-center shrink-0">
                <AlertTriangle size={18} className="text-red-500" />
              </div>
              <p className="font-bold text-charcoal dark:text-white text-sm leading-relaxed pt-1">
                {confirmAction.message}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-3 rounded-2xl font-black text-xs uppercase tracking-widest bg-stone-100 dark:bg-[#202020] text-stone-500 dark:text-stone-400 active:scale-95 transition-all"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={() => {
                  confirmAction.onConfirm();
                  setConfirmAction(null);
                }}
                className="flex-1 py-3 rounded-2xl font-black text-xs uppercase tracking-widest bg-red-500 text-white shadow-lg active:scale-95 transition-all"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SharedSpaceView;
