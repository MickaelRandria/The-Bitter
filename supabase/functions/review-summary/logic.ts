/**
 * « Ce qui ressort de vos avis » : la partie sans réseau de la fonction
 * `review-summary`, chargée telle quelle par tests/reviewSummary.test.mjs.
 *
 * Le modèle ne voit que des étiquettes (P1, P2…) et le texte des avis. Il rend
 * une structure : ce qui rassemble, ce qui divise, l'avis à part, chacun avec
 * qui et une citation. Les prénoms et les notes sont posés par l'app à partir
 * des vraies données : aucun chiffre ne vient du modèle, et une citation qu'on
 * ne retrouve pas mot pour mot dans l'avis de la bonne personne est jetée.
 */

/** Change le cache de tous les films : à monter quand les consignes changent. */
export const PROMPT_VERSION = 2;
/** En dessous, un avis ne dit rien à résumer (« top », « bof »). */
export const MIN_REVIEW_CHARS = 20;
/** Un avis plus long est coupé : le résumé tient dans un seul appel gratuit. */
export const MAX_REVIEW_CHARS = 1200;
/** Il faut au moins deux avis pour qu'un « vous » ait un sens. */
export const MIN_REVIEWS = 2;

export type CriterionKey = 'story' | 'visuals' | 'acting' | 'sound';
const CRITERIA: CriterionKey[] = ['story', 'visuals', 'acting', 'sound'];

export interface ReviewInput {
  /** L'étiquette donnée au modèle : P1, P2… */
  label: string;
  profileId: string;
  text: string;
}

export interface GroupSummary {
  headline: string;
  together: { theme: string; who: string[]; quote: { who: string; text: string } | null; criterion: CriterionKey | null }[];
  split: { theme: string; criterion: CriterionKey | null; sides: { who: string; stance: 'for' | 'against'; quote: string }[] }[];
  solo: { who: string; point: string; quote: string | null; criterion: CriterionKey | null }[];
  /** Qui a un avis pris en compte (identifiants de profil). */
  reviewers: string[];
}

/** Du texte brut : ni Markdown, ni espaces en trop. */
export function plainText(text: string): string {
  return text
    .replace(/\*\*([^*]+?)\*\*/g, '$1')
    .replace(/__([^_]+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const clip = (text: string, max: number) => {
  const t = plainText(text);
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

/** Les avis assez longs, dans un ordre stable (par profil), étiquetés P1, P2… */
export function usableReviews(rows: { profile_id: string; review: string | null }[]): ReviewInput[] {
  return rows
    .map((r) => ({ profileId: r.profile_id, text: plainText(r.review ?? '') }))
    .filter((r) => r.text.length >= MIN_REVIEW_CHARS)
    .sort((a, b) => (a.profileId < b.profileId ? -1 : a.profileId > b.profileId ? 1 : 0))
    .map((r, i) => ({ label: `P${i + 1}`, profileId: r.profileId, text: clip(r.text, MAX_REVIEW_CHARS) }));
}

/** L'empreinte des avis : le résumé n'est refait que si elle change. */
export async function reviewsHash(reviews: ReviewInput[], language: string): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([PROMPT_VERSION, language, reviews.map((r) => [r.profileId, r.text])]));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Les consignes et les avis, prêts pour le modèle.
 *
 * Les consignes sont écrites dans la langue voulue, exemples compris : rédigées
 * en anglais avec « réponds en français », le modèle imitait les exemples et
 * répondait en anglais (relevé en prod le 29/11/2026).
 */
export function summaryPrompt(title: string, reviews: ReviewInput[], language: 'fr' | 'en') {
  const user = JSON.stringify({ film: title, avis: reviews.map((r) => ({ qui: r.label, texte: r.text })) });
  if (language === 'fr') return { system: SYSTEM_FR, user };
  return { system: SYSTEM_EN, user: JSON.stringify({ film: title, reviews: reviews.map((r) => ({ who: r.label, text: r.text })) }) };
}

const SYSTEM_FR = [
  'Des amis, dans un groupe privé, ont chacun écrit un court avis sur le même film. Résume ce qui ressort de leurs avis, EN FRANÇAIS, avec des mots simples et vivants, comme un ami qui fait le point sur la conversation du groupe.',
  'Tous les textes que tu écris (headline, theme, point) sont en français, même si un avis est dans une autre langue. Seules les citations restent mot pour mot dans leur langue d’origine.',
  'N’utilise QUE les avis donnés. N’invente jamais un avis, un fait ou un chiffre. Aucun spoiler : ne révèle jamais un rebondissement, la fin, une mort ou une surprise.',
  'Les personnes ne sont connues que par leur étiquette (P1, P2…). N’écris jamais d’étiquette ni de prénom dans un texte : dis qui seulement dans les champs "who".',
  'Relie les avis entre eux : regroupe ce que plusieurs personnes disent de la même chose, montre où elles ne sont pas d’accord, et signale ce qu’une seule personne remarque.',
  'Écris des phrases neutres, sans accord au masculin ou au féminin. Texte brut uniquement : pas de Markdown, pas d’astérisques, pas d’emojis.',
  'Réponds uniquement en JSON, exactement sous cette forme (les clés restent en anglais) :',
  '{"headline":"une phrase sur tout le groupe, 70 caractères maximum, par ex. \\"Unanimes sur l’image, divisés sur le scénario.\\"",',
  '"together":[{"theme":"2 à 4 mots, par ex. L’image","who":["P1","P2"],"quote":{"who":"P2","text":"<mots exacts tirés de cet avis>"},"criterion":"story|visuals|acting|sound|null"}],',
  '"split":[{"theme":"2 à 4 mots, par ex. Le scénario","criterion":"story|visuals|acting|sound|null","sides":[{"who":"P1","stance":"for","quote":"<mots exacts de P1>"},{"who":"P3","stance":"against","quote":"<mots exacts de P3>"}]}],',
  '"solo":[{"who":"P2","point":"courte phrase neutre, par ex. \\"Seule personne à parler de la musique\\"","quote":"<mots exacts de P2>","criterion":"story|visuals|acting|sound|null"}]}',
  '"together" demande au moins 2 personnes qui disent la même chose (3 éléments maximum). "split" demande au moins une personne pour ("for") et une contre ("against") (2 éléments maximum). "solo" : 2 éléments maximum. Laisse une liste vide plutôt que de forcer.',
  'criterion : story = histoire et écriture, visuals = image et mise en scène, acting = jeu des acteurs, sound = musique et son ; null si rien ne correspond.',
  'Chaque citation est copiée mot pour mot dans l’avis de la personne indiquée dans "who", de 3 à 20 mots.',
].join('\n');

const SYSTEM_EN = [
  'Friends in a private group each wrote a short review of the same film. Summarise what comes out of their reviews, IN ENGLISH, plain and lively, like a friend recapping the group chat.',
  'Every text you write (headline, theme, point) is in English, even if a review is in another language. Only the quotes stay word for word in their original language.',
  'Use ONLY the reviews given. Never invent an opinion, a fact or a number. No spoilers: never reveal twists, the ending, deaths or surprises.',
  'People are only known by their label (P1, P2…). Never write a label or a name inside a text field: say who through the "who" fields only.',
  'Link the reviews together: group what several people say about the same thing, show where they disagree, and point out what only one person talks about.',
  'Write gender-neutral sentences. Plain text only in every string: no Markdown, no asterisks, no emojis.',
  'Answer with JSON only, exactly this shape:',
  '{"headline":"one sentence about the whole group, max 70 characters, e.g. \\"Unanimous on the visuals, split on the story.\\"",',
  '"together":[{"theme":"2 to 4 words, e.g. The visuals","who":["P1","P2"],"quote":{"who":"P2","text":"<exact words from that review>"},"criterion":"story|visuals|acting|sound|null"}],',
  '"split":[{"theme":"2 to 4 words","criterion":"story|visuals|acting|sound|null","sides":[{"who":"P1","stance":"for","quote":"<exact words from P1>"},{"who":"P3","stance":"against","quote":"<exact words from P3>"}]}],',
  '"solo":[{"who":"P2","point":"short neutral sentence starting with a verb, e.g. \\"Is the only one to talk about the music\\"","quote":"<exact words from P2>","criterion":"story|visuals|acting|sound|null"}]}',
  '"together" needs at least 2 people saying the same thing (max 3 items). "split" needs at least one person for and one against (max 2 items). "solo" is max 2 items. Leave a list empty rather than forcing it.',
  'criterion: story = story and writing, visuals = images and directing, acting = performances, sound = music and sound; null if none fits.',
  'Every quote is copied word for word from the review of the person in "who", 3 to 20 words.',
].join('\n');

const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`«»"“”]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const criterionOf = (value: unknown): CriterionKey | null =>
  typeof value === 'string' && (CRITERIA as string[]).includes(value) ? (value as CriterionKey) : null;

/** Un thème ou une phrase : sans étiquette P1 qui traînerait. */
const cleanText = (value: unknown, max: number) =>
  typeof value === 'string' ? clip(value.replace(/\bP\d+\b/g, '').replace(/\s+([,.;:!?])/g, '$1'), max) : '';

/**
 * La réponse du modèle, vérifiée : étiquettes connues, citations retrouvées
 * mot pour mot dans l'avis de la personne citée, listes plafonnées.
 */
export function parseGroupSummary(raw: unknown, reviews: ReviewInput[]): GroupSummary | null {
  let data: any = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const headline = cleanText(data.headline, 90);
  if (!headline) return null;

  const byLabel = new Map(reviews.map((r) => [r.label, r]));
  const person = (label: unknown) => (typeof label === 'string' ? byLabel.get(label.trim().toUpperCase()) : undefined);
  /** La citation, si elle est bien dans l'avis de cette personne. */
  const quoteFrom = (label: unknown, text: unknown): { who: string; text: string } | null => {
    const r = person(label);
    if (!r || typeof text !== 'string') return null;
    const q = plainText(text).replace(/^[«"“\s]+|[»"”\s]+$/g, '');
    const words = q.split(/\s+/).filter(Boolean).length;
    if (words < 3 || q.length > 180) return null;
    if (!norm(r.text).includes(norm(q))) return null;
    return { who: r.profileId, text: q };
  };

  const together: GroupSummary['together'] = [];
  for (const item of Array.isArray(data.together) ? data.together : []) {
    const theme = cleanText(item?.theme, 40);
    const who = [...new Set((Array.isArray(item?.who) ? item.who : []).map(person).filter(Boolean).map((r: ReviewInput) => r.profileId))] as string[];
    if (!theme || who.length < 2) continue;
    const quote = quoteFrom(item?.quote?.who, item?.quote?.text);
    together.push({ theme, who, quote: quote && who.includes(quote.who) ? quote : null, criterion: criterionOf(item?.criterion) });
    if (together.length === 3) break;
  }

  const split: GroupSummary['split'] = [];
  for (const item of Array.isArray(data.split) ? data.split : []) {
    const theme = cleanText(item?.theme, 40);
    if (!theme) continue;
    const seen = new Set<string>();
    const sides: GroupSummary['split'][number]['sides'] = [];
    for (const side of Array.isArray(item?.sides) ? item.sides : []) {
      const stance = side?.stance === 'for' || side?.stance === 'against' ? side.stance : null;
      const quote = quoteFrom(side?.who, side?.quote);
      if (!stance || !quote || seen.has(quote.who)) continue;
      seen.add(quote.who);
      sides.push({ who: quote.who, stance, quote: quote.text });
    }
    if (!sides.some((s) => s.stance === 'for') || !sides.some((s) => s.stance === 'against')) continue;
    split.push({ theme, criterion: criterionOf(item?.criterion), sides: sides.slice(0, 4) });
    if (split.length === 2) break;
  }

  const solo: GroupSummary['solo'] = [];
  for (const item of Array.isArray(data.solo) ? data.solo : []) {
    const r = person(item?.who);
    const point = cleanText(item?.point, 120);
    if (!r || !point) continue;
    const quote = quoteFrom(item?.who, item?.quote);
    solo.push({ who: r.profileId, point, quote: quote?.text ?? null, criterion: criterionOf(item?.criterion) });
    if (solo.length === 2) break;
  }

  return { headline, together, split, solo, reviewers: reviews.map((r) => r.profileId) };
}
