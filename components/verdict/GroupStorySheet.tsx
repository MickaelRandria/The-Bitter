import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { btnClose, btnPrimary, sheetFrame } from '../../utils/ui';
import { haptics } from '../../utils/haptics';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import { avatarSrc } from '../../utils/avatar';
import { ensureStoryFonts, loadImage } from '../../utils/photoStoryRender';
import { GroupStoryPerson, renderGroupStory } from '../../utils/groupStoryRender';
import { shareImage } from '../../utils/shareImage';

export interface GroupStoryRater {
  name: string;
  note: string;
  value: number;
  /** Couleur de graphique du membre, souvent `var(--vd-cN)`. */
  color: string;
  avatarUrl?: string | null;
}

/** Une couleur CSS (`var(--vd-c1)`) lue telle que la page la voit, pour le canvas. */
const resolveColor = (color: string): string => {
  const m = color.match(/^var\((--[\w-]+)\)$/);
  if (!m) return color;
  return getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || '#3E5238';
};

/**
 * « Partager le verdict » : la story de groupe, prête en un toucher. On la voit
 * avant de l'envoyer ; l'image part telle quelle par la feuille de partage du
 * téléphone, ou se télécharge si elle n'existe pas.
 */
const GroupStorySheet: React.FC<{
  spaceName: string;
  title: string;
  posterUrl?: string | null;
  note: string;
  countLine: string;
  raters: GroupStoryRater[];
  onClose: () => void;
  onToast?: (message: string) => void;
}> = ({ spaceName, title, posterUrl, note, countLine, raters, onClose, onToast }) => {
  const { t } = useLanguage();
  const dialog = useDialog(onClose, t('groupStory.title'));
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [poster, photos] = await Promise.all([
          posterUrl ? loadImage(resizeTmdbImage(posterUrl, 'w780')) : Promise.resolve(null),
          Promise.all(
            raters.map((r) => {
              const src = avatarSrc(r.avatarUrl);
              // Un avatar généré est un SVG : certains navigateurs refusent ensuite
              // d'exporter le canvas. L'initiale sur la couleur du membre le remplace.
              return src && !src.startsWith('data:') ? loadImage(src) : Promise.resolve(null);
            })
          ),
          ensureStoryFonts(title),
        ]);
        const people: GroupStoryPerson[] = raters.map((r, i) => ({
          name: r.name,
          note: r.note,
          value: r.value,
          color: resolveColor(r.color),
          photo: photos[i],
        }));
        const canvas = document.createElement('canvas');
        renderGroupStory(canvas, { spaceName, title, note, countLine, poster, people });
        const url = canvas.toDataURL('image/png');
        if (alive) setImage(url);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
    // Une seule fabrication par ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const share = async () => {
    if (!image) return;
    haptics.medium();
    setSharing(true);
    try {
      const outcome = await shareImage(image, 'the-bitter-verdict.png', {
        title: t('groupStory.shareTitle', { title }),
        text: t('groupStory.shareText', { title, note, space: spaceName }),
      });
      if (outcome === 'downloaded') onToast?.(t('groupStory.downloaded'));
      if (outcome !== 'cancelled') onClose();
    } catch {
      haptics.error();
      onToast?.(t('groupStory.failed'));
    } finally {
      setSharing(false);
    }
  };

  return createPortal(
    <div {...dialog.props} className="fixed inset-0 z-[230] flex items-end justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[94dvh] w-full max-w-md flex-col bg-[#141414] text-white ${sheetFrame}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <h2 className="text-[24px] font-black leading-tight tracking-[-0.045em]">{t('groupStory.title')}</h2>
            <p className="mt-1 text-[13px] font-semibold text-stone-400">{t('groupStory.body')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className={btnClose}>
            <X size={18} strokeWidth={2.6} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-5">
          {image ? (
            <img src={image} alt={t('groupStory.preview', { title })} className="max-h-[58dvh] w-auto rounded-[22px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]" />
          ) : failed ? (
            <p className="py-16 text-center text-[14px] font-semibold text-stone-400">{t('groupStory.failed')}</p>
          ) : (
            <div className="flex aspect-[9/16] max-h-[58dvh] w-[60%] items-center justify-center rounded-[22px] bg-white/[0.06]">
              <Loader2 size={22} className="animate-spin text-stone-400" />
            </div>
          )}
        </div>
        <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <button type="button" onClick={share} disabled={!image || sharing} className={`${btnPrimary} w-full disabled:opacity-50`}>
            {sharing ? <Loader2 size={18} className="animate-spin" /> : t('groupStory.share')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GroupStorySheet;
