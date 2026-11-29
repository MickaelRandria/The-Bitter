import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { MIN_REVIEWS, parseGroupSummary, reviewsHash, summaryPrompt, usableReviews } from './logic.ts';

/**
 * « Ce qui ressort de vos avis » : le résumé des avis d'un film dans un espace.
 *
 * Un appel Groq (offre gratuite) par film, par espace et par langue, refait
 * seulement quand un avis est ajouté, modifié ou retiré : l'empreinte des avis
 * est gardée avec le résumé dans `space_review_summaries`. Sans changement, la
 * fonction ne fait que relire ce cache. Il faut au moins deux avis.
 *
 * Seuls les membres de l'espace peuvent le demander (la lecture du film passe
 * par leur session, donc par la RLS) ; seuls les avis des membres actifs comptent.
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b';
const DEFAULT_DAILY_LIMIT = 40;
const UPSTREAM_TIMEOUT_MS = 60_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, message: string) => json({ code, message }, status);

const resolveModel = () => {
  const configured = (Deno.env.get('GROQ_MODEL') ?? '').trim();
  return configured && !/[\s=]/.test(configured) ? configured : DEFAULT_MODEL;
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method', 'Méthode non autorisée.');

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SB_PUBLISHABLE_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SB_SECRET_KEY') ?? '';

  const asCaller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: userData } = await asCaller.auth.getUser();
  const user = userData?.user;
  if (!user) return fail(401, 'unauthenticated', 'Connecte-toi pour voir le résumé.');

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'bad_request', 'Requête illisible.');
  }
  const movieId = typeof body.movieId === 'string' ? body.movieId : '';
  const language: 'fr' | 'en' = body.language === 'en' ? 'en' : 'fr';
  if (!/^[0-9a-f-]{36}$/i.test(movieId)) return fail(400, 'bad_request', 'Film invalide.');

  // Lu avec la session de la personne : la RLS ne rend le film qu'aux membres de son espace.
  const { data: movie } = await asCaller.from('shared_movies').select('id, space_id, title').eq('id', movieId).maybeSingle();
  if (!movie) return fail(404, 'not_found', 'Film introuvable.');

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: members, error: membersError } = await admin
    .from('space_members')
    .select('profile_id')
    .eq('space_id', movie.space_id)
    .eq('is_active', true);
  if (membersError) return fail(503, 'upstream', 'Résumé momentanément indisponible.');
  const memberIds = (members ?? []).map((m: { profile_id: string }) => m.profile_id);
  if (!memberIds.length) return json({ summary: null });

  const { data: rows, error: ratingsError } = await admin
    .from('movie_ratings')
    .select('profile_id, review')
    .eq('movie_id', movieId)
    .in('profile_id', memberIds)
    .not('review', 'is', null);
  if (ratingsError) return fail(503, 'upstream', 'Résumé momentanément indisponible.');

  const reviews = usableReviews(rows ?? []);
  if (reviews.length < MIN_REVIEWS) return json({ summary: null });

  const hash = await reviewsHash(reviews, language);
  const { data: cached } = await admin
    .from('space_review_summaries')
    .select('reviews_hash, summary')
    .eq('movie_id', movieId)
    .eq('language', language)
    .maybeSingle();
  if (cached?.reviews_hash === hash) return json({ summary: cached.summary });

  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey) {
    console.error('[review-summary] GROQ_API_KEY absente des secrets.');
    return fail(503, 'upstream', 'Résumé momentanément indisponible.');
  }

  // Un nouveau résumé coûte un appel : il entre dans le quota du jour, comme l'assistant.
  const limit = Number(Deno.env.get('AI_DAILY_LIMIT') ?? DEFAULT_DAILY_LIMIT);
  const { data: quota, error: quotaError } = await admin.rpc('consume_ai_quota', { p_user: user.id, p_limit: limit });
  const quotaRow = Array.isArray(quota) ? quota[0] : quota;
  if (quotaError || !quotaRow) return fail(503, 'upstream', 'Résumé momentanément indisponible.');
  if (quotaRow.allowed === false) {
    // Plus de quota : l'ancien résumé, s'il existe, vaut mieux que rien.
    return cached?.summary ? json({ summary: cached.summary, stale: true }) : fail(429, 'quota', 'Résumé indisponible aujourd’hui.');
  }
  const refund = async () => {
    const { error } = await admin.rpc('refund_ai_quota', { p_user: user.id });
    if (error) console.error('[review-summary] refund_ai_quota :', error.message);
  };

  const { system, user: prompt } = summaryPrompt(movie.title ?? '', reviews, language);
  let summary;
  try {
    const upstream = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model: resolveModel(),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 900,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await refund();
      console.error('[review-summary] Groq :', upstream.status, (await upstream.text()).slice(0, 300));
      return cached?.summary ? json({ summary: cached.summary, stale: true }) : fail(502, 'upstream', 'Résumé momentanément indisponible.');
    }
    const payload = await upstream.json();
    const content = payload?.choices?.[0]?.message?.content ?? '';
    summary = parseGroupSummary(typeof content === 'string' ? content.replace(/<think>[\s\S]*?<\/think>/g, '') : content, reviews);
    console.log(
      `[review-summary] ${movieId}/${language} : ${reviews.length} avis, ${summary ? `${summary.together.length}+${summary.split.length}+${summary.solo.length} points` : 'réponse rejetée'}`
    );
  } catch (error) {
    await refund();
    console.error('[review-summary] génération :', error instanceof Error ? error.message : error);
    return cached?.summary ? json({ summary: cached.summary, stale: true }) : fail(502, 'upstream', 'Résumé momentanément indisponible.');
  }
  if (!summary) {
    await refund();
    return cached?.summary ? json({ summary: cached.summary, stale: true }) : fail(502, 'upstream', 'Résumé momentanément indisponible.');
  }

  const { error: storeError } = await admin
    .from('space_review_summaries')
    .upsert({ movie_id: movieId, language, reviews_hash: hash, summary, created_at: new Date().toISOString() }, { onConflict: 'movie_id,language' });
  if (storeError) console.error('[review-summary] cache :', storeError.message);

  return json({ summary });
});
