/**
 * Texte des notifications sociales.
 *
 * Module pur, sans import : la fonction Edge `notify` s'en sert pour le push, et
 * l'app pour la cloche. Une seule rédaction, pour que le téléphone verrouillé et
 * la boîte de l'app disent la même chose.
 *
 * Tournures sans accord de genre (« dit oui », pas « est partant·e ») : l'app ne
 * connaît pas le genre de ses membres et n'a pas à le deviner.
 */

export type SocialKind =
  | 'watch_invite'
  | 'vote_reminder'
  | 'watch_accepted'
  | 'verdict_request'
  | 'verdict_given'
  | 'link_answered'
  | 'link_joined'
  | 'plan_proposed'
  | 'plan_agreed'
  | 'plan_cancelled'
  | 'plan_rate'
  | 'common_wish'
  | 'release_today'
  | 'now_streaming'
  | 'tv_episode'
  | 'tv_season'
  | 'tv_season_soon'
  | 'rating_reminder'
  | 'verdict_complete'
  | 'review_reaction'
  | 'verdict_debate'
  | 'running_late'
  | 'space_ping'
  | 'booking_check'
  | 'wrapped'
  | 'fil_daily'
  | 'space_film_added'
  | 'screening_rate';

/** Un créneau tel que le serveur le range dans `notifications.payload`. */
export interface PlanSlot {
  id?: string;
  starts_at: string;
  cinema_name?: string | null;
  version?: string | null;
  booking_url?: string | null;
}

export interface PlanPayload {
  slots?: PlanSlot[];
  chosen_slot_id?: string | null;
  status?: string;
  /** Film de la liste personnelle (envie commune, sortie, streaming). */
  tmdb_id?: number;
  media_type?: 'movie' | 'tv';
  /** Nouvelles plateformes d'abonnement, pour `now_streaming`. */
  providers?: string[];
  /** Prénoms des proches qui attendent aussi le film. */
  also?: string[];
  /** Nom de l'espace, pour une relance de vote. */
  space?: string;
  /** Série suivie : l'épisode ou la saison annoncés, et leur date de diffusion. */
  season?: number;
  episode?: number;
  air_date?: string;
  /** Verdict d'un espace : nombre d'avis, émoji d'une réaction, extrait d'un message du débat. */
  count?: number;
  emoji?: string;
  text?: string;
  /** Retard annoncé : heure d'arrivée prévue, heure et salle de la séance. */
  arrive_at?: string;
  starts_at?: string;
  cinema_name?: string | null;
  /** Ping d'un espace : récap du mois dispo, ou défi (blind test, « Qui a mis cette note ? ») avec son score. */
  what?: 'recap' | 'blind' | 'who';
  score?: number;
  total?: number;
  month?: string;
  /** Séance « à confirmer » dont on demande si les places ont été prises. */
  screening_id?: string;
  /** Rappel du Fil du jour : son numéro (la phrase d'un pote est dans `text`). */
  number?: number;
  /** Film entré dans un espace : l'as-tu noté, et qui d'autre l'a noté. */
  seen?: boolean;
  names?: string[];
}

export interface SocialMessageInput {
  kind: SocialKind;
  /** Prénom de la personne à l'origine de la notification, s'il y en a une. */
  actor?: string | null;
  /** Prénom saisi sur la page d'un lien, sans compte. */
  guestName?: string | null;
  title: string;
  /** Note de l'autre personne. */
  rating?: number | string | null;
  /** Note de la personne qui reçoit la notification, pour l'écart. */
  ownRating?: number | string | null;
  /** Sorte du lien, pour `link_answered`. */
  linkKind?: 'watch' | 'verdict' | null;
  /** Séance proposée ou calée. */
  payload?: PlanPayload | null;
}

export interface SocialMessage {
  title: string;
  body: string;
}

/** « 6.5 » → « 6,5 » ; « 7.0 » → « 7 ». Les numeric arrivent en texte depuis Postgres. */
export const formatRating = (value: number | string | null | undefined): string | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 10) / 10;
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)).replace('.', ',');
};

/**
 * « samedi 27 septembre, 20 h 30 », toujours à l'heure de Paris : le push part
 * d'un serveur réglé sur UTC, et les salles sont en France.
 */
export const formatWhen = (iso: string, now = new Date()): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const tz = 'Europe/Paris';
  const day = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const hm = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' })
    .format(date)
    .replace(':', ' h ');
  const tomorrow = new Date(now.getTime() + 86_400_000);
  if (day(date) === day(now)) {
    // `format` rend « 20 h » en français : seule la partie `hour` se lit comme un nombre.
    const hour = Number(
      new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: 'numeric', hour12: false })
        .formatToParts(date)
        .find((part) => part.type === 'hour')?.value
    );
    return `${hour >= 18 ? 'ce soir' : 'aujourd’hui'}, ${hm}`;
  }
  if (day(date) === day(tomorrow)) return `demain, ${hm}`;
  const label = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  return `${label}, ${hm}`;
};

/** « samedi 27 septembre, 20 h 30 · UGC Talence » */
export const formatSlot = (slot: PlanSlot | null | undefined, now = new Date()): string => {
  if (!slot) return '';
  return [formatWhen(slot.starts_at, now), slot.cinema_name].filter(Boolean).join(' · ');
};

const chosenSlot = (payload?: PlanPayload | null): PlanSlot | null => {
  const slots = payload?.slots ?? [];
  return slots.find((s) => s.id && s.id === payload?.chosen_slot_id) ?? (slots.length === 1 ? slots[0] : null);
};

/** « jeudi 8 octobre » : une date de diffusion, sans heure — TMDB n'en donne pas. */
export const formatAirDay = (day: string | undefined): string => {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${day}T12:00:00Z`));
};

/** « Léa », « Léa et Tom », « Léa, Tom et Sam ». */
export const listNames = (names: string[]): string => {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? '';
  return `${clean.slice(0, -1).join(', ')} et ${clean[clean.length - 1]}`;
};

const name = (value: string | null | undefined, fallback: string) => {
  const trimmed = (value ?? '').trim();
  return trimmed || fallback;
};

export const socialMessage = (input: SocialMessageInput): SocialMessage => {
  const actor = name(input.actor, 'Quelqu’un');
  const guest = name(input.guestName, 'Quelqu’un');
  const title = input.title;
  const rating = formatRating(input.rating);
  const own = formatRating(input.ownRating);
  const slots = input.payload?.slots ?? [];
  const firstSlot = formatSlot(slots[0]);
  const chosen = formatSlot(chosenSlot(input.payload));

  switch (input.kind) {
    case 'watch_invite':
      if (slots.length === 1) return { title: `${actor} veut voir ${title} avec toi`, body: `${firstSlot}. Ça te dit ?` };
      if (slots.length > 1) {
        return { title: `${actor} veut voir ${title} avec toi`, body: `${slots.length} créneaux au choix. Ça te dit ?` };
      }
      return { title: `${actor} veut voir ${title} avec toi`, body: 'Ça te dit ? Réponds en un geste.' };
    // Relance d'une proposition restée sans réponse, à la main ou 72 h après.
    case 'vote_reminder': {
      const space = (input.payload?.space ?? '').trim();
      return {
        title: `${actor} t’attend pour ${title}`,
        body: space ? `Dans ${space} : chaud ou pas ? Réponds en un geste.` : 'Chaud ou pas ? Réponds en un geste.',
      };
    }
    case 'watch_accepted':
      return { title: `${actor} dit oui pour ${title}`, body: 'Vous êtes deux à vouloir le voir.' };
    case 'verdict_request':
      return {
        title: `${actor} veut ton avis sur ${title}`,
        body: 'Tu l’as vu ? Donne ta note pour découvrir la sienne.',
      };
    case 'verdict_given':
      return {
        title: rating ? `${actor} a mis ${rating} à ${title}` : `${actor} a noté ${title}`,
        // Sans note : tu n'as pas encore noté, elle reste cachée jusque-là.
        body: !rating ? 'Note-le pour découvrir sa note.' : own ? `Toi : ${own}. Vous en parlez ?` : 'Va voir son verdict.',
      };
    case 'link_answered':
      if (input.linkKind === 'verdict' && rating) {
        return {
          title: `${guest} a mis ${rating} à ${title}`,
          body: own ? `Toi : ${own}. Réponse reçue par ton lien.` : 'Réponse reçue par ton lien.',
        };
      }
      if (input.linkKind === 'verdict') {
        return { title: `${guest} n’a pas encore vu ${title}`, body: 'Mais ça lui dit bien.' };
      }
      if (slots.length === 1) return { title: `${guest} dit oui pour ${title}`, body: `${firstSlot} : c’est calé.` };
      return { title: `${guest} dit oui pour ${title}`, body: 'Réponse reçue par ton lien.' };
    case 'link_joined':
      // « a rejoint The Bitter » serait faux pour qui avait déjà un compte : le
      // serveur ne distingue pas les deux, la phrase doit rester vraie dans les deux cas.
      return { title: `${actor} a suivi ton lien`, body: `${title} vous attend dans votre espace commun.` };
    case 'plan_proposed':
      return {
        title: `${actor} propose une séance pour ${title}`,
        body: slots.length > 1 ? `${slots.length} créneaux au choix.` : `${firstSlot}. Ça te va ?`,
      };
    case 'plan_agreed':
      return {
        title: `C’est calé : ${title}`,
        body: `${chosen || 'Séance choisie'} avec ${actor}. Pense à réserver ta place.`,
      };
    case 'plan_cancelled':
      return { title: `Séance annulée : ${title}`, body: chosen ? `${actor} a annulé ${chosen}.` : `${actor} a annulé la séance.` };
    case 'plan_rate':
      return { title: `Vous avez vu ${title} ?`, body: `Note-le pour découvrir la note de ${actor}.` };
    case 'common_wish':
      return { title: `${actor} veut aussi voir ${title}`, body: 'Vous l’avez tous les deux dans votre liste. On y va ensemble ?' };
    case 'release_today': {
      const also = input.payload?.also ?? [];
      return {
        title: `${title} sort aujourd’hui en salle`,
        body: also.length
          ? `${listNames(also)} ${also.length > 1 ? 'veulent' : 'veut'} aussi le voir. On y va ensemble ?`
          : 'Il était dans ta liste. C’est le moment.',
      };
    }
    case 'now_streaming': {
      const also = input.payload?.also ?? [];
      const providers = listNames(input.payload?.providers ?? []);
      return {
        title: providers ? `${title} est maintenant sur ${providers}` : `${title} est maintenant en streaming`,
        body: also.length
          ? `${listNames(also)} ${also.length > 1 ? 'veulent' : 'veut'} aussi le voir. Soirée ciné à la maison ?`
          : 'Il était dans ta liste.',
      };
    }
    // « Diffusé » et non « disponible » : TMDB donne la date de la diffusion
    // d'origine, qui précède parfois d'un jour l'arrivée sur une plateforme française.
    case 'tv_episode': {
      const season = input.payload?.season;
      const episode = input.payload?.episode;
      return {
        title: `Nouvel épisode de ${title}`,
        body:
          season && episode
            ? `Saison ${season}, épisode ${episode} : diffusé aujourd’hui.`
            : 'Un nouvel épisode est diffusé aujourd’hui.',
      };
    }
    case 'tv_season': {
      const season = input.payload?.season;
      return {
        title: season ? `${title} : la saison ${season} commence` : `${title} revient`,
        body: 'Premier épisode diffusé aujourd’hui. Besoin d’un rappel ? Le récap est dans l’app.',
      };
    }
    case 'tv_season_soon': {
      const season = input.payload?.season;
      const day = formatAirDay(input.payload?.air_date);
      return {
        title: day ? `${title} revient ${day.split(' ')[0]}` : `${title} revient bientôt`,
        body: `${season ? `La saison ${season}` : 'La nouvelle saison'} commence ${day || 'dans quelques jours'}. Le récap de la saison d’avant t’attend dans l’app.`,
      };
    }
    // Relance d'une note : le verdict du groupe n'attend plus que toi.
    case 'rating_reminder': {
      const space = (input.payload?.space ?? '').trim();
      return {
        title: `${actor} attend ta note pour ${title}`,
        body: space ? `Dans ${space} : note-le pour faire tomber le verdict.` : 'Note-le pour faire tomber le verdict.',
      };
    }
    // Sans la moyenne : elle se découvre dans l'app, avec la révélation.
    case 'verdict_complete': {
      const count = input.payload?.count;
      return {
        title: `Le verdict de ${title} est tombé`,
        body: count ? `${count} avis. Touche pour découvrir les notes de chacun.` : 'Touche pour découvrir les notes de chacun.',
      };
    }
    case 'review_reaction': {
      const emoji = (input.payload?.emoji ?? '').trim();
      return { title: `${actor} a réagi ${emoji || 'à ton avis'}`.trim(), body: `À ton avis sur ${title}.` };
    }
    case 'verdict_debate': {
      const text = (input.payload?.text ?? '').trim();
      return { title: `${actor} défend sa note sur ${title}`, body: text ? `« ${text} »` : 'Va lui répondre.' };
    }
    case 'running_late': {
      const arrive = input.payload?.arrive_at ? formatWhen(input.payload.arrive_at).split(', ').pop() : '';
      const where = (input.payload?.cinema_name ?? '').trim();
      return {
        title: `${actor} sera un peu en retard`,
        body: `${arrive ? `Arrivée vers ${arrive}` : 'Arrivée un peu après l’heure'} pour ${title}${where ? ` · ${where}` : ''}. Garde-lui une place !`,
      };
    }
    case 'space_ping': {
      const space = (input.payload?.space ?? '').trim();
      const where = space ? ` de « ${space} »` : '';
      if (input.payload?.what === 'blind') {
        const { score, total } = input.payload;
        return {
          title: `${actor} te défie au blind test BO`,
          body: `${score != null && total ? `${score}/${total}` : 'Un score à battre'}${where}. À toi de faire mieux.`,
        };
      }
      if (input.payload?.what === 'who') {
        const { score, total } = input.payload;
        return {
          title: `${actor} te défie à « Qui a mis cette note ? »`,
          body: `${score != null && total ? `${score}/${total}` : 'Un score à battre'}${where}. Tu connais le groupe aussi bien ?`,
        };
      }
      return { title: `Le récap du mois${where} est dispo`, body: `${actor} l’a regardé. À ton tour de voir la story.` };
    }
    // La veille d'une séance restée « à confirmer » après un passage sur UGC.
    case 'booking_check': {
      const when = input.payload?.starts_at ? formatWhen(input.payload.starts_at) : '';
      const where = (input.payload?.cinema_name ?? '').trim();
      return {
        title: `Tu as bien tes places pour ${title} ?`,
        body: `${[when, where].filter(Boolean).join(' · ') || 'Ta séance'}. Confirme en un geste, ou libère la séance.`,
      };
    }
    // Annonce du Wrapped de fin d'année, envoyée une fois à chaque compte qui a la cloche.
    case 'wrapped':
      return {
        title: 'Spotify a sorti son Wrapped.',
        body: 'On n’allait pas te laisser sans le tien : ton année ciné t’attend.',
      };
    // Le rappel de 19 h, demandé dans le Fil. Avec la défense d'un pote quand il y en a une :
    // l'acteur, le film (title), sa note (rating) et sa phrase (payload.text).
    case 'fil_daily': {
      const text = (input.payload?.text ?? '').trim();
      if (input.actor && rating && text) {
        return { title: `${actor} défend son ${rating} sur ${title}`, body: `« ${text} » Ton Fil du jour t’attend.` };
      }
      return {
        title: 'Ton Fil du jour t’attend',
        body: 'Un pari sur la note d’un pote, ta note la plus discutée et un film mystère. Trois minutes.',
      };
    }
    // Un film entre dans l'espace : plus de la moitié du groupe l'a noté.
    // Les notes ne sont pas dans le texte : on les découvre dans l'espace.
    case 'space_film_added': {
      const space = (input.payload?.space ?? '').trim() || 'votre espace';
      const names = input.payload?.names ?? [];
      const who = listNames(names);
      const count = Number(input.payload?.count ?? 1);
      if (count > 1) {
        return {
          title: `${count} films entrent dans ${space}`,
          body: `Dont ${title}. Va voir les notes de chacun.`,
        };
      }
      if (input.payload?.seen) {
        return {
          title: `${title} entre dans ${space}`,
          body: who ? `${who} ${names.length > 1 ? 'l’ont' : 'l’a'} vu aussi. Va comparer vos notes.` : 'Va comparer vos notes.',
        };
      }
      return {
        title: who ? `${who} ${names.length > 1 ? 'ont' : 'a'} vu ${title}` : `${title} entre dans ${space}`,
        body: `${names.length > 1 ? 'Leurs notes t’attendent' : 'Sa note t’attend'} dans ${space}. Et toi, tu vas le voir ?`,
      };
    }
    // À la sortie d'une séance entrée dans l'agenda (durée du film + 20 min).
    case 'screening_rate': {
      const where = (input.payload?.cinema_name ?? '').trim();
      return {
        title: `Alors, ${title} ?`,
        body: `${where ? `Tu sors de ${where}. ` : ''}Donne ta note à chaud, tant que c’est frais.`,
      };
    }
    default:
      return { title: 'The Bitter', body: title };
  }
};
