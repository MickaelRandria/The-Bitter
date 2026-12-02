/**
 * La musique du Wrapped : « Loser » pendant les écrans, sa version douce pendant
 * la conversation.
 *
 * Elle démarre au toucher sur « C'est parti » : un navigateur ne joue pas de son
 * avant un geste. Le volume passe par Web Audio, parce que sur iPhone le volume
 * d'un élément <audio> ne se règle pas : sans ça, ni fondu ni bascule.
 */

const TRACKS = { main: '/wrapped/loser.m4a', soft: '/wrapped/loser-doux.m4a' } as const;
type Track = keyof typeof TRACKS;
const LEVEL: Record<Track, number> = { main: 0.5, soft: 0.42 };

let ctx: AudioContext | null = null;
let players: Record<Track, { el: HTMLAudioElement; gain: GainNode }> | null = null;
let current: Track = 'main';
let muted = false;
const MUTE_KEY = 'bitter_wrapped_muted';

try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  // Sans stockage : le son est mis par défaut.
}

const ramp = (gain: GainNode, to: number, seconds: number) => {
  if (!ctx) return;
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(to, now + seconds);
};

const target = (track: Track) => (muted || track !== current ? 0 : LEVEL[track]);

/** À appeler dans le gestionnaire d'un toucher. */
export function startMusic() {
  try {
    // iPhone : jouer même quand le téléphone est en silencieux, comme une vidéo.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    if (!ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctor();
    }
    void ctx.resume();
    if (!players) {
      const make = (track: Track) => {
        const el = new Audio(TRACKS[track]);
        el.loop = true;
        el.preload = 'auto';
        el.setAttribute('playsinline', '');
        const gain = ctx!.createGain();
        gain.gain.value = 0;
        ctx!.createMediaElementSource(el).connect(gain).connect(ctx!.destination);
        return { el, gain };
      };
      players = { main: make('main'), soft: make('soft') };
    }
    current = 'main';
    for (const track of ['main', 'soft'] as Track[]) {
      const p = players[track];
      p.el.currentTime = 0;
      void p.el.play().catch(() => undefined);
      ramp(p.gain, target(track), track === 'main' ? 2.5 : 0.2);
    }
  } catch {
    // Pas de son : le Wrapped se regarde quand même.
  }
}

/** Passe d'une version à l'autre en fondu enchaîné. */
export function switchMusic(track: Track) {
  if (!players || current === track) return;
  current = track;
  ramp(players.main.gain, target('main'), 1.6);
  ramp(players.soft.gain, target('soft'), 1.6);
}

export function stopMusic() {
  if (!players || !ctx) return;
  const list = players;
  ramp(list.main.gain, 0, 0.6);
  ramp(list.soft.gain, 0, 0.6);
  window.setTimeout(() => {
    list.main.el.pause();
    list.soft.el.pause();
  }, 700);
}

export const isMusicMuted = () => muted;

export function setMusicMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Le choix vaut pour cette visite.
  }
  if (!players) return;
  ramp(players.main.gain, target('main'), 0.3);
  ramp(players.soft.gain, target('soft'), 0.3);
}
