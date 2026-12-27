/**
 * Demander la story animée pour une série : le message part par le même
 * formulaire que « Ton avis compte ». Seule la série est envoyée.
 */
const ENDPOINT = 'https://formspree.io/f/mpqoqjnn';
const KEY = 'bitter_animated_story_requests';

const sent = (): number[] => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

export const hasRequestedStory = (tmdbId: number | undefined) => tmdbId != null && sent().includes(tmdbId);

export async function requestAnimatedStory(tmdbId: number | undefined, title: string, season: number) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      type: 'story-animee',
      message: `Story animée demandée : ${title}, saison ${season} (TMDB ${tmdbId ?? 'inconnu'})`,
    }),
  });
  if (!response.ok) throw new Error('demande refusée');
  if (tmdbId == null) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...sent(), tmdbId]));
  } catch {
    // Sans stockage, on pourra redemander : sans gravité.
  }
}
