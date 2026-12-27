/**
 * Les séries qui ont leur story animée. Leurs extraits sont préparés à la main
 * (scripts/clips-story.cjs) : c'est pour cela que la liste est courte.
 *
 * Ajouter une série, ou un épisode : déposer l'extrait dans public/stories/ et
 * compléter la liste. Un épisode sans extrait garde sa photo, en léger mouvement.
 */

/** Durée et cadence des extraits, donc de la story. La boucle se raccorde. */
export const ANIMATED_SECONDS = 8;
export const ANIMATED_FPS = 25;

interface AnimatedSeason {
  tmdbId: number;
  title: string;
  season: number;
  clips: Record<number, string>;
}

export const ANIMATED_SEASONS: AnimatedSeason[] = [
  {
    tmdbId: 224377,
    title: 'Harry Potter',
    season: 1,
    clips: { 1: '/stories/harry-potter-s1/e1.clip', 2: '/stories/harry-potter-s1/e2.clip' },
  },
];

export const animatedSeason = (tmdbId: number | undefined, season: number) =>
  ANIMATED_SEASONS.find((s) => s.tmdbId === tmdbId && s.season === season) ?? null;
