import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { btnClose, btnPrimary, sheetFrame } from '../../utils/ui';
import { haptics } from '../../utils/haptics';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import { avatarSrc } from '../../utils/avatar';
import { ensureStoryFonts, loadImage } from '../../utils/photoStoryRender';
import { GroupStoryData, GroupStoryPerson, STORY_SECONDS, drawGroupStoryFrame, renderGroupStory } from '../../utils/groupStoryRender';
import { canEncodeStoryVideo, encodeStoryVideo } from '../../utils/storyVideo';
import { shareFile, shareImage } from '../../utils/shareImage';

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
 * « Partager le verdict » : la story de groupe, prête en un toucher.
 *
 * L'image fixe d'abord, tout de suite ; puis, si le téléphone sait encoder, la
 * vidéo animée de 9 s, fabriquée sur place en quelques secondes. Le bouton
 * principal partage la vidéo dès qu'elle est prête ; l'image fixe reste
 * proposée, et sert seule quand la vidéo n'est pas possible.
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
  const [video, setVideo] = useState<{ blob: Blob; url: string } | null>(null);
  /** Avancement de la vidéo, de 0 à 1 ; null quand elle n'est pas (ou plus) en fabrication. */
  const [progress, setProgress] = useState<number | null>(canEncodeStoryVideo() ? 0 : null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const videoUrl = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      let data: GroupStoryData;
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
          'fonts' in document ? document.fonts.load(`900 170px "Inter"`, '0123456789,').catch(() => undefined) : undefined,
        ]);
        const people: GroupStoryPerson[] = raters.map((r, i) => ({
          name: r.name,
          note: r.note,
          value: r.value,
          color: resolveColor(r.color),
          photo: photos[i],
        }));
        data = { spaceName, title, note, countLine, introLine: t('groupStory.intro'), poster, people };
        const canvas = document.createElement('canvas');
        renderGroupStory(canvas, data);
        const url = canvas.toDataURL('image/png');
        if (!alive) return;
        setImage(url);
      } catch {
        if (alive) {
          setFailed(true);
          setProgress(null);
        }
        return;
      }

      // La vidéo, ensuite : l'image est déjà là si elle échoue.
      if (!canEncodeStoryVideo()) return;
      try {
        const canvas = document.createElement('canvas');
        // La taille d'abord : l'encodeur la lit avant la première image.
        drawGroupStoryFrame(canvas, data, 0);
        const blob = await encodeStoryVideo(canvas, (time) => drawGroupStoryFrame(canvas, data, time), {
          seconds: STORY_SECONDS,
          onProgress: (share) => alive && setProgress(share),
        });
        if (!alive) return;
        if (blob) {
          const url = URL.createObjectURL(blob);
          videoUrl.current = url;
          setVideo({ blob, url });
        }
      } catch {
        // Pas de vidéo : l'image fixe suffit.
      } finally {
        if (alive) setProgress(null);
      }
    })();
    return () => {
      alive = false;
      if (videoUrl.current) URL.revokeObjectURL(videoUrl.current);
    };
    // Une seule fabrication par ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const meta = {
    title: t('groupStory.shareTitle', { title }),
    text: t('groupStory.shareText', { title, note, space: spaceName }),
  };
  const share = async (what: 'video' | 'image') => {
    haptics.medium();
    setSharing(true);
    try {
      const outcome =
        what === 'video' && video
          ? await shareFile(video.blob, 'the-bitter-verdict.mp4', meta)
          : image
            ? await shareImage(image, 'the-bitter-verdict.png', meta)
            : 'cancelled';
      if (outcome === 'downloaded') onToast?.(t('groupStory.downloaded'));
      if (outcome !== 'cancelled') onClose();
    } catch {
      haptics.error();
      onToast?.(t('groupStory.failed'));
    } finally {
      setSharing(false);
    }
  };

  const making = progress !== null;

  return createPortal(
    <div {...dialog.props} className="fixed inset-0 z-[230] flex items-end justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={`flex max-h-[94dvh] w-full max-w-md flex-col bg-[#141414] text-white ${sheetFrame}`}>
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
          {video ? (
            <video
              src={video.url}
              autoPlay
              loop
              muted
              playsInline
              aria-label={t('groupStory.preview', { title })}
              className="max-h-[56dvh] w-auto rounded-[22px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]"
            />
          ) : image ? (
            <img src={image} alt={t('groupStory.preview', { title })} className="max-h-[56dvh] w-auto rounded-[22px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]" />
          ) : failed ? (
            <p className="py-16 text-center text-[14px] font-semibold text-stone-400">{t('groupStory.failed')}</p>
          ) : (
            <div className="flex aspect-[9/16] max-h-[56dvh] w-[60%] items-center justify-center rounded-[22px] bg-white/[0.06]">
              <Loader2 size={22} className="animate-spin text-stone-400" />
            </div>
          )}
        </div>
        <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          {making && image && (
            <div className="mb-3" role="status" aria-live="polite">
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-bitter-lime transition-[width] duration-200" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
              </div>
              <p className="mt-2 text-center text-[12px] font-semibold text-stone-400">{t('groupStory.making')}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => share(video ? 'video' : 'image')}
            disabled={!image || sharing || making}
            className={`${btnPrimary} w-full disabled:opacity-50`}
          >
            {sharing ? <Loader2 size={18} className="animate-spin" /> : video ? t('groupStory.shareVideo') : t('groupStory.share')}
          </button>
          {image && (video || making) && (
            <button
              type="button"
              onClick={() => share('image')}
              disabled={sharing}
              className="mt-2 h-11 w-full text-[13px] font-extrabold text-stone-300 disabled:opacity-50"
            >
              {t('groupStory.shareStill')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GroupStorySheet;
