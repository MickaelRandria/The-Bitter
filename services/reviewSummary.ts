/**
 * « Ce qui ressort de vos avis » : le résumé des avis d'un film dans un espace.
 *
 * Tout passe par l'Edge Function `review-summary`, qui garde le résumé en base
 * et ne rappelle l'IA que quand un avis change. Ici, on évite seulement de la
 * redemander pendant la même visite : la clé suit le texte des avis, donc un
 * avis modifié la redemande. Rien ne rejette : sans résumé, la tuile ne
 * s'affiche pas.
 */
import { supabase } from './supabase';
import { CriterionKey } from '../utils/verdict';

export interface GroupSummary {
  headline: string;
  together: { theme: string; who: string[]; quote: { who: string; text: string } | null; criterion: CriterionKey | null }[];
  split: { theme: string; criterion: CriterionKey | null; sides: { who: string; stance: 'for' | 'against'; quote: string }[] }[];
  solo: { who: string; point: string; quote: string | null; criterion: CriterionKey | null }[];
  /** Qui a un avis pris en compte. */
  reviewers: string[];
}

/** Comme la fonction : en dessous, un avis ne compte pas. */
export const MIN_REVIEW_CHARS = 20;

const memo = new Map<string, Promise<GroupSummary | null>>();

/** La clé de visite : le film, la langue et le texte de chaque avis. */
export const summaryKey = (movieId: string, language: string, reviews: { id: string; text: string }[]) =>
  [movieId, language, ...[...reviews].sort((a, b) => (a.id < b.id ? -1 : 1)).map((r) => `${r.id}:${r.text.length}:${r.text.slice(0, 40)}`)].join('|');

export function loadReviewSummary(movieId: string, language: 'fr' | 'en', key: string): Promise<GroupSummary | null> {
  const known = memo.get(key);
  if (known) return known;
  const request = (async () => {
    // Banc local sans Supabase : un résumé posé à la main (absent du build de prod).
    const bench = import.meta.env.DEV ? (globalThis as { __benchReviewSummary?: GroupSummary }).__benchReviewSummary : undefined;
    if (bench) return bench;
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.functions.invoke('review-summary', { body: { movieId, language } });
      if (error) throw error;
      const summary = data?.summary;
      return summary && typeof summary.headline === 'string' ? (summary as GroupSummary) : null;
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[résumé des avis]', e);
      memo.delete(key);
      return null;
    }
  })();
  memo.set(key, request);
  return request;
}
