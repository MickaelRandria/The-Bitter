import React, { useState, useRef } from 'react';
import Papa from 'papaparse';
import {
  X, CheckCircle, XCircle, Loader2,
  Download, Settings, ArrowUp, FileArchive, RotateCcw,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { WORK_KEY_COLUMNS, movieToRow } from '../services/movieSync';
import { searchMovieForImport } from '../services/tmdb';
import { Movie, MovieFormData } from '../types';
import { useDialog } from '../utils/useDialog';
import {
  LetterboxdFileType,
  ImportStatus,
  MergedLetterboxdRow,
  detectLetterboxdFile,
  mergeLetterboxdFiles,
  convertLetterboxdRating,
  dedupeByTmdbId,
  importActionFor,
  letterboxdKey,
  planLetterboxdZip,
  parseExportFileName,
  runWithConcurrency,
} from '../utils/letterboxdImport';
import { listZipEntries, readZipText, ZipFormatError } from '../utils/zipReader';

interface Props {
  userId: string;
  onImportMovies: (movies: Movie[]) => void;
  onClose: () => void;
}

interface DetectedFile {
  name: string;
  type: LetterboxdFileType;
  count: number;
  ratingCount: number;
  reviewCount: number;
}

interface ImportResult {
  title: string;
  year: string;
  outcome: 'added' | 'kept' | 'failed';
  reason?: string;
}

/** Date Letterboxd (AAAA-MM-JJ) en millisecondes, `undefined` si absente ou illisible. */
function parseLetterboxdDate(value: string): number | undefined {
  if (!value) return undefined;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? undefined : t;
}

function buildMovie(data: MovieFormData, row: MergedLetterboxdRow): Movie {
  const rating = row.status === 'watched' ? convertLetterboxdRating(row.rating) : null;
  const r = rating ?? 0;
  const watched = row.status === 'watched';
  return {
    id: crypto.randomUUID(),
    tmdbId: data.tmdbId,
    title: data.title,
    director: data.director,
    directorId: data.directorId,
    actors: data.actors || '',
    actorIds: data.actorIds || [],
    year: data.year,
    releaseDate: data.releaseDate || '',
    runtime: data.runtime || 0,
    genre: data.genre,
    ratings: { story: r, visuals: r, acting: r, sound: r },
    // `review` porte le synopsis TMDB ; l'avis écrit sur Letterboxd va dans `comment`.
    review: data.review || '',
    comment: row.review || undefined,
    status: row.status,
    theme: 'black',
    posterUrl: data.posterUrl || '',
    dateAdded: Date.now(),
    dateWatched: watched ? parseLetterboxdDate(row.watchedDate) ?? Date.now() : undefined,
    tmdbRating: data.tmdbRating || 0,
    rewatch: false,
    tags: [],
    smartphoneFactor: 0,
    hype: 5,
    mediaType: 'movie',
  };
}

/** Ligne `user_movies` d'un film importé : un film sans note reste sans note en base. */
function buildRow(movie: Movie, userId: string, rated: boolean) {
  const row = movieToRow(movie, userId);
  if (!rated) {
    row.story = null;
    row.visuals = null;
    row.acting = null;
    row.sound = null;
  }
  return row;
}

interface ExistingRow {
  id: string;
  tmdb_id: number;
  status: ImportStatus;
  deleted_at: string | null;
}

/**
 * Lit ce que le compte a déjà pour ces films (pierres tombales comprises).
 * Lève une erreur si la lecture échoue : sans elle, impossible de garantir
 * qu'on n'écrase rien.
 */
async function fetchExistingRows(userId: string, tmdbIds: number[]): Promise<Map<number, ExistingRow>> {
  const map = new Map<number, ExistingRow>();
  if (!supabase) return map;
  const CHUNK = 200;
  for (let i = 0; i < tmdbIds.length; i += CHUNK) {
    const { data, error } = await supabase
      .from('user_movies')
      .select('id, tmdb_id, status, deleted_at')
      .eq('profile_id', userId)
      .eq('media_type', 'movie')
      .is('season_number', null)
      .in('tmdb_id', tmdbIds.slice(i, i + CHUNK));
    if (error) throw error;
    for (const row of (data ?? []) as ExistingRow[]) map.set(row.tmdb_id, row);
  }
  return map;
}

// ─── Tutorial steps ───────────────────────────────────────────────────────────
const TUTORIAL_STEPS = [
  {
    icon: Settings,
    accent: false,
    title: 'Letterboxd → Settings → Data',
    desc: 'Sur letterboxd.com, ouvre tes réglages, onglet Data.',
  },
  {
    icon: Download,
    accent: false,
    title: 'Export your data',
    desc: 'Letterboxd prépare un fichier .zip et le télécharge (ou te l’envoie par mail).',
  },
  {
    icon: ArrowUp,
    accent: true,
    title: 'Dépose le ZIP ici',
    desc: 'Sans l’ouvrir. The Bitter lit tout seul ce qu’il contient.',
  },
];

/** Recherches TMDB menées en même temps : assez pour aller vite, assez peu pour éviter les 429. */
const TMDB_CONCURRENCY = 4;
/** Débit observé à 4 en parallèle, pour l'estimation affichée (à affiner sur de vrais imports). */
const FILMS_PER_SECOND = 5;

interface ExportInfo {
  fileName: string;
  username?: string;
  date?: string;
  listCount: number;
  likesCount: number;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(5, Math.round(seconds / 5) * 5)} s`;
  const min = Math.floor(seconds / 60);
  const sec = Math.round((seconds % 60) / 10) * 10;
  return sec ? `${min} min ${sec}` : `${min} min`;
}

function formatExportDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function parseCsv(text: string): Record<string, string>[] {
  return Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
}

const NOT_LETTERBOXD = 'Ce ZIP n’est pas un export Letterboxd : on n’y trouve ni ratings.csv, ni watched.csv, ni watchlist.csv. Rien n’a été importé. Refais l’export depuis Letterboxd → Settings → Data, puis dépose le nouveau fichier.';

// ─── Component ────────────────────────────────────────────────────────────────
function LetterboxdImport({ userId, onImportMovies, onClose }: Props) {
  const dialog = useDialog(onClose);
  const [phase, setPhase] = useState<'upload' | 'reading' | 'preview' | 'processing' | 'done'>('upload');
  const [uploadTab, setUploadTab] = useState<'tuto' | 'kept'>('tuto');
  const [mergedRows, setMergedRows] = useState<MergedLetterboxdRow[]>([]);
  const [detectedFiles, setDetectedFiles] = useState<DetectedFile[]>([]);
  const [exportInfo, setExportInfo] = useState<ExportInfo | null>(null);
  const [progress, setProgress] = useState({ current: 0, total: 0, startedAt: 0 });
  const [recent, setRecent] = useState<{ title: string; detail: string }[]>([]);
  const [results, setResults] = useState<ImportResult[]>([]);
  /** Films à retenter : TMDB injoignable ou écriture refusée par la base. */
  const [retryRows, setRetryRows] = useState<MergedLetterboxdRow[]>([]);
  /** Erreur qui a empêché tout l'import (lecture du compte impossible). */
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  /** Fusionne des fichiers déjà lus et passe à l'aperçu. */
  const loadFiles = (files: { name: string; rows: Record<string, string>[] }[], info: ExportInfo | null) => {
    const typed = files.map(f => ({ ...f, type: detectLetterboxdFile(f.name, f.rows) }));
    const validFiles = typed.filter(f => f.type !== 'unknown');
    if (!validFiles.length) {
      setParseError(info ? NOT_LETTERBOXD : 'Aucun fichier reconnu. Dépose ratings.csv, reviews.csv ou watchlist.csv tels qu’ils sortent de ton export Letterboxd, sans les renommer.');
      setPhase('upload');
      return;
    }
    const merged = mergeLetterboxdFiles(validFiles);
    if (!merged.length) {
      setParseError('Aucun film trouvé dans cet export.');
      setPhase('upload');
      return;
    }
    setDetectedFiles(validFiles.map(f => ({
      name: f.name,
      type: f.type,
      count: f.rows.filter(r => r.Name?.trim()).length,
      ratingCount: f.type === 'watchlist' ? 0 : f.rows.filter(r => r.Rating?.trim()).length,
      reviewCount: f.type === 'watchlist' ? 0 : f.rows.filter(r => r.Review?.trim()).length,
    })));
    setExportInfo(info);
    setMergedRows(merged);
    setPhase('preview');
  };

  const handleZip = async (file: File) => {
    setPhase('reading');
    try {
      const buffer = await file.arrayBuffer();
      const entries = listZipEntries(buffer);
      const plan = planLetterboxdZip(entries.map(e => e.path));
      const byPath = new Map(entries.map(e => [e.path, e]));
      if (!plan.files.length) {
        setParseError(NOT_LETTERBOXD);
        setPhase('upload');
        return;
      }
      const files = await Promise.all(plan.files.map(async path => ({
        name: path.split('/').pop() || path,
        rows: parseCsv(await readZipText(buffer, byPath.get(path)!)),
      })));
      const likesEntry = plan.likesPath ? byPath.get(plan.likesPath) : undefined;
      const likesCount = likesEntry ? parseCsv(await readZipText(buffer, likesEntry)).filter(r => r.Name?.trim()).length : 0;
      const parsedName = parseExportFileName(file.name);
      loadFiles(files, {
        fileName: file.name,
        username: parsedName?.username,
        date: parsedName?.date,
        listCount: plan.listCount,
        likesCount,
      });
    } catch (err) {
      setParseError(err instanceof ZipFormatError
        ? `${err.message} Dépose le fichier .zip reçu de Letterboxd, tel quel.`
        : `Impossible de lire ${file.name}. Si ton navigateur est ancien, extrais le ZIP et dépose les CSV.`);
      setPhase('upload');
    }
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setParseError(null);
    const list = Array.from(files);
    const zip = list.find(f => f.name.toLowerCase().endsWith('.zip') || f.type === 'application/zip');
    if (zip) {
      void handleZip(zip);
      return;
    }
    Promise.all(list.map(async file => ({ name: file.name, rows: parseCsv(await file.text()) })))
      .then(read => loadFiles(read, null))
      .catch(() => setParseError('Impossible de lire ces fichiers.'));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleFiles(e.dataTransfer.files);
  };

  const resetToUpload = () => {
    setMergedRows([]);
    setDetectedFiles([]);
    setExportInfo(null);
    setParseError(null);
    setPhase('upload');
  };

  const runImport = async (rows: MergedLetterboxdRow[], previous: ImportResult[] = []) => {
    setPhase('processing');
    setFatalError(null);
    setRecent([]);
    setProgress({ current: 0, total: rows.length, startedAt: Date.now() });
    const importResults: ImportResult[] = [];
    const retry: MergedLetterboxdRow[] = [];
    const found: { tmdbId: number; row: MergedLetterboxdRow; data: MovieFormData }[] = [];

    // 1. Retrouver chaque film sur TMDB, plusieurs à la fois ; un 429 est retenté.
    const lookups = await runWithConcurrency(
      rows,
      TMDB_CONCURRENCY,
      row => searchMovieForImport(row.name, row.year, { strict: true }),
      {
        onDone: (done, row, result) => {
          setProgress(p => ({ ...p, current: done }));
          if (result.ok && result.value) {
            const rating = convertLetterboxdRating(row.rating);
            const detail = row.status === 'watchlist' ? 'à voir' : rating !== null ? `${rating}/10` : 'vu';
            setRecent(prev => [{ title: result.value!.title, detail: `${row.year} · ${detail}` }, ...prev].slice(0, 4));
          }
        },
      },
    );
    lookups.forEach((result, i) => {
      const row = rows[i];
      if (!result.ok) {
        importResults.push({ title: row.name, year: row.year, outcome: 'failed', reason: 'Réseau indisponible' });
        retry.push(row);
      } else if (!result.value || !result.value.tmdbId) {
        importResults.push({ title: row.name, year: row.year, outcome: 'failed', reason: 'Introuvable sur TMDB' });
      } else {
        found.push({ tmdbId: result.value.tmdbId, row, data: result.value });
      }
    });

    const unique = dedupeByTmdbId(found).map(item => ({
      ...item,
      data: found.find(f => f.tmdbId === item.tmdbId)!.data,
    }));

    // 2. Lire ce que le compte a déjà, pour ne jamais rien écraser.
    let existing: Map<number, ExistingRow>;
    try {
      existing = await fetchExistingRows(userId, unique.map(u => u.tmdbId));
    } catch {
      setFatalError('Impossible de lire ta collection pour le moment. Rien n’a été importé : vérifie ta connexion, puis réessaie.');
      setRetryRows(rows);
      setResults(previous);
      setPhase('done');
      return;
    }

    // 3. Écrire, film par film selon la règle, en lisant chaque erreur.
    const toInsert: { movie: Movie; row: ReturnType<typeof buildRow>; source: MergedLetterboxdRow }[] = [];
    const toUpdate: { id: string; patch: Record<string, unknown>; movie: Movie; source: MergedLetterboxdRow }[] = [];
    for (const { row, data } of unique) {
      const movie = buildMovie(data, row);
      const rated = convertLetterboxdRating(row.rating) !== null && row.status === 'watched';
      const current = existing.get(movie.tmdbId!);
      const alive = current && !current.deleted_at ? current : undefined;
      const action = importActionFor(alive?.status, row.status);
      if (action === 'skip') {
        importResults.push({ title: row.name, year: row.year, outcome: 'kept' });
      } else if (current?.deleted_at) {
        // Film supprimé autrefois : on relève la pierre tombale avec les données importées.
        toUpdate.push({ id: current.id, movie, source: row, patch: { ...buildRow(movie, userId, rated), deleted_at: null } });
      } else {
        toInsert.push({ movie, row: buildRow(movie, userId, rated), source: row });
      }
    }

    const saved: Movie[] = [];
    const markFailed = (source: MergedLetterboxdRow) => {
      importResults.push({ title: source.name, year: source.year, outcome: 'failed', reason: 'Pas enregistré' });
      retry.push(source);
    };

    if (!supabase) {
      for (const item of [...toInsert, ...toUpdate]) {
        saved.push(item.movie);
        importResults.push({ title: item.source.name, year: item.source.year, outcome: 'added' });
      }
    } else {
      const CHUNK = 50;
      for (let i = 0; i < toInsert.length; i += CHUNK) {
        const chunk = toInsert.slice(i, i + CHUNK);
        try {
          // ignoreDuplicates : si une ligne est apparue entre-temps, elle n'est pas touchée.
          const { error } = await supabase.from('user_movies').upsert(chunk.map(c => c.row), {
            onConflict: WORK_KEY_COLUMNS,
            ignoreDuplicates: true,
          });
          if (error) throw error;
          for (const c of chunk) {
            saved.push(c.movie);
            importResults.push({ title: c.source.name, year: c.source.year, outcome: 'added' });
          }
        } catch {
          chunk.forEach(c => markFailed(c.source));
        }
      }
      for (const u of toUpdate) {
        try {
          const { error } = await supabase.from('user_movies').update(u.patch).eq('id', u.id);
          if (error) throw error;
          saved.push(u.movie);
          importResults.push({ title: u.source.name, year: u.source.year, outcome: 'added' });
        } catch {
          markFailed(u.source);
        }
      }
    }

    // Les films réessayés avec succès ne restent pas comptés en échec.
    const retried = new Set(rows.map(r => r.key));
    const kept = previous.filter(r => !(r.outcome === 'failed' && retried.has(letterboxdKey(r.title, r.year))));
    setResults([...kept, ...importResults]);
    setRetryRows(retry);
    setPhase('done');
    if (saved.length > 0) onImportMovies(saved);
  };

  const watchedCount = mergedRows.filter(r => r.status === 'watched').length;
  const watchlistCount = mergedRows.length - watchedCount;
  const totalRatings = mergedRows.filter(r => r.status === 'watched' && r.rating).length;
  const totalReviews = mergedRows.filter(r => r.status === 'watched' && r.review).length;
  const addedCount = results.filter(r => r.outcome === 'added').length;
  const keptCount = results.filter(r => r.outcome === 'kept').length;
  const failed = results.filter(r => r.outcome === 'failed');
  const progressPct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
  const elapsed = (Date.now() - progress.startedAt) / 1000;
  // Débit mesuré dès qu'il y a assez de films pour qu'il veuille dire quelque chose.
  const rate = progress.current >= 8 && elapsed > 0 ? progress.current / elapsed : FILMS_PER_SECOND;
  const remaining = formatDuration((progress.total - progress.current) / rate);
  const notKept = [
    exportInfo?.listCount ? `${exportInfo.listCount} liste${exportInfo.listCount > 1 ? 's' : ''}` : null,
    exportInfo?.likesCount ? `${exportInfo.likesCount} film${exportInfo.likesCount > 1 ? 's' : ''} aimé${exportInfo.likesCount > 1 ? 's' : ''}` : 'les films aimés',
  ].filter(Boolean).join(', ');

  const label = 'text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400';
  const card = 'bg-white dark:bg-[#1a1a1a] rounded-[20px] border border-stone-100 dark:border-white/5';
  const primaryBtn = 'w-full min-h-[56px] bg-[#00d735] hover:bg-[#00c130] text-white rounded-2xl font-black text-sm uppercase tracking-wide active:scale-95 transition-all';

  return (
    <div {...dialog.props} className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div
        className="absolute inset-0 bg-charcoal/60 dark:bg-black/80 backdrop-blur-sm"
        onClick={phase === 'processing' ? undefined : onClose}
      />

      <div className="relative z-10 bg-cream dark:bg-[#0c0c0c] w-full sm:max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden border-t border-white/20">
        {/* Handle */}
        <div className="w-full flex justify-center pt-3 pb-1 bg-white dark:bg-[#1a1a1a]">
          <div className="w-12 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-full" />
        </div>

        {/* Header */}
        <div className="px-6 pb-4 border-b border-sand dark:border-white/5 flex items-center justify-between bg-white dark:bg-[#1a1a1a]">
          <div className="flex items-center gap-3">
            <img src="/icons/letterboxd.jpeg" alt="Letterboxd" className="w-8 h-8 rounded-lg shadow-sm" />
            <div>
              <h2 className="text-xl font-black tracking-tight text-charcoal dark:text-white leading-none">
                Import Letterboxd
              </h2>
              <p className="text-[10px] font-medium text-stone-400 dark:text-stone-500 mt-0.5">
                Films · Notes · Critiques · À voir
              </p>
            </div>
          </div>
          {phase !== 'processing' && (
            <button
              onClick={onClose}
              aria-label="Fermer"
              className="w-8 h-8 rounded-full bg-stone-100 dark:bg-[#252525] flex items-center justify-center active:scale-90 transition-transform text-stone-500 dark:text-stone-400"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar bg-cream dark:bg-[#0c0c0c]">

          {/* ── UPLOAD ─────────────────────────────────────────────────────── */}
          {(phase === 'upload' || phase === 'reading') && (
            <div className="p-5 space-y-3.5">
              <div
                className="border-2 border-dashed border-stone-200 dark:border-stone-700 rounded-[2rem] px-5 py-6 flex flex-col items-center gap-2.5 text-center cursor-pointer hover:border-[#00d735]/60 transition-colors"
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                onClick={() => phase === 'upload' && zipRef.current?.click()}
              >
                <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1a1a1a] border border-stone-100 dark:border-white/10 flex items-center justify-center text-charcoal dark:text-white">
                  {phase === 'reading' ? <Loader2 size={22} className="animate-spin" /> : <FileArchive size={22} strokeWidth={2} />}
                </div>
                <p className="text-[15px] font-black text-charcoal dark:text-white">
                  {phase === 'reading' ? 'Lecture de ton export…' : 'Dépose ton export Letterboxd'}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Le fichier .zip reçu de Letterboxd, tel quel.<br />Pas besoin de l’ouvrir.
                </p>
                {phase === 'upload' && (
                  <button className="mt-1 min-h-[44px] px-5 bg-[#00d735] hover:bg-[#00c130] text-white rounded-xl font-black text-[11px] uppercase tracking-[0.14em] transition-colors">
                    {parseError ? 'Choisir un autre fichier' : 'Choisir le ZIP'}
                  </button>
                )}
              </div>
              <input
                ref={zipRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
              />
              <input
                ref={csvRef}
                type="file"
                accept=".csv"
                multiple
                className="hidden"
                onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
              />

              {parseError && (
                <div role="alert" className="flex items-start gap-3 p-4 bg-red-50 dark:bg-red-900/10 rounded-2xl border border-red-100 dark:border-red-900/30">
                  <XCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium leading-relaxed text-red-700 dark:text-red-300">{parseError}</p>
                </div>
              )}

              {phase === 'upload' && (
                <>
                  <button
                    onClick={() => csvRef.current?.click()}
                    className="block mx-auto min-h-[32px] text-[11px] font-bold text-stone-500 dark:text-stone-400 underline underline-offset-[3px]"
                  >
                    J’ai déjà extrait le ZIP : déposer les CSV
                  </button>

                  <div className="relative bg-stone-100 dark:bg-[#161616] p-1 rounded-full flex border border-stone-200/50 dark:border-white/5 shadow-inner">
                    <div
                      className="absolute top-1 bottom-1 w-[calc(50%-4px)] bg-white dark:bg-[#2a2a2a] rounded-full shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ transform: uploadTab === 'tuto' ? 'translateX(0)' : 'translateX(100%)' }}
                    />
                    <button
                      onClick={() => setUploadTab('tuto')}
                      className={`relative z-10 flex-1 py-2.5 rounded-full text-[11px] font-black uppercase tracking-widest transition-colors duration-300 ${uploadTab === 'tuto' ? 'text-charcoal dark:text-white' : 'text-stone-400 dark:text-stone-500'}`}
                    >
                      Comment faire
                    </button>
                    <button
                      onClick={() => setUploadTab('kept')}
                      className={`relative z-10 flex-1 py-2.5 rounded-full text-[11px] font-black uppercase tracking-widest transition-colors duration-300 ${uploadTab === 'kept' ? 'text-charcoal dark:text-white' : 'text-stone-400 dark:text-stone-500'}`}
                    >
                      Ce qu’on reprend
                    </button>
                  </div>

                  {uploadTab === 'tuto' && (
                    <div className="space-y-2 animate-[fadeIn_0.25s_ease-out]">
                      {TUTORIAL_STEPS.map((step, i) => {
                        const Icon = step.icon;
                        return (
                          <div key={i} className={`flex items-start gap-3 p-3.5 ${card} rounded-2xl`}>
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${step.accent ? 'bg-[#00d735]/10 text-[#00a828] dark:text-[#00d735]' : 'bg-stone-100 dark:bg-[#252525] text-charcoal dark:text-white'}`}>
                              <Icon size={16} strokeWidth={2} />
                            </div>
                            <div className="flex-1 pt-0.5">
                              <p className="text-xs font-black text-charcoal dark:text-white mb-1">{step.title}</p>
                              <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">{step.desc}</p>
                            </div>
                            <span className="text-[10px] font-black text-stone-300 dark:text-stone-600 pt-1 shrink-0">{i + 1}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {uploadTab === 'kept' && (
                    <div className={`${card} px-4 py-3.5 space-y-2 animate-[fadeIn_0.25s_ease-out]`}>
                      <p className={label}>Repris</p>
                      <p className="text-xs leading-relaxed text-charcoal dark:text-stone-200">
                        Films vus, notes (converties sur 10), dates de visionnage du journal, critiques, watchlist.
                      </p>
                      <p className={`${label} pt-1.5`}>Pas repris</p>
                      <p className="text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                        Listes, films aimés, tags et revisionnages. Un film déjà dans ta collection n’est jamais modifié.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── PREVIEW ────────────────────────────────────────────────────── */}
          {phase === 'preview' && (
            <div className="p-5 space-y-3.5">
              <div className={`${card} rounded-3xl p-4 flex items-center gap-3`}>
                <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-[#252525] flex items-center justify-center shrink-0 text-charcoal dark:text-white">
                  <FileArchive size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-charcoal dark:text-white truncate">
                    {exportInfo?.fileName ?? detectedFiles.map(f => f.name).join(' · ')}
                  </p>
                  <p className="text-[10px] font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                    {exportInfo?.username
                      ? `Export de ${exportInfo.username}${exportInfo.date ? ` · ${formatExportDate(exportInfo.date)}` : ''}`
                      : `${detectedFiles.length} fichier${detectedFiles.length > 1 ? 's' : ''} reconnu${detectedFiles.length > 1 ? 's' : ''}`}
                  </p>
                </div>
                <CheckCircle size={16} className="text-[#00a828] dark:text-[#00d735] shrink-0" aria-label="Fichier reconnu" />
              </div>

              <div className="bg-white dark:bg-[#161616] border border-stone-100 dark:border-white/10 rounded-3xl px-[18px] pt-[18px] pb-4">
                <p className={`${label} mb-1`}>Ce qui arrive dans The Bitter</p>
                <p className="text-[30px] font-black tracking-[-0.03em] text-charcoal dark:text-white mb-3.5">
                  {mergedRows.length} film{mergedRows.length > 1 ? 's' : ''}
                </p>
                <div className="grid grid-cols-4 divide-x divide-stone-100 dark:divide-white/10">
                  {[
                    { n: watchedCount, l: 'Vus' },
                    { n: totalRatings, l: 'Notes' },
                    { n: totalReviews, l: 'Avis' },
                    { n: watchlistCount, l: 'À voir' },
                  ].map((s, i) => (
                    <div key={s.l} className={i === 0 ? 'pr-2' : 'px-2'}>
                      <p className="text-lg font-black text-charcoal dark:text-white">{s.n}</p>
                      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400 mt-0.5">{s.l}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className={`${card} px-4 py-3.5 space-y-2`}>
                <p className={label}>Repris</p>
                <p className="text-xs leading-relaxed text-charcoal dark:text-stone-200">
                  Films vus, notes (sur 10), dates de visionnage du journal, critiques, watchlist.
                </p>
                <p className={`${label} pt-1.5`}>Pas repris</p>
                <p className="text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                  {notKept}, tags et revisionnages. Rien de ce qui est déjà dans ta collection ne sera modifié.
                </p>
              </div>

              <p className="text-center text-[11px] text-stone-500 dark:text-stone-400">
                Durée estimée : environ {formatDuration(mergedRows.length / FILMS_PER_SECOND)}
              </p>

              <button onClick={() => runImport(mergedRows)} className={primaryBtn}>
                Lancer l’import
              </button>
              <button
                onClick={resetToUpload}
                className="w-full min-h-[44px] text-xs font-black text-stone-500 dark:text-stone-400 uppercase tracking-wide"
              >
                Changer de fichier
              </button>
            </div>
          )}

          {/* ── PROCESSING ─────────────────────────────────────────────────── */}
          {phase === 'processing' && (
            <div className="px-6 py-8 space-y-7">
              <div className="flex flex-col items-center gap-3.5 pt-3" aria-live="polite">
                <p className={label}>Import en cours</p>
                <p className="text-[64px] font-black tracking-[-0.05em] leading-[0.9] text-charcoal dark:text-white tabular-nums">
                  {progress.current}
                </p>
                <p className="text-[13px] text-stone-500 dark:text-stone-400">
                  film{progress.current > 1 ? 's' : ''} traité{progress.current > 1 ? 's' : ''} sur {progress.total}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[10px] font-black uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
                  <span>{progress.current < progress.total ? `Encore ~${remaining}` : 'Enregistrement…'}</span>
                  <span>{progressPct} %</span>
                </div>
                <div className="h-2.5 bg-stone-100 dark:bg-[#252525] rounded-full overflow-hidden">
                  <div className="h-full bg-[#00d735] rounded-full transition-all duration-300" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              {recent.length > 0 && (
                <div className={`${card} overflow-hidden`}>
                  <div className="px-4 py-3 border-b border-stone-100 dark:border-white/5">
                    <p className={label}>À l’instant</p>
                  </div>
                  <div className="divide-y divide-stone-100 dark:divide-white/5">
                    {recent.map((r, i) => (
                      <div key={`${r.title}-${i}`} className="px-4 py-2.5 flex justify-between items-center gap-3">
                        <span className="text-xs font-black text-charcoal dark:text-white truncate">{r.title}</span>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 shrink-0">{r.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-center leading-relaxed text-stone-500 dark:text-stone-400">
                Garde l’app ouverte jusqu’à la fin.<br />Si le réseau coupe, tu pourras reprendre là où ça s’est arrêté.
              </p>
            </div>
          )}

          {/* ── DONE ───────────────────────────────────────────────────────── */}
          {phase === 'done' && (
            <div className="p-5 space-y-3.5">
              {fatalError ? (
                <div role="alert" className="flex items-start gap-3 p-4 bg-red-50 dark:bg-red-900/10 rounded-2xl border border-red-100 dark:border-red-900/30">
                  <XCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium leading-relaxed text-red-700 dark:text-red-300">{fatalError}</p>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#161616] border border-stone-100 dark:border-white/10 rounded-3xl p-5">
                  <p className={`${label} mb-1`}>Import terminé</p>
                  <p className="text-[30px] font-black tracking-[-0.03em] text-charcoal dark:text-white mb-4">
                    {addedCount} film{addedCount !== 1 ? 's' : ''} ajouté{addedCount !== 1 ? 's' : ''}
                  </p>
                  <div className="grid grid-cols-2 divide-x divide-stone-100 dark:divide-white/10">
                    <div className="pr-3">
                      <p className="text-lg font-black text-charcoal dark:text-white">{keptCount}</p>
                      <p className="text-[11px] leading-snug text-stone-500 dark:text-stone-400 mt-0.5">déjà dans ta collection, laissé{keptCount !== 1 ? 's' : ''} tel{keptCount !== 1 ? 's' : ''} quel{keptCount !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="pl-3">
                      <p className="text-lg font-black text-charcoal dark:text-white">{failed.length}</p>
                      <p className="text-[11px] leading-snug text-stone-500 dark:text-stone-400 mt-0.5">non importé{failed.length !== 1 ? 's' : ''}</p>
                    </div>
                  </div>
                </div>
              )}

              {retryRows.length > 0 && (
                <button
                  onClick={() => runImport(retryRows, results)}
                  className="w-full min-h-[48px] bg-white dark:bg-[#1a1a1a] border border-stone-200 dark:border-white/10 rounded-2xl font-black text-xs uppercase tracking-wide text-charcoal dark:text-white active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <RotateCcw size={14} />
                  Réessayer {retryRows.length} film{retryRows.length !== 1 ? 's' : ''}
                </button>
              )}

              {failed.length > 0 && (
                <div className={`${card} overflow-hidden`}>
                  <div className="px-4 py-3 border-b border-stone-100 dark:border-white/5">
                    <p className={label}>Films non importés</p>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-stone-100 dark:divide-white/5 no-scrollbar">
                    {failed.map((r, i) => (
                      <div key={i} className="px-4 py-2.5">
                        <p className="text-xs font-bold text-charcoal dark:text-stone-200">{r.title}</p>
                        <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5">{r.year} · {r.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button onClick={onClose} className={primaryBtn}>
                {addedCount > 0 ? 'Voir ma collection' : 'Fermer'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LetterboxdImport;
