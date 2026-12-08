/**
 * Scan d'affiche : on photographie une affiche de film, on veut sa fiche.
 *
 * Même partage des rôles que `ticket-scan` : le modèle LIT, il ne décide rien.
 * Il recopie ce qui est imprimé (titre, noms, année) et peut nommer un film
 * qu'il reconnaît sans pouvoir lire le titre (logo stylisé). La fiche, elle,
 * vient toujours de TMDB : c'est l'application qui y cherche ces indices et
 * qui demande à la personne de choisir quand plusieurs films répondent.
 *
 * Même clé et même plafond quotidien que la fonction `ai` : un scan compte
 * pour une question du jour. La photo n'est ni stockée ni journalisée.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { isEmptyReading, parsePoster } from './parsePoster.ts';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

/** Le modèle de `ticket-scan`, le seul du compte qui lit l'image. `GROQ_VISION_MODEL` passe devant. */
const VISION_MODELS = ['qwen/qwen3.8-27b'];
const DEFAULT_DAILY_LIMIT = 40;
const UPSTREAM_TIMEOUT_MS = 30_000;

/** Une photo réduite à 1 600 px pèse 150 à 500 Ko en JPEG. Au-delà, le client n'a pas fait sa part. */
const MAX_IMAGE_CHARS = 2_000_000;
const MAX_BODY_BYTES = MAX_IMAGE_CHARS + 10_000;
const IMAGE_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

/** Même contrat d'erreur que la fonction `ai` : un code pour l'application, une phrase pour la personne. */
const fail = (status: number, code: string, message: string) => json({ code, message }, status);

/**
 * La consigne de lecture.
 *
 * Les pièges d'une affiche de rue : l'accroche (« Au-delà de la peur, le destin
 * attend ») imprimée plus gros que le titre, la date de sortie (« Le 12
 * novembre au cinéma »), les lauriers de festival, les citations de presse, et
 * le bloc de générique en tout petit en bas. Seuls le titre, les noms en
 * vedette et une éventuelle année aident à retrouver le film.
 */
const INSTRUCTIONS = `Tu lis la photo d'une affiche de cinéma prise dans la rue, dans un cinéma ou sur un écran. Tu recopies ce qui y est imprimé pour qu'on retrouve le film dans une base de données. Tu ne rédiges aucune fiche.

Réponds uniquement par un objet JSON de cette forme :
{"kind":"film","title":"…","otherTitles":["…"],"people":["…"],"year":null,"recognized":""}

RÈGLES
- kind : "film" pour une affiche de film, "serie" pour une série, "aucun" si la photo ne montre pas d'affiche.
- title : le titre du film tel qu'il est imprimé, en entier, sous-titre compris (« Hunger Games : Lever de soleil sur la moisson »). Écris-le en casse normale, pas tout en majuscules. Chaîne vide s'il est illisible.
- otherTitles : les autres titres imprimés du même film, par exemple le titre original à côté du titre français. Sinon [].
- people : les noms imprimés en vedette (acteurs en haut de l'affiche, « un film de … »), six au plus. Ignore le bloc de générique en tout petit en bas.
- year : une année imprimée sur l'affiche, sinon null. Une date sans année (« Le 12 novembre au cinéma ») ne donne pas d'année.
- recognized : seulement si le titre est illisible ou stylisé ET que tu reconnais le film avec certitude, son titre français habituel. Sinon chaîne vide. Ne devine jamais.
- Ignore l'accroche, la date de sortie, les lauriers de festival, les citations de presse, les logos de distributeur et les publicités autour.
- N'invente rien : ce que tu ne lis pas reste vide.`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method', 'Méthode non autorisée.');

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return fail(413, 'too_large', 'Photo trop lourde.');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SB_PUBLISHABLE_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SB_SECRET_KEY') ?? '';

  // La clé anonyme est elle-même un JWT valide, et publique : il faut résoudre
  // la session pour savoir si l'appelant est quelqu'un.
  const asCaller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return fail(401, 'unauthenticated', 'Connecte-toi pour scanner une affiche.');

  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey) {
    console.error('[poster-scan] GROQ_API_KEY absente des secrets.');
    return fail(503, 'misconfigured', "Le scan d'affiche n'est pas encore configuré.");
  }

  // La requête est validée avant d'être comptée : un corps malformé ne doit pas
  // consommer une question du jour.
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'bad_request', 'Requête illisible.');
  }
  const image = body.image;
  if (typeof image !== 'string' || image.length > MAX_IMAGE_CHARS || !IMAGE_PATTERN.test(image)) {
    return fail(400, 'bad_request', 'Photo illisible ou trop lourde.');
  }

  const limit = Number(Deno.env.get('AI_DAILY_LIMIT') ?? DEFAULT_DAILY_LIMIT);
  const asService = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: quota, error: quotaError } = await asService.rpc('consume_ai_quota', {
    p_user: user.id,
    p_limit: limit,
  });
  const row = Array.isArray(quota) ? quota[0] : quota;

  // Fermé par défaut, comme la fonction `ai` : compteur en panne, on refuse.
  if (quotaError || !row) {
    console.error('[poster-scan] consume_ai_quota :', quotaError?.message ?? 'aucune ligne renvoyée');
    return fail(503, 'upstream', "Le scan d'affiche est momentanément indisponible.");
  }
  if (row.allowed === false) {
    return fail(429, 'quota', `Tu as utilisé tes ${row.quota} appels IA du jour. Ça repart demain.`);
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), UPSTREAM_TIMEOUT_MS);
  const override = Deno.env.get('GROQ_VISION_MODEL');
  const models = override ? [override, ...VISION_MODELS.filter((model) => model !== override)] : VISION_MODELS;

  const ask = (model: string) =>
    fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: INSTRUCTIONS },
          {
            role: 'user',
            content: [
              { type: 'text', text: "Recopie ce qui est imprimé sur cette affiche." },
              { type: 'image_url', image_url: { url: image } },
            ],
          },
        ],
        temperature: 0,
        max_tokens: 400,
        response_format: { type: 'json_object' },
      }),
      signal: abort.signal,
    });

  try {
    // Un modèle saturé (429) ou en panne (5xx) passe la main au suivant ; une
    // autre erreur — clé refusée, requête rejetée — se reproduirait à l'identique.
    let upstream = await ask(models[0]);
    for (const model of models.slice(1)) {
      if (upstream.ok || (upstream.status !== 429 && upstream.status < 500)) break;
      console.warn(`[poster-scan] ${upstream.status} sur le modèle précédent, essai de ${model}`);
      await upstream.body?.cancel();
      upstream = await ask(model);
    }

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      console.error(`[poster-scan] Groq ${upstream.status} : ${detail.slice(0, 400)}`);
      if (upstream.status === 401 || upstream.status === 403) {
        return fail(503, 'misconfigured', 'La clé de lecture a été refusée.');
      }
      if (upstream.status === 429) {
        return fail(429, 'busy', 'Le service de lecture est saturé, réessaie dans un instant.');
      }
      return fail(502, 'upstream', "La lecture de l'affiche n'a pas abouti.");
    }

    const payload = await upstream.json();
    const reading = parsePoster(payload?.choices?.[0]?.message?.content ?? '');
    return json({ reading, empty: isEmptyReading(reading), model: payload?.model ?? null });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    console.error('[poster-scan] Appel Groq échoué :', aborted ? 'délai dépassé' : String(error));
    return aborted
      ? fail(504, 'timeout', 'La lecture prend trop de temps. Réessaie.')
      : fail(502, 'upstream', 'Le service de lecture est injoignable.');
  } finally {
    clearTimeout(timer);
  }
});
