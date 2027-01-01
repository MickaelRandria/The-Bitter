import React, { useEffect, useMemo, useRef, useState } from 'react';
import { avatarSrc } from '../utils/avatar';
import AvatarPickerModal from './AvatarPickerModal';
import type { UploadError } from '../services/avatarUpload';
import BlockedPeopleSection from './BlockedPeopleSection';
import {
  X,
  LogOut,
  SlidersHorizontal,
  Repeat,
  Calendar,
  Scale,
  Timer,
  Fingerprint,
  Mail,
  Film,
  PieChart,
  Download,
  Upload,
  Bell,
  BellOff,
  Send,
  Globe,
  Users,
  ChevronDown,
  Smartphone,
  Compass,
  Settings,
  Activity,
  LogIn,
  Sun,
  Moon,
  MessageSquareText,
  Ticket,
  CloudUpload,
  ShieldCheck,
  ScanEye,
  Trash2,
  MapPin,
  Tv,
} from 'lucide-react';
import { CinemaSubscription, FavoriteCinema, UserProfile } from '../types';
import { formatCurrency } from '../utils/cinemaSubscription';
import { getCinemaProviderBrand } from '../utils/cinemaBrand';
import CinemaSubscriptionArtwork from './CinemaSubscriptionArtwork';
import { createBackup, parseBackup, TheBitterBackup } from '../utils/dataBackup';
import { haptics } from '../utils/haptics';
import { dominantGenre } from '../utils/movieStats';
import HowItWorksModal from './HowItWorksModal';
import { RELEASE_HISTORY } from '../constants/changelog';
import { WrappedReplayRow, openWrapped } from './wrapped/WrappedEntry';
import { YearListsRow } from './yearLists/YearListsEntry';
import { wrappedEligible } from './wrapped/wrappedData';
import {
  NotificationPrefs,
  getNotificationPrefs,
  saveNotificationPrefs,
  sendTestNotification,
} from '../utils/notifications';
import PushStatusCard from './PushStatusCard';
import { useLanguage } from '../contexts/LanguageContext';
import { useDialog } from '../utils/useDialog';
import { useTheme } from '../contexts/ThemeContext';
import { ConsentChoice, readConsent, saveConsent } from '../utils/consent';
import { initAnalytics, stopAnalytics } from '../utils/analytics';
import ProfileHabits, { Habits } from './ProfileHabits';
import AdminAccessSheet from './AdminAccessSheet';
import { unlockCockpit } from '../services/cockpit';
import { getMarketingConsent, setMarketingConsent } from '../services/social';
import { getDisplayWeightedRating } from '../utils/rating';
import { getPublicRating } from '../utils/publicRating';
import { patienceKey, severityKey, severityVsPublic } from '../utils/criticProfile';
import { cinemaArchetype } from '../utils/cinemaPortrait';

interface ProfileModalProps {
  profile: UserProfile;
  session: any | null;
  onClose: () => void;
  onSwitchProfile: () => void;
  onOpenChangelog?: () => void;
  onRecalibrate: () => void;
  onOpenPortrait?: () => void;
  onImportBackup: (backup: TheBitterBackup) => void;
  onSignOut: () => void;
  onOpenSpaces: () => void;
  onLetterboxdImport?: () => void;
  /** Lance la visite guidée. Absent, le bouton correspondant n'est pas rendu. */
  onReplayTour?: () => void;
  /** Le parcours des séries, à part de celui des films. */
  onReplaySeriesTour?: () => void;
  /**
   * Ouvre le formulaire de retour. Déplacé du header vers les paramètres pour
   * dégager de la place en haut de l'écran.
   */
  onSendFeedback?: () => void;
  /** Email du compte connecté, absent si personne ne l'est. */
  accountEmail?: string | null;
  /** Vrai dès qu'une session existe, y compris sans email. */
  isSignedIn?: boolean;
  /** Films pas encore sauvegardés en ligne, affichés en pastille. */
  pendingSyncCount?: number;
  onOpenAccountSync?: () => void;
  /** Enregistre l'avatar choisi, localement et sur le compte. */
  onAvatarChange?: (descriptor: string | null) => Promise<void> | void;
  /** Envoi d'une photo de la galerie ; absent sans compte. */
  onUploadAvatar?: (file: File) => Promise<{ url?: string; error?: UploadError }>;
  /** Abonnement cinéma actif, pour afficher le résumé dans les paramètres. */
  cinemaSubscription?: CinemaSubscription;
  onManageCinemaSubscription?: () => void;
  /** Cinéma favori : c'est lui qui alimente les séances affichées sur les fiches films. */
  favoriteCinema?: FavoriteCinema;
  /** Mes cinémas, dans l'ordre : l'entrée du profil les résume. */
  favoriteCinemas?: FavoriteCinema[];
  onManageFavoriteCinema?: () => void;
  /**
   * Ouvre la confirmation de suppression définitive du compte. Absent, la ligne
   * n'est pas rendue — elle n'a de sens que pour un compte en ligne.
   */
  onDeleteAccount?: () => void;
  /** « Mes habitudes » : où je regarde, mes plateformes, mes genres. */
  onUpdateHabits?: (patch: Habits) => void;
  /** Ouvert depuis Découvrir pour choisir ses plateformes : on y descend directement. */
  focusHabits?: boolean;
}

const ARCHETYPE_ICONS: Record<string, string> = {
  'Le Déchiffreur': '🔍',
  "L'Éponge Émotionnelle": '🥀',
  "L'Hédoniste": '🍿',
  "L'Esthète": '👁️',
  "L'Adrénaline Junkie": '🎢',
  'Le Stratège Noir': '🕵️',
  'Le Romantique Visionnaire': '🌅',
  'Le Philosophe Sensible': '🎭',
  "L'Omnivore": '🌍',
};

const NOTIF_KEYS: Array<{ key: keyof NotificationPrefs; translationKey: string; emoji: string }> = [
  { key: 'streak', translationKey: 'notif.streak', emoji: '🔥' },
  { key: 'weekly', translationKey: 'notif.weekly', emoji: '📅' },
  { key: 'unrated', translationKey: 'notif.unrated', emoji: '🎬' },
  { key: 'monthly', translationKey: 'notif.monthly', emoji: '📊' },
];

const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  session,
  onClose,
  onSwitchProfile,
  onOpenChangelog,
  onRecalibrate,
  onOpenPortrait,
  onImportBackup,
  onSignOut,
  onOpenSpaces,
  onLetterboxdImport,
  onReplayTour,
  onReplaySeriesTour,
  onSendFeedback,
  accountEmail,
  isSignedIn = false,
  pendingSyncCount = 0,
  onOpenAccountSync,
  onAvatarChange,
  onUploadAvatar,
  cinemaSubscription,
  onManageCinemaSubscription,
  favoriteCinema,
  favoriteCinemas,
  onManageFavoriteCinema,
  onDeleteAccount,
  onUpdateHabits,
  focusHabits = false,
}) => {
  /**
   * Le consentement est révocable : on le relit à l'ouverture du profil plutôt
   * que de le recevoir en prop, pour qu'il reste juste même si la bannière a été
   * répondue entre-temps dans cette même session.
   */
  const [consent, setConsent] = useState<ConsentChoice | null>(() => readConsent());

  const applyConsent = (choice: ConsentChoice) => {
    haptics.soft();
    setConsent(choice);
    saveConsent(choice);
    if (choice === 'granted') void initAnalytics();
    else stopAnalytics();
  };

  /**
   * Les espaces partagés écrivent sous `auth.uid()` et affichent aux autres membres
   * le prénom porté par le compte. Une session anonyme satisfait la première
   * condition mais pas la seconde : elle s'appelle « Utilisateur » et s'évapore avec
   * le stockage local. On exige donc un compte rattaché à un email.
   */
  const canUseSpaces = !!session?.user?.email;
  const { t, language, setLanguage } = useLanguage();
  const cinemaList = favoriteCinemas ?? (favoriteCinema ? [favoriteCinema] : []);
  const dialog = useDialog(onClose, t('profileModal.title'));
  const { theme, toggleTheme } = useTheme();
  const initial = profile.firstName?.[0]?.toUpperCase() || '?';
  const cinemaBrand = cinemaSubscription?.active
    ? getCinemaProviderBrand(cinemaSubscription.provider)
    : null;
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(getNotificationPrefs);
  const [testSent, setTestSent] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [newsConsent, setNewsConsent] = useState<boolean | null | undefined>(undefined);
  useEffect(() => {
    if (settingsOpen && session?.user?.id) void getMarketingConsent(session.user.id).then(setNewsConsent);
  }, [settingsOpen, session?.user?.id]);
  const chooseNews = async (value: boolean) => {
    haptics.soft();
    if (session?.user?.id && (await setMarketingConsent(session.user.id, value))) setNewsConsent(value);
  };
  // Le serveur décide : son compte ouvre directement, les autres passent par le mot de passe.
  const openAdmin = async () => {
    haptics.soft();
    const result = await unlockCockpit();
    if (result.ok) window.location.assign('/cockpit');
    else setAdminOpen(true);
  };
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  /** Session ouverte mais sans email : le compte ne survit pas à ce navigateur. */
  const isAnonymousAccount = isSignedIn && !accountEmail;
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const locale = language === 'en' ? 'en-US' : 'fr-FR';
  const joinDate = new Date(profile.createdAt).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });
  const email = session?.user?.email;

  const handleToggleNotif = (key: keyof NotificationPrefs) => {
    haptics.soft();
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(updated);
    saveNotificationPrefs(updated);
  };

  const handleTestNotif = () => {
    haptics.medium();
    sendTestNotification(profile.movies);
    setTestSent(true);
    setTimeout(() => setTestSent(false), 3000);
  };

  const handleExport = () => {
    haptics.success();
    const data = createBackup(profile);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `the-bitter-${profile.firstName?.toLowerCase() || 'export'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Permet de sélectionner à nouveau le même fichier après une annulation ou une erreur.
    event.target.value = '';
    if (!file) return;

    try {
      const backup = parseBackup(JSON.parse(await file.text()));
      if (!backup) throw new Error('invalid-backup');

      const confirmed = window.confirm(t('profileModal.importConfirm', { name: backup.profile.firstName }));
      if (!confirmed) return;

      haptics.success();
      window.alert(t('profileModal.importSuccess'));
      onImportBackup(backup);
    } catch {
      haptics.error();
      window.alert(t('profileModal.importError'));
    }
  };

  const stats = useMemo(() => {
    const watched = profile.movies.filter((m) => m.status === 'watched');
    return { watchedCount: watched.length, dominantGenre: dominantGenre(watched) ?? '-' };
  }, [profile.movies]);

  // Ce que disent les vraies notes, à côté du calibrage déclaré.
  const severity = useMemo(
    () =>
      severityVsPublic(
        profile.movies
          .filter((m) => m.status === 'watched')
          .map((m) => ({ mine: getDisplayWeightedRating(m), public: getPublicRating(m)?.value ?? NaN }))
      ),
    [profile.movies]
  );
  const severityText = severity
    ? (() => {
        const { key, percent } = severityKey(severity);
        return t(key, { percent: String(percent) });
      })()
    : null;
  const gapText = severity
    ? t(severity.meanGap < 0 ? 'critic.gapBelow' : 'critic.gapAbove', {
        gap: Math.abs(severity.meanGap).toFixed(1).replace('.', language === 'en' ? '.' : ','),
        count: String(severity.count),
      })
    : null;
  const habitsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusHabits) return;
    const id = window.setTimeout(() => habitsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    return () => window.clearTimeout(id);
  }, [focusHabits]);

  const cinemaProfile = useMemo(() => cinemaArchetype(profile.movies, profile), [profile.movies, profile.severityIndex, profile.patienceLevel]);
  const archetypeIcon = ARCHETYPE_ICONS[cinemaProfile.title];
  const archetypeDesc = t(`archetype.${cinemaProfile.title}`);
  const isArchetypeConfirmed = cinemaProfile.confirmed;

  return (
    <div {...dialog.props} className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div
        className="absolute inset-0 bg-charcoal/60 dark:bg-black/80 backdrop-blur-sm animate-[fadeIn_0.3s_ease-out]"
        onClick={onClose}
      />

      <div className="relative z-10 bg-cream dark:bg-[#0c0c0c] w-full sm:max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden animate-[slideUp_0.4s_cubic-bezier(0.16,1,0.3,1)] border-t border-white/20">
        {/* Drag Handle */}
        <div
          className="w-full flex justify-center pt-3 pb-1 bg-white dark:bg-[#1a1a1a] cursor-grab active:cursor-grabbing"
          onClick={onClose}
        >
          <div className="w-12 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-full" />
        </div>

        {/* Header */}
        <div className="px-6 pb-4 border-b border-sand dark:border-white/5 flex items-center justify-between bg-white dark:bg-[#1a1a1a]">
          <h2 className="text-xl font-black tracking-tight text-charcoal dark:text-white">
            {t('profileModal.title')}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center active:scale-90 transition-transform text-stone-500 dark:text-stone-400"
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8 no-scrollbar bg-cream dark:bg-[#0c0c0c]">
          {/* SECTION 1: IDENTITY */}
          <div className="flex items-center gap-5">
            {/* L'avatar est aussi le bouton pour en changer : c'est l'endroit où on
                le cherche, et ça évite une ligne de réglage de plus. */}
            <button
              onClick={() => {
                haptics.soft();
                setShowAvatarPicker(true);
              }}
              aria-label={t('avatar.title')}
              className={`relative w-20 h-20 rounded-[2rem] flex items-center justify-center text-3xl font-black shadow-xl shrink-0 overflow-hidden active:scale-95 transition-transform ${
                avatarSrc(profile.avatarUrl)
                  ? 'bg-stone-100 dark:bg-[#252525]'
                  : 'bg-forest text-white shadow-forest/20'
              }`}
            >
              {avatarSrc(profile.avatarUrl) ? (
                <img
                  src={avatarSrc(profile.avatarUrl) as string}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                initial
              )}
              <span className="absolute bottom-0 inset-x-0 bg-charcoal/70 text-white text-[8px] font-black uppercase tracking-widest py-0.5">
                {t('avatar.edit')}
              </span>
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-black text-charcoal dark:text-white tracking-tight leading-none mb-2 truncate">
                {profile.firstName} {profile.lastName}
              </h1>
              <div className="flex flex-col gap-1.5">
                {email ? (
                  <div className="flex items-center gap-1.5 text-stone-400 dark:text-stone-500">
                    <Mail size={12} />
                    <span className="text-[10px] font-bold truncate">{email}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-orange-400">
                    <Fingerprint size={12} />
                    <span className="text-[10px] font-bold uppercase tracking-wide">
                      {t('profileModal.guest')}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-stone-400 dark:text-stone-500">
                  <Calendar size={12} />
                  <span className="text-[10px] font-medium">
                    {t('profileModal.memberSince', { date: joinDate })}
                  </span>
                </div>
              </div>
            </div>
          </div>

                    {/* SECTION 2: ARCHETYPE */}
          {archetypeIcon && archetypeDesc && (
            <div className="bg-white dark:bg-[#1a1a1a] rounded-[2rem] p-6 shadow-sm border border-sand dark:border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-forest/5 rounded-full -translate-y-1/2 translate-x-1/2 pointer-events-none" />
              <div className="flex items-start gap-4 relative z-10">
                <div className="text-4xl bg-stone-50 dark:bg-[#252525] w-16 h-16 rounded-2xl flex items-center justify-center shadow-inner">
                  {archetypeIcon}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-lg font-black text-charcoal dark:text-white leading-none">
                      {cinemaProfile.title}
                    </h3>
                    <span
                      className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-md ${isArchetypeConfirmed ? 'bg-forest/10 text-forest dark:text-lime-500' : 'bg-stone-100 text-stone-400 dark:bg-stone-800'}`}
                    >
                      {isArchetypeConfirmed ? t('profileModal.confirmed') : t('profileModal.provisional')}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-stone-500 dark:text-stone-400 italic leading-relaxed">
                    "{archetypeDesc}"
                  </p>
                  {onOpenPortrait && <button type="button" onClick={onOpenPortrait} className="mt-3 rounded-full bg-bitter-lime px-3 py-2 text-[10px] font-black text-charcoal">{t('portraitDetail.open')}</button>}
                </div>
              </div>
            </div>
          )}

                    {/* Sans compte, rien n'indiquait comment se connecter : la seule porte
              s'appelait « Sauvegarder mes films en ligne », ce qui décrit un effet
              et pas le geste. Le bouton ne s'affiche que tant qu'il sert. */}
          {onOpenAccountSync && (!isSignedIn || isAnonymousAccount) && (
            <button
              onClick={() => { haptics.medium(); onOpenAccountSync(); }}
              className="w-full flex items-center gap-4 p-5 rounded-[1.8rem] bg-charcoal dark:bg-bitter-lime text-white dark:text-charcoal shadow-lg active:scale-[0.98] transition-all"
            >
              <div className="w-10 h-10 rounded-full bg-white/15 dark:bg-charcoal/10 flex items-center justify-center shrink-0">
                <LogIn size={18} />
              </div>
              <div className="text-left min-w-0">
                <span className="block text-xs font-black uppercase tracking-wide">
                  {isAnonymousAccount ? t('profileModal.secureAccountCta') : t('profileModal.signInCta')}
                </span>
                <span className="block text-[10px] font-medium opacity-70 mt-0.5">
                  {isAnonymousAccount ? t('profileModal.secureAccountDesc') : t('profileModal.signInDesc')}
                </span>
              </div>
            </button>
          )}

          {/* Le Wrapped de l'année : on le revoit ici, même après l'avoir passé. */}
          {wrappedEligible(profile.movies) && (
            <WrappedReplayRow
              onOpen={() => {
                onClose();
                window.setTimeout(openWrapped, 250);
              }}
            />
          )}

          <YearListsRow movies={profile.movies} onOpen={onClose} />

          {/* SECTION 3: STATS GRID */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white dark:bg-[#1a1a1a] p-4 rounded-[1.8rem] border border-sand dark:border-white/5 shadow-sm">
              <div className="flex items-center gap-2 mb-2 text-stone-400 dark:text-stone-500">
                <Film size={14} />
                <span className="text-[9px] font-black uppercase tracking-widest">{t('profileModal.watched')}</span>
              </div>
              <span className="text-3xl font-black text-charcoal dark:text-white">
                {stats.watchedCount}
              </span>
            </div>
            <div className="bg-white dark:bg-[#1a1a1a] p-4 rounded-[1.8rem] border border-sand dark:border-white/5 shadow-sm">
              <div className="flex items-center gap-2 mb-2 text-stone-400 dark:text-stone-500">
                <PieChart size={14} />
                <span className="text-[9px] font-black uppercase tracking-widest">{t('profileModal.genre')}</span>
              </div>
              <span className="text-xl font-black text-charcoal dark:text-white truncate block">
                {stats.dominantGenre}
              </span>
            </div>
          </div>

          {onUpdateHabits && <ProfileHabits ref={habitsRef} profile={profile} onChange={onUpdateHabits} />}

                    {/* SECTION 4: CALIBRATION */}
          <div data-tour="profile-calibration">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-500 ml-1">
                {t('profileModal.calibration')}
              </h3>
              <button
                onClick={() => { haptics.soft(); onRecalibrate(); }}
                className="text-[9px] font-black uppercase tracking-widest text-forest dark:text-lime-500 hover:opacity-80 transition-opacity flex items-center gap-1"
              >
                <SlidersHorizontal size={12} /> {t('profileModal.recalibrate')}
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-stone-50 dark:bg-[#1a1a1a] p-4 rounded-[1.5rem] border border-stone-100 dark:border-white/5">
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-2 text-stone-400 dark:text-stone-500">
                    <Scale size={14} />
                    <span className="text-[9px] font-black uppercase tracking-widest">
                      {t('profileModal.exigence')}
                    </span>
                  </div>
                  <span className="text-[9px] font-bold text-charcoal dark:text-white">
                    {profile.severityIndex ?? 5}/10
                  </span>
                </div>
                <div className="h-1.5 bg-stone-200 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-charcoal dark:bg-white"
                    style={{ width: `${(profile.severityIndex || 5) * 10}%` }}
                  />
                </div>
                <div className="flex justify-between mt-1 text-[8px] font-bold text-stone-300 dark:text-stone-600 uppercase tracking-wider">
                  <span>{t('profileModal.lenient')}</span>
                  <span>{t('profileModal.harsh')}</span>
                </div>
                {/* Ce que montrent les notes, comparées à celles du public. */}
                <div className="mt-3 pt-3 border-t border-stone-200/70 dark:border-white/5">
                  {severity ? (
                    <>
                      <p className="text-[13px] font-black tracking-[-0.02em] leading-snug text-charcoal dark:text-white">{severityText}</p>
                      <div className="relative mt-2.5 h-1.5 rounded-full bg-stone-200 dark:bg-stone-800">
                        <span className="absolute top-1/2 left-1/2 -translate-y-1/2 w-0.5 h-3 bg-stone-300 dark:bg-stone-600" />
                        <span
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-forest dark:bg-bitter-lime ring-2 ring-stone-50 dark:ring-[#1a1a1a]"
                          style={{ left: `${severity.position * 100}%` }}
                        />
                      </div>
                      <div className="flex justify-between mt-1 text-[8px] font-bold text-stone-300 dark:text-stone-600 uppercase tracking-wider">
                        <span>{t('critic.kinderEnd')}</span>
                        <span>{t('critic.likePublic')}</span>
                        <span>{t('critic.harsherEnd')}</span>
                      </div>
                      <p className="mt-2 text-[10.5px] font-medium text-stone-500 dark:text-stone-400 leading-snug">{gapText}</p>
                    </>
                  ) : (
                    <p className="text-[10.5px] font-medium text-stone-500 dark:text-stone-400 leading-snug">{t('critic.notYet')}</p>
                  )}
                </div>
              </div>

              <div className="bg-stone-50 dark:bg-[#1a1a1a] p-4 rounded-[1.5rem] border border-stone-100 dark:border-white/5">
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-2 text-stone-400 dark:text-stone-500">
                    <Timer size={14} />
                    <span className="text-[9px] font-black uppercase tracking-widest">{t('profileModal.rhythm')}</span>
                  </div>
                  <span className="text-[9px] font-bold text-charcoal dark:text-white">
                    {profile.patienceLevel ?? 5}/10
                  </span>
                </div>
                <div className="h-1.5 bg-stone-200 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-charcoal dark:bg-white"
                    style={{ width: `${(profile.patienceLevel || 5) * 10}%` }}
                  />
                </div>
                <div className="flex justify-between mt-1 text-[8px] font-bold text-stone-300 dark:text-stone-600 uppercase tracking-wider">
                  <span>{t('profileModal.contemplative')}</span>
                  <span>{t('profileModal.intense')}</span>
                </div>
                <p className="mt-3 pt-3 border-t border-stone-200/70 dark:border-white/5 text-[13px] font-black tracking-[-0.02em] leading-snug text-charcoal dark:text-white">
                  {t(patienceKey(profile.patienceLevel))}
                </p>
              </div>
            </div>

            {/* Les genres préférés se règlent dans « Mes habitudes ». */}

            {/* Le tuto explique la notation : sa place est sous le calibrage,
                pas dans un tiroir de réglages. */}
            {onReplayTour && (
              <button
                onClick={() => { haptics.soft(); onReplayTour(); }}
                className="mt-4 w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                    <Compass size={14} />
                  </div>
                  <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                    {t('profileModal.replayTour')}
                  </span>
                </div>
              </button>
            )}
            {onReplaySeriesTour && (
              <button
                onClick={() => { haptics.soft(); onReplaySeriesTour(); }}
                className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                    <Tv size={14} />
                  </div>
                  <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                    {t('profileModal.replaySeriesTour')}
                  </span>
                </div>
              </button>
            )}
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5 space-y-1">
            <p className="px-4 mb-2 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.sectionSpaces')}
            </p>
{/* Un espace partagé s'appuie sur auth.uid() : il faut un compte, et un
              compte sans email ne convient pas non plus, puisqu'il disparaît avec le
              stockage de l'appareil et se présente aux autres membres sous un nom de
              repli. Le bouton reste néanmoins visible et explique ce qui manque : le
              masquer, comme avant, revenait à supprimer la fonctionnalité sans le dire
              à tous ceux qui n'ont pas encore de compte. */}
          <button
            onClick={() => {
              haptics.medium();
              if (canUseSpaces) onOpenSpaces();
              else onOpenAccountSync?.();
            }}
            className="w-full flex items-center justify-between p-4 rounded-2xl bg-forest/5 dark:bg-lime-400/5 hover:bg-forest/10 dark:hover:bg-lime-400/10 border border-forest/20 dark:border-lime-400/20 transition-colors group"
          >
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-forest/10 dark:bg-lime-400/10 flex items-center justify-center text-forest dark:text-lime-400 group-hover:scale-110 transition-transform">
                <Users size={14} />
              </div>
              <div className="text-left">
                <span className="text-xs font-black uppercase tracking-wide text-forest dark:text-lime-400 block">
                  {t('profileModal.spaces')}
                </span>
                <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                  {canUseSpaces ? t('profileModal.spacesDesc') : t('profileModal.spacesNeedAccount')}
                </span>
              </div>
            </div>
            <ChevronDown size={14} className="text-forest dark:text-lime-400 -rotate-90" />
          </button>
            {session && <BlockedPeopleSection />}
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5 space-y-1">
            <p className="px-4 mb-2 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.sectionCinema')}
            </p>
{onManageCinemaSubscription && (
            <button
              onClick={() => { haptics.soft(); onManageCinemaSubscription(); }}
              className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="flex items-center gap-4 min-w-0">
                {cinemaSubscription?.active ? (
                  <CinemaSubscriptionArtwork provider={cinemaSubscription.provider} size="compact" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                    <Ticket size={14} />
                  </div>
                )}
                <div className="text-left min-w-0">
                  <span className={`block text-xs font-black uppercase tracking-wide truncate ${cinemaBrand ? cinemaBrand.titleClass : 'text-charcoal dark:text-white'}`}>
                    {cinemaSubscription?.active
                      ? cinemaSubscription.name
                      : t('cinemaSub.profile.title')}
                  </span>
                  <span className={`block text-[9px] font-bold mt-0.5 truncate ${cinemaBrand ? cinemaBrand.mutedTextClass : 'text-stone-400 dark:text-stone-500'}`}>
                    {cinemaSubscription?.active
                      ? `${formatCurrency(cinemaSubscription.monthlyPrice, language)} ${t('cinemaSub.perMonth')}`
                      : t('cinemaSub.profile.sub')}
                  </span>
                </div>
              </div>
              <span className={`text-[9px] font-black uppercase tracking-widest shrink-0 ml-2 ${cinemaBrand ? cinemaBrand.actionTextClass : 'text-forest dark:text-lime-500'}`}>
                {cinemaSubscription?.active
                  ? t('cinemaSub.profile.edit')
                  : t('cinemaSub.profile.configure')}
              </span>
            </button>
          )}
{onManageFavoriteCinema && (
            <button
              onClick={() => { haptics.soft(); onManageFavoriteCinema(); }}
              className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                  <MapPin size={14} />
                </div>
                <div className="text-left min-w-0">
                  <span className="block text-xs font-black uppercase tracking-wide truncate text-charcoal dark:text-white">
                    {t('favoriteCinema.profile.title')}
                  </span>
                  <span className="block text-[9px] font-bold mt-0.5 truncate text-stone-400 dark:text-stone-500">
                    {cinemaList.length > 1
                      ? t('cinemas.profile.many', { first: cinemaList[0].name, n: String(cinemaList.length - 1) })
                      : cinemaList[0]?.name ?? t('favoriteCinema.profile.sub')}
                  </span>
                </div>
              </div>
              <span className="text-[9px] font-black uppercase tracking-widest shrink-0 ml-2 text-forest dark:text-lime-500">
                {cinemaList.length ? t('cinemaSub.profile.edit') : t('cinemaSub.profile.configure')}
              </span>
            </button>
          )}
<div
          data-tour="profile-notifications"
          className="bg-stone-50 dark:bg-[#1a1a1a] rounded-[1.5rem] border border-stone-100 dark:border-white/5 overflow-hidden"
        >
          {/* Le bouton « notif test » est un frère du bouton d'accordéon :
              un <button> dans un <button> est du HTML invalide et casse le clavier */}
          <div className="w-full flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-stone-100 dark:hover:bg-white/5">
            <button
              onClick={() => setNotifOpen(o => !o)}
              aria-expanded={notifOpen}
              className="flex items-center gap-3 flex-1 text-left"
            >
              <Bell size={15} className="text-stone-400 dark:text-stone-500" />
              <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('profileModal.notifications')}
              </span>
            </button>
            <div className="flex items-center gap-2">
              {/* Outil de debug : pas dans la build de production */}
              {import.meta.env.DEV && (
                <button
                  onClick={handleTestNotif}
                  className="text-[9px] font-black uppercase tracking-widest text-forest dark:text-lime-500 hover:opacity-80 transition-opacity flex items-center gap-1"
                >
                  <Send size={11} />
                  {testSent ? t('profileModal.sent') : t('profileModal.testNotif')}
                </button>
              )}
              <button
                onClick={() => setNotifOpen(o => !o)}
                aria-expanded={notifOpen}
                aria-label={t('profileModal.notifications')}
                className="p-0.5"
              >
                <ChevronDown size={14} className={`text-stone-400 transition-transform duration-200 ${notifOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          {/* Toujours visible : activer les notifications ne doit pas se cacher dans un accordéon. */}
          {session && (
            <div className="px-3 pb-3">
              <PushStatusCard source="profile" />
            </div>
          )}

          {notifOpen && (
            <div className="px-3 pb-3 space-y-1.5 border-t border-stone-100 dark:border-white/5 pt-2">
              {NOTIF_KEYS.map(({ key, translationKey, emoji }) => (
                <div
                  key={key}
                  className="px-3 py-2.5 rounded-xl flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm leading-none">{emoji}</span>
                    <span className="text-xs font-semibold text-charcoal dark:text-stone-300">
                      {t(translationKey)}
                    </span>
                  </div>
                  <button
                    onClick={() => handleToggleNotif(key)}
                    className={`w-10 h-6 rounded-full transition-colors shrink-0 relative ${
                      notifPrefs[key] ? 'bg-forest dark:bg-lime-500' : 'bg-stone-200 dark:bg-stone-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${
                        notifPrefs[key] ? 'left-[18px]' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5 space-y-1">
            <p className="px-4 mb-2 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.sectionApp')}
            </p>
<div>
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-500 ml-1 mb-4">
            {t('profileModal.language')}
          </h3>
          <div className="flex bg-stone-100 dark:bg-[#1a1a1a] p-1.5 rounded-2xl border border-stone-200/50 dark:border-white/5">
            <button
              onClick={() => { haptics.soft(); setLanguage('fr'); }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${language === 'fr' ? 'bg-white dark:bg-[#252525] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
            >
              <span className="text-base leading-none">🇫🇷</span> Français
            </button>
            <button
              onClick={() => { haptics.soft(); setLanguage('en'); }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${language === 'en' ? 'bg-white dark:bg-[#252525] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
            >
              <span className="text-base leading-none">🇬🇧</span> English
            </button>
          </div>
        </div>
          {/* Le thème vivait dans l'en-tête, où il occupait une place quotidienne
              pour un réglage qu'on change deux fois par an. */}
          <div className="px-4 pt-2">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-500 mb-4">
                {t('profileModal.theme')}
              </h3>
            <div className="flex bg-stone-100 dark:bg-[#1a1a1a] p-1.5 rounded-2xl border border-stone-200/50 dark:border-white/5">
              <button
                onClick={() => { if (theme !== 'light') { haptics.soft(); toggleTheme(); } }}
                aria-pressed={theme === 'light'}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${theme === 'light' ? 'bg-white dark:bg-[#252525] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
              >
                <Sun size={13} /> {t('profileModal.themeLight')}
              </button>
              <button
                onClick={() => { if (theme !== 'dark') { haptics.soft(); toggleTheme(); } }}
                aria-pressed={theme === 'dark'}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${theme === 'dark' ? 'bg-white dark:bg-[#252525] text-charcoal dark:text-white shadow-sm' : 'text-stone-400 dark:text-stone-600'}`}
              >
                <Moon size={13} /> {t('profileModal.themeDark')}
              </button>
            </div>
          </div>
<button
            onClick={() => {
              haptics.soft();
              setShowHowItWorks(true);
            }}
            className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
          >
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                <Smartphone size={14} />
              </div>
              <div className="text-left">
                <span className="block text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                  {t('howItWorks.title')}
                </span>
                <span className="block text-[9px] font-bold text-stone-400 dark:text-stone-500 mt-0.5">
                  {t('howItWorks.subtitle')}
                </span>
              </div>
            </div>
          </button>
{onSendFeedback && (
            <button
              onClick={() => { haptics.soft(); onSendFeedback(); }}
              className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-colors group ${cinemaBrand ? cinemaBrand.choiceClass : 'border-transparent hover:bg-stone-50 dark:hover:bg-[#161616]'}`}
            >
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                  <MessageSquareText size={14} />
                </div>
                <div className="text-left">
                  <span className="block text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                    {t('nav.feedback')}
                  </span>
                  <span className="block text-[9px] font-bold text-stone-400 dark:text-stone-500 mt-0.5">
                    {t('profileModal.feedbackDesc')}
                  </span>
                </div>
              </div>
            </button>
          )}
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5 space-y-1">
            <p className="px-4 mb-2 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.sectionData')}
            </p>
{onLetterboxdImport && (
            <button
              onClick={() => { haptics.soft(); onLetterboxdImport(); }}
              className="w-full flex items-center gap-4 p-4 rounded-2xl bg-[#00d735]/10 hover:bg-[#00d735]/20 border border-[#00d735]/30 transition-colors group"
            >
              <img
                src="/icons/letterboxd.jpeg"
                alt="Letterboxd"
                className="w-8 h-8 rounded-lg shrink-0 group-hover:scale-105 transition-transform shadow-sm"
              />
              <div className="text-left">
                <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white block">
                  Importer depuis Letterboxd
                </span>
                <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                  Films, notes, avis et watchlist
                </span>
              </div>
            </button>
          )}
<input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            onClick={() => { haptics.soft(); importInputRef.current?.click(); }}
            className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
          >
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                <Upload size={14} />
              </div>
              <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('profileModal.import')}
              </span>
            </div>
          </button>
<button
            data-tour="profile-export"
            onClick={handleExport}
            className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
          >
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                <Download size={14} />
              </div>
              <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('profileModal.export')}
              </span>
            </div>
          </button>
          <a
            href="/suppression"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => haptics.soft()}
            className="w-full flex items-center gap-4 p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
          >
            <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
              <Trash2 size={14} />
            </div>
            <div className="text-left">
              <span className="block text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('profileModal.deleteSomeData')}
              </span>
              <span className="block text-[9px] font-bold text-stone-400 dark:text-stone-500 mt-0.5">
                {t('profileModal.deleteSomeDataDesc')}
              </span>
            </div>
          </a>
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5 space-y-1">
            <p className="px-4 mb-2 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.sectionAccount')}
            </p>
{onOpenAccountSync && (
            <button
              onClick={() => { haptics.soft(); onOpenAccountSync(); }}
              className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                  <CloudUpload size={14} />
                </div>
                <div className="text-left min-w-0">
                  <span className="block text-xs font-black uppercase tracking-wide text-charcoal dark:text-white truncate">
                    {isSignedIn ? t('accountSync.entry') : t('profileModal.signInCta')}
                  </span>
                  {/* L'état du compte doit se lire ici, sans ouvrir la fenêtre :
                      ne pas savoir si on est connecté fait créer des comptes en
                      double et croit-on sauvegarder alors qu'il n'en est rien. */}
                  <span
                    className={`block text-[9px] font-bold mt-0.5 truncate ${
                      isAnonymousAccount
                        ? 'text-orange-400'
                        : 'text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {isAnonymousAccount
                      ? t('accountSync.entryAnonymous')
                      : accountEmail
                        ? accountEmail
                        : t('accountSync.entryOffline')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 ml-2">
                {pendingSyncCount > 0 && isSignedIn && (
                  <span className="min-w-[1.5rem] h-6 px-2 rounded-full bg-forest dark:bg-bitter-lime text-white dark:text-charcoal text-[10px] font-black flex items-center justify-center">
                    {pendingSyncCount}
                  </span>
                )}
                <span
                  className={`w-2 h-2 rounded-full ${
                    isAnonymousAccount
                      ? 'bg-orange-400'
                      : isSignedIn
                        ? 'bg-forest dark:bg-bitter-lime'
                        : 'bg-stone-300 dark:bg-stone-600'
                  }`}
                />
              </div>
            </button>
          )}
<button
            onClick={() => { haptics.soft(); onSwitchProfile(); }}
            className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
          >
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                <Repeat size={14} />
              </div>
              <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('profileModal.switchProfile')}
              </span>
            </div>
          </button>
{session && (
            <button
              onClick={() => { haptics.medium(); onSignOut(); }}
              className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors group mt-2"
            >
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center text-red-500 group-hover:scale-110 transition-transform">
                  <LogOut size={14} />
                </div>
                <span className="text-xs font-black uppercase tracking-wide text-red-500">
                  {t('profileModal.signOut')}
                </span>
              </div>
            </button>
          )}
{onDeleteAccount && session && (
              <button
                onClick={() => { haptics.medium(); onDeleteAccount(); }}
                className="w-full flex items-center gap-4 p-4 rounded-2xl hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors group"
              >
                <div className="w-8 h-8 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center text-red-500 group-hover:scale-110 transition-transform shrink-0">
                  <Trash2 size={14} />
                </div>
                <div className="text-left">
                  <span className="text-xs font-black uppercase tracking-wide text-red-500 block">
                    {t('profileModal.deleteAccount')}
                  </span>
                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                    {t('profileModal.deleteAccountDesc')}
                  </span>
                </div>
              </button>
            )}
          </div>

          <div className="pt-4 border-t border-sand dark:border-white/5">
            <button
              onClick={() => { haptics.soft(); setSettingsOpen((o) => !o); }}
              aria-expanded={settingsOpen}
              className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform">
                  <Settings size={14} />
                </div>
                <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                  {t('profileModal.legal')}
                </span>
              </div>
              <ChevronDown size={16} className={`text-stone-400 dark:text-stone-500 transition-transform ${settingsOpen ? 'rotate-180' : ''}`} />
            </button>
            <div className={`space-y-1 ${settingsOpen ? 'pt-1 animate-[fadeIn_0.25s_ease-out]' : 'hidden'}`}>
<a
              href="/confidentialite"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => haptics.soft()}
              className="w-full flex items-center gap-4 p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                <ShieldCheck size={14} />
              </div>
              <div className="text-left">
                <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white block">
                  {t('profileModal.privacyPolicy')}
                </span>
                <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                  {t('profileModal.privacyPolicyDesc')}
                </span>
              </div>
            </a>
<a
              href="/conditions"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => haptics.soft()}
              className="w-full flex items-center gap-4 p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
            >
              <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                <ShieldCheck size={14} />
              </div>
              <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                {t('legal.terms')}
              </span>
            </a>
            {newsConsent !== undefined && (
              <div className="p-4">
                <span className="mb-3 block text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                  {t('emailConsent.setting')}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[false, true].map((value) => (
                    <button
                      key={String(value)}
                      type="button"
                      onClick={() => chooseNews(value)}
                      aria-pressed={newsConsent === value}
                      className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 ${
                        newsConsent === value
                          ? 'bg-charcoal dark:bg-white text-white dark:text-charcoal'
                          : 'border border-stone-200 dark:border-white/15 text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {t(value ? 'emailConsent.on' : 'emailConsent.off')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {canUseSpaces && (
              <button
                type="button"
                onClick={openAdmin}
                className="w-full flex items-center gap-4 p-4 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#161616] transition-colors group"
              >
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white group-hover:scale-110 transition-transform shrink-0">
                  <Activity size={14} />
                </div>
                <div className="text-left">
                  <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white block">
                    {t('profileModal.admin')}
                  </span>
                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                    {t('profileModal.adminDesc')}
                  </span>
                </div>
              </button>
            )}
<div className="p-4">
              <div className="flex items-center gap-4 mb-3">
                <div className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center text-charcoal dark:text-white shrink-0">
                  <ScanEye size={14} />
                </div>
                <span className="text-xs font-black uppercase tracking-wide text-charcoal dark:text-white">
                  {t('profileModal.analytics')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => applyConsent('denied')}
                  aria-pressed={consent === 'denied'}
                  className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 ${
                    consent === 'denied'
                      ? 'bg-charcoal dark:bg-white text-white dark:text-charcoal'
                      : 'border border-stone-200 dark:border-white/15 text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-white/5'
                  }`}
                >
                  {t('profileModal.analyticsOff')}
                </button>
                <button
                  onClick={() => applyConsent('granted')}
                  aria-pressed={consent === 'granted'}
                  className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 ${
                    consent === 'granted'
                      ? 'bg-charcoal dark:bg-white text-white dark:text-charcoal'
                      : 'border border-stone-200 dark:border-white/15 text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-white/5'
                  }`}
                >
                  {t('profileModal.analyticsOn')}
                </button>
              </div>
            </div>
{/* Attribution TMDB. Leurs conditions d'utilisation imposent le logo et
              cette mention des lors qu'on affiche leurs fiches, affiches ou castings. */}
          <div className="mt-4 pt-4 border-t border-sand dark:border-white/5">
            <p className="px-4 mb-3 text-[9px] font-black uppercase tracking-[0.2em] text-stone-400 dark:text-stone-600">
              {t('profileModal.credits')}
            </p>
            <a
              href="https://www.themoviedb.org"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => haptics.soft()}
              className="block px-4 pb-2 group"
            >
              <img
                src="/icons/tmdb.svg"
                alt="The Movie Database"
                className="h-3 w-auto opacity-80 group-hover:opacity-100 transition-opacity"
              />
              <p className="mt-2 text-[10px] leading-relaxed text-stone-400 dark:text-stone-500 font-medium">
                {t('tmdb.dataSource')}
              </p>
              <p className="mt-1 text-[9px] leading-relaxed text-stone-300 dark:text-stone-600 font-medium">
                {t('tmdb.attribution')}
              </p>
            </a>
            {/* Fun Emoji est sous CC BY 4.0 : la mention de l'auteur est une
                condition de la licence, pas une politesse. */}
            <p className="px-4 pb-2 text-[10px] leading-relaxed text-stone-400 dark:text-stone-500 font-medium">
              {t('credits.ratings')}
            </p>
            <p className="px-4 pb-2 text-[9px] leading-relaxed text-stone-300 dark:text-stone-600 font-medium">
              {t('credits.avatars')}
            </p>
          </div>
            </div>
          </div>
        </div>
        {/* Footer */}
        <div className="p-4 bg-stone-50 dark:bg-[#0a0a0a] text-center border-t border-sand dark:border-white/5">
          <button type="button" onClick={onOpenChangelog} className="min-h-11 text-[10px] font-bold text-stone-500 dark:text-stone-400">The Bitter {RELEASE_HISTORY[0].version} · {t('app.notes')}</button>
        </div>
      </div>

      {showHowItWorks && <HowItWorksModal onClose={() => setShowHowItWorks(false)} />}
      {adminOpen && <AdminAccessSheet onClose={() => setAdminOpen(false)} />}

      {showAvatarPicker && (
        <AvatarPickerModal
          profileId={profile.id}
          current={profile.avatarUrl}
          onChoose={async (descriptor) => {
            await onAvatarChange?.(descriptor);
          }}
          onClose={() => setShowAvatarPicker(false)}
          onUploadPhoto={onUploadAvatar}
        />
      )}
    </div>
  );
};

export default ProfileModal;
