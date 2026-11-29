import React from 'react';
import { GroupSummary } from '../../services/reviewSummary';
import { CriterionKey, PartialCriteria, fmt1, mean } from '../../utils/verdict';
import { Avatar, VerdictPerson } from './VerdictBits';

/**
 * « Ce qui ressort de vos avis » (maquette D, 29/11/2026) : ce qui rassemble,
 * ce qui divise, l'avis à part. Le texte vient du résumé ; chaque chiffre vient
 * des vraies notes, pour relier ce que les gens écrivent à ce qu'ils ont mis.
 */
interface Props {
  summary: GroupSummary | null;
  loading: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  nameOf: (id: string) => string;
  personById: Map<string, VerdictPerson>;
  /** Notes globales des personnes qui ont noté. */
  valueOf: (id: string) => number;
  /** Critères détaillés de chacun (sans les notes non détaillées). */
  detailed: { id: string; c: PartialCriteria }[];
  /** Opacité d'une personne quand quelqu'un est mis en avant. */
  dim: (id: string) => number;
  blocked: Set<string>;
  /** Qui a noté sans écrire d'avis. */
  silent: string[];
  onReadReviews: () => void;
}

const muted = 'text-stone-500 dark:text-stone-400';
const inset = 'rounded-[18px] bg-[#F7F4EE] dark:bg-[#1D1D1D] p-3';
const sub = `text-[12px] font-extrabold ${muted}`;

const listNames = (names: string[], and: string) =>
  names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;

const ReviewSummaryTile: React.FC<Props> = ({ summary, loading, t, nameOf, personById, valueOf, detailed, dim, blocked, silent, onReadReviews }) => {
  if (!summary) {
    if (!loading) return null;
    return (
      <section className="rounded-[28px] bg-white dark:bg-[#161616] px-4 py-[18px] flex flex-col gap-2" aria-busy>
        <span className={`text-[11px] font-black tracking-[0.12em] uppercase ${muted}`}>{t('reviewSummary.kicker')}</span>
        <span className={`text-[14px] font-semibold animate-pulse ${muted}`}>{t('reviewSummary.loading')}</span>
      </section>
    );
  }

  const criterionOf = (id: string, key: CriterionKey | null) => (key ? detailed.find((d) => d.id === id)?.c[key] ?? null : null);
  const criterionValues = (key: CriterionKey) => detailed.map((d) => d.c[key]).filter((v): v is number => v != null);
  const shows = (id: string) => !blocked.has(id);
  const quoteBy = (who: string, text: string | null | undefined) => (text && shows(who) ? text : null);
  const focusOf = (ids: string[]) => Math.max(0, ...ids.map((id) => dim(id)));

  const together = summary.together.filter((item) => item.who.every(shows));
  const split = summary.split
    .map((item) => ({ ...item, sides: item.sides.filter((s) => shows(s.who)) }))
    .filter((item) => item.sides.some((s) => s.stance === 'for') && item.sides.some((s) => s.stance === 'against'));
  const solo = summary.solo.filter((item) => shows(item.who));
  const total = summary.reviewers.length;

  const cite = (who: string, children: React.ReactNode) => (
    <p className="m-0 pl-2.5 py-0.5 border-l-[3px] text-[13px] leading-[1.4] font-semibold text-charcoal dark:text-stone-200" style={{ borderColor: personById.get(who)?.color }}>
      {children}
    </p>
  );

  return (
    <section aria-label={t('reviewSummary.kicker')} className="rounded-[28px] bg-white dark:bg-[#161616] px-4 pt-[18px] pb-4 flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className={`text-[11px] font-black tracking-[0.12em] uppercase ${muted}`}>{t('reviewSummary.kicker')}</span>
        <h3 className="text-[22px] leading-[1.15] font-black tracking-[-0.04em] text-charcoal dark:text-white">{summary.headline}</h3>
      </div>

      {together.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className={sub}>{t('reviewSummary.together')}</span>
          {together.map((item, i) => {
            const quote = item.quote && quoteBy(item.quote.who, item.quote.text) ? item.quote : null;
            const values = item.criterion ? criterionValues(item.criterion) : [];
            const avg = mean(values);
            return (
              <div key={i} className={`${inset} flex flex-col gap-2 transition-opacity duration-300`} style={{ opacity: focusOf(item.who) }}>
                <div className="flex justify-between items-center gap-2">
                  <b className="text-[15px] font-black text-charcoal dark:text-white">{item.theme}</b>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="flex pl-1.5">
                      {item.who.map((id) => {
                        const person = personById.get(id);
                        return person ? <Avatar key={id} person={person} size={22} className="-ml-1.5 border-2 border-[#F7F4EE] dark:border-[#1D1D1D]" /> : null;
                      })}
                    </span>
                    <span className={sub}>{t('reviewSummary.countOf', { n: String(item.who.length), total: String(total) })}</span>
                  </span>
                </div>
                {quote && cite(quote.who, <><b className="font-extrabold">{nameOf(quote.who)}</b> « {quote.text} »</>)}
                {item.criterion && avg != null && values.length >= 2 && (
                  <span className={`text-[12px] font-bold ${muted}`}>
                    {t('reviewSummary.criterionAvg', { criterion: t(`criteria.${item.criterion}`), avg: fmt1(avg) })}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {split.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className={sub}>{t('reviewSummary.split')}</span>
          {split.map((item, i) => {
            const noteOf = (id: string) => criterionOf(id, item.criterion) ?? valueOf(id);
            const range = item.sides.map((s) => noteOf(s.who));
            return (
              <div key={i} className={`${inset} flex flex-col gap-2.5`}>
                <div className="flex justify-between items-baseline gap-2">
                  <b className="text-[15px] font-black text-charcoal dark:text-white">{item.theme}</b>
                  <span className={sub}>{t('reviewSummary.range', { lo: fmt1(Math.min(...range)), hi: fmt1(Math.max(...range)) })}</span>
                </div>
                {item.sides.map((side) => (
                  <div key={side.who} className="grid grid-cols-[52px_minmax(0,1fr)] gap-2.5 items-start transition-opacity duration-300" style={{ opacity: dim(side.who) }}>
                    <span className={`pt-[3px] text-[11px] font-black tracking-[0.06em] uppercase ${muted}`}>
                      {t(side.stance === 'for' ? 'reviewSummary.for' : 'reviewSummary.against')}
                    </span>
                    {cite(
                      side.who,
                      <>
                        <b className="font-extrabold">
                          {nameOf(side.who)} · {fmt1(noteOf(side.who))}
                        </b>
                        <br />« {side.quote} »
                      </>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {solo.map((item, i) => {
        const own = criterionOf(item.who, item.criterion);
        const others = item.criterion ? mean(detailed.filter((d) => d.id !== item.who).map((d) => d.c[item.criterion!]).filter((v): v is number => v != null)) : null;
        return (
          <div
            key={i}
            className="flex gap-2.5 items-start rounded-[18px] border border-sand dark:border-white/10 p-3 transition-opacity duration-300"
            style={{ opacity: dim(item.who) }}
          >
            <span className="shrink-0 mt-1.5 w-2 h-2 rounded-full" style={{ background: personById.get(item.who)?.color }} aria-hidden />
            <p className="m-0 text-[13px] leading-[1.45] font-semibold text-charcoal dark:text-stone-200">
              <b className="font-extrabold">{nameOf(item.who)}</b> · {item.point}
              {item.quote && <> : « {item.quote} »</>}
              {own != null && others != null && item.criterion && (
                <span className={`block mt-1 text-[12px] font-bold ${muted}`}>
                  {t('reviewSummary.soloLink', { criterion: t(`criteria.${item.criterion}`), value: fmt1(own), others: fmt1(others) })}
                </span>
              )}
            </p>
          </div>
        );
      })}

      <div className="flex justify-between items-center gap-3 pt-3 border-t border-sand dark:border-white/10">
        <span className={`text-[12px] leading-snug font-semibold ${muted}`}>
          {t('reviewSummary.basedOn', { n: String(total) })}
          {silent.length > 0 && (
            <>
              {' · '}
              {t(silent.length > 1 ? 'reviewSummary.silentMany' : 'reviewSummary.silentOne', { names: listNames(silent.map(nameOf), t('spaceSync.and')) })}
            </>
          )}
        </span>
        <button
          onClick={onReadReviews}
          className="shrink-0 h-9 px-3.5 rounded-full border border-sand dark:border-white/10 text-[12px] font-extrabold text-charcoal dark:text-white active:scale-95 transition-transform"
        >
          {t('reviewSummary.read')}
        </button>
      </div>
    </section>
  );
};

export default ReviewSummaryTile;
