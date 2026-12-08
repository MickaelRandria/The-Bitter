/**
 * Zest, l'agent de l'application : on lui parle, il comprend ce qu'on veut.
 *
 * Deux étapes, une seule question du jour :
 * 1. Whisper TRANSCRIT le vocal (ou la phrase arrive déjà tapée), avec les
 *    titres de la collection et les salles connues comme vocabulaire attendu.
 * 2. Le modèle texte RANGE la phrase dans un JSON : quelle action (noter,
 *    mettre dans la liste, planifier une séance, scanner une affiche), quel
 *    titre, quelles notes, quel jour.
 *
 * Il ne décide rien : le film est cherché dans TMDB par l'application, et rien
 * n'est enregistré avant que la personne ait vérifié et validé. Une note dite
 * hors échelle (« 14 pour l'image ») reste 14 : c'est l'écran de vérification
 * qui demande ce qu'elle voulait dire.
 *
 * Même clé et même plafond quotidien que `ai`. L'audio n'est ni stocké ni journalisé.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { biasWords, parseCommand } from './parseCommand.ts';

const TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const TRANSCRIBE_MODEL = 'whisper-large-v3';
/** Les mêmes que `ai`, `ticket-scan` et `review-voice`. */
const CHAT_MODELS = ['qwen/qwen3.8-27b'];
const DEFAULT_DAILY_LIMIT = 40;

/** Une consigne dite tient en vingt secondes ; une minute d'Opus pèse 250 Ko. */
const MAX_AUDIO_BYTES = 3 * 1024 * 1024;
const MAX_TEXT_CHARS = 600;
const TRANSCRIBE_TIMEOUT_MS = 30_000;
const CHAT_TIMEOUT_MS = 20_000;

const AUDIO_TYPES: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
};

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

const fail = (status: number, code: string, message: string) => json({ code, message }, status);

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/**
 * La consigne de compréhension.
 *
 * Les critères de l'application sont quatre : Scénario, Image, Jeu des
 * acteurs, Son. « Réalisation » n'en est pas un : elle compte dans le scénario
 * (décision du propriétaire), et on le signale pour que l'écran demande quelle
 * note garder si les deux ont été dites.
 */
const instructions = (today: string) => `Tu es Zest, l'agent d'une application de suivi de films. On te donne la transcription d'une phrase dite à voix haute (ou tapée). Tu dis ce que la personne veut faire, sans rien inventer.

Nous sommes le ${today}.

Réponds uniquement par un objet JSON de cette forme :
{"intent":"rate","title":"","year":null,"rewatch":false,"notes":[],"overall":null,"opinion":"","day":"","time":"","date":"","cinema":""}

intent :
- "rate" : elle a vu un film et en parle ou le note (« j'ai vu », « j'ai revu », « je sors de », « je viens de voir »).
- "watchlist" : elle veut le garder pour plus tard (« mets … dans ma liste », « à voir », « rappelle-moi de voir »).
- "seance" : elle a ou veut une séance de cinéma à une date (« séance demain à 20 h à l'UGC … pour … »).
- "scan" : elle veut scanner ou photographier une affiche.
- "unknown" : rien de clair, ou aucun titre de film.

title : le titre du film tel qu'elle l'a dit, orthographe corrigée (« dune deuxième partie » → « Dune deuxième partie »). Ne complète pas un titre qu'elle n'a pas dit. year : seulement si elle dit une année.
rewatch : true si elle dit « revu », « revoir », « encore vu ».

notes (seulement pour "rate") : une entrée par critère, {"criterion":…,"value":…,"outOf":null,"quote":"…","estimated":false,"viaDirection":false}
- criterion : "scenario" (scénario, histoire, intrigue, écriture, ET réalisation, mise en scène : pour ces deux-là viaDirection = true), "image" (image, photo, visuel, beau à voir, effets), "interpretation" (acteurs, jeu, casting, interprétation), "sound" (son, musique, bande-son, BO).
- Note dite en chiffres : value = le nombre exact dit, même s'il dépasse 10 (« 14 pour l'image » → 14). « 14 sur 20 » → value 14, outOf 20.
- Ressenti clair sur un critère, sans chiffre : estimated = true et une valeur de 0 à 10 qui le traduit (« trop beau à voir » → image 9, « l'histoire part dans tous les sens » → scenario 5, « les acteurs sont nuls » → interpretation 3). Seulement si le ressenti vise clairement ce critère.
- Un critère dont elle ne parle pas : aucune entrée. N'en devine jamais.
- quote : ses mots exacts pour cette note.
overall : une note globale dite sans critère (« je lui mets 8 »), sinon null.
opinion : ses phrases d'avis sur le film, avec ses mots, hésitations retirées, sans les chiffres ni le titre en début (« Franchement c'était trop beau à voir, la musique m'a retourné. »). Vide si elle ne donne aucun avis.

Séance (seulement pour "seance") :
- day : le jour tel qu'elle l'a dit (« demain », « ce soir », « samedi », « le 12 décembre »), vide sinon.
- time : l'heure au format HH:MM sur 24 h (« 20 h » → "20:00", « 8 h du soir » → "20:00", « 20 h 30 » → "20:30"), vide sinon.
- date : la date correspondante au format aaaa-mm-jj, calculée depuis aujourd'hui, vide si aucun jour n'est dit.
- cinema : le nom de la salle tel qu'il a été dit (« UGC Gambetta »), vide sinon.

N'invente rien : ce qui n'a pas été dit reste vide.`;

async function interpret(apiKey: string, today: string, heard: string) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CHAT_TIMEOUT_MS);
  try {
    for (const model of CHAT_MODELS) {
      const upstream = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: instructions(today) },
            { role: 'user', content: heard },
          ],
          temperature: 0,
          max_tokens: 700,
          response_format: { type: 'json_object' },
        }),
        signal: abort.signal,
      });
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        console.warn(`[zest] ${model} ${upstream.status} : ${detail.slice(0, 300)}`);
        if (upstream.status === 429 || upstream.status >= 500) continue;
        return null;
      }
      const payload = await upstream.json();
      return String(payload?.choices?.[0]?.message?.content ?? '');
    }
    return null;
  } catch (error) {
    console.warn('[zest] compréhension abandonnée :', String(error));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method', 'Méthode non autorisée.');

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES + 20_000) {
    return fail(413, 'too_large', 'Vocal trop long : une minute au plus.');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SB_PUBLISHABLE_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SB_SECRET_KEY') ?? '';

  const asCaller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return fail(401, 'unauthenticated', 'Connecte-toi pour parler à Zest.');

  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey || !serviceKey) {
    console.error('[zest] GROQ_API_KEY ou clé de service absente des secrets.');
    return fail(503, 'misconfigured', "Zest n'est pas encore configuré.");
  }

  // ── Lecture et validation de la demande, avant tout décompte ─────────────
  const isAudio = (req.headers.get('content-type') ?? '').startsWith('multipart/form-data');
  let audio: File | null = null;
  let extension = '';
  let typed = '';
  let terms: unknown = [];
  let todayRaw = '';

  if (isAudio) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return fail(400, 'bad_request', 'Vocal illisible.');
    }
    const file = form.get('audio');
    if (!(file instanceof File) || file.size === 0) return fail(400, 'bad_request', 'Aucun vocal reçu.');
    if (file.size > MAX_AUDIO_BYTES) return fail(413, 'too_large', 'Vocal trop long : une minute au plus.');
    extension = AUDIO_TYPES[(file.type || '').split(';')[0].trim().toLowerCase()] ?? '';
    if (!extension) return fail(415, 'bad_request', "Ce format audio n'est pas pris en charge.");
    audio = file;
    todayRaw = String(form.get('today') ?? '');
    try {
      terms = JSON.parse(String(form.get('terms') ?? '[]'));
    } catch {
      terms = [];
    }
  } else {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return fail(400, 'bad_request', 'Requête illisible.');
    }
    typed = String(body.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_CHARS);
    if (!typed) return fail(400, 'bad_request', 'Aucune phrase reçue.');
    todayRaw = String(body.today ?? '');
  }

  // Le jour de la personne, pas celui du serveur : « demain » à 23 h 30 à Paris
  // n'est pas le même jour qu'en UTC. Une valeur absurde retombe sur le serveur.
  const todayIso = /^\d{4}-\d{2}-\d{2}$/.test(todayRaw) && Number.isFinite(Date.parse(`${todayRaw}T12:00:00Z`))
    ? todayRaw
    : new Date().toISOString().slice(0, 10);
  const todayDate = new Date(`${todayIso}T12:00:00Z`);
  const today = `${WEEKDAYS[todayDate.getUTCDay()]} ${todayIso}`;

  // ── Une question du jour ─────────────────────────────────────────────────
  const limit = Number(Deno.env.get('AI_DAILY_LIMIT') ?? DEFAULT_DAILY_LIMIT);
  const asService = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: quota, error: quotaError } = await asService.rpc('consume_ai_quota', {
    p_user: user.id,
    p_limit: limit,
  });
  const row = Array.isArray(quota) ? quota[0] : quota;
  if (quotaError || !row) {
    console.error('[zest] consume_ai_quota :', quotaError?.message ?? 'aucune ligne renvoyée');
    return fail(503, 'upstream', 'Zest est momentanément indisponible.');
  }
  if (row.allowed === false) {
    return fail(429, 'quota', `Tu as utilisé tes ${row.quota} appels IA du jour. Ça repart demain.`);
  }

  // ── 1. Transcription ─────────────────────────────────────────────────────
  let heard = typed;
  if (audio) {
    const words = biasWords(terms);
    const transcribe = (withBias: boolean, signal: AbortSignal) => {
      const upstreamForm = new FormData();
      upstreamForm.append('model', TRANSCRIBE_MODEL);
      upstreamForm.append('file', audio!, `zest.${extension}`);
      upstreamForm.append('language', 'fr');
      upstreamForm.append('temperature', '0');
      if (withBias && words.length) upstreamForm.append('prompt', words.join(', '));
      return fetch(TRANSCRIBE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        body: upstreamForm,
        signal,
      });
    };
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TRANSCRIBE_TIMEOUT_MS);
    try {
      let upstream = await transcribe(words.length > 0, abort.signal);
      if ((upstream.status === 400 || upstream.status === 422) && words.length > 0) {
        await upstream.body?.cancel();
        upstream = await transcribe(false, abort.signal);
      }
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        console.error(`[zest] Whisper ${upstream.status} : ${detail.slice(0, 300)}`);
        if (upstream.status === 401 || upstream.status === 403) {
          return fail(503, 'misconfigured', 'La clé de transcription a été refusée.');
        }
        if (upstream.status === 429) return fail(429, 'busy', 'Zest est débordé, réessaie dans un instant.');
        return fail(502, 'upstream', "Je n'ai pas pu t'écouter. Réessaie.");
      }
      const payload = await upstream.json();
      heard = String(payload?.text ?? '').replace(/\s+/g, ' ').trim();
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError';
      console.error('[zest] Whisper injoignable :', aborted ? 'délai dépassé' : String(error));
      return aborted
        ? fail(504, 'timeout', 'Ça prend trop de temps. Réessaie plus court.')
        : fail(502, 'upstream', 'Le service de transcription est injoignable.');
    } finally {
      clearTimeout(timer);
    }
  }

  if (!heard) return json({ heard: '', command: parseCommand('') });

  // ── 2. Compréhension ─────────────────────────────────────────────────────
  const answer = await interpret(apiKey, today, heard);
  if (answer == null) return fail(502, 'upstream', "Je t'ai entendu mais je n'ai pas pu comprendre. Réessaie.");
  return json({ heard, command: parseCommand(answer) });
});
