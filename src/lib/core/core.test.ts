import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/montesquieu-2025.json';
import { assignCourts, closedCourtsInUse, courtBoard, courtConflicts, displacedBy, formatCourtList, freeCourts, isCourtOpen, migrateCourts, parseCourtList, setCourt, setSyncRounds, teamsReady } from './courts';
import { drawRound, meetings, rankingOrder, sameClub, sameSector, validateRound } from './pairing';
import { DEFAULT_SCORING, matchPoints } from './scoring';
import { computeStandings } from './standings';
import { clubFromTeamName, createTournament, duplicateTournament, parseTeamLines, parseTournament, progressLabel } from './tournament';
import type { Round, Tournament } from './types';

/** Tournoi 2025 reconstruit à partir de l'Excel (id d'équipe = son numéro). */
function tournament2025(): Tournament {
  const t = createTournament('12 Heures 2025', '2025-08-02');
  t.teams = fixture.teams.map((x) => ({ id: String(x.number), number: x.number, name: x.name, club: clubFromTeamName(x.name) }));
  t.rounds = fixture.rounds.map((r) => ({
    number: r.number,
    matches: r.matches.map((m, i) => ({ id: `${r.number}-${i}`, teamA: String(m.teamA), teamB: String(m.teamB), scoreA: m.scoreA, scoreB: m.scoreB })),
  }));
  return t;
}

/** Fausse source aléatoire reproductible. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe('barème', () => {
  it.each([
    [13, 13, 5, 5],
    [7, 6, 6, 4],
    [9, 7, 7, 3],
    [13, 9, 8, 2],
    [13, 7, 8, 2],
    [12, 5, 9, 1],
    [3, 13, 1, 9],
    [13, 2, 10, 0],
    [0, 13, 0, 10],
  ])('%i-%i donne %i/%i', (a, b, pa, pb) => {
    expect(matchPoints(a, b, DEFAULT_SCORING)).toEqual([pa, pb]);
  });

  it('applique la dernière valeur au-delà du tableau', () => {
    expect(matchPoints(15, 0, DEFAULT_SCORING)).toEqual([10, 0]);
  });
});

describe('classement : tournoi 2025', () => {
  const t = tournament2025();
  const standings = computeStandings(t);
  const byNumber = new Map(standings.map((s) => [s.team.number, s]));
  const excel = fixture.excelRanking.filter((r) => byNumber.has(r.team));

  it('les points saisis à la main suivent le barème, sauf deux erreurs connues', () => {
    const mismatches = fixture.rounds.flatMap((r) =>
      r.matches
        .filter((m) => matchPoints(m.scoreA, m.scoreB, DEFAULT_SCORING).join() !== [m.pointsA, m.pointsB].join())
        .map((m) => `P${r.number} ${m.teamA}-${m.teamB}`),
    );
    expect(mismatches).toEqual(['P3 16-18', 'P5 24-26']);
  });

  it('points réalisés identiques à l’Excel, sauf l’équipe 27 (formule erronée dans l’Excel)', () => {
    // Partie 3 : l'Excel lit Matin!X43 (13, autre rencontre) au lieu de Matin!X41 (12).
    for (const row of excel) {
      const expected = row.team === 27 ? 98 : row.pr;
      expect(byNumber.get(row.team)!.pr, `équipe ${row.team}`).toBe(expected);
    }
  });

  it('différences identiques à l’Excel, sauf l’équipe 5 (formule erronée dans l’Excel)', () => {
    for (const row of excel) {
      const expected = row.team === 5 ? -50 : row.diff;
      expect(byNumber.get(row.team)!.diff, `équipe ${row.team}`).toBe(expected);
    }
  });

  it('points gagnés identiques à l’Excel, une fois les deux erreurs de saisie corrigées', () => {
    // P3 équipes 16 / 18 : 8-8 saisi 3/7 au lieu de 5/5.
    // P5 équipes 24 / 26 : 13-9 saisi 9/1 au lieu de 8/2.
    const correction: Record<number, number> = { 16: 2, 18: -2, 24: -1, 26: 1 };
    for (const row of excel) expect(byNumber.get(row.team)!.pg, `équipe ${row.team}`).toBe(row.pg + (correction[row.team] ?? 0));
  });

  it('classe par PG, puis PR, puis différence', () => {
    for (let i = 1; i < standings.length; i++) {
      const [p, c] = [standings[i - 1], standings[i]];
      expect(p.pg > c.pg || (p.pg === c.pg && (p.pr > c.pr || (p.pr === c.pr && p.diff >= c.diff)))).toBe(true);
    }
  });

  it('classement provisoire après la partie 5 : 5 matchs joués', () => {
    expect(computeStandings(t, 5).every((s) => s.played === 5)).toBe(true);
  });

  it('le tirage 2025 respecte les contraintes', () => {
    for (const round of t.rounds) expect(validateRound(t, round)).toEqual([]);
  });
});

describe('tirage', () => {
  function emptyTournament(count: number): Tournament {
    const t = tournament2025();
    t.teams = t.teams.slice(0, count);
    t.rounds = [];
    return t;
  }

  function playAllRounds(t: Tournament, seed: number) {
    const rng = seeded(seed);
    const levels = [];
    for (let n = 1; n <= t.settings.roundCount; n++) {
      const { matches, level } = drawRound(t, n, rng);
      t.rounds.push({ number: n, matches });
      levels.push(level);
    }
    return levels;
  }

  it.each([1, 2, 3, 4, 5])('8 parties à 40 équipes sans même club ni revanche (graine %i)', (seed) => {
    const t = emptyTournament(40);
    expect(playAllRounds(t, seed).every((l) => l === 'strict')).toBe(true);
    for (const round of t.rounds) expect(validateRound(t, round)).toEqual([]);
  });

  it('nombre impair : un exempt par partie, jamais deux fois la même équipe', () => {
    const t = emptyTournament(39);
    playAllRounds(t, 7);
    const byes = t.rounds.map((r) => r.matches.filter((m) => m.teamB === null).map((m) => m.teamA));
    expect(byes.every((b) => b.length === 1)).toBe(true);
    expect(new Set(byes.flat()).size).toBe(8);
    for (const round of t.rounds) expect(validateRound(t, round)).toEqual([]);
  });

  it('l’exempt reçoit le score forfaitaire', () => {
    const t = emptyTournament(3);
    t.settings.roundCount = 1;
    playAllRounds(t, 1);
    const bye = t.rounds[0].matches.find((m) => m.teamB === null)!;
    const row = computeStandings(t).find((s) => s.team.id === bye.teamA)!;
    expect([row.pr, row.pc, row.pg]).toEqual([13, 7, 8]);
  });

  it('relâche les contraintes quand le tirage strict est impossible', () => {
    const t = createTournament();
    t.teams = parseTeamLines('VALCOMBE 1\nVALCOMBE 2');
    const { matches, level } = drawRound(t, 1, seeded(1));
    expect(level).toBe('same-club-allowed');
    expect(matches).toHaveLength(1);
  });

  it.each([1, 2, 3, 4, 5])('6 équipes d’un même secteur ne se rencontrent pas (graine %i)', (seed) => {
    const t = emptyTournament(40);
    t.teams.slice(10, 16).forEach((team) => (team.sector = 'Département voisin'));
    expect(playAllRounds(t, seed).every((l) => l === 'strict')).toBe(true);
    for (const round of t.rounds) expect(validateRound(t, round)).toEqual([]);
  });

  it('relâche le secteur avant les revanches', () => {
    const t = createTournament();
    t.teams = parseTeamLines('VALCOMBE\nMIRANDOL\nSERVIAC\nARGENTAL');
    const [a, b, c, d] = t.teams.map((x) => x.id);
    for (const team of [t.teams[0], t.teams[2], t.teams[3]]) team.sector = 'VOISIN';
    t.rounds = [{ number: 1, matches: [{ id: 'm1', teamA: a, teamB: b, scoreA: 13, scoreB: 5 }, { id: 'm2', teamA: c, teamB: d, scoreA: 13, scoreB: 5 }] }];
    const { matches, level } = drawRound(t, 2, seeded(1));
    expect(level).toBe('same-sector-allowed');
    expect(validateRound(t, { number: 2, matches }).map((i) => i.kind)).toEqual(['same-sector']);
  });

  it('relâche le secteur avant le club', () => {
    const t = createTournament();
    t.teams = parseTeamLines('VALCOMBE\nMIRANDOL');
    t.teams.forEach((team) => (team.sector = 'VOISIN'));
    expect(drawRound(t, 1, seeded(1)).level).toBe('same-sector-allowed');
  });

  it('signale les erreurs d’un tirage modifié à la main', () => {
    const t = tournament2025();
    const round = structuredClone(t.rounds[1]);
    // Équipes 1 et 2 (même club) l'une contre l'autre, alors qu'elles jouaient chacun ailleurs : doublons + même club.
    round.matches[0] = { ...round.matches[0], teamA: '1', teamB: '2' };
    const kinds = validateRound(t, round).map((i) => i.kind);
    expect(kinds).toContain('same-club');
    expect(kinds).toContain('duplicate');
    expect(kinds).toContain('missing');
  });

  it('détecte une revanche', () => {
    const t = tournament2025();
    const first = t.rounds[0].matches[0];
    const round = structuredClone(t.rounds[1]);
    round.matches = [{ ...round.matches[0], teamA: first.teamA, teamB: first.teamB }];
    expect(validateRound(t, round).map((i) => i.kind)).toContain('rematch');
    expect(meetings(t).size).toBe(160);
  });
});

describe('rencontres selon le classement', () => {
  /** 4 équipes classées A, B, C, D après une première partie A–D 13-0 et B–C 13-5. */
  function fourTeams(names = 'ALPHA\nBRAVO\nCHARLIE\nDELTA'): Tournament {
    const t = createTournament();
    t.teams = parseTeamLines(names);
    const [a, b, c, d] = t.teams.map((x) => x.id);
    t.rounds = [{ number: 1, matches: [{ id: 'm1', teamA: a, teamB: d, scoreA: 13, scoreB: 0 }, { id: 'm2', teamA: b, teamB: c, scoreA: 13, scoreB: 5 }] }];
    return t;
  }
  const names = (t: Tournament, matches: { teamA: string; teamB: string | null }[]) =>
    matches.map((m) => [m.teamA, m.teamB].map((id) => t.teams.find((x) => x.id === id)?.name ?? '-').join('–'));

  it('1er contre 2e, 3e contre 4e', () => {
    const t = fourTeams();
    const { matches, level } = drawRound(t, 2, seeded(1), 'ranking');
    expect(level).toBe('strict');
    expect(names(t, matches)).toEqual(['ALPHA–BRAVO', 'CHARLIE–DELTA']);
  });

  it('saute un adversaire du même club', () => {
    const t = fourTeams('VALCOMBE 1\nVALCOMBE 2\nCHARLIE\nDELTA');
    expect(names(t, drawRound(t, 2, seeded(1), 'ranking').matches)).toEqual(['VALCOMBE 1–CHARLIE', 'VALCOMBE 2–DELTA']);
  });

  it('saute un adversaire si les équipes restantes ne peuvent plus être appariées', () => {
    // 1er contre 2e laisserait CHARLIE 1 contre CHARLIE 2, du même club.
    const t = fourTeams('ALPHA\nBRAVO\nCHARLIE 1\nCHARLIE 2');
    const { matches, level } = drawRound(t, 2, seeded(1), 'ranking');
    expect(level).toBe('strict');
    expect(names(t, matches)).toEqual(['ALPHA–CHARLIE 1', 'BRAVO–CHARLIE 2']);
  });

  it('exempte la moins bien classée des équipes jamais exemptées', () => {
    const t = fourTeams('ALPHA\nBRAVO\nCHARLIE\nDELTA\nECHO');
    const [a, , , , e] = t.teams.map((x) => x.id);
    t.rounds[0].matches.push({ id: 'm3', teamA: e, teamB: null, scoreA: null, scoreB: null });
    // ECHO, exempte en partie 1 (13-7), est 3e ; DELTA est dernière.
    const { matches } = drawRound(t, 2, seeded(1), 'ranking');
    expect(names(t, matches)).toEqual(['ALPHA–BRAVO', 'ECHO–CHARLIE', 'DELTA–-']);
    expect(matches[0].teamA).toBe(a);
  });

  it('avant la première partie, l’ordre est tiré au sort', () => {
    const t = createTournament();
    t.teams = parseTeamLines(Array.from({ length: 20 }, (_, i) => `CLUB${i}`).join('\n'));
    const orders = [1, 2, 3].map((seed) => rankingOrder(t, 1, seeded(seed)).join());
    expect(new Set(orders).size).toBe(3);
  });

  it.each([1, 2, 3])('8 parties à 40 équipes sans même club ni revanche (graine %i)', (seed) => {
    const t = tournament2025();
    t.rounds = [];
    const rng = seeded(seed);
    for (let n = 1; n <= t.settings.roundCount; n++) {
      const { matches, level } = drawRound(t, n, rng, 'ranking');
      expect(level).toBe('strict');
      for (const m of matches) [m.scoreA, m.scoreB] = rng() < 0.5 ? [13, Math.floor(rng() * 13)] : [Math.floor(rng() * 13), 13];
      t.rounds.push({ number: n, matches });
      expect(validateRound(t, t.rounds[n - 1])).toEqual([]);
    }
  });

  it('la première rencontre oppose le 1er au mieux classé de ses adversaires possibles', () => {
    const t = tournament2025();
    t.rounds = t.rounds.slice(0, 4);
    const order = rankingOrder(t, 5, seeded(1));
    const { matches } = drawRound(t, 5, seeded(1), 'ranking');
    const met = meetings(t, 5);
    const teams = new Map(t.teams.map((x) => [x.id, x]));
    const first = order.find((id) => id !== order[0] && !sameClub(teams.get(order[0])!, teams.get(id)!) && !met.has([order[0], id].sort().join('|')));
    expect([matches[0].teamA, matches[0].teamB]).toEqual([order[0], first]);
  });
});

describe('équipes', () => {
  it('déduit le club du nom', () => {
    const teams = parseTeamLines('  MIRANDOL   3 \n\nSERVIAC\nSt. ORIEL DU PRÉ 2', 5);
    expect(teams.map((t) => [t.number, t.name, t.club])).toEqual([
      [5, 'MIRANDOL 3', 'MIRANDOL'],
      [6, 'SERVIAC', 'SERVIAC'],
      [7, 'St. ORIEL DU PRÉ 2', 'St. ORIEL DU PRÉ'],
    ]);
  });

  it('compare les clubs sans tenir compte des accents ni de la ponctuation', () => {
    const [a, b] = parseTeamLines('St. ORIEL DU PRÉ 1\nSt.ORIEL DU PRE 2');
    expect(sameClub(a, b)).toBe(true);
  });

  it('ignore le numéro d’équipe saisi par erreur dans le club', () => {
    const [a, b, c] = parseTeamLines('VERDALON 1\nVERDALON 2\nARGENTAL 1');
    a.club = 'VERDALON 1';
    b.club = 'Verdalon 2';
    expect(sameClub(a, b)).toBe(true);
    expect(sameClub(a, c)).toBe(false);
  });

  it('compare les secteurs sans tenir compte de la casse ni des accents ; secteur vide = aucun', () => {
    const [a, b, c, d] = parseTeamLines('VERDALON 1\nARGENTAL 1\nSERVIAC\nMIRANDOL');
    a.sector = 'Département 47';
    b.sector = 'DEPARTEMENT 47';
    c.sector = 'Département 32';
    expect(sameSector(a, b)).toBe(true);
    expect(sameSector(a, c)).toBe(false);
    expect(sameSector(d, { ...d, id: 'x' })).toBe(false);
  });
});

/** Parties qui s'enchaînent terrain par terrain (`syncRounds` décoché). */
describe('terrains', () => {
  /** 9 équipes : 4 rencontres et un exempt par partie, sur 2 terrains. */
  function drawn() {
    const t = createTournament();
    t.teams = parseTeamLines('A\nB\nC\nD\nE\nF\nG\nH\nI');
    t.settings.courtCount = 2;
    t.settings.syncRounds = false;
    const round = drawNext(t);
    return { t, round, playable: round.matches.filter((m) => m.teamB !== null), bye: round.matches.find((m) => m.teamB === null)! };
  }

  function drawNext(t: Tournament) {
    const number = t.rounds.length + 1;
    t.rounds.push({ number, matches: drawRound(t, number, seeded(number)).matches });
    assignCourts(t);
    return t.rounds[number - 1];
  }

  const score = (m: { scoreA: number | null; scoreB: number | null }) => ((m.scoreA = 13), (m.scoreB = 7));
  const courts = (round: Round) => round.matches.filter((m) => m.teamB !== null).map((m) => m.court);

  it('au tirage, les premières rencontres reçoivent les terrains, les autres attendent', () => {
    const { playable, bye } = drawn();
    expect(playable.map((m) => m.court)).toEqual([1, 2, null, null]);
    expect(bye.court).toBeNull();
  });

  it('un score saisi libère le terrain pour la rencontre suivante', () => {
    const { t, playable } = drawn();
    score(playable[1]);
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, 2, null]);
    score(playable[0]);
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, 2, 1]);
    expect(freeCourts(t, 1)).toEqual([]);
  });

  it('un score incomplet ne libère pas le terrain', () => {
    const { t, playable } = drawn();
    playable[0].scoreA = 13;
    assignCourts(t);
    expect(playable[2].court).toBeNull();
  });

  it('terrain donné à la main : la rencontre qui l’occupait est terminée', () => {
    const { t, round, playable } = drawn();
    setCourt(t, playable[3], 1);
    expect(playable[0].courtFreed).toBe(true);
    // Le score de la première rencontre arrive ensuite : aucun terrain ne se libère.
    score(playable[0]);
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, null, 1]);
    expect(courtConflicts(t, round)).toEqual([]);
  });

  it('corriger le terrain d’une rencontre terminée ne libère personne', () => {
    const { t, playable } = drawn();
    score(playable[0]);
    setCourt(t, playable[0], 2);
    expect(playable[1].courtFreed).toBeUndefined();
  });

  it('plus de terrains : les rencontres en attente en profitent', () => {
    const { t, playable } = drawn();
    t.settings.courtCount = 3;
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, 3, null]);
  });

  it('score effacé après réattribution : conflit signalé', () => {
    const { t, round, playable } = drawn();
    score(playable[0]);
    assignCourts(t);
    playable[0].scoreA = null;
    expect(courtConflicts(t, round)).toEqual([1]);
  });

  describe('parties qui se chevauchent', () => {
    /** Partie 1 sur 4 terrains, deux rencontres terminées, puis tirage de la partie 2. */
    function overlapping() {
      const { t, round: r1, playable } = drawn();
      t.settings.courtCount = 4;
      assignCourts(t);
      score(playable[0]);
      score(playable[1]);
      const r2 = drawNext(t);
      return { t, r1, r2, done: new Set([playable[0], playable[1]].flatMap((m) => [m.teamA, m.teamB])) };
    }

    it('la partie suivante ne prend que les terrains libérés', () => {
      const { t, r1, r2 } = overlapping();
      expect(courts(r1)).toEqual([1, 2, 3, 4]);
      const used = courts(r2).filter((c) => c !== null);
      expect(used.every((c) => c === 1 || c === 2)).toBe(true);
      expect(freeCourts(t, 2).length).toBe(2 - used.length);
    });

    it('une rencontre attend que ses deux équipes aient fini la partie précédente', () => {
      const { t, r1, r2, done } = overlapping();
      done.add(r1.matches.find((m) => m.teamB === null)!.teamA); // l'exempte n'a pas joué
      for (const m of r2.matches.filter((x) => x.teamB !== null)) {
        expect(teamsReady(t, r2, m)).toBe(done.has(m.teamA) && done.has(m.teamB!));
        if (!teamsReady(t, r2, m)) expect(m.court).toBeNull();
      }
    });

    it('un score de la partie 1 libère son terrain et rend prêtes ses équipes', () => {
      const { t, r1, r2 } = overlapping();
      for (const m of r1.matches) if (m.teamB !== null && m.scoreA === null) score(m);
      assignCourts(t);
      expect(r2.matches.filter((m) => m.teamB !== null).every((m) => m.court !== null)).toBe(true);
      expect(new Set(courts(r2)).size).toBe(4);
    });

    it('les rencontres en attente de la partie précédente passent avant la suivante', () => {
      const t = createTournament();
      t.settings.syncRounds = false;
      t.teams = parseTeamLines('A\nB\nC\nD\nE\nF');
      t.settings.courtCount = 1;
      const [a, b, c, d, e, f] = t.teams.map((x) => x.id);
      const match = (teamA: string, teamB: string, court: number | null = null) => ({ id: teamA + teamB, teamA, teamB, scoreA: null, scoreB: null, court });
      t.rounds = [
        { number: 1, matches: [match(a, b, 1), match(c, d), match(e, f)] },
        { number: 2, matches: [match(a, b)] }, // A et B seront prêtes, mais C-D attend depuis la partie 1
      ];
      score(t.rounds[0].matches[0]);
      assignCourts(t);
      expect(t.rounds[0].matches[1].court).toBe(1);
      expect(t.rounds[1].matches[0].court).toBeNull();
    });
  });

  it('terrain donné à la main : le terrain quitté va à une rencontre en attente', () => {
    const { t, playable } = drawn();
    t.settings.courtCount = 3;
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, 3, null]);
    setCourt(t, playable[2], 1);
    assignCourts(t);
    // La rencontre 1 est considérée comme terminée ; le terrain 3 passe à la rencontre en attente.
    expect(playable.map((m) => m.court)).toEqual([1, 2, 1, 3]);
  });

  it('moins de terrains : les rencontres en cours finissent, le terrain retiré n’est plus donné', () => {
    const { t, round, playable } = drawn();
    t.settings.courtCount = 1;
    assignCourts(t);
    expect(closedCourtsInUse(t, round)).toEqual([2]);
    score(playable[1]);
    assignCourts(t);
    expect(playable.map((m) => m.court)).toEqual([1, 2, null, null]);
    score(playable[0]);
    assignCourts(t);
    expect(playable[2].court).toBe(1);
  });

  describe('terrains neutralisés', () => {
    it('pendant tout le tournoi : jamais attribués', () => {
      const t = createTournament();
      t.settings.syncRounds = false;
      t.teams = parseTeamLines('A\nB\nC\nD\nE\nF\nG\nH');
      t.settings.courtCount = 4;
      t.settings.closedCourts = [{ courts: [1, 3], fromRound: 1 }];
      t.rounds.push({ number: 1, matches: drawRound(t, 1, seeded(1)).matches });
      assignCourts(t);
      expect(courts(t.rounds[0])).toEqual([2, 4, null, null]);
      expect(freeCourts(t, 1)).toEqual([]);
    });

    it('neutralisation après coup : la rencontre en cours finit, puis le terrain n’est plus donné', () => {
      const { t, round, playable } = drawn();
      t.settings.closedCourts = [{ courts: [1], fromRound: 1 }];
      assignCourts(t);
      expect(playable[0].court).toBe(1);
      expect(closedCourtsInUse(t, round)).toEqual([1]);
      score(playable[0]);
      assignCourts(t);
      expect(playable.map((m) => m.court)).toEqual([1, 2, null, null]);
      score(playable[1]);
      assignCourts(t);
      expect(playable[2].court).toBe(2);
    });

    it('à partir d’une partie : encore donnés aux rencontres des parties précédentes', () => {
      const t = createTournament();
      t.settings.syncRounds = false;
      t.teams = parseTeamLines('A\nB\nC\nD\nE\nF');
      t.settings.courtCount = 2;
      t.settings.closedCourts = [{ courts: [1], fromRound: 2 }];
      const [a, b, c, d, e, f] = t.teams.map((x) => x.id);
      const match = (teamA: string, teamB: string, court: number | null = null) => ({ id: teamA + teamB, teamA, teamB, scoreA: null, scoreB: null, court });
      t.rounds = [
        { number: 1, matches: [match(a, b, 1), match(c, d, 2), match(e, f)] },
        { number: 2, matches: [match(a, c), match(b, d)] },
      ];
      score(t.rounds[0].matches[0]);
      assignCourts(t);
      // E-F (partie 1) prend le terrain 1, neutralisé seulement à partir de la partie 2.
      expect(t.rounds[0].matches[2].court).toBe(1);
      score(t.rounds[0].matches[1]);
      score(t.rounds[0].matches[2]);
      assignCourts(t);
      // Partie 2 : seul le terrain 2 reste ouvert.
      expect(courts(t.rounds[1])).toEqual([2, null]);
      expect(freeCourts(t, 1)).toEqual([1]);
      expect(freeCourts(t, 2)).toEqual([]);
    });

    it('de la partie n1 à n2 : le terrain revient ensuite, même si la partie précédente manque de terrains', () => {
      const t = createTournament();
      t.settings.syncRounds = false;
      t.teams = parseTeamLines('A\nB\nC\nD\nE\nF\nG\nH');
      t.settings.courtCount = 2;
      t.settings.closedCourts = [{ courts: [2], fromRound: 1, toRound: 1 }];
      const [a, b, c, d, e, f, g, h] = t.teams.map((x) => x.id);
      const match = (teamA: string, teamB: string) => ({ id: teamA + teamB, teamA, teamB, scoreA: null, scoreB: null, court: null });
      t.rounds = [
        { number: 1, matches: [match(a, b), match(c, d)] },
        { number: 2, matches: [match(e, f), match(g, h)] },
      ];
      assignCourts(t);
      // Partie 1 : seul le terrain 1 ; C-D attend, mais E-F (partie 2) prend le terrain 2, rouvert.
      expect(courts(t.rounds[0])).toEqual([1, null]);
      expect(courts(t.rounds[1])).toEqual([2, null]);
      expect(isCourtOpen(t.settings, 2, 1)).toBe(false);
      expect(isCourtOpen(t.settings, 2, 2)).toBe(true);
      expect(courtBoard(t)[1]).toMatchObject({ open: true, closure: null });
      t.settings.closedCourts = [{ courts: [2], fromRound: 2, toRound: 3 }];
      expect(courtBoard(t)[1]).toMatchObject({ open: false, closure: { fromRound: 2, toRound: 3 } });
    });

    it('neutralisation retirée : le terrain revient aux rencontres en attente', () => {
      const { t, playable } = drawn();
      t.settings.courtCount = 3;
      t.settings.closedCourts = [{ courts: [3], fromRound: 1 }];
      assignCourts(t);
      expect(playable.map((m) => m.court)).toEqual([1, 2, null, null]);
      t.settings.closedCourts = [];
      assignCourts(t);
      expect(playable.map((m) => m.court)).toEqual([1, 2, 3, null]);
    });

    it('les numéros neutralisés sont sautés', () => {
      const { t, round, playable } = drawn();
      for (const m of round.matches) m.court = null;
      t.settings.courtCount = 6;
      t.settings.closedCourts = [{ courts: [2, 3], fromRound: 1 }];
      assignCourts(t);
      expect(playable.map((m) => m.court)).toEqual([1, 4, 5, 6]);
    });

    it('tableau des terrains : rencontres en cours et neutralisations vues depuis la dernière partie', () => {
      const { t, playable } = drawn();
      t.settings.courtCount = 4;
      t.settings.closedCourts = [{ courts: [1], fromRound: 1 }, { courts: [4], fromRound: 3 }];
      const board = courtBoard(t);
      expect(board.map((c) => c.court)).toEqual([1, 2, 3, 4]);
      // Le terrain 1, neutralisé après coup, est encore occupé par sa rencontre.
      expect(board[0]).toMatchObject({ open: false, closure: { fromRound: 1 }, playing: [{ match: playable[0], round: 1 }] });
      expect(board[2]).toMatchObject({ open: true, closure: null, playing: [] });
      expect(board[3]).toMatchObject({ open: true, closure: { fromRound: 3 } });
      t.settings.courtCount = 1;
      t.settings.closedCourts = [];
      // Terrain 2 retiré mais encore occupé : affiché ; terrains 3 et 4 : plus affichés.
      expect(courtBoard(t).map((c) => [c.court, c.open])).toEqual([[1, true], [2, false]]);
    });

    it('saisie des numéros', () => {
      expect(parseCourtList('9, 4 ;12 - 14  4 x 0 120')).toEqual([4, 9, 12, 13, 14]);
      expect(parseCourtList('14-12')).toEqual([12, 13, 14]);
      expect(parseCourtList('')).toEqual([]);
      expect(formatCourtList([14, 4, 12, 13, 9, 10])).toBe('4, 9, 10, 12-14');
    });
  });

  it('anciennes sauvegardes : l’ordre des rencontres donne le terrain', () => {
    const t = tournament2025();
    const json = JSON.stringify(t);
    expect(json).not.toContain('"court"');
    const loaded = parseTournament(json);
    expect(loaded.rounds[0].matches.slice(0, 3).map((m) => m.court)).toEqual([1, 2, 3]);
    migrateCourts(loaded.rounds); // sans effet la deuxième fois
    expect(loaded.rounds[0].matches[2].court).toBe(3);
  });

  it('anciennes sauvegardes sans nombre de terrains : au moins 30, et assez pour les terrains donnés', () => {
    const { t } = drawn();
    const withoutCount = () => JSON.stringify({ ...t, settings: { ...t.settings, courtCount: null } });
    expect(parseTournament(withoutCount()).settings.courtCount).toBe(30);
    t.rounds[0].matches[0].court = 42;
    expect(parseTournament(withoutCount()).settings.courtCount).toBe(42);
    expect(createTournament().settings.courtCount).toBe(30);
  });
});

describe('parties synchronisées', () => {
  /** 8 équipes, 3 terrains : 4 rencontres par partie, la partie 2 tirée pendant la partie 1. */
  function twoRounds() {
    const t = createTournament();
    t.teams = parseTeamLines('A\nB\nC\nD\nE\nF\nG\nH');
    t.settings.courtCount = 3;
    for (const number of [1, 2]) {
      t.rounds.push({ number, matches: drawRound(t, number, seeded(number)).matches });
      assignCourts(t);
    }
    const [r1, r2] = t.rounds;
    return { t, r1, r2 };
  }

  const score = (m: { scoreA: number | null; scoreB: number | null }) => ((m.scoreA = 13), (m.scoreB = 7));
  const courts = (round: Round) => round.matches.map((m) => m.court);

  it('cochée par défaut', () => {
    expect(createTournament().settings.syncRounds).toBe(true);
  });

  it('terrains donnés dès le tirage, même si la partie précédente est en cours', () => {
    const { t, r1, r2 } = twoRounds();
    expect(courts(r1)).toEqual([1, 2, 3, null]);
    expect(courts(r2)).toEqual([1, 2, 3, null]);
    expect(courtConflicts(t, r2)).toEqual([]);
    expect(freeCourts(t, 2)).toEqual([]);
  });

  it('pas assez de terrains : la rencontre attend un terrain libéré dans sa partie', () => {
    const { t, r1, r2 } = twoRounds();
    score(r2.matches[1]);
    assignCourts(t);
    expect(r2.matches[3].court).toBe(2);
    // Un score de la partie 1 ne libère rien pour la partie 2.
    score(r1.matches[0]);
    assignCourts(t);
    expect(r1.matches[3].court).toBe(1);
  });

  it('terrain donné à la main : seule une rencontre de la même partie est considérée comme terminée', () => {
    const { t, r1, r2 } = twoRounds();
    expect(displacedBy(t, r2.matches[3], 1)).toEqual([r2.matches[0]]);
    setCourt(t, r2.matches[3], 1);
    expect(r1.matches[0].courtFreed).toBeUndefined();
  });

  it('tableau des terrains partie par partie : rencontres jouées et en cours de cette partie', () => {
    const { t, r1, r2 } = twoRounds();
    expect(courtBoard(t)[0]).toMatchObject({ conflict: false, playing: [{ match: r1.matches[0], round: 1 }, { match: r2.matches[0], round: 2 }] });
    score(r1.matches[0]);
    assignCourts(t);
    const board = courtBoard(t, 1);
    // Terrain 1 : la rencontre jouée, puis celle qui attendait un terrain dans la partie 1.
    expect(board[0]).toMatchObject({ played: [r1.matches[0]], playing: [{ match: r1.matches[3], round: 1 }], conflict: false });
    expect(courtBoard(t, 2)[0]).toMatchObject({ played: [], playing: [{ match: r2.matches[0], round: 2 }] });
  });

  it('décochée : les rencontres de la partie suivante rendent les terrains encore occupés', () => {
    const { t, r1, r2 } = twoRounds();
    score(r1.matches[0]);
    score(r1.matches[1]);
    setSyncRounds(t, false);
    // La rencontre en attente de la partie 1 passe avant la partie 2 ; en partie 2, seules les rencontres prêtes ont un terrain.
    expect(r1.matches[3].court).toBe(1);
    expect(r2.matches.filter((m) => m.court != null).every((m) => teamsReady(t, r2, m))).toBe(true);
    expect(courtBoard(t).every((c) => !c.conflict)).toBe(true);
    setSyncRounds(t, true);
    expect(courts(r2).filter((c) => c !== null).sort()).toEqual([1, 2, 3]);
  });
});

describe('liste des tournois', () => {
  it("indique l'avancement", () => {
    const t = tournament2025();
    expect(progressLabel(t)).toBe('Terminé');
    t.rounds[4].matches[0].scoreA = null;
    expect(progressLabel(t)).toBe('Partie 5 sur 8');
    t.rounds = t.rounds.slice(0, 3);
    expect(progressLabel(t)).toBe('Partie 3 sur 8');
    t.rounds = [];
    expect(progressLabel(t)).toBe('Pas commencé');
  });

  it('duplique les équipes et les réglages, sans les parties ni lien avec la source', () => {
    const source = tournament2025();
    source.settings.courtCount = 12;
    const copy = duplicateTournament(source, '12 Heures 2026', '2026-08-01');
    expect(copy).toMatchObject({ name: '12 Heures 2026', date: '2026-08-01', rounds: [], teams: source.teams, settings: source.settings });
    expect(copy.id).not.toBe(source.id);
    copy.teams[0].name = 'AUTRE';
    expect(source.teams[0].name).not.toBe('AUTRE');
  });
});
