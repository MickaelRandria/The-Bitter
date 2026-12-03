/**
 * Les salles mk2 et leur grille, sous la même forme que celle d'UGC.
 *
 * Module pur, sans Deno ni réseau : la fonction Edge l'importe, les tests de
 * `tests/` chargent ce même fichier.
 *
 * mk2 vend ses places avec Vista ; son site lit la grille d'une salle sur
 * `prod-paris-cf.api.mk2.com/cinema-complex/{salle}/sessions`, sans compte. Une
 * réponse couvre toute la programmation publiée de la salle (une semaine pleine,
 * plus quelques événements lointains) : un seul appel par salle suffit.
 */

import type { DirectoryCinema, ProgrammeShowing } from './ticketMatch.ts';

export const MK2_API_URL = 'https://prod-paris-cf.api.mk2.com';
export const MK2_BOOKING_URL = 'https://www.mk2.com/panier/seance/tarifs';

/**
 * Une « salle » mk2 au sens du site (`complexSlug`) peut regrouper deux cinémas
 * Vista : Quai de Seine et Quai de Loire, Odéon St-Germain et St-Michel… Le
 * billet porte le nom du cinéma ; la grille se demande par salle.
 */
export interface Mk2Cinema extends DirectoryCinema {
  /** Identifiant Vista du cinéma (« 0007 »). */
  vistaId: string;
  complexSlug: string;
}

const cinema = (vistaId: string, name: string, complexSlug: string): Mk2Cinema => ({
  id: `mk2-${vistaId}`,
  vistaId,
  name,
  city: 'Paris',
  complexSlug,
});

/** Relevé sur `cinema-complex` le 3 décembre 2026 : huit salles, douze cinémas, tous à Paris. */
export const MK2_CINEMAS: Mk2Cinema[] = [
  cinema('0001', 'mk2 Bastille Beaumarchais', 'mk2-bastille-beaumarchais-fg-st-antoine'),
  cinema('0002', 'mk2 Bastille Faubourg Saint-Antoine', 'mk2-bastille-beaumarchais-fg-st-antoine'),
  cinema('0003', 'mk2 Beaubourg', 'mk2-beaubourg'),
  cinema('0004', 'mk2 Bibliothèque', 'mk2-bibliotheque'),
  cinema('0005', 'mk2 Bibliothèque x Centre Pompidou', 'mk2-bibliotheque'),
  cinema('0006', 'mk2 Gambetta', 'mk2-gambetta'),
  cinema('0007', 'mk2 Nation', 'mk2-nation'),
  cinema('0008', 'mk2 Odéon Saint-Germain', 'mk2-odeon-st-germain-st-michel'),
  cinema('0009', 'mk2 Odéon Saint-Michel', 'mk2-odeon-st-germain-st-michel'),
  cinema('0010', 'mk2 Parnasse', 'mk2-parnasse'),
  cinema('0011', 'mk2 Quai de Seine', 'mk2-quai-seine-quai-loire'),
  cinema('0012', 'mk2 Quai de Loire', 'mk2-quai-seine-quai-loire'),
];

/** « MK2 NATION », « mk2 Bibliothèque », « MK 2 Parnasse » : le billet vient d'un mk2. */
export const isMk2Name = (read: string) => /\bmk\s?2\b/i.test(read);

export const mk2CinemaById = (id: string) => MK2_CINEMAS.find((entry) => entry.id === id) ?? null;

export const mk2BookingUrl = (vistaId: string, sessionId: string) =>
  `${MK2_BOOKING_URL}?cinemaId=${encodeURIComponent(vistaId)}&sessionId=${encodeURIComponent(sessionId)}`;

const PARIS = 'Europe/Paris';
const dayFormatter = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, day: '2-digit', month: '2-digit', year: 'numeric' });
const timeFormatter = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Une séance mk2, à la forme de la grille UGC (jour jj/mm/aaaa et heure de Paris). */
export interface Mk2Showing extends ProgrammeShowing {
  cinemaId: string;
  sessionId: string;
  startsAt: number;
  bookingUrl: string;
  posterUrl: string;
  soldOut: boolean;
}

interface RawAttribute {
  shortName?: unknown;
}
interface RawSession {
  id?: unknown;
  filmId?: unknown;
  cinemaId?: unknown;
  showTime?: unknown;
  sessionId?: unknown;
  isSoldOut?: unknown;
  seatsAvailable?: unknown;
  screenName?: unknown;
  attributes?: unknown;
}
interface RawFilm {
  id?: unknown;
  title?: unknown;
  runTime?: unknown;
  graphicUrl?: unknown;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** La version telle que l'écrit le billet : VF, VOST, VOSTFR… plutôt que « 2D ». */
const versionOf = (attributes: unknown): string => {
  const names = Array.isArray(attributes) ? (attributes as RawAttribute[]).map((a) => text(a?.shortName)).filter(Boolean) : [];
  return names.find((name) => /^v[a-z]*$/i.test(name)) ?? '';
};

/** « SALLE 3 » → « Salle 3 ». */
const roomOf = (value: unknown) => text(value).replace(/^salle\b/i, 'Salle');

/**
 * La réponse de `cinema-complex/{salle}/sessions` en séances lisibles. Ce qui
 * manque ou se lit mal est écarté plutôt que deviné.
 */
export const parseMk2Sessions = (payload: unknown): Mk2Showing[] => {
  const data = (payload && typeof payload === 'object' ? payload : {}) as { films?: unknown; sessions?: unknown };
  const films = new Map<string, RawFilm>();
  if (Array.isArray(data.films)) for (const film of data.films as RawFilm[]) if (text(film?.id)) films.set(text(film.id), film);
  if (!Array.isArray(data.sessions)) return [];

  const showings: Mk2Showing[] = [];
  for (const raw of data.sessions as RawSession[]) {
    const filmId = text(raw?.filmId);
    const film = films.get(filmId);
    const title = text(film?.title);
    const vistaId = text(raw?.cinemaId);
    const sessionId = text(raw?.sessionId);
    const startsAt = Date.parse(text(raw?.showTime));
    if (!title || !vistaId || !sessionId || !Number.isFinite(startsAt)) continue;
    const runTime = typeof film?.runTime === 'number' && film.runTime > 0 ? film.runTime : 0;
    const start = new Date(startsAt);
    showings.push({
      id: text(raw?.id) || `${vistaId}-${sessionId}`,
      title,
      filmId,
      version: versionOf(raw?.attributes),
      room: roomOf(raw?.screenName),
      date: dayFormatter.format(start),
      time: timeFormatter.format(start),
      endTime: runTime ? timeFormatter.format(new Date(startsAt + runTime * 60_000)) : '',
      cinemaId: vistaId,
      sessionId,
      startsAt,
      bookingUrl: mk2BookingUrl(vistaId, sessionId),
      posterUrl: text(film?.graphicUrl),
      soldOut: raw?.isSoldOut === true || raw?.seatsAvailable === 0,
    });
  }
  return showings.sort((a, b) => a.startsAt - b.startsAt);
};

/** Les séances d'un cinéma (pas de toute la salle) un jour donné, jj/mm/aaaa. */
export const mk2ShowingsOn = (showings: Mk2Showing[], vistaId: string, day: string) =>
  showings.filter((showing) => showing.cinemaId === vistaId && showing.date === day);
