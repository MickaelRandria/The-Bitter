import { createPortal } from 'react-dom';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, X } from 'lucide-react';
import { haptics } from '../../utils/haptics';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import { fr1, type WrappedFilm } from './wrappedData';
import { renderWrappedHeart } from './renderWrappedStory';

/**
 * « On en parle ? » : la conversation en chapitres qui compose le top du cœur.
 *
 * Cinq chapitres. Dans les quatre premiers, deux réponses, puis un écran « Fin du
 * chapitre » où B. tire la conclusion de ces réponses : les films encore en lice
 * passent de 18 à 8, 5, 2, puis un seul. Chaque chapitre s'ouvre sur un carton
 * noir tenu quelques secondes. Le top du cœur est enregistré sur le compte
 * (services/yearLists.ts) : il revient dans « Ton top 5 » de l'année.
 */

const CREAM = '#F1EDE1';
const DEEP = '#080e0a';

type Step = 'intro' | 'mood' | 'seen' | 'concl' | 'recall' | 'jab' | 'admire' | 'regret' | 'regretDir' | 'words' | 'reveal' | 'pick' | 'story';
type Why = { t: string; w: number };
type Sheet = { mode: 'cite' | 'regret' | 'final' | 'top5'; title: string } | null;

interface Film extends WrappedFilm {
  tags: string[];
  where: 'salle' | 'maison';
  alias: string[];
}

interface State {
  step: Step;
  prevStep: Step | null;
  score: Record<string, number>;
  why: Record<string, Why[]>;
  pool: string[];
  mood: number;
  seen: string;
  cited: string[];
  A: string | null;
  B: string | null;
  rescued: string[];
  jabOk: boolean;
  adm: string;
  repB: boolean;
  rf: string | null;
  rdir: number;
  fin2: string[];
  wk: number;
  wds: string[];
  cs: { ch: number; prev: string[]; text: string; n: number } | null;
  order: string[];
  tryIdx: number;
  final: string | null;
  rest: string[];
  reply: string;
  draft: string;
  sheet: Sheet;
  mine: string[];
  sort: 'note' | 'nom';
}

const norm = (t: string) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ');

const EVASION = /(science|fantas|aventure|animation|action|famil)/i;
const PARTAGE = /(comedie|comédie|animation|famil|romance|musique|musical)/i;
const NAMES = ['', 'L’HUMEUR', 'LA MÉMOIRE', 'LE CŒUR ET LA RAISON', 'LE DUEL', 'LE FILM'];
const LINES = [
  'Où B. t’attend dans la salle.',
  'Où l’on prend la température de l’année.',
  'Où les films reviennent, dans le désordre.',
  'Où le cœur et la raison se disputent.',
  'Où les deux derniers passent l’audition.',
  'Où tout se joue.',
];
const NUMS = ['', 'UN', 'DEUX', 'TROIS', 'QUATRE', 'CINQ'];
const JABS = [
  'Avoue, ce n’était pas si bien que ça.',
  'Tu es sûr ? Je l’ai trouvé un peu surcoté, moi.',
  'Vraiment lui ? Je m’attendais à autre chose.',
];

const chapterOf = (s: State): number => {
  const map: Partial<Record<Step, number>> = { mood: 1, seen: 1, recall: 2, jab: 2, admire: 3, regret: 3, regretDir: 3, words: 4, reveal: 5, pick: 5 };
  if (s.step === 'concl') return s.cs?.ch ?? 0;
  if (s.step === 'story') return 6;
  return map[s.step] ?? 0;
};

interface Props {
  films: WrappedFilm[];
  /** Les films vus en salle cette année (d'après les séances), par identifiant TMDB. */
  salle: Set<number>;
  backdrops: Map<number, string | null>;
  firstName?: string;
  onShare: (final: WrappedFilm, rest: WrappedFilm[], line: string) => void;
  onDone: () => void;
  /** Le top choisi, du premier au dernier, dès que la story s'affiche. */
  onTop?: (films: WrappedFilm[]) => void;
  /** La couleur de l'écran affiché, pour que les bords de l'écran du téléphone la suivent. */
  onBg?: (color: string) => void;
  /** Le titre de la story : « MON TOP 5 DE 2026 » ou « MON TOP 5 DES SORTIES 2026 ». */
  storyLabel?: string;
}

export default function WrappedTalk({ films: source, salle, backdrops, onShare, onDone, onTop, onBg, storyLabel = 'MON TOP 5 DE 2026' }: Props) {
  const F = useMemo(() => {
    const map: Record<string, Film> = {};
    const best = source[0]?.note ?? 10;
    for (const f of source) {
      const g = f.genres.join(' ');
      const tags: string[] = [];
      if (f.note >= 8 || f.note >= best - 0.6) tags.push('claque');
      if (EVASION.test(g)) tags.push('evasion');
      if (PARTAGE.test(g) || (f.tmdbId && salle.has(f.tmdbId))) tags.push('partage');
      const t = norm(f.title);
      map[f.id] = {
        ...f,
        tags,
        where: f.tmdbId && salle.has(f.tmdbId) ? 'salle' : 'maison',
        alias: [t, t.replace(/^(le|la|les|l|the|un|une) /, '')].filter((a) => a.length >= 3),
      };
    }
    return map;
  }, [source, salle]);
  const LIB = useMemo(() => source.map((f) => f.id), [source]);
  const BEST = LIB[0];
  const QUICK = LIB.slice(0, 6);
  const title = (id: string | null) => (id && F[id] ? F[id].title : '');

  const fresh = (): State => {
    const score: Record<string, number> = {};
    const why: Record<string, Why[]> = {};
    for (const id of LIB) {
      score[id] = (F[id].note - 5) * 0.4;
      why[id] = [];
    }
    return {
      step: 'intro', prevStep: null, score, why, pool: LIB.slice(0, 18), mood: -1, seen: '', cited: [], A: null, B: null,
      rescued: [], jabOk: true, adm: '', repB: false, rf: null, rdir: 0, fin2: [], wk: 0, wds: [], cs: null,
      order: [], tryIdx: 0, final: null, rest: [], reply: '', draft: '', sheet: null, mine: [], sort: 'note',
    };
  };
  const [s, setS] = useState<State>(fresh);
  const stateRef = useRef(s);
  stateRef.current = s;
  const [card, setCard] = useState<number | null>(null);
  const [n, setN] = useState(0);

  const screenBg = card != null ? '#000' : s.step === 'story' && s.final ? '#102819' : DEEP;
  useEffect(() => onBg?.(screenBg), [screenBg, onBg]);

  // L'écran de fin montre la story telle qu'elle sera partagée.
  const [story, setStory] = useState<{ key: string; url: string } | null>(null);
  const storyKey = s.step === 'story' && s.final ? [s.final, ...s.rest].join('|') + storyLabel : '';
  useEffect(() => {
    if (storyKey) onTop?.([s.final!, ...s.rest].map((id) => F[id]).filter(Boolean));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyKey]);
  useEffect(() => {
    if (!storyKey || story?.key === storyKey) return;
    let alive = true;
    const final = F[s.final!];
    const rest = s.rest.map((id) => F[id]).filter(Boolean);
    const backdropOnly = (f?: WrappedFilm) => (f?.tmdbId ? backdrops.get(f.tmdbId) ?? null : null);
    renderWrappedHeart(final, rest, backdropOnly(final), rest.map(backdropOnly), storyLabel)
      .then((url) => alive && setStory({ key: storyKey, url }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyKey]);

  // Le carton noir de chaque chapitre : tenu quatre secondes, puis il s'efface.
  useEffect(() => {
    if (card == null) return;
    const timer = window.setTimeout(() => setCard(null), 4300);
    return () => window.clearTimeout(timer);
  }, [card, n]);

  const go = (step: Step, patch: Partial<State> = {}) => {
    const cur = stateRef.current;
    const next = { ...cur, ...patch, prevStep: cur.step, step, draft: '' } as State;
    const before = chapterOf(cur);
    const after = chapterOf(next);
    // Un chapitre qui commence (pas la fin d'un chapitre) s'ouvre sur son carton.
    if (step !== 'concl' && after !== before && after >= 1) setCard(after);
    else setCard(null);
    setN((v) => v + 1);
    setS(next);
  };

  const add = (score: Record<string, number>, why: Record<string, Why[]>, id: string, pts: number, reason: string | null) => {
    const sc = { ...score, [id]: (score[id] ?? 0) + pts };
    const w = { ...why, [id]: reason ? [...(why[id] ?? []), { t: reason, w: pts }] : why[id] ?? [] };
    return { score: sc, why: w };
  };
  const rankedPool = (score: Record<string, number>, pool: string[]) => pool.slice().sort((a, b) => score[b] - score[a]);
  const ranked = (score: Record<string, number>) => LIB.slice().sort((a, b) => score[b] - score[a]);

  const find = (text: string) => {
    const t = norm(text);
    const hits: [number, string][] = [];
    for (const id of LIB) {
      const at = Math.min(...F[id].alias.map((a) => (t.indexOf(a) < 0 ? 1e9 : t.indexOf(a))));
      if (at < 1e9) hits.push([at, id]);
    }
    return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
  };

  // ── 1. L'humeur ──
  const mood = (i: number) => {
    const R = [
      'Des moments à partager. Je vais chercher ceux que tu as vécus avec d’autres.',
      'Des claques. Je vais chercher celles qui résonnent encore.',
      'Une échappatoire. Je vais chercher là où tu es parti le plus loin.',
      'Une habitude. Alors je vais chercher l’exception.',
    ];
    const TAG = ['partage', 'claque', 'evasion', 'exception'];
    const sc = { ...s.score };
    if (i >= 0)
      for (const id of LIB) {
        const f = F[id];
        const hit = TAG[i] === 'exception' ? f.note >= F[BEST].note - 0.5 : f.tags.includes(TAG[i]);
        if (hit) sc[id] += 2.5;
      }
    go('seen', { score: sc, mood: i, reply: i < 0 ? 'Je vois. On va creuser.' : R[i] });
  };
  const seen = (x: 'salle' | 'maison' | 'deux') => {
    const sc = { ...s.score };
    for (const id of LIB) {
      const w = F[id].where;
      if (x === 'salle') sc[id] += w === 'salle' ? 1.5 : -1;
      if (x === 'maison') sc[id] += w === 'maison' ? 1.5 : -1;
    }
    concl(1, { score: sc, seen: x });
  };

  // ── La fin d'un chapitre : B. conclut, la liste se resserre ──
  const concl = (ch: number, patch: Partial<State>) => {
    const st = { ...s, ...patch } as State;
    const N = ({ 1: 8, 2: 5, 3: 2, 4: 1 } as Record<number, number>)[ch];
    const prev = st.pool.slice();
    const pool = rankedPool(st.score, prev).slice(0, N);
    let text = '';
    if (ch === 1) {
      const MOOD = ['moments partagés', 'claques', 'échappées', 'habitudes… et d’exceptions'][st.mood] || 'surprises';
      const SEEN = ({ salle: 'vécue surtout en salle', maison: 'vécue plutôt chez toi', deux: 'en salle comme chez toi' } as Record<string, string>)[st.seen] || '';
      text = 'Une année de ' + MOOD + (SEEN ? ', ' + SEEN : '') + '. Je garde les films qui te ressemblent.';
    } else if (ch === 2) {
      text =
        title(st.A) +
        ' t’est revenu en premier' +
        (st.jabOk ? ', et tu l’as défendu.' : ', mais tu as lâché un peu.') +
        (st.rescued.length
          ? ' Je repêche ' + st.rescued.map(title).join(', ') + ' : tu ' + (st.rescued.length > 1 ? 'les as cités.' : 'l’as cité.')
          : '');
    } else if (ch === 3) {
      const adm =
        st.adm === 'aime'
          ? 'Pour ' + title(st.B) + ', ton cœur suit ta note' + (st.repB ? ' : je le repêche.' : '.')
          : st.adm === 'admire'
            ? title(st.B) + ', tu l’admires plus que tu ne l’aimes : il recule.'
            : title(st.B) + ' : tu l’aimes et tu l’admires. Le plus rare.';
      const reg = st.rdir > 0 ? ' Et tu remontes ' + title(st.rf) + '.' : st.rdir < 0 ? ' Et ' + title(st.rf) + ' redescend.' : ' Tu assumes toutes tes notes.';
      text = adm + reg;
    } else {
      text =
        'Tes mots ont tranché.' +
        (st.wds[0] ? ' « ' + st.wds[0] + ' » pour ' + title(st.fin2[0]) + '.' : '') +
        (st.wds[1] ? ' « ' + st.wds[1] + ' » pour ' + title(st.fin2[1]) + '.' : '');
    }
    go('concl', { ...patch, pool, reply: '', cs: { ch, prev, text, n: pool.length } });
  };
  const contConcl = () => {
    const cs = s.cs!;
    haptics.soft();
    if (cs.ch === 1) return go('recall', { reply: '' });
    if (cs.ch === 2) return go('admire', { reply: '' });
    if (cs.ch === 3) return go('words', { reply: '', fin2: rankedPool(s.score, s.pool).slice(0, 2), wk: 0 });
    const order = rankedPool(s.score, cs.prev).concat(ranked(s.score).filter((x) => !cs.prev.includes(x)));
    go('reveal', { order, tryIdx: 0, reply: '' });
  };

  // ── 2. La mémoire ──
  const toggleCite = (id: string) => {
    haptics.soft();
    const c = s.cited.slice();
    const k = c.indexOf(id);
    if (k < 0) c.push(id);
    else c.splice(k, 1);
    setS({ ...s, cited: c });
  };
  const endRecall = (ids: string[]) => {
    const pts = [6, 4.5, 3.5, 2.5, 2, 1.5];
    const score = { ...s.score };
    const why = { ...s.why };
    ids.forEach((id, i) => (score[id] += pts[i] || 1));
    if (ids[0]) why[ids[0]] = [...why[ids[0]], { t: 'Tu l’as cité en premier.', w: 5 }];
    if (ids[1]) why[ids[1]] = [...why[ids[1]], { t: 'Tu l’as cité juste après le premier.', w: 2.5 }];
    let m: string;
    const bi = ids.indexOf(BEST);
    if (!ids.length) m = 'Rien ne vient ? Ça arrive. On va s’y prendre autrement.';
    else {
      m = title(ids[0]) + ' en premier. Noté.';
      if (ids[0] === BEST) m += ' Ta meilleure note, citée en premier : cohérent.';
      else if (bi < 0) {
        m += ' Et ' + title(BEST) + ', ta meilleure note de l’année… tu ne l’as même pas cité.';
        score[BEST] -= 1;
      } else m += ' ' + title(BEST) + ', ta meilleure note, n’arrive qu’en ' + (bi + 1) + 'ᵉ position.';
    }
    const A = ids[0] || BEST;
    const B = A !== BEST ? BEST : ids[1] || ranked(score).find((x) => x !== A) || A;
    const pool = s.pool.slice();
    const rescued = ids.filter((id) => !pool.includes(id));
    rescued.forEach((id) => pool.push(id));
    go('jab', { cited: ids, A, B, score, why, reply: m, pool, rescued, sheet: null });
  };
  const jab = (stance: 'defend' | 'strong' | 'concede') => {
    const A = s.A!;
    let r: Partial<State>;
    if (stance !== 'concede') r = add(s.score, s.why, A, stance === 'strong' ? 5 : 4, 'Tu l’as défendu sans hésiter.');
    else r = add(s.score, s.why, A, -2, null);
    concl(2, { ...r, jabOk: stance !== 'concede' });
  };

  // ── 3. Le cœur et la raison ──
  const admire = (a: 'aime' | 'admire' | 'deux') => {
    const B = s.B!;
    let r: Partial<State>;
    let reply: string;
    if (a === 'aime') {
      r = add(s.score, s.why, B, 3, 'Tu l’aimes, tu ne fais pas que l’admirer.');
      reply = 'Tu l’aimes. Ce n’est pas rien.';
    } else if (a === 'admire') {
      r = add(s.score, s.why, B, -2.5, null);
      reply = 'Admirer, aimer : pas pareil. Noté.';
    } else {
      r = add(s.score, s.why, B, 1, null);
      reply = 'Les deux. Le plus rare.';
    }
    const patch: Partial<State> = { ...r, adm: a, reply, repB: false };
    if (a === 'aime' && !s.pool.includes(B)) {
      patch.pool = s.pool.concat([B]);
      patch.repB = true;
    }
    go('regret', patch);
  };
  const regret = (id: string | null) => {
    if (!id) return concl(3, { rdir: 0, rf: null, sheet: null });
    go('regretDir', { rf: id, reply: '', sheet: null });
  };
  const regretDir = (up: boolean) => {
    const id = s.rf!;
    const r = up ? add(s.score, s.why, id, 3, 'Tu remonterais sa note (' + fr1(F[id].note) + ' aujourd’hui).') : add(s.score, s.why, id, -2, null);
    concl(3, { ...r, rdir: up ? 1 : -1 });
  };

  // ── 4. Le duel ──
  const words = (text: string) => {
    const id = s.fin2[s.wk];
    const ws = String(text || '')
      .split(/[,;.\s]+/)
      .filter((w) => w.length > 1)
      .slice(0, 3)
      .map((w) => w.toLowerCase());
    let r: Partial<State> = { score: s.score, why: s.why, reply: 'Pas de souci.' };
    if (ws.length && id) {
      const it = String(text).length > 18 ? 2 : 1;
      r = { ...add(s.score, s.why, id, it * 1.3, 'Tu l’as décrit : ' + ws.join(', ') + '.'), reply: it >= 2 ? 'Ce ne sont pas des mots tièdes.' : 'Des mots sages. Noté.' };
    }
    r.wds = [...s.wds, ws.join(', ')];
    if (s.wk === 0 && s.fin2[1]) return go('words', { ...r, wk: 1 });
    concl(4, r);
  };

  // ── 5. Le film ──
  const accept = (id: string) => {
    haptics.medium();
    const rest = ranked(s.score).filter((x) => x !== id).slice(0, 4);
    go('story', { final: id, rest, sheet: null });
  };
  const refuse = () => {
    haptics.soft();
    if (s.tryIdx === 0 && s.order[1]) return go('reveal', { tryIdx: 1, reply: '' });
    go('pick', { reply: 'Alors je te laisse le dernier mot. C’est lequel ?', sheet: { mode: 'final', title: 'Ton film de l’année, alors ?' } });
  };

  // ── La bibliothèque ──
  const openSheet = (mode: NonNullable<Sheet>['mode'], t: string) => {
    haptics.soft();
    setS({ ...s, sheet: { mode, title: t }, ...(mode === 'top5' ? { mine: [], sort: 'note' as const } : {}) });
  };
  const pickLib = (id: string) => {
    const m = s.sheet?.mode;
    if (m === 'cite') return toggleCite(id);
    if (m === 'top5') {
      haptics.soft();
      const c = s.mine.slice();
      const k = c.indexOf(id);
      if (k >= 0) c.splice(k, 1);
      else if (c.length < 5) c.push(id);
      return setS({ ...s, mine: c });
    }
    if (m === 'regret') return regret(id);
    return accept(id);
  };
  const doneSheet = () => {
    if (s.sheet?.mode === 'top5') {
      if (!s.mine.length) return;
      haptics.medium();
      return go('story', { final: s.mine[0], rest: s.mine.slice(1), sheet: null, mine: [] });
    }
    if (s.sheet?.mode === 'cite' && s.step === 'recall') return endRecall(s.cited);
    setS({ ...s, sheet: null });
  };

  const send = () => {
    const t = s.draft.trim();
    const st = s.step;
    if (!t && st !== 'words') return;
    haptics.soft();
    if (st === 'mood') return mood(-1);
    if (st === 'seen') {
      const x = norm(t);
      return seen(x.includes('deux') ? 'deux' : /(salle|cine)/.test(x) ? 'salle' : 'maison');
    }
    if (st === 'recall') {
      const ids = s.cited.slice();
      for (const id of find(t)) if (!ids.includes(id)) ids.push(id);
      return endRecall(ids);
    }
    if (st === 'jab') {
      const x = norm(t);
      return jab(/(un peu|oui|c est vrai|avoue|bof)/.test(x) && !/non/.test(x) ? 'concede' : t.length > 30 ? 'strong' : 'defend');
    }
    if (st === 'admire') {
      const x = norm(t);
      return admire(x.includes('admir') && x.includes('aim') ? 'deux' : x.includes('admir') ? 'admire' : 'aime');
    }
    if (st === 'regret') return regret(find(t)[0] || null);
    if (st === 'regretDir') return regretDir(!/(bas|moins|surnot|trop haut|baiss)/.test(norm(t)));
    if (st === 'words') return words(t);
    if (st === 'pick') {
      const id = find(t)[0];
      if (id) return accept(id);
      return setS({ ...s, reply: 'Je n’ai pas reconnu le titre. Choisis dans tes films.', draft: '' });
    }
  };

  // ── Rendu ──
  const bd = (id: string | null | undefined) => {
    const f = id ? F[id] : null;
    if (!f) return null;
    return (f.tmdbId && backdrops.get(f.tmdbId)) || (f.poster ? resizeTmdbImage(f.poster, 'w780') : null);
  };
  const chip = (label: string, onClick: () => void, tone: 'main' | 'lib' | 'on' | '' = '') => ({ label, onClick, tone });
  const filmChips = (fn: (id: string) => void) => QUICK.map((id) => chip(F[id].title, () => fn(id)));

  let question = '';
  let chips: ReturnType<typeof chip>[] = [];
  let placeholder = '';
  let scene: string | null = null;
  let mini: { id: string; line: string } | null = null;
  let tokens = '';

  if (s.step === 'intro') {
    question = 'On fait ton bilan de l’année ? Deux minutes, pas de classement.';
    chips = [chip('On y va', () => go('mood', { reply: '' }), 'main')];
    scene = BEST;
  } else if (s.step === 'mood') {
    question = 'Pour commencer : cette année, le cinéma, c’était plutôt…';
    chips = ['Des moments à partager', 'Des claques', 'Une échappatoire', 'Une habitude'].map((l, i) => chip(l, () => mood(i)));
    placeholder = 'Ou dis-le avec tes mots…';
    scene = LIB[2] ?? BEST;
  } else if (s.step === 'seen') {
    question = 'Et les films qui t’ont marqué, tu les as vus où ?';
    chips = [chip('En salle', () => seen('salle')), chip('Chez moi', () => seen('maison')), chip('Un peu des deux', () => seen('deux'))];
    scene = LIB[3] ?? BEST;
  } else if (s.step === 'recall') {
    question = 'Quels films te reviennent en premier ? Ceux qui viennent tout seuls, dans l’ordre.';
    placeholder = 'Tape un titre, ou raconte…';
    tokens = s.cited.length ? 'Dans l’ordre : ' + s.cited.map((id, i) => i + 1 + '. ' + title(id)).join(' · ') : 'Touche-les dans l’ordre où ils te viennent.';
    chips = [chip('Parcourir mes films', () => openSheet('cite', 'Mes films de l’année'), 'lib')]
      .concat(QUICK.map((id) => chip(F[id].title, () => toggleCite(id), s.cited.includes(id) ? 'on' : '')))
      .concat([s.cited.length ? chip('C’est tout', () => endRecall(s.cited), 'main') : chip('Rien ne me vient', () => endRecall([]))]);
    scene = LIB[1] ?? BEST;
  } else if (s.step === 'jab') {
    mini = { id: s.A!, line: (s.cited[0] === s.A ? 'Cité en premier · noté ' : 'Noté ') + fr1(F[s.A!].note) };
    question = JABS[LIB.indexOf(s.A!) % JABS.length];
    chips = [chip('Non, c’est le film !', () => jab('defend')), chip('Un peu, oui…', () => jab('concede')), chip('Tu n’y connais rien', () => jab('strong'))];
    placeholder = 'Défends-le…';
    scene = s.A;
  } else if (s.step === 'admire') {
    question = (s.B === BEST ? title(s.B) + ', ta meilleure note. ' : title(s.B) + '. ') + 'Tu l’admires, ou tu l’aimes ?';
    chips = [chip('Je l’aime', () => admire('aime')), chip('Je l’admire', () => admire('admire')), chip('Les deux', () => admire('deux'))];
    scene = s.B;
  } else if (s.step === 'regret') {
    question = 'S’il y avait une note de l’année que tu pouvais changer, ce serait laquelle ?';
    placeholder = 'Tape un titre…';
    chips = [chip('Voir tous mes films', () => openSheet('regret', 'Quelle note changerais-tu ?'), 'lib')]
      .concat(filmChips((id) => regret(id)))
      .concat([chip('Aucune, je les assume', () => regret(null))]);
    scene = s.B;
  } else if (s.step === 'regretDir') {
    mini = { id: s.rf!, line: 'Ta note aujourd’hui : ' + fr1(F[s.rf!].note) };
    question = 'Plus haut, ou plus bas ?';
    chips = [chip('Plus haut', () => regretDir(true)), chip('Plus bas', () => regretDir(false))];
    scene = s.rf;
  } else if (s.step === 'words') {
    const id = s.fin2[s.wk];
    mini = { id, line: s.wk === 0 ? 'Un de tes deux finalistes' : 'Et l’autre finaliste' };
    question = title(id) + ', en trois mots ?';
    placeholder = 'Trois mots, comme ils viennent…';
    chips = [chip('Je passe', () => words(''))];
    scene = id;
  } else if (s.step === 'pick') {
    question = 'Ton film de l’année, c’est lequel ?';
    placeholder = 'Tape un titre…';
    chips = [chip('Voir tous mes films', () => openSheet('final', 'Ton film de l’année, alors ?'), 'lib')].concat(filmChips(accept));
    scene = s.order[0];
  }

  const k = chapterOf(s);
  const showCard = card != null;
  const delay = showCard ? 4.4 : 0;
  const d = (x: number) => ({ animationDelay: `${delay + x}s` });

  const lib = useMemo(() => {
    const list = LIB.map((id) => F[id]);
    return s.sort === 'nom' ? list.slice().sort((a, b) => a.title.localeCompare(b.title, 'fr')) : list;
  }, [LIB, F, s.sort]);

  // ── Écrans ──
  let body: React.ReactNode = null;

  if (s.step === 'concl' && s.cs) {
    const cs = s.cs;
    const many = cs.prev.length;
    const w = many > 10 ? 52 : many > 5 ? 66 : many > 2 ? 78 : 104;
    body = (
      <div key={'c' + n} className="absolute inset-0 px-[30px]" style={{ background: DEEP }}>
        <p className="wr-in absolute left-[30px] top-[82px] text-[10px] font-semibold tracking-[0.32em] text-[#F1EDE1]/70" style={{ animationDelay: '0.2s' }}>
          FIN DU CHAPITRE {NUMS[cs.ch]}
        </p>
        <h2 className="wr-in wr-anton absolute left-[30px] right-[30px] top-[100px] text-[42px] leading-none" style={{ animationDelay: '0.45s' }}>
          {NAMES[cs.ch].charAt(0) + NAMES[cs.ch].slice(1).toLowerCase()}
        </h2>
        <p className="wr-in absolute left-[30px] right-[30px] top-[160px] text-[16px] leading-[1.42]" style={{ animationDelay: '0.9s' }}>
          {cs.text}
        </p>
        <div className="wr-in absolute left-[30px] right-[30px] top-[268px] flex items-baseline gap-3 border-t border-[#F1EDE1]/20 pt-3" style={{ animationDelay: '1.4s' }}>
          <span className="wr-anton text-[40px] leading-none">
            {many} → {cs.n}
          </span>
          <span className="text-[12px] text-[#F1EDE1]/75">{cs.n > 1 ? 'films encore en lice' : 'film en lice'}</span>
        </div>
        <div className="absolute left-[30px] right-[30px] top-[340px] flex flex-wrap gap-1.5">
          {cs.prev.map((id, i) => {
            const out = cs.n < many && !s.pool.includes(id);
            return F[id]?.poster ? (
              <img
                key={id}
                src={resizeTmdbImage(F[id].poster, 'w154')}
                alt={title(id)}
                className={`wr-poster ${out ? 'wr-out' : ''} block object-cover`}
                style={{ width: w, height: Math.round(w * 1.5), animationDelay: `1.2s, ${(1.7 + i * 0.05).toFixed(2)}s` }}
              />
            ) : (
              <span key={id} className={`wr-poster ${out ? 'wr-out' : ''} flex items-center justify-center bg-[#1B3825] p-1 text-center text-[9px] font-bold`} style={{ width: w, height: Math.round(w * 1.5), animationDelay: `1.2s, ${(1.7 + i * 0.05).toFixed(2)}s` }}>
                {title(id)}
              </span>
            );
          })}
        </div>
        <button
          type="button"
          onClick={contConcl}
          className="wr-in absolute bottom-[26px] left-[30px] right-[30px] h-12 rounded-full text-[15px] font-semibold"
          style={{ background: CREAM, color: '#102819', animationDelay: '2.8s' }}
        >
          {cs.ch === 4 ? 'Voir ton film de l’année →' : 'Chapitre suivant →'}
        </button>
      </div>
    );
  } else if (s.step === 'reveal') {
    const id = s.order[s.tryIdx];
    const f = F[id];
    const next = s.order[s.tryIdx + 1];
    const gap = next ? s.score[id] - s.score[next] : 9;
    const reasons = (s.why[id] ?? []).slice().sort((a, b) => b.w - a.w).slice(0, 3);
    const src = bd(id);
    body = (
      <div key={'r' + n} className="absolute inset-0" style={{ background: DEEP }}>
        {src && <img src={src} alt="" className="wr-zoom absolute inset-x-0 top-0 h-[60%] w-full object-cover" style={d(0.4)} />}
        <span className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(8,14,10,0.1) 0%, rgba(8,14,10,0.55) 40%, #080e0a 62%)' }} />
        <p className="wr-in absolute left-[30px] right-[30px] top-[330px] text-[15px] italic text-[#F1EDE1]/80" style={d(0.6)}>
          {s.tryIdx === 0 ? 'Ton film de l’année, je crois que c’est…' : 'D’accord. Alors je dirais…'}
        </p>
        <h2 className="wr-in wr-anton absolute left-[30px] right-[30px] top-[356px] uppercase leading-[0.95]" style={{ ...d(1.4), fontSize: Math.min(56, Math.floor(560 / Math.max(6, f.title.length))) }}>
          {f.title}
        </h2>
        <div className="wr-in absolute left-[30px] right-[30px] top-[470px] space-y-1.5 text-[14px] leading-snug" style={d(2.2)}>
          <p className="font-semibold">{gap > 4 ? 'J’en suis presque sûr.' : gap > 1.5 ? 'Je suis assez sûr.' : next ? 'J’hésite avec ' + title(next) + '.' : ''}</p>
          {(reasons.length ? reasons : [{ t: 'Ta note : ' + fr1(f.note) + '.', w: 0 }]).map((r) => (
            <p key={r.t} className="text-[#F1EDE1]/80">— {r.t}</p>
          ))}
          {id !== BEST && <p className="text-[#F1EDE1]/60">Ta meilleure note reste {title(BEST)} ({fr1(F[BEST].note)}).</p>}
        </div>
        <div className="wr-in absolute bottom-[26px] left-[30px] right-[30px] flex gap-2" style={d(3)}>
          <button type="button" onClick={() => accept(id)} className="h-12 flex-1 rounded-full text-[15px] font-semibold" style={{ background: CREAM, color: '#102819' }}>
            Oui, c’est lui
          </button>
          <button type="button" onClick={refuse} className="h-12 flex-1 rounded-full border border-[#F1EDE1]/40 text-[15px] font-semibold">
            Non
          </button>
        </div>
      </div>
    );
  } else if (s.step === 'story' && s.final) {
    const f = F[s.final];
    const ready = story?.key === storyKey ? story.url : null;
    body = (
      <div key={'s' + n} className="absolute inset-0" style={{ background: '#102819' }}>
        {/* La story sur le même vert que l'écran : elle s'y fond, sans cadre. */}
        {ready ? (
          <div className="wr-in absolute inset-x-0 top-[40px] flex justify-center" style={d(0)}>
            <img src={ready} alt={`Mon top 5 : ${[f, ...s.rest.map((id) => F[id])].map((x) => x?.title).join(', ')}`} className="h-[557px] w-auto" />
          </div>
        ) : (
          <div className="absolute inset-x-0 top-[260px] text-center text-[13px] text-[#F1EDE1]/60">Ta story se prépare…</div>
        )}
        <div className="wr-in absolute bottom-[20px] left-[30px] right-[30px]" style={d(0.6)}>
          <button
            type="button"
            onClick={() => onShare(f, s.rest.map((id) => F[id]), '')}
            className="h-12 w-full rounded-full text-[15px] font-semibold"
            style={{ background: CREAM, color: '#102819' }}
          >
            Partager ma story
          </button>
          <div className="mt-1.5 flex">
            <button type="button" onClick={() => openSheet('top5', 'Compose ton top 5')} className="h-9 flex-1 text-[13px] font-semibold text-[#F1EDE1]/75">
              Choisir moi-même
            </button>
            <button type="button" onClick={onDone} className="h-9 flex-1 text-[13px] font-semibold text-[#F1EDE1]/75">
              Terminer
            </button>
          </div>
        </div>
      </div>
    );
  } else {
    const src = bd(scene);
    body = (
      <div key={'q' + n} className="absolute inset-0" style={{ background: DEEP }}>
        {src && <img src={src} alt="" className="wr-fade absolute inset-0 h-full w-full object-cover opacity-0" style={d(0)} />}
        <span className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(8,14,10,0.55) 0%, rgba(8,14,10,0.35) 30%, rgba(8,14,10,0.92) 62%, #080e0a 80%)' }} />
        <div className="absolute left-[24px] right-[24px] top-[58px] flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-black" style={{ background: CREAM, color: '#102819' }}>
            B.
          </span>
          <span className="text-[10px] font-semibold tracking-[0.18em] text-[#F1EDE1]/75">{k ? `${k} / 5 · ${NAMES[k]}` : 'WRAPPED 2026'}</span>
        </div>
        <div className="absolute bottom-[24px] left-[24px] right-[24px] flex flex-col">
          {mini && (
            <div className="wr-in mb-4 flex items-center gap-3" style={d(0.2)}>
              {F[mini.id]?.poster && <img src={resizeTmdbImage(F[mini.id].poster, 'w154')} alt="" className="h-[84px] w-14 object-cover" />}
              <div className="min-w-0">
                <p className="text-[15px] font-bold leading-tight">{title(mini.id)}</p>
                <p className="text-[12px] text-[#F1EDE1]/70">{mini.line}</p>
              </div>
            </div>
          )}
          {s.reply && (
            <p className="wr-in mb-3 text-[14px] italic leading-snug text-[#F1EDE1]/80" style={d(0.3)}>
              {s.reply}
            </p>
          )}
          <h2 className="wr-in text-[25px] font-bold leading-[1.18] tracking-[-0.02em]" style={d(s.reply ? 1.7 : 0.4)}>
            {question}
          </h2>
          {tokens && (
            <p className="wr-in mt-2 text-[12px] text-[#F1EDE1]/65" style={d(s.reply ? 2.3 : 1)}>
              {tokens}
            </p>
          )}
          <div className="wr-in mt-4 flex flex-wrap gap-2" style={d(s.reply ? 2.5 : 1.2)}>
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={c.onClick}
                className={`h-10 max-w-full truncate rounded-full px-4 text-[14px] font-semibold ${
                  c.tone === 'main' ? 'text-[#102819]' : c.tone === 'on' ? 'bg-[#F1EDE1]/90 text-[#102819]' : c.tone === 'lib' ? 'border border-dashed border-[#F1EDE1]/50' : 'border border-[#F1EDE1]/35 bg-black/20'
                }`}
                style={c.tone === 'main' ? { background: CREAM } : undefined}
              >
                {c.tone === 'on' && <Check size={13} strokeWidth={3} className="-mt-0.5 mr-1 inline" />}
                {c.label}
              </button>
            ))}
          </div>
          {placeholder && (
            <form
              className="wr-in mt-3 flex h-12 items-center gap-2 rounded-full border border-[#F1EDE1]/25 bg-black/30 pl-4 pr-1.5"
              style={d(s.reply ? 2.7 : 1.4)}
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
            >
              <input
                value={s.draft}
                onChange={(event) => setS({ ...s, draft: event.target.value })}
                placeholder={placeholder}
                className="min-w-0 flex-1 bg-transparent text-[16px] text-[#F1EDE1] outline-none placeholder:text-[#F1EDE1]/45"
              />
              <button type="submit" aria-label="Envoyer" className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: CREAM, color: '#102819' }}>
                <ArrowUp size={17} strokeWidth={2.6} />
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {body}
      {showCard && (
        <div key={'card' + n} className="wr-card absolute inset-0 z-20 flex flex-col justify-center px-[34px]" style={{ background: '#000' }}>
          <p className="wr-in text-[10px] font-semibold tracking-[0.36em] text-[#F1EDE1]/70" style={{ animationDelay: '0.3s' }}>
            {card === 6 ? 'ÉPILOGUE' : `CHAPITRE ${NUMS[card!]}`}
          </p>
          <h2 className="wr-in wr-anton mt-3 text-[48px] leading-none" style={{ animationDelay: '0.9s' }}>
            {card === 6 ? 'Le top du cœur' : NAMES[card!].charAt(0) + NAMES[card!].slice(1).toLowerCase()}
          </h2>
          <p className="wr-in mt-4 text-[15px] italic text-[#F1EDE1]/75" style={{ animationDelay: '1.6s' }}>
            {card === 6 ? 'Où tu repars avec ton film.' : LINES[card!]}
          </p>
        </div>
      )}
      {/* La feuille sort du Wrapped mis à l'échelle (portail sur body) : sur iPhone, une liste
          qui défile dans un bloc agrandi par transform ne dessine plus les films hors de l'écran. */}
      {s.sheet && createPortal(
        <div
          className="fixed inset-0 z-[310] flex flex-col items-center justify-end bg-black/50"
          style={{ fontFamily: 'Inter, system-ui, sans-serif', color: CREAM }}
          onClick={() => setS({ ...s, sheet: null })}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[22px]"
            style={{ background: '#121a14', paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
              <p className="text-[17px] font-bold">{s.sheet.title}</p>
              <button type="button" aria-label="Fermer" onClick={() => setS({ ...s, sheet: null })} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-2 px-5 pb-2 text-[12px]">
              <span className="text-[#F1EDE1]/60">
                {s.sheet.mode === 'cite'
                  ? 'Touche-les dans l’ordre où ils te reviennent.'
                  : s.sheet.mode === 'top5'
                    ? 'Dans l’ordre : le premier sera ton N°1. Jusqu’à cinq.'
                    : 'Touche un film pour le choisir.'}
              </span>
              <span className="ml-auto flex gap-1">
                {(['note', 'nom'] as const).map((v) => (
                  <button key={v} type="button" onClick={() => setS({ ...s, sort: v })} className={`h-7 whitespace-nowrap rounded-full px-2.5 font-semibold ${s.sort === v ? 'bg-[#F1EDE1] text-[#102819]' : 'bg-white/10'}`}>
                    {v === 'note' ? 'Par note' : 'Par nom'}
                  </button>
                ))}
              </span>
            </div>
            {/* La liste prend la place qui reste dans la feuille : en vh, elle débordait de la feuille
                mise à l'échelle et les derniers films devenaient inaccessibles. */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 [-webkit-overflow-scrolling:touch]">
              {lib.map((f) => {
                const list = s.sheet?.mode === 'top5' ? s.mine : s.cited;
                const k2 = s.sheet?.mode === 'cite' || s.sheet?.mode === 'top5' ? list.indexOf(f.id) : -1;
                return (
                  <button key={f.id} type="button" onClick={() => pickLib(f.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left active:bg-white/5">
                    {f.poster ? <img src={resizeTmdbImage(f.poster, 'w92')} alt="" className="h-12 w-8 shrink-0 object-cover" /> : <span className="h-12 w-8 shrink-0 bg-white/10" />}
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{f.title}</span>
                    <span className="text-[13px] text-[#F1EDE1]/65">{fr1(f.note)}</span>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${k2 >= 0 ? 'bg-[#F1EDE1] text-[#102819]' : 'border border-white/20'}`}>
                      {k2 >= 0 ? k2 + 1 : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {(s.sheet.mode === 'cite' || s.sheet.mode === 'top5') && (
              <div className="shrink-0 px-5 pt-3">
                <button
                  type="button"
                  onClick={doneSheet}
                  disabled={s.sheet.mode === 'top5' && !s.mine.length}
                  className="h-12 w-full rounded-full text-[15px] font-semibold disabled:opacity-50"
                  style={{ background: CREAM, color: '#102819' }}
                >
                  {s.sheet.mode === 'top5' ? (s.mine.length ? `Valider mon top (${s.mine.length}/5)` : 'Touche au moins un film') : 'C’est tout'}
                </button>
              </div>
            )}
          </div>
        </div>
      , document.body)}
    </>
  );
}
