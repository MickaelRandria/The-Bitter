import React from 'react';
import { BarChart3, Bell, BellMinus, BellOff, ChevronLeft, Clapperboard, Clock, MonitorPlay, Star, Ticket, Tv, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { NotifServerPrefs, SpaceNotifLevel, spaceNotifLevel, withSpaceNotifLevel } from '../../services/social';
import { MUTABLE_CATEGORIES, NotifPrefCategory } from '../../utils/notificationFeed';

interface NotificationSettingsProps {
  prefs: NotifServerPrefs;
  /** Les bilans de l'appareil (semaine, mois, série, à noter) : on/off d'un coup. */
  statsOn: boolean;
  spaces: { id: string; name: string }[];
  onChange: (prefs: NotifServerPrefs) => void;
  onStatsChange: (on: boolean) => void;
  onBack: () => void;
}

const CAT_ICON: Record<NotifPrefCategory, React.ElementType> = {
  invites: Users,
  spaces: Users,
  friends_ratings: Star,
  releases: Clapperboard,
  streaming: MonitorPlay,
  seances: Ticket,
  series: Tv,
  stats: BarChart3,
};
const CAT_TINT: Record<NotifPrefCategory, string> = {
  invites: 'bg-[#457B9D]',
  spaces: 'bg-[#457B9D]',
  friends_ratings: 'bg-[#457B9D]',
  releases: 'bg-[#3E5238]',
  streaming: 'bg-[#3E5238]',
  seances: 'bg-[#C2630F]',
  series: 'bg-[#8E7DBE]',
  stats: 'bg-bitter-lime',
};

const Toggle: React.FC<{ on: boolean; label: string; onToggle: () => void }> = ({ on, label, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onToggle}
    className={`relative shrink-0 w-11 h-7 rounded-full transition-colors ${on ? 'bg-forest dark:bg-bitter-lime' : 'bg-stone-200 dark:bg-stone-700'}`}
  >
    <span
      className={`absolute top-1 w-5 h-5 rounded-full shadow transition-all ${on ? 'right-1 bg-white dark:bg-stone-900' : 'left-1 bg-white'}`}
    />
  </button>
);

const Row: React.FC<{ lead: React.ReactNode; label: string; sub: string; on: boolean; onToggle: () => void }> = ({
  lead,
  label,
  sub,
  on,
  onToggle,
}) => (
  <div className="flex items-center gap-3 px-3.5 py-3">
    {lead}
    <div className="flex-1 min-w-0">
      <p className="text-sm font-black text-stone-900 dark:text-stone-100 truncate">{label}</p>
      <p className="text-[11px] font-semibold leading-snug text-stone-500 dark:text-stone-400">{sub}</p>
    </div>
    <Toggle on={on} label={label} onToggle={onToggle} />
  </div>
);

/** Trois positions : tout (push + cloche), silencieux (cloche seule), rien. */
const LevelPicker: React.FC<{ value: SpaceNotifLevel; label: string; onChange: (level: SpaceNotifLevel) => void }> = ({
  value,
  label,
  onChange,
}) => {
  const { t } = useLanguage();
  const levels: { id: SpaceNotifLevel; icon: React.ElementType }[] = [
    { id: 'all', icon: Bell },
    { id: 'silent', icon: BellMinus },
    { id: 'off', icon: BellOff },
  ];
  return (
    <div role="radiogroup" aria-label={label} className="shrink-0 flex p-0.5 rounded-full bg-stone-100 dark:bg-stone-700">
      {levels.map(({ id, icon: Icon }) => {
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(`notifCenter.space.level.${id}`)}
            title={t(`notifCenter.space.level.${id}`)}
            onClick={() => !on && onChange(id)}
            className={`w-9 h-8 rounded-full flex items-center justify-center transition-colors ${
              on ? 'bg-forest text-white dark:bg-bitter-lime dark:text-stone-900 shadow' : 'text-stone-500 dark:text-stone-300'
            }`}
          >
            <Icon size={15} strokeWidth={2.4} />
          </button>
        );
      })}
    </div>
  );
};

const Group: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="mt-5">
    <p className="px-1 mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">{title}</p>
    <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800/60 divide-y divide-stone-100 dark:divide-stone-700/70 overflow-hidden">
      {children}
    </div>
    {hint && <p className="px-1 mt-2 text-[11px] font-semibold leading-snug text-stone-500 dark:text-stone-400">{hint}</p>}
  </section>
);

/** Les réglages de la cloche : par catégorie, par espace, et le ménage automatique. */
const NotificationSettings: React.FC<NotificationSettingsProps> = ({ prefs, statsOn, spaces, onChange, onStatsChange, onBack }) => {
  const { t } = useLanguage();
  const toggleIn = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  const dot = (cat: NotifPrefCategory) => {
    const Icon = CAT_ICON[cat];
    return (
      <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${CAT_TINT[cat]}`}>
        <Icon size={17} strokeWidth={2.2} className={cat === 'stats' ? 'text-stone-900' : 'text-white'} />
      </span>
    );
  };

  return (
    <div className="px-4 pt-1 pb-5">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 h-9 -ml-1.5 pr-2 rounded-full text-sm font-black text-stone-900 dark:text-stone-100"
      >
        <ChevronLeft size={20} strokeWidth={2.4} />
        {t('notifCenter.settings.title')}
      </button>

      <Group title={t('notifCenter.settings.receive')} hint={t('notifCenter.settings.invitesAlways')}>
        {MUTABLE_CATEGORIES.map((cat) => (
          <Row
            key={cat}
            lead={dot(cat)}
            label={t(`notifCenter.cat.${cat}`)}
            sub={t(`notifCenter.cat.${cat}.sub`)}
            on={!prefs.muted_categories.includes(cat)}
            onToggle={() => onChange({ ...prefs, muted_categories: toggleIn(prefs.muted_categories, cat) })}
          />
        ))}
        <Row
          lead={dot('stats')}
          label={t('notifCenter.cat.stats')}
          sub={t('notifCenter.cat.stats.sub')}
          on={statsOn}
          onToggle={() => onStatsChange(!statsOn)}
        />
      </Group>

      {spaces.length > 0 && (
        <Group title={t('notifCenter.settings.bySpace')} hint={t('notifCenter.space.levelsHint')}>
          {spaces.map((space) => {
            const level = spaceNotifLevel(prefs, space.id);
            return (
              <div key={space.id} className="flex items-center gap-3 px-3.5 py-3">
                <span className="w-9 h-9 shrink-0 rounded-full bg-stone-100 dark:bg-stone-700 flex items-center justify-center text-[11px] font-black text-stone-700 dark:text-stone-200">
                  {space.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black text-stone-900 dark:text-stone-100 truncate">{space.name}</p>
                  <p className="text-[11px] font-semibold leading-snug text-stone-500 dark:text-stone-400">
                    {t(`notifCenter.space.${level}`)}
                  </p>
                </div>
                <LevelPicker
                  value={level}
                  label={space.name}
                  onChange={(next) => onChange(withSpaceNotifLevel(prefs, space.id, next))}
                />
              </div>
            );
          })}
        </Group>
      )}

      <Group title={t('notifCenter.settings.cleanup')}>
        <Row
          lead={
            <span className="w-9 h-9 shrink-0 rounded-xl bg-stone-100 dark:bg-stone-700 flex items-center justify-center">
              <Clock size={17} strokeWidth={2.2} className="text-stone-700 dark:text-stone-200" />
            </span>
          }
          label={t('notifCenter.cleanup.title')}
          sub={t('notifCenter.cleanup.body')}
          on={prefs.auto_clean}
          onToggle={() => onChange({ ...prefs, auto_clean: !prefs.auto_clean })}
        />
      </Group>
    </div>
  );
};

export default NotificationSettings;
