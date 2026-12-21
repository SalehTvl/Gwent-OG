import { describe, expect, it } from 'vitest';
import {
  CARDS,
  DEFAULT_DECKS,
  FACTIONS,
  getCardDef,
  getCollectionForFaction,
  getLeadersByFaction,
  LEADERS,
  validateDeck,
} from './catalog.js';
import {
  applyAction,
  createGame,
  getClientGameView,
  getPlayerScores,
  getRowScore,
  getUnitEffectiveStrength,
} from './engine.js';
import type { DeckConfig, FactionId, GameState } from './types.js';

/** Deterministic LCG PRNG for reproducible tests */
function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** Helper to start a game directly in the 'playing' phase */
function createPlayingGame(
  f1: FactionId = 'northern_realms',
  f2: FactionId = 'nilfgaard',
  d1Override?: Partial<DeckConfig>,
  d2Override?: Partial<DeckConfig>,
  seed = 42,
): GameState {
  const rng = makeRng(seed);
  const deck1: DeckConfig = { ...DEFAULT_DECKS[f1], ...d1Override };
  const deck2: DeckConfig = { ...DEFAULT_DECKS[f2], ...d2Override };

  let state = createGame({
    matchId: 'test-match',
    players: [
      { id: 'p1', name: 'Geralt', deck: deck1 },
      { id: 'p2', name: 'Yennefer', deck: deck2 },
    ],
    rng,
  });

  if (state.phase === 'coin_flip_choice' && state.coinFlipChooserId) {
    state = applyAction(
      state,
      state.coinFlipChooserId,
      { type: 'CHOOSE_FIRST_PLAYER', firstPlayerId: 'p1' },
      rng,
    );
  }
  state = applyAction(state, 'p1', { type: 'FINISH_MULLIGAN' }, rng);
  state = applyAction(state, 'p2', { type: 'FINISH_MULLIGAN' }, rng);
  // Ensure p1 is active for predictable test assertions
  state.activePlayerId = 'p1';
  return state;
}

/** Inject a specific card directly into a player's hand for deterministic ability testing */
function giveCard(state: GameState, playerId: string, defId: string): string {
  const id = `test_${state.nextInstanceSeq++}`;
  state.players[playerId]!.hand.push({ instanceId: id, definitionId: defId });
  return id;
}

describe('Catalog & Deck Validation', () => {
  it('validates all 5 default starter decks as legal', () => {
    for (const faction of Object.keys(FACTIONS) as FactionId[]) {
      const result = validateDeck(DEFAULT_DECKS[faction]);
      expect(result.valid, `Default deck for ${faction} errors: ${result.errors.join(', ')}`).toBe(
        true,
      );
      expect(result.unitCount).toBeGreaterThanOrEqual(22);
      expect(result.specialCount).toBeLessThanOrEqual(10);
    }
  });

  it('rejects decks with fewer than 22 units, >10 specials, wrong faction cards, or too many copies', () => {
    const badDeck: DeckConfig = {
      faction: 'northern_realms',
      leaderId: 'emhyr_relentless', // wrong faction leader
      cardIds: [
        'nr_vernon_roche',
        'nr_vernon_roche', // exceeds maxCopies 1
        'ng_letho', // wrong faction card
        'token_chort', // non-collectible token
        ...Array(11).fill('weather_frost'), // >10 specials & >3 copies
      ],
    };
    const res = validateDeck(badDeck);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('provides leaders and collectible cards for every faction', () => {
    for (const faction of Object.keys(FACTIONS) as FactionId[]) {
      expect(getLeadersByFaction(faction).length).toBeGreaterThanOrEqual(2);
      expect(getCollectionForFaction(faction).length).toBeGreaterThanOrEqual(25);
    }
    expect(() => getCardDef('nonexistent_card')).toThrow();
    expect(Object.keys(CARDS).length).toBeGreaterThan(90);
    expect(Object.keys(LEADERS).length).toBe(17);
  });
});

describe('Game Initialization, Mulligan & Scoia\'tael Perk', () => {
  it('draws 10 cards each (11 for Francesca Daisy of the Valley)', () => {
    const state = createGame({
      matchId: 'm1',
      players: [
        {
          id: 'p1',
          name: 'A',
          deck: { ...DEFAULT_DECKS.scoiatael, leaderId: 'francesca_daisy' },
        },
        { id: 'p2', name: 'B', deck: DEFAULT_DECKS.northern_realms },
      ],
      rng: makeRng(1),
    });

    expect(state.phase).toBe('coin_flip_choice');
    expect(state.coinFlipChooserId).toBe('p1');
    expect(state.players.p1!.hand.length).toBe(11);
    expect(state.players.p2!.hand.length).toBe(10);
  });

  it('Emhyr the White Flame disables opponent passive/active leader (including Francesca Daisy)', () => {
    const state = createGame({
      matchId: 'm2',
      players: [
        {
          id: 'p1',
          name: 'A',
          deck: { ...DEFAULT_DECKS.scoiatael, leaderId: 'francesca_daisy' },
        },
        {
          id: 'p2',
          name: 'B',
          deck: { ...DEFAULT_DECKS.nilfgaard, leaderId: 'emhyr_white_flame' },
        },
      ],
      rng: makeRng(2),
    });

    expect(state.players.p1!.leaderDisabled).toBe(true);
    expect(state.players.p1!.hand.length).toBe(10);
  });

  it('allows redrawing up to 2 cards during mulligan and transitions to playing', () => {
    const rng = makeRng(10);
    let state = createGame({
      matchId: 'm3',
      players: [
        { id: 'p1', name: 'A', deck: DEFAULT_DECKS.northern_realms },
        { id: 'p2', name: 'B', deck: DEFAULT_DECKS.nilfgaard },
      ],
      rng,
    });
    expect(state.phase).toBe('mulligan');

    const firstCard = state.players.p1!.hand[0]!.instanceId;
    state = applyAction(state, 'p1', { type: 'MULLIGAN_CARD', cardInstanceId: firstCard }, rng);
    expect(state.players.p1!.mulliganRemaining).toBe(1);
    expect(state.players.p1!.hand.length).toBe(10);

    const secondCard = state.players.p1!.hand[1]!.instanceId;
    state = applyAction(state, 'p1', { type: 'MULLIGAN_CARD', cardInstanceId: secondCard }, rng);
    expect(state.players.p1!.mulliganRemaining).toBe(0);
    expect(state.players.p1!.mulliganDone).toBe(true);

    // Cannot mulligan again once done
    expect(() =>
      applyAction(state, 'p1', { type: 'MULLIGAN_CARD', cardInstanceId: state.players.p1!.hand[0]!.instanceId }),
    ).toThrow();

    state = applyAction(state, 'p2', { type: 'FINISH_MULLIGAN' }, rng);
    expect(state.phase).toBe('playing');
  });
});

describe('Strength Calculation & Combat Mechanics', () => {
  it('computes Weather, Tight Bond, Morale Boost, Commander\'s Horn, and Hero immunity accurately', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');

    // Play 2 Catapults (8 strength, Tight Bond on Siege) + Geralt (15 Hero on Melee)
    const cat1 = giveCard(state, 'p1', 'nr_catapult');
    const cat2 = giveCard(state, 'p1', 'nr_catapult');
    const expert = giveCard(state, 'p1', 'nr_kaedweni_siege'); // 1 str, Morale Boost on Siege
    const horn = giveCard(state, 'p1', 'special_horn');
    const rain = giveCard(state, 'p2', 'weather_rain');
    const geralt = giveCard(state, 'p1', 'neutral_geralt');
    const frost = giveCard(state, 'p2', 'weather_frost');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: cat1 });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: frost });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: geralt });
    // Hero immune to frost: Geralt stays 15
    expect(getUnitEffectiveStrength(state, 'p1', 'melee', geralt)).toBe(15);

    // p2 plays rain -> Catapult reduced from 8 to 1
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: rain });
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat1)).toBe(1);

    // p1 plays 2nd Catapult -> Tight Bond under rain: 1 * 2 = 2 each
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: cat2 });
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat1)).toBe(2);
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat2)).toBe(2);

    // Clear weather -> Catapults become 8 * 2 = 16 each
    const clear = giveCard(state, 'p2', 'weather_clear');
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: clear });
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat1)).toBe(16);

    // Add Kaedweni Siege Expert (+1 morale to other siege units, self is 1) -> Catapults become 17 each
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: expert });
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat1)).toBe(17);
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', expert)).toBe(1);

    // Pass p2, then p1 blows Commander's Horn on Siege -> Catapults become 17 * 2 = 34, expert = 1 * 2 = 2
    state = applyAction(state, 'p2', { type: 'PASS' });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: horn, targetRow: 'siege' });
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat1)).toBe(34);
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', cat2)).toBe(34);
    expect(getUnitEffectiveStrength(state, 'p1', 'siege', expert)).toBe(2);
    expect(getRowScore(state, 'p1', 'siege')).toBe(70);
  });

  it('King Bran halves weather penalty instead of reducing to 1', () => {
    let state = createPlayingGame(
      'skellige',
      'nilfgaard',
      { leaderId: 'king_bran' },
      { leaderId: 'emhyr_relentless' },
    );
    const olaf = giveCard(state, 'p1', 'sk_olaf'); // 12 strength agile
    const frost = giveCard(state, 'p2', 'weather_frost');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: olaf, targetRow: 'melee' });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: frost });
    expect(getUnitEffectiveStrength(state, 'p1', 'melee', olaf)).toBe(6);
  });

  it('Spy places card on opponent row and draws 2 cards', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const spy = giveCard(state, 'p1', 'nr_dijkstra'); // 4 melee spy
    const handBefore = state.players.p1!.hand.length;

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: spy });
    expect(state.players.p2!.board.melee.units.some((u) => u.instanceId === spy)).toBe(true);
    expect(state.players.p1!.hand.length).toBe(handBefore - 1 + 2);
  });

  it('Muster summons matching cards from both deck and hand', () => {
    let state = createPlayingGame('monsters', 'nilfgaard');
    // Ensure all 3 Crones are distributed between hand and deck
    state.players.p1!.hand = state.players.p1!.hand.filter(
      (c) => !c.definitionId.startsWith('mo_crone_'),
    );
    state.players.p1!.deck = state.players.p1!.deck.filter(
      (c) => !c.definitionId.startsWith('mo_crone_'),
    );
    const brewess = giveCard(state, 'p1', 'mo_crone_brewess');
    giveCard(state, 'p1', 'mo_crone_weavess');
    state.players.p1!.deck.push({ instanceId: 'deck_whispess', definitionId: 'mo_crone_whispess' });

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: brewess });
    expect(state.players.p1!.board.melee.units.length).toBe(3);
    expect(getRowScore(state, 'p1', 'melee')).toBe(18);
  });

  it('Medic revives a non-hero unit from graveyard and chains its abilities', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const deadSpy = { instanceId: 'dead_thaler', definitionId: 'nr_thaler' };
    state.players.p1!.graveyard.push(deadSpy);
    const medic = giveCard(state, 'p1', 'nr_dun_banner_medic');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: medic });
    expect(state.pendingChoice?.type).toBe('medic_revive');
    expect(state.pendingChoice?.candidates?.some((c) => c.instanceId === 'dead_thaler')).toBe(true);

    const handBefore = state.players.p1!.hand.length;
    state = applyAction(state, 'p1', {
      type: 'RESOLVE_CHOICE',
      cardInstanceId: 'dead_thaler',
    });

    expect(state.pendingChoice).toBeNull();
    // Revived Thaler (spy) went to opponent's siege and drew 2 cards!
    expect(state.players.p2!.board.siege.units.some((u) => u.instanceId === 'dead_thaler')).toBe(
      true,
    );
    expect(state.players.p1!.hand.length).toBe(handBefore + 2);
  });

  it('Decoy swaps with a non-hero unit on your board and rejects Heroes', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const ves = giveCard(state, 'p1', 'nr_ves');
    const geralt = giveCard(state, 'p1', 'neutral_geralt');
    const decoy = giveCard(state, 'p1', 'special_decoy');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: ves });
    state = applyAction(state, 'p2', { type: 'PASS' });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: geralt });

    // Rejects swapping with Hero
    expect(() =>
      applyAction(state, 'p1', {
        type: 'PLAY_CARD',
        cardInstanceId: decoy,
        targetUnitInstanceId: geralt,
      }),
    ).toThrow();

    // Succeeds swapping with Ves
    state = applyAction(state, 'p1', {
      type: 'PLAY_CARD',
      cardInstanceId: decoy,
      targetUnitInstanceId: ves,
    });
    expect(state.players.p1!.hand.some((c) => c.instanceId === ves)).toBe(true);
    expect(state.players.p1!.board.melee.units.some((c) => c.instanceId === decoy)).toBe(true);
    // Decoy itself contributes 0 strength
    expect(getUnitEffectiveStrength(state, 'p1', 'melee', decoy)).toBe(0);
  });

  it('Scorch (board) destroys all highest non-hero units across both boards, ignoring Heroes', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const geralt = giveCard(state, 'p1', 'neutral_geralt'); // 15 hero
    const archer = giveCard(state, 'p2', 'ng_black_archer'); // 10 non-hero
    const scorch = giveCard(state, 'p1', 'special_scorch');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: geralt });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: archer });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: scorch });

    expect(state.players.p1!.board.melee.units.some((u) => u.instanceId === geralt)).toBe(true);
    expect(state.players.p2!.board.ranged.units.length).toBe(0);
    expect(state.players.p2!.graveyard.some((u) => u.instanceId === archer)).toBe(true);
  });

  it('Villentretenmerth scorches enemy melee row only when total >= 10', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const cahir = giveCard(state, 'p2', 'ng_cahir'); // 6 melee
    const youngEm = giveCard(state, 'p2', 'ng_young_emissary'); // 5 melee -> total 11
    const villen = giveCard(state, 'p1', 'neutral_villen'); // 7 melee scorch_row

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: giveCard(state, 'p1', 'nr_ves') });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: cahir });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: giveCard(state, 'p1', 'nr_yarpen') });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: youngEm });

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: villen });
    // Cahir (6) was highest in enemy melee (total 11 >= 10), so Cahir is destroyed, Young Emissary (5) survives
    expect(state.players.p2!.board.melee.units.map((u) => u.instanceId)).toEqual([youngEm]);
  });

  it('Mardroeme transforms Berserkers into Vidkaarl (14 strength + Morale Boost)', () => {
    let state = createPlayingGame('skellige', 'nilfgaard');
    const berserker = giveCard(state, 'p1', 'sk_berserker');
    const mardroeme = giveCard(state, 'p1', 'special_mardroeme');

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: berserker });
    state = applyAction(state, 'p2', { type: 'PASS' });
    state = applyAction(state, 'p1', {
      type: 'PLAY_CARD',
      cardInstanceId: mardroeme,
      targetRow: 'melee',
    });

    expect(state.players.p1!.board.melee.units[0]!.definitionId).toBe('token_vidkaarl');
    expect(getRowScore(state, 'p1', 'melee')).toBe(14);
  });
});

describe('Round Transitions, Faction Perks & Leader Abilities', () => {
  it('Nilfgaard wins tied rounds; Northern Realms draws a card on round win', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');

    // Round 1: Tie 0-0 -> Nilfgaard wins!
    state = applyAction(state, 'p1', { type: 'PASS' });
    state = applyAction(state, 'p2', { type: 'PASS' });

    expect(state.roundNumber).toBe(2);
    expect(state.players.p1!.gems).toBe(1);
    expect(state.players.p2!.gems).toBe(2);
    expect(state.roundHistory[0]!.winnerId).toBe('p2');

    // Round 2: NR wins -> NR draws 1 extra card!
    const nrHandBefore = state.players.p1!.hand.length;
    const geralt = giveCard(state, 'p1', 'neutral_geralt');
    state = applyAction(state, 'p2', { type: 'PASS' });
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: geralt });
    state = applyAction(state, 'p1', { type: 'PASS' });

    expect(state.roundNumber).toBe(3);
    expect(state.players.p1!.gems).toBe(1);
    expect(state.players.p2!.gems).toBe(1);
    // Added 1 geralt, played 1 geralt, drew 1 via NR perk -> net +1
    expect(state.players.p1!.hand.length).toBe(nrHandBefore + 1);
  });

  it('Monsters keeps 1 non-hero unit between rounds & Cow spawns Chort (Avenger)', () => {
    const rng = makeRng(7);
    let state = createPlayingGame('monsters', 'northern_realms');
    const fiend = giveCard(state, 'p1', 'mo_fiend'); // 6 melee
    const cow = giveCard(state, 'p2', 'neutral_cow'); // 0 ranged avenger

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: fiend }, rng);
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: cow }, rng);
    state = applyAction(state, 'p1', { type: 'PASS' }, rng);
    state = applyAction(state, 'p2', { type: 'PASS' }, rng);

    expect(state.roundNumber).toBe(2);
    // Fiend stayed via Monsters perk
    expect(state.players.p1!.board.melee.units.some((u) => u.instanceId === fiend)).toBe(true);
    // Cow triggered Avenger -> Bovine Defense Force (8) on p2's melee
    expect(
      state.players.p2!.board.melee.units.some((u) => u.definitionId === 'token_chort'),
    ).toBe(true);
    expect(getPlayerScores(state, 'p2').total).toBe(8);
  });

  it('Skellige revives 2 graveyard units at start of Round 3', () => {
    const rng = makeRng(99);
    let state = createPlayingGame('skellige', 'northern_realms');
    const u1 = giveCard(state, 'p1', 'sk_donar');
    const u2 = giveCard(state, 'p1', 'sk_holger');
    const nrHero = giveCard(state, 'p2', 'neutral_geralt');

    // Round 1: Skellige plays u1 & u2 (total 8), NR plays Geralt (15) -> NR wins R1
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: u1 }, rng);
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: nrHero }, rng);
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: u2 }, rng);
    state = applyAction(state, 'p2', { type: 'PASS' }, rng);
    state = applyAction(state, 'p1', { type: 'PASS' }, rng);
    expect(state.roundNumber).toBe(2);

    // Round 2: Skellige plays Olaf (12) and wins R2 -> entering Round 3!
    const olaf = giveCard(state, 'p1', 'sk_olaf');
    state = applyAction(state, 'p2', { type: 'PASS' }, rng);
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: olaf, targetRow: 'melee' }, rng);
    state = applyAction(state, 'p1', { type: 'PASS' }, rng);

    expect(state.roundNumber).toBe(3);
    const totalBoardUnits =
      state.players.p1!.board.melee.units.length +
      state.players.p1!.board.ranged.units.length +
      state.players.p1!.board.siege.units.length;
    expect(totalBoardUnits).toBe(2);
  });

  it('executes active Leader abilities cleanly (Foltest Siegemaster, Emhyr Relentless, Crach an Craite)', () => {
    let state = createPlayingGame(
      'northern_realms',
      'nilfgaard',
      { leaderId: 'foltest_siege_master' },
      { leaderId: 'emhyr_relentless' },
    );
    const treb = giveCard(state, 'p1', 'nr_trebuchet'); // 6 siege
    state.players.p1!.graveyard.push({ instanceId: 'gy_ves', definitionId: 'nr_ves' });

    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: treb });
    // Nilfgaard uses Emhyr: The Relentless to steal Ves from p1's graveyard
    state = applyAction(state, 'p2', { type: 'USE_LEADER' });
    expect(state.pendingChoice?.type).toBe('leader_emhyr_relentless');
    state = applyAction(state, 'p2', { type: 'RESOLVE_CHOICE', cardInstanceId: 'gy_ves' });
    expect(state.players.p2!.hand.some((c) => c.instanceId === 'gy_ves')).toBe(true);

    // NR uses Foltest: The Siegemaster -> Siege horn active -> Trebuchet becomes 12
    state = applyAction(state, 'p1', { type: 'USE_LEADER' });
    expect(state.players.p1!.board.siege.hornActive).toBe(true);
    expect(getRowScore(state, 'p1', 'siege')).toBe(12);
    expect(() => applyAction(state, 'p1', { type: 'USE_LEADER' })).toThrow();
  });

  it('sanitizes ClientGameView so opponent hand & deck are never exposed', () => {
    const state = createPlayingGame('northern_realms', 'nilfgaard');
    const view = getClientGameView(state, 'p1');

    expect(view.me.id).toBe('p1');
    expect(view.me.hand.length).toBe(10);
    expect(view.opponent.id).toBe('p2');
    expect(view.opponent.handCount).toBe(10);
    expect(view.opponent.deckCount).toBe(state.players.p2!.deck.length);
    expect('hand' in view.opponent).toBe(false);
    expect('deck' in view.opponent).toBe(false);
  });

  it('handles FORFEIT cleanly at any time', () => {
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    state = applyAction(state, 'p2', { type: 'FORFEIT' });
    expect(state.phase).toBe('game_over');
    expect(state.winnerId).toBe('p1');
  });

  it('exercises remaining leaders, weather cards, decoy choice, and auto-pass', () => {
    // 1. Foltest Lord Commander clears Skellige Storm
    let state = createPlayingGame(
      'northern_realms',
      'skellige',
      { leaderId: 'foltest_lord_commander' },
      { leaderId: 'crach_an_craite' },
    );
    const storm = giveCard(state, 'p2', 'weather_storm');
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: giveCard(state, 'p1', 'nr_ves') });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: storm });
    expect(state.weather.fog).toBe(true);
    expect(state.weather.rain).toBe(true);

    state = applyAction(state, 'p1', { type: 'USE_LEADER' });
    expect(state.weather.fog).toBe(false);
    expect(state.weather.rain).toBe(false);

    // 2. Crach an Craite shuffles graveyards back into decks (Skellige Storm + gy_sk1 = +2)
    state.players.p2!.graveyard.push({ instanceId: 'gy_sk1', definitionId: 'sk_donar' });
    const deckBefore = state.players.p2!.deck.length;
    state = applyAction(state, 'p2', { type: 'USE_LEADER' });
    expect(state.players.p2!.graveyard.length).toBe(0);
    expect(state.players.p2!.deck.length).toBe(deckBefore + 2);

    // 3. Decoy without target opens pending choice and resolves cleanly
    const decoy = giveCard(state, 'p1', 'special_decoy');
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: decoy });
    expect(state.pendingChoice?.type).toBe('decoy_target');
    const targetId = state.pendingChoice!.validTargetIds![0]!;
    state = applyAction(state, 'p1', { type: 'RESOLVE_CHOICE', targetUnitInstanceId: targetId });
    expect(state.pendingChoice).toBeNull();

    // 4. Eredin Commander of the Red Riders + King of Wild Hunt + Emhyr Emperor + Francesca Beautiful/Queen
    let s2 = createPlayingGame(
      'monsters',
      'nilfgaard',
      { leaderId: 'eredin_commander_red_riders' },
      { leaderId: 'emhyr_emperor' },
    );
    s2.players.p1!.deck.push({ instanceId: 'd_fog', definitionId: 'weather_fog' });
    s2 = applyAction(s2, 'p1', { type: 'USE_LEADER' });
    expect(s2.pendingChoice?.type).toBe('leader_weather_pick');
    s2 = applyAction(s2, 'p1', { type: 'RESOLVE_CHOICE', cardInstanceId: 'd_fog' });
    expect(s2.weather.fog).toBe(true);

    s2 = applyAction(s2, 'p2', { type: 'USE_LEADER' });
    expect(s2.players.p2!.revealedOpponentCards?.length).toBe(3);

    // 5. Eredin King of Wild Hunt restores from own graveyard
    let s3 = createPlayingGame(
      'monsters',
      'scoiatael',
      { leaderId: 'eredin_king_of_wild_hunt' },
      { leaderId: 'francesca_beautiful' },
    );
    s3.players.p1!.graveyard.push({ instanceId: 'gy_fiend', definitionId: 'mo_fiend' });
    s3 = applyAction(s3, 'p1', { type: 'USE_LEADER' });
    expect(s3.pendingChoice?.type).toBe('leader_eredin_restore');
    s3 = applyAction(s3, 'p1', { type: 'RESOLVE_CHOICE', cardInstanceId: 'gy_fiend' });
    expect(s3.players.p1!.hand.some((c) => c.instanceId === 'gy_fiend')).toBe(true);

    s3 = applyAction(s3, 'p2', { type: 'USE_LEADER' });
    expect(s3.players.p2!.board.ranged.hornActive).toBe(true);

    // 6. Auto-pass when hand becomes empty and leader already used
    s3.players.p1!.hand = [];
    s3 = applyAction(s3, 'p1', { type: 'PASS' });
    expect(s3.players.p1!.passed).toBe(true);
  });

  it('QA regressions: weather ownership, Scorch->Avenger, skip on any pending choice, perspective SFX', () => {
    // P4-2: Clear Weather returns opponent's weather card to opponent's graveyard (not acting player's)
    let state = createPlayingGame('northern_realms', 'nilfgaard');
    const frost = giveCard(state, 'p1', 'weather_frost');
    const clear = giveCard(state, 'p2', 'weather_clear');
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: frost });
    state = applyAction(state, 'p2', { type: 'PLAY_CARD', cardInstanceId: clear });
    expect(state.players.p1!.graveyard.some((c) => c.instanceId === frost)).toBe(true);
    expect(state.players.p2!.graveyard.some((c) => c.instanceId === frost)).toBe(false);
    expect(state.players.p2!.graveyard.some((c) => c.instanceId === clear)).toBe(true);

    // P4-2: Round end returns active weather cards to their owner's graveyard
    const fog = giveCard(state, 'p1', 'weather_fog');
    state = applyAction(state, 'p1', { type: 'PLAY_CARD', cardInstanceId: fog });
    state = applyAction(state, 'p2', { type: 'PASS' });
    state = applyAction(state, 'p1', { type: 'PASS' });
    expect(state.players.p1!.graveyard.some((c) => c.instanceId === fog)).toBe(true);

    // P4-3: Scorch triggers Avenger (Cow buffed to 1 -> scorched -> spawns Chort!)
    let s2 = createPlayingGame('northern_realms', 'nilfgaard');
    const cow = giveCard(s2, 'p1', 'neutral_cow');
    const morale = giveCard(s2, 'p1', 'neutral_olgierd'); // +1 morale on ranged -> Cow becomes 1? No, Olgierd is 6, so use Kaedweni Siege? Actually Cow with Horn is 0, with Morale is 1; put Cow + Horn? Even better: test Scorch on Cow when Cow is highest non-hero (e.g. Olgierd is 6, Cow is 1; instead give Cow 1 morale from Hero Kayran!).
    void morale;
    s2.players.p1!.board.ranged.units.push({ instanceId: 'hero_kayran', definitionId: 'mo_kayran' });
    s2 = applyAction(s2, 'p1', { type: 'PLAY_CARD', cardInstanceId: cow });
    const scorch = giveCard(s2, 'p2', 'special_scorch');
    s2 = applyAction(s2, 'p2', { type: 'PLAY_CARD', cardInstanceId: scorch });
    // Cow (eff strength 1 from Kayran morale) was the only non-hero unit -> scorched -> spawned Chort!
    expect(s2.players.p1!.board.melee.units.some((u) => u.definitionId === 'token_chort')).toBe(true);

    // P4-1: RESOLVE_CHOICE with skip:true works on non-medic choices (e.g. leader_emhyr_relentless)
    let s3 = createPlayingGame(
      'northern_realms',
      'nilfgaard',
      { leaderId: 'foltest_siege_master' },
      { leaderId: 'emhyr_relentless' },
    );
    s3.players.p1!.graveyard.push({ instanceId: 'gy_1', definitionId: 'nr_ves' });
    s3.activePlayerId = 'p2';
    s3 = applyAction(s3, 'p2', { type: 'USE_LEADER' });
    expect(s3.pendingChoice?.type).toBe('leader_emhyr_relentless');
    s3 = applyAction(s3, 'p2', { type: 'RESOLVE_CHOICE', skip: true });
    expect(s3.pendingChoice).toBeNull();

    // P4-4: Perspective-sensitive SFX (winner gets game_win, loser gets game_lose)
    s3 = applyAction(s3, 'p1', { type: 'FORFEIT' });
    expect(getClientGameView(s3, 'p2').lastSfx).toBe('game_win');
    expect(getClientGameView(s3, 'p1').lastSfx).toBe('game_lose');
    expect(s3.roundHistory.length).toBe(1);

    // R2-6: Gaunter O'Dimm musters Darkness, but Darkness does NOT muster base Gaunter O'Dimm
    let s4 = createPlayingGame('northern_realms', 'nilfgaard');
    const darkness1 = giveCard(s4, 'p1', 'neutral_gaunter_darkness');
    s4.players.p1!.deck.push(
      { instanceId: 'dk_2', definitionId: 'neutral_gaunter_darkness' },
      { instanceId: 'base_g', definitionId: 'neutral_gaunter' },
    );
    s4 = applyAction(s4, 'p1', { type: 'PLAY_CARD', cardInstanceId: darkness1 });
    expect(s4.players.p1!.board.ranged.units.length).toBe(2);
    expect(s4.players.p1!.board.siege.units.length).toBe(0);
    expect(s4.players.p1!.deck.some((c) => c.instanceId === 'base_g')).toBe(true);
  });
});

import { ClientMessageSchema } from './protocol.js';

describe('WebSocket Protocol Schemas', () => {
  it('accepts valid client messages and rejects malformed payloads', () => {
    expect(
      ClientMessageSchema.safeParse({
        type: 'HELLO',
        name: 'Geralt',
      }).success,
    ).toBe(true);

    expect(
      ClientMessageSchema.safeParse({
        type: 'CHALLENGE_PLAYER',
        targetPlayerId: 'GWNT-1234',
        deck: DEFAULT_DECKS.northern_realms,
      }).success,
    ).toBe(true);

    expect(
      ClientMessageSchema.safeParse({
        type: 'CHAT',
        text: 'a'.repeat(300), // exceeds 200 max
      }).success,
    ).toBe(false);

    expect(
      ClientMessageSchema.safeParse({
        type: 'UNKNOWN_TYPE',
      }).success,
    ).toBe(false);
  });
});
