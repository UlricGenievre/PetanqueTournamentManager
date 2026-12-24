import type { Tournament } from './core/types';

/**
 * Fenêtre d'affichage des terrains, pour un 2e écran. C'est la même page, ouverte avec #terrains :
 * elle lit la copie du tournoi gardée par le navigateur, et ne la modifie jamais.
 */
const HASH = '#terrains';

export const isCourtsScreen = () => location.hash === HASH;

/** Ouvre la fenêtre, ou ramène devant celle déjà ouverte. `false` si le navigateur l'a bloquée. */
export function openCourtsScreen(): boolean {
  const url = new URL(location.href);
  url.hash = HASH;
  const screen = window.open(url, 'petanque-terrains', 'popup,width=1100,height=700');
  screen?.focus();
  return screen !== null;
}

const ROUND_KEY = 'petanque.screen.round';

interface ChosenRound {
  tournamentId: string;
  round: number;
}

function loadChosen(): ChosenRound | null {
  try {
    return JSON.parse(localStorage.getItem(ROUND_KEY) ?? 'null') as ChosenRound | null;
  } catch {
    return null;
  }
}

/** Partie montrée dans la fenêtre d'affichage, réglable depuis les deux fenêtres. */
class ScreenRound {
  #chosen = $state.raw(loadChosen());

  constructor() {
    window.addEventListener('storage', (e) => {
      if (e.key === ROUND_KEY || e.key === null) this.#chosen = loadChosen();
    });
  }

  /** Partie choisie à la main ; `null` : l'affichage suit la partie en cours. */
  chosen(t: Tournament): number | null {
    const c = this.#chosen;
    return c?.tournamentId === t.id && t.rounds.some((r) => r.number === c.round) ? c.round : null;
  }

  choose(t: Tournament, round: number | null) {
    this.#chosen = round === null ? null : { tournamentId: t.id, round };
    try {
      localStorage.setItem(ROUND_KEY, JSON.stringify(this.#chosen));
    } catch {
      // Le choix ne vaut alors que pour cette fenêtre.
    }
  }
}

export const screenRound = new ScreenRound();
