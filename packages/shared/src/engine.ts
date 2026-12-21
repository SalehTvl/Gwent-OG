import { FACTIONS, getCardDef, LEADERS, validateDeck } from './catalog.js';
import type {
  BoardSide,
  CardInstance,
  ClientGameView,
  CombatRow,
  DeckConfig,
  GameLogEntry,
  GameState,
  PlayerAction,
  PlayerState,
  RowState,
  SfxType,
} from './types.js';

export type RngFn = () => number;

const ALL_ROWS: CombatRow[] = ['melee', 'ranged', 'siege'];

function createEmptyRow(): RowState {
  return {
    units: [],
    hornActive: false,
    mardroemeActive: false,
  };
}

function createEmptyBoard(): BoardSide {
  return {
    melee: createEmptyRow(),
    ranged: createEmptyRow(),
    siege: createEmptyRow(),
  };
}

export function shuffle<T>(items: T[], rng: RngFn = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function getOpponentId(state: GameState, playerId: string): string {
  const [p1, p2] = state.playerOrder;
  return p1 === playerId ? p2 : p1;
}

function pushLog(
  state: GameState,
  message: string,
  playerId?: string,
  sfx?: SfxType,
): void {
  const entry: GameLogEntry = {
    id: `log_${state.nextInstanceSeq++}`,
    timestamp: Date.now(),
    playerId,
    message,
    sfx,
  };
  state.log.push(entry);
  if (state.log.length > 60) {
    state.log.splice(0, state.log.length - 60);
  }
  if (sfx) {
    state.lastSfx = sfx;
  }
}

function drawCards(player: PlayerState, count: number): CardInstance[] {
  const drawn: CardInstance[] = [];
  for (let i = 0; i < count; i++) {
    const next = player.deck.pop();
    if (!next) break;
    player.hand.push(next);
    drawn.push(next);
  }
  return drawn;
}

function createCardInstance(state: GameState, definitionId: string): CardInstance {
  return {
    instanceId: `c_${state.nextInstanceSeq++}`,
    definitionId,
  };
}

export interface CreateGameOptions {
  matchId: string;
  players: [
    { id: string; name: string; deck: DeckConfig },
    { id: string; name: string; deck: DeckConfig },
  ];
  rng?: RngFn;
}

export function createGame(options: CreateGameOptions): GameState {
  const rng = options.rng ?? Math.random;
  const [p1Spec, p2Spec] = options.players;

  for (const spec of [p1Spec, p2Spec]) {
    const validation = validateDeck(spec.deck);
    if (!validation.valid) {
      throw new Error(`Invalid deck for ${spec.name}: ${validation.errors.join(' ')}`);
    }
  }

  let seq = 1;
  const makePlayer = (spec: { id: string; name: string; deck: DeckConfig }): PlayerState => {
    const deckInstances: CardInstance[] = spec.deck.cardIds.map((defId) => ({
      instanceId: `c_${seq++}`,
      definitionId: defId,
    }));
    const shuffledDeck = shuffle(deckInstances, rng);
    return {
      id: spec.id,
      name: spec.name,
      faction: spec.deck.faction,
      leaderId: spec.deck.leaderId,
      leaderUsed: Boolean(LEADERS[spec.deck.leaderId]?.passive),
      leaderDisabled: false,
      gems: 2,
      passed: false,
      hand: [],
      deck: shuffledDeck,
      graveyard: [],
      board: createEmptyBoard(),
      mulliganRemaining: 2,
      mulliganDone: false,
    };
  };

  const p1 = makePlayer(p1Spec);
  const p2 = makePlayer(p2Spec);

  // Passive Leader: Emhyr the White Flame cancels opponent's leader
  if (p1.leaderId === 'emhyr_white_flame') {
    p2.leaderDisabled = true;
  }
  if (p2.leaderId === 'emhyr_white_flame') {
    p1.leaderDisabled = true;
  }

  // Draw initial 10 cards (11 for Francesca Daisy of the Valley unless disabled)
  const p1Draw = p1.leaderId === 'francesca_daisy' && !p1.leaderDisabled ? 11 : 10;
  const p2Draw = p2.leaderId === 'francesca_daisy' && !p2.leaderDisabled ? 11 : 10;
  drawCards(p1, p1Draw);
  drawCards(p2, p2Draw);

  // Determine first player (Scoia'tael perk if only one player is Scoia'tael)
  const p1Scoia = p1.faction === 'scoiatael';
  const p2Scoia = p2.faction === 'scoiatael';
  let coinFlipChooserId: string | null = null;
  let activePlayerId: string;
  let phase: GameState['phase'] = 'mulligan';

  if (p1Scoia && !p2Scoia) {
    coinFlipChooserId = p1.id;
    activePlayerId = p1.id;
    phase = 'coin_flip_choice';
  } else if (p2Scoia && !p1Scoia) {
    coinFlipChooserId = p2.id;
    activePlayerId = p2.id;
    phase = 'coin_flip_choice';
  } else {
    activePlayerId = rng() < 0.5 ? p1.id : p2.id;
  }

  const state: GameState = {
    matchId: options.matchId,
    phase,
    roundNumber: 1,
    turnNumber: 1,
    playerOrder: [p1.id, p2.id],
    activePlayerId,
    coinFlipChooserId,
    players: {
      [p1.id]: p1,
      [p2.id]: p2,
    },
    weather: {
      frost: false,
      fog: false,
      rain: false,
      cards: [],
    },
    pendingChoice: null,
    roundHistory: [],
    winnerId: null,
    log: [],
    nextInstanceSeq: seq,
  };

  pushLog(
    state,
    `Match started: ${p1.name} (${FACTIONS[p1.faction].name}) vs ${p2.name} (${FACTIONS[p2.faction].name}).`,
    undefined,
    'game_start',
  );

  return state;
}

/** Calculate effective strength of a single unit currently on a row */
export function getUnitEffectiveStrength(
  state: GameState,
  ownerId: string,
  rowName: CombatRow,
  unitInstanceId: string,
): number {
  const player = state.players[ownerId];
  if (!player) return 0;
  const row = player.board[rowName];
  const card = row.units.find((u) => u.instanceId === unitInstanceId);
  if (!card) return 0;

  const def = getCardDef(card.definitionId);
  if (def.type !== 'unit') return 0; // Decoy on board has 0 strength
  if (def.isHero) return def.strength; // Heroes are immune to weather, bond, morale, horn

  let value = def.strength;

  // 1. Weather effect
  const isWeathered =
    (rowName === 'melee' && state.weather.frost) ||
    (rowName === 'ranged' && state.weather.fog) ||
    (rowName === 'siege' && state.weather.rain);

  if (isWeathered && value > 1) {
    const hasKingBran = player.leaderId === 'king_bran' && !player.leaderDisabled;
    value = hasKingBran ? Math.ceil(value / 2) : 1;
  }

  // 2. Tight Bond
  if (def.ability === 'tight_bond' && def.bondGroup) {
    let bondCount = 0;
    for (const u of row.units) {
      const uDef = getCardDef(u.definitionId);
      if (uDef.ability === 'tight_bond' && uDef.bondGroup === def.bondGroup) {
        bondCount++;
      }
    }
    if (bondCount >= 2) {
      value *= bondCount;
    }
  }

  // 3. Morale Boost (+1 from each OTHER unit with morale_boost on the same row)
  let moraleBonus = 0;
  for (const u of row.units) {
    if (u.instanceId === card.instanceId) continue;
    const uDef = getCardDef(u.definitionId);
    if (uDef.ability === 'morale_boost') {
      moraleBonus++;
    }
  }
  value += moraleBonus;

  // 4. Commander's Horn (row horn OR another unit with commanders_horn on the row; max 1x double)
  const hasHornUnit = row.units.some((u) => {
    if (u.instanceId === card.instanceId) return false;
    return getCardDef(u.definitionId).ability === 'commanders_horn';
  });
  if (row.hornActive || hasHornUnit) {
    value *= 2;
  }

  return value;
}

export function getRowScore(state: GameState, ownerId: string, rowName: CombatRow): number {
  const player = state.players[ownerId];
  if (!player) return 0;
  return player.board[rowName].units.reduce(
    (sum, u) => sum + getUnitEffectiveStrength(state, ownerId, rowName, u.instanceId),
    0,
  );
}

export function getPlayerScores(
  state: GameState,
  ownerId: string,
): { melee: number; ranged: number; siege: number; total: number } {
  const melee = getRowScore(state, ownerId, 'melee');
  const ranged = getRowScore(state, ownerId, 'ranged');
  const siege = getRowScore(state, ownerId, 'siege');
  return { melee, ranged, siege, total: melee + ranged + siege };
}

function transformBerserkersOnRow(state: GameState, ownerId: string, rowName: CombatRow): void {
  const player = state.players[ownerId]!;
  const row = player.board[rowName];
  if (!row.mardroemeActive) return;

  for (let i = 0; i < row.units.length; i++) {
    const unit = row.units[i]!;
    const def = getCardDef(unit.definitionId);
    if (def.ability === 'berserker' && def.transformsInto) {
      const transformed = createCardInstance(state, def.transformsInto);
      row.units[i] = transformed;
      pushLog(
        state,
        `${def.name} transformed into ${getCardDef(def.transformsInto).name}!`,
        ownerId,
        'horn',
      );
    }
  }
}

function sendDestroyedUnitToGraveyard(
  state: GameState,
  ownerId: string,
  unit: CardInstance,
): void {
  const owner = state.players[ownerId]!;
  owner.graveyard.push(unit);
  const uDef = getCardDef(unit.definitionId);
  if (uDef.ability === 'avenger' && uDef.transformsInto) {
    const tokenDef = getCardDef(uDef.transformsInto);
    const targetRow = tokenDef.rows[0] ?? 'melee';
    const token = createCardInstance(state, uDef.transformsInto);
    owner.board[targetRow].units.push(token);
    pushLog(
      state,
      `Avenger triggered: ${tokenDef.name} entered ${owner.name}'s ${targetRow} row!`,
      ownerId,
      'hero',
    );
  }
}

function clearActiveWeather(state: GameState, fallbackOwnerId?: string): void {
  state.weather.frost = false;
  state.weather.fog = false;
  state.weather.rain = false;
  for (const wc of state.weather.cards) {
    const ownerId = wc.ownerId ?? fallbackOwnerId ?? state.playerOrder[0];
    const owner = state.players[ownerId];
    if (owner) {
      owner.graveyard.push(wc);
    }
  }
  state.weather.cards = [];
}

function scorchEnemyRow(
  state: GameState,
  actingPlayerId: string,
  rowName: CombatRow,
): number {
  const oppId = getOpponentId(state, actingPlayerId);
  const opp = state.players[oppId]!;
  const rowTotal = getRowScore(state, oppId, rowName);
  if (rowTotal < 10) return 0;

  let maxStr = -1;
  for (const u of opp.board[rowName].units) {
    const uDef = getCardDef(u.definitionId);
    if (uDef.type !== 'unit' || uDef.isHero) continue;
    const eff = getUnitEffectiveStrength(state, oppId, rowName, u.instanceId);
    if (eff > maxStr) maxStr = eff;
  }
  if (maxStr <= 0) return 0;

  const toDestroy: CardInstance[] = [];
  opp.board[rowName].units = opp.board[rowName].units.filter((u) => {
    const uDef = getCardDef(u.definitionId);
    if (uDef.type !== 'unit' || uDef.isHero) return true;
    const eff = getUnitEffectiveStrength(state, oppId, rowName, u.instanceId);
    if (eff === maxStr) {
      toDestroy.push(u);
      return false;
    }
    return true;
  });

  for (const dead of toDestroy) {
    sendDestroyedUnitToGraveyard(state, oppId, dead);
  }
  return toDestroy.length;
}

function scorchWholeBoard(state: GameState, excludeInstanceId?: string): number {
  let maxStr = -1;
  const candidates: Array<{ ownerId: string; row: CombatRow; card: CardInstance; eff: number }> = [];

  for (const pid of state.playerOrder) {
    const p = state.players[pid]!;
    for (const rowName of ALL_ROWS) {
      for (const u of p.board[rowName].units) {
        if (u.instanceId === excludeInstanceId) continue;
        const uDef = getCardDef(u.definitionId);
        if (uDef.type !== 'unit' || uDef.isHero) continue;
        const eff = getUnitEffectiveStrength(state, pid, rowName, u.instanceId);
        if (eff > maxStr) maxStr = eff;
        candidates.push({ ownerId: pid, row: rowName, card: u, eff });
      }
    }
  }

  if (maxStr <= 0) return 0;

  const victims = new Set(
    candidates.filter((c) => c.eff === maxStr).map((c) => c.card.instanceId),
  );

  for (const pid of state.playerOrder) {
    const p = state.players[pid]!;
    const destroyedHere: CardInstance[] = [];
    for (const rowName of ALL_ROWS) {
      const kept: CardInstance[] = [];
      for (const u of p.board[rowName].units) {
        if (victims.has(u.instanceId)) {
          destroyedHere.push(u);
        } else {
          kept.push(u);
        }
      }
      p.board[rowName].units = kept;
    }
    for (const dead of destroyedHere) {
      sendDestroyedUnitToGraveyard(state, pid, dead);
    }
  }

  return victims.size;
}

function applyWeatherCard(state: GameState, card: CardInstance, playerId: string): void {
  const def = getCardDef(card.definitionId);
  const player = state.players[playerId]!;

  if (def.weather === 'clear') {
    clearActiveWeather(state, playerId);
    player.graveyard.push({ ...card, ownerId: playerId });
    pushLog(state, `${player.name} played Clear Weather — all weather effects cleared.`, playerId, 'clear');
    return;
  }

  state.weather.cards.push({ ...card, ownerId: playerId });
  if (def.weather === 'frost') {
    state.weather.frost = true;
    pushLog(state, `${player.name} summoned Biting Frost (Melee strength reduced).`, playerId, 'frost');
  } else if (def.weather === 'fog') {
    state.weather.fog = true;
    pushLog(state, `${player.name} summoned Impenetrable Fog (Ranged strength reduced).`, playerId, 'fog');
  } else if (def.weather === 'rain') {
    state.weather.rain = true;
    pushLog(state, `${player.name} summoned Torrential Rain (Siege strength reduced).`, playerId, 'rain');
  } else if (def.weather === 'storm') {
    state.weather.fog = true;
    state.weather.rain = true;
    pushLog(state, `${player.name} summoned Skellige Storm (Ranged & Siege reduced).`, playerId, 'rain');
  }
}

/** Places a unit onto the board and resolves its on-play abilities. Returns true if a pending choice was opened. */
function placeUnitAndResolve(
  state: GameState,
  playerId: string,
  card: CardInstance,
  chosenRow?: CombatRow,
): boolean {
  const player = state.players[playerId]!;
  const oppId = getOpponentId(state, playerId);
  const opp = state.players[oppId]!;
  const def = getCardDef(card.definitionId);

  const rowName: CombatRow =
    chosenRow && def.rows.includes(chosenRow) ? chosenRow : def.rows[0]!;

  // Spy goes to opponent's side of the board and draws 2 cards
  if (def.ability === 'spy') {
    opp.board[rowName].units.push(card);
    const drawn = drawCards(player, 2);
    pushLog(
      state,
      `${player.name} played spy ${def.name} onto ${opp.name}'s ${rowName} row and drew ${drawn.length} card(s).`,
      playerId,
      'spy',
    );
    return false;
  }

  // Normal placement on own row
  player.board[rowName].units.push(card);

  // Determine SFX
  let sfx: SfxType = def.isHero ? 'hero' : 'card';
  if (def.ability === 'morale_boost') sfx = 'morale';
  else if (def.ability === 'tight_bond') sfx = 'bond';
  else if (def.ability === 'commanders_horn') sfx = 'horn';
  else if (def.ability === 'muster') sfx = 'muster';
  else if (def.ability === 'medic') sfx = 'medic';

  pushLog(state, `${player.name} played ${def.name} on ${rowName}.`, playerId, sfx);

  // If placed onto a Mardroeme row and is Berserker, transform immediately
  if (def.ability === 'berserker') {
    transformBerserkersOnRow(state, playerId, rowName);
  }

  // Mardroeme unit (e.g. Ermion)
  if (def.ability === 'mardroeme') {
    player.board[rowName].mardroemeActive = true;
    transformBerserkersOnRow(state, playerId, rowName);
  }

  // Muster: summon all matching musterGroup cards from deck AND hand
  const targetMusterGroup = def.musterSummonsGroup ?? def.musterGroup;
  if (def.ability === 'muster' && targetMusterGroup) {
    const group = targetMusterGroup;
    const summoned: CardInstance[] = [];

    // Pull from deck
    const remainingDeck: CardInstance[] = [];
    for (const c of player.deck) {
      if (getCardDef(c.definitionId).musterGroup === group) {
        summoned.push(c);
      } else {
        remainingDeck.push(c);
      }
    }
    player.deck = remainingDeck;

    // Pull from hand
    const remainingHand: CardInstance[] = [];
    for (const c of player.hand) {
      if (getCardDef(c.definitionId).musterGroup === group) {
        summoned.push(c);
      } else {
        remainingHand.push(c);
      }
    }
    player.hand = remainingHand;

    for (const s of summoned) {
      const sDef = getCardDef(s.definitionId);
      const sRow = sDef.rows[0] ?? rowName;
      player.board[sRow].units.push(s);
      if (sDef.ability === 'berserker') {
        transformBerserkersOnRow(state, playerId, sRow);
      }
    }

    if (summoned.length > 0) {
      pushLog(
        state,
        `${def.name} mustered ${summoned.length} additional unit(s) onto the battlefield!`,
        playerId,
        'muster',
      );
    }
  }

  // Scorch row (Villentretenmerth, Toad, Schirrú)
  if (def.ability === 'scorch_row') {
    const destroyed = scorchEnemyRow(state, playerId, rowName);
    if (destroyed > 0) {
      pushLog(
        state,
        `${def.name} scorched ${destroyed} enemy unit(s) on the ${rowName} row!`,
        playerId,
        'scorch',
      );
    }
  }

  // Scorch whole board (Clan Dimun Pirate — excludes self)
  if (def.ability === 'scorch_board') {
    const destroyed = scorchWholeBoard(state, card.instanceId);
    if (destroyed > 0) {
      pushLog(
        state,
        `${def.name} scorched ${destroyed} unit(s) across the battlefield!`,
        playerId,
        'scorch',
      );
    }
  }

  // Medic: let player choose 1 non-hero unit from their graveyard
  if (def.ability === 'medic') {
    const revivable = player.graveyard.filter((g) => {
      const gDef = getCardDef(g.definitionId);
      return gDef.type === 'unit' && !gDef.isHero;
    });
    if (revivable.length > 0) {
      state.pendingChoice = {
        type: 'medic_revive',
        playerId,
        sourceCardInstanceId: card.instanceId,
        candidates: revivable,
        prompt: `Choose a unit from your graveyard to revive (${def.name}).`,
      };
      return true;
    }
  }

  return false;
}

function advanceTurnOrRound(state: GameState, rng: RngFn): void {
  const [p1Id, p2Id] = state.playerOrder;
  const p1 = state.players[p1Id]!;
  const p2 = state.players[p2Id]!;

  // Auto-pass players who have 0 cards and cannot use their leader
  for (const p of [p1, p2]) {
    if (!p.passed && p.hand.length === 0 && (p.leaderUsed || p.leaderDisabled)) {
      p.passed = true;
      pushLog(state, `${p.name} has no cards left and automatically passed.`, p.id, 'pass');
    }
  }

  // If both passed, resolve the round
  if (p1.passed && p2.passed) {
    resolveRound(state, rng);
    return;
  }

  // Switch active player unless the other player has already passed
  const currentId = state.activePlayerId;
  const otherId = getOpponentId(state, currentId);
  if (!state.players[otherId]!.passed) {
    state.activePlayerId = otherId;
  }
  state.turnNumber++;
}

function resolveRound(state: GameState, rng: RngFn): void {
  const [p1Id, p2Id] = state.playerOrder;
  const p1 = state.players[p1Id]!;
  const p2 = state.players[p2Id]!;

  const s1 = getPlayerScores(state, p1Id).total;
  const s2 = getPlayerScores(state, p2Id).total;

  let winnerId: string | null = null;
  let reason: string;

  if (s1 > s2) {
    winnerId = p1Id;
    p2.gems = Math.max(0, p2.gems - 1);
    reason = `${p1.name} won Round ${state.roundNumber} (${s1} to ${s2}).`;
  } else if (s2 > s1) {
    winnerId = p2Id;
    p1.gems = Math.max(0, p1.gems - 1);
    reason = `${p2.name} won Round ${state.roundNumber} (${s2} to ${s1}).`;
  } else {
    // Draw — check Nilfgaard faction perk
    const p1Nilf = p1.faction === 'nilfgaard';
    const p2Nilf = p2.faction === 'nilfgaard';
    if (p1Nilf && !p2Nilf) {
      winnerId = p1Id;
      p2.gems = Math.max(0, p2.gems - 1);
      reason = `Draw (${s1}–${s2}), but ${p1.name} wins via Nilfgaardian Empire perk!`;
    } else if (p2Nilf && !p1Nilf) {
      winnerId = p2Id;
      p1.gems = Math.max(0, p1.gems - 1);
      reason = `Draw (${s1}–${s2}), but ${p2.name} wins via Nilfgaardian Empire perk!`;
    } else {
      p1.gems = Math.max(0, p1.gems - 1);
      p2.gems = Math.max(0, p2.gems - 1);
      reason = `Round ${state.roundNumber} ended in a draw (${s1}–${s2}). Both players lose a gem.`;
    }
  }

  state.roundHistory.push({
    roundNumber: state.roundNumber,
    scores: { [p1Id]: s1, [p2Id]: s2 },
    winnerId,
    reason,
  });

  pushLog(state, reason, winnerId ?? undefined, winnerId ? 'round_win' : 'round_lose');

  // Check if match is over
  if (p1.gems <= 0 || p2.gems <= 0) {
    state.phase = 'game_over';
    if (p1.gems > p2.gems) {
      state.winnerId = p1Id;
      pushLog(state, `${p1.name} won the match!`, p1Id, 'game_win');
    } else if (p2.gems > p1.gems) {
      state.winnerId = p2Id;
      pushLog(state, `${p2.name} won the match!`, p2Id, 'game_win');
    } else {
      state.winnerId = null;
      pushLog(state, 'The match ended in a draw!', undefined, 'game_lose');
    }
    return;
  }

  // Prepare next round
  state.roundNumber++;

  // Northern Realms perk: draw 1 extra card on round win
  if (winnerId) {
    const winner = state.players[winnerId]!;
    if (winner.faction === 'northern_realms') {
      const drawn = drawCards(winner, 1);
      if (drawn.length > 0) {
        pushLog(
          state,
          `${winner.name} drew an extra card via Northern Realms perk!`,
          winnerId,
          'card',
        );
      }
    }
  }

  // Clear board & apply Monsters perk + Avenger triggers
  for (const pid of state.playerOrder) {
    const p = state.players[pid]!;
    let monsterKeeperId: string | null = null;

    if (p.faction === 'monsters') {
      const nonHeroUnits: CardInstance[] = [];
      for (const r of ALL_ROWS) {
        for (const u of p.board[r].units) {
          const uDef = getCardDef(u.definitionId);
          if (uDef.type === 'unit' && !uDef.isHero) {
            nonHeroUnits.push(u);
          }
        }
      }
      if (nonHeroUnits.length > 0) {
        const chosen = nonHeroUnits[Math.floor(rng() * nonHeroUnits.length)]!;
        monsterKeeperId = chosen.instanceId;
        pushLog(
          state,
          `Monsters perk: ${getCardDef(chosen.definitionId).name} remains on the battlefield!`,
          pid,
        );
      }
    }

    const avengerSpawns: Array<{ defId: string; row: CombatRow }> = [];

    for (const r of ALL_ROWS) {
      const row = p.board[r];
      const keptUnits: CardInstance[] = [];

      for (const u of row.units) {
        if (u.instanceId === monsterKeeperId) {
          keptUnits.push(u);
        } else {
          const uDef = getCardDef(u.definitionId);
          p.graveyard.push(u);
          if (uDef.ability === 'avenger' && uDef.transformsInto) {
            const tokenDef = getCardDef(uDef.transformsInto);
            avengerSpawns.push({
              defId: uDef.transformsInto,
              row: tokenDef.rows[0] ?? 'melee',
            });
          }
        }
      }

      if (row.hornCard) {
        p.graveyard.push(row.hornCard);
      }
      row.units = keptUnits;
      row.hornActive = false;
      row.hornCard = undefined;
      row.mardroemeActive = false;
    }

    // Spawn Avenger tokens (Cow -> Chort, Kambi -> Hemdall)
    for (const spawn of avengerSpawns) {
      const token = createCardInstance(state, spawn.defId);
      p.board[spawn.row].units.push(token);
      pushLog(
        state,
        `Avenger triggered: ${getCardDef(spawn.defId).name} entered ${p.name}'s ${spawn.row} row!`,
        pid,
        'hero',
      );
    }

    p.passed = false;
    p.revealedOpponentCards = undefined;
  }

  // Clear weather and return each weather card to its owner's graveyard
  clearActiveWeather(state);

  // Skellige perk: at start of Round 3, revive 2 random non-hero units from graveyard
  if (state.roundNumber === 3) {
    for (const pid of state.playerOrder) {
      const p = state.players[pid]!;
      if (p.faction !== 'skellige') continue;

      const revivable = p.graveyard.filter((g) => {
        const gDef = getCardDef(g.definitionId);
        return gDef.type === 'unit' && !gDef.isHero;
      });
      const picked = shuffle(revivable, rng).slice(0, 2);
      const pickedIds = new Set(picked.map((c) => c.instanceId));
      p.graveyard = p.graveyard.filter((g) => !pickedIds.has(g.instanceId));

      for (const c of picked) {
        const cDef = getCardDef(c.definitionId);
        const r = cDef.rows[0] ?? 'melee';
        p.board[r].units.push(c);
      }
      if (picked.length > 0) {
        pushLog(
          state,
          `Skellige perk: ${p.name} revived ${picked.map((c) => getCardDef(c.definitionId).name).join(' & ')} for Round 3!`,
          pid,
          'medic',
        );
      }
    }
  }

  // Winner goes first next round (or p1 on draw)
  state.activePlayerId = winnerId ?? p1Id;
  state.turnNumber = 1;
}

/**
 * Pure state reducer: applies a player action and returns a new GameState.
 * Throws an Error if the action is illegal.
 */
export function applyAction(
  prevState: GameState,
  playerId: string,
  action: PlayerAction,
  rng: RngFn = Math.random,
): GameState {
  const state = cloneState(prevState);
  state.lastSfx = undefined;

  if (!state.players[playerId]) {
    throw new Error(`Player ${playerId} is not part of this match.`);
  }

  if (state.phase === 'game_over') {
    throw new Error('Match is already over.');
  }

  // Forfeit is always allowed
  if (action.type === 'FORFEIT') {
    const oppId = getOpponentId(state, playerId);
    if (state.phase === 'playing') {
      state.roundHistory.push({
        roundNumber: state.roundNumber,
        scores: {
          [playerId]: getPlayerScores(state, playerId).total,
          [oppId]: getPlayerScores(state, oppId).total,
        },
        winnerId: oppId,
        reason: `${state.players[playerId]!.name} forfeited Round ${state.roundNumber}.`,
      });
    }
    state.players[playerId]!.gems = 0;
    state.phase = 'game_over';
    state.winnerId = oppId;
    state.pendingChoice = null;
    pushLog(state, `${state.players[playerId]!.name} forfeited the match.`, playerId, 'game_lose');
    return state;
  }

  // Phase 1: Scoia'tael coin flip choice
  if (state.phase === 'coin_flip_choice') {
    if (action.type !== 'CHOOSE_FIRST_PLAYER') {
      throw new Error('Waiting for first-player choice.');
    }
    if (playerId !== state.coinFlipChooserId) {
      throw new Error("Only the Scoia'tael player can choose who goes first.");
    }
    if (!state.players[action.firstPlayerId]) {
      throw new Error('Invalid first player ID.');
    }
    state.activePlayerId = action.firstPlayerId;
    state.phase = 'mulligan';
    pushLog(
      state,
      `${state.players[playerId]!.name} chose ${state.players[action.firstPlayerId]!.name} to go first.`,
      playerId,
    );
    return state;
  }

  // Phase 2: Mulligan (both players may redraw up to 2 cards independently)
  if (state.phase === 'mulligan') {
    const player = state.players[playerId]!;
    if (player.mulliganDone) {
      throw new Error('You have already finished redrawing.');
    }

    if (action.type === 'MULLIGAN_CARD') {
      if (player.mulliganRemaining <= 0) {
        throw new Error('No redraws remaining.');
      }
      const idx = player.hand.findIndex((c) => c.instanceId === action.cardInstanceId);
      if (idx === -1) {
        throw new Error('Card not found in hand.');
      }
      if (player.deck.length === 0) {
        throw new Error('Deck is empty; cannot redraw.');
      }

      const [returned] = player.hand.splice(idx, 1);
      const replacement = player.deck.pop()!;
      player.hand.push(replacement);
      // Put returned card back in deck and shuffle
      player.deck.push(returned!);
      player.deck = shuffle(player.deck, rng);
      player.mulliganRemaining--;

      pushLog(state, `${player.name} redrew a card.`, playerId, 'redraw');

      if (player.mulliganRemaining === 0) {
        player.mulliganDone = true;
      }
    } else if (action.type === 'FINISH_MULLIGAN') {
      player.mulliganDone = true;
    } else {
      throw new Error('Only mulligan actions are allowed during the redraw phase.');
    }

    const [p1Id, p2Id] = state.playerOrder;
    if (state.players[p1Id]!.mulliganDone && state.players[p2Id]!.mulliganDone) {
      state.phase = 'playing';
      pushLog(
        state,
        `Round 1 begins! ${state.players[state.activePlayerId]!.name}'s turn.`,
        state.activePlayerId,
        'turn_me',
      );
    }
    return state;
  }

  // Phase 3: Active playing phase
  if (state.phase !== 'playing') {
    throw new Error(`Cannot perform action in phase ${state.phase}.`);
  }

  // If there is a pending choice, only the choosing player may resolve it
  if (state.pendingChoice) {
    if (action.type !== 'RESOLVE_CHOICE') {
      throw new Error('You must resolve the pending choice first.');
    }
    if (state.pendingChoice.playerId !== playerId) {
      throw new Error('Waiting for opponent to resolve their choice.');
    }
    resolvePendingChoice(state, playerId, action, rng);
    return state;
  }

  if (state.activePlayerId !== playerId) {
    throw new Error("It is not your turn.");
  }

  const player = state.players[playerId]!;
  if (player.passed) {
    throw new Error('You have already passed this round.');
  }

  if (action.type === 'PASS') {
    player.passed = true;
    pushLog(state, `${player.name} passed.`, playerId, 'pass');
    advanceTurnOrRound(state, rng);
    return state;
  }

  if (action.type === 'USE_LEADER') {
    handleUseLeader(state, playerId, rng);
    if (!state.pendingChoice) {
      advanceTurnOrRound(state, rng);
    }
    return state;
  }

  if (action.type === 'PLAY_CARD') {
    const idx = player.hand.findIndex((c) => c.instanceId === action.cardInstanceId);
    if (idx === -1) {
      throw new Error('Card not found in your hand.');
    }
    const card = player.hand[idx]!;
    const def = getCardDef(card.definitionId);

    // Validate before mutating hand
    if (def.type === 'weather') {
      player.hand.splice(idx, 1);
      applyWeatherCard(state, card, playerId);
      advanceTurnOrRound(state, rng);
      return state;
    }

    if (def.type === 'special') {
      if (def.ability === 'commanders_horn') {
        const rowName = action.targetRow;
        if (!rowName || !ALL_ROWS.includes(rowName)) {
          throw new Error("Commander's Horn requires a target row.");
        }
        if (player.board[rowName].hornActive) {
          throw new Error(`Commander's Horn is already active on your ${rowName} row.`);
        }
        player.hand.splice(idx, 1);
        player.board[rowName].hornActive = true;
        player.board[rowName].hornCard = card;
        pushLog(
          state,
          `${player.name} blew Commander's Horn on the ${rowName} row!`,
          playerId,
          'horn',
        );
        advanceTurnOrRound(state, rng);
        return state;
      }

      if (def.ability === 'mardroeme') {
        const rowName = action.targetRow;
        if (!rowName || !ALL_ROWS.includes(rowName)) {
          throw new Error('Mardroeme requires a target row.');
        }
        player.hand.splice(idx, 1);
        player.board[rowName].mardroemeActive = true;
        player.graveyard.push(card);
        pushLog(state, `${player.name} played Mardroeme on the ${rowName} row!`, playerId, 'horn');
        transformBerserkersOnRow(state, playerId, rowName);
        advanceTurnOrRound(state, rng);
        return state;
      }

      if (def.ability === 'scorch_board') {
        player.hand.splice(idx, 1);
        player.graveyard.push(card);
        const destroyed = scorchWholeBoard(state);
        pushLog(
          state,
          destroyed > 0
            ? `${player.name} cast Scorch — ${destroyed} unit(s) burned to ashes!`
            : `${player.name} cast Scorch, but no non-hero units were destroyed.`,
          playerId,
          'scorch',
        );
        advanceTurnOrRound(state, rng);
        return state;
      }

      if (def.ability === 'decoy') {
        // Find all swappable non-hero units on player's board
        let foundRow: CombatRow | null = null;
        let foundIdx = -1;
        if (action.targetUnitInstanceId) {
          for (const r of ALL_ROWS) {
            const uIdx = player.board[r].units.findIndex(
              (u) => u.instanceId === action.targetUnitInstanceId,
            );
            if (uIdx !== -1) {
              const uDef = getCardDef(player.board[r].units[uIdx]!.definitionId);
              if (uDef.type !== 'unit' || uDef.isHero) {
                throw new Error('Decoy can only swap with a non-hero unit card.');
              }
              foundRow = r;
              foundIdx = uIdx;
              break;
            }
          }
          if (!foundRow) {
            throw new Error('Target unit for Decoy not found on your board.');
          }
          player.hand.splice(idx, 1);
          const swapped = player.board[foundRow].units[foundIdx]!;
          player.board[foundRow].units[foundIdx] = card;
          player.hand.push(swapped);
          pushLog(
            state,
            `${player.name} used Decoy to recall ${getCardDef(swapped.definitionId).name}.`,
            playerId,
            'decoy',
          );
          advanceTurnOrRound(state, rng);
          return state;
        }

        // No target specified: check if any valid target exists
        const validIds: string[] = [];
        for (const r of ALL_ROWS) {
          for (const u of player.board[r].units) {
            const uDef = getCardDef(u.definitionId);
            if (uDef.type === 'unit' && !uDef.isHero) {
              validIds.push(u.instanceId);
            }
          }
        }
        if (validIds.length === 0) {
          throw new Error('No non-hero units on your board to swap with Decoy.');
        }
        state.pendingChoice = {
          type: 'decoy_target',
          playerId,
          sourceCardInstanceId: card.instanceId,
          validTargetIds: validIds,
          prompt: 'Select a non-hero unit on your board to swap with Decoy.',
        };
        return state;
      }
    }

    // Unit card
    if (def.rows.length > 1 && (!action.targetRow || !def.rows.includes(action.targetRow))) {
      throw new Error(`${def.name} is Agile — specify targetRow (${def.rows.join(' or ')}).`);
    }

    player.hand.splice(idx, 1);
    const openedChoice = placeUnitAndResolve(state, playerId, card, action.targetRow);
    if (!openedChoice) {
      advanceTurnOrRound(state, rng);
    }
    return state;
  }

  throw new Error('Unsupported action.');
}

function resolvePendingChoice(
  state: GameState,
  playerId: string,
  action: Extract<PlayerAction, { type: 'RESOLVE_CHOICE' }>,
  rng: RngFn,
): void {
  const choice = state.pendingChoice!;
  const player = state.players[playerId]!;
  const oppId = getOpponentId(state, playerId);
  const opp = state.players[oppId]!;

  if (action.skip) {
    state.pendingChoice = null;
    advanceTurnOrRound(state, rng);
    return;
  }

  if (choice.type === 'medic_revive') {
    const idx = player.graveyard.findIndex((c) => c.instanceId === action.cardInstanceId);
    if (idx === -1) {
      throw new Error('Selected card not found in your graveyard.');
    }
    const chosen = player.graveyard[idx]!;
    const chosenDef = getCardDef(chosen.definitionId);
    if (chosenDef.type !== 'unit' || chosenDef.isHero) {
      throw new Error('Medic can only revive a non-hero unit.');
    }
    player.graveyard.splice(idx, 1);
    state.pendingChoice = null;
    pushLog(state, `${player.name} revived ${chosenDef.name} from the graveyard!`, playerId, 'medic');
    const openedAnother = placeUnitAndResolve(state, playerId, chosen, action.targetRow);
    if (!openedAnother) {
      advanceTurnOrRound(state, rng);
    }
    return;
  }

  if (choice.type === 'decoy_target') {
    if (!action.targetUnitInstanceId) {
      throw new Error('Must select a unit to swap with Decoy.');
    }
    const decoyIdx = player.hand.findIndex((c) => c.instanceId === choice.sourceCardInstanceId);
    if (decoyIdx === -1) throw new Error('Decoy card no longer in hand.');

    let foundRow: CombatRow | null = null;
    let foundIdx = -1;
    for (const r of ALL_ROWS) {
      const uIdx = player.board[r].units.findIndex(
        (u) => u.instanceId === action.targetUnitInstanceId,
      );
      if (uIdx !== -1) {
        const uDef = getCardDef(player.board[r].units[uIdx]!.definitionId);
        if (uDef.type !== 'unit' || uDef.isHero) {
          throw new Error('Decoy can only swap with a non-hero unit.');
        }
        foundRow = r;
        foundIdx = uIdx;
        break;
      }
    }
    if (!foundRow) throw new Error('Target unit not found on your board.');

    const [decoyCard] = player.hand.splice(decoyIdx, 1);
    const swapped = player.board[foundRow].units[foundIdx]!;
    player.board[foundRow].units[foundIdx] = decoyCard!;
    player.hand.push(swapped);
    state.pendingChoice = null;
    pushLog(
      state,
      `${player.name} used Decoy to recall ${getCardDef(swapped.definitionId).name}.`,
      playerId,
      'decoy',
    );
    advanceTurnOrRound(state, rng);
    return;
  }

  if (choice.type === 'leader_emhyr_relentless') {
    const idx = opp.graveyard.findIndex((c) => c.instanceId === action.cardInstanceId);
    if (idx === -1) throw new Error('Selected card not found in opponent graveyard.');
    const chosen = opp.graveyard[idx]!;
    const chosenDef = getCardDef(chosen.definitionId);
    if (chosenDef.type !== 'unit' || chosenDef.isHero) {
      throw new Error('Can only draw a non-hero unit.');
    }
    opp.graveyard.splice(idx, 1);
    player.hand.push(chosen);
    state.pendingChoice = null;
    pushLog(
      state,
      `${player.name} drew ${chosenDef.name} from ${opp.name}'s graveyard!`,
      playerId,
      'medic',
    );
    advanceTurnOrRound(state, rng);
    return;
  }

  if (choice.type === 'leader_eredin_restore') {
    const idx = player.graveyard.findIndex((c) => c.instanceId === action.cardInstanceId);
    if (idx === -1) throw new Error('Selected card not found in your graveyard.');
    const chosen = player.graveyard[idx]!;
    const chosenDef = getCardDef(chosen.definitionId);
    if (chosenDef.type !== 'unit' || chosenDef.isHero) {
      throw new Error('Can only restore a non-hero unit.');
    }
    player.graveyard.splice(idx, 1);
    player.hand.push(chosen);
    state.pendingChoice = null;
    pushLog(
      state,
      `${player.name} restored ${chosenDef.name} from their graveyard to hand!`,
      playerId,
      'medic',
    );
    advanceTurnOrRound(state, rng);
    return;
  }

  if (choice.type === 'leader_weather_pick') {
    const idx = player.deck.findIndex((c) => c.instanceId === action.cardInstanceId);
    if (idx === -1) throw new Error('Selected weather card not found in deck.');
    const [chosen] = player.deck.splice(idx, 1);
    state.pendingChoice = null;
    applyWeatherCard(state, chosen!, playerId);
    advanceTurnOrRound(state, rng);
    return;
  }

  throw new Error(`Unhandled pending choice type: ${choice.type}`);
}

function handleUseLeader(state: GameState, playerId: string, rng: RngFn): void {
  const player = state.players[playerId]!;
  const oppId = getOpponentId(state, playerId);
  const opp = state.players[oppId]!;
  const leader = LEADERS[player.leaderId];

  if (!leader) throw new Error('Unknown leader.');
  if (player.leaderDisabled) throw new Error('Your leader ability is disabled by your opponent.');
  if (player.leaderUsed || leader.passive) {
    throw new Error('Leader ability has already been used or is passive.');
  }

  player.leaderUsed = true;

  const pullWeatherFromDeck = (weatherType: 'frost' | 'fog' | 'rain'): void => {
    const idx = player.deck.findIndex(
      (c) => getCardDef(c.definitionId).weather === weatherType,
    );
    if (idx === -1) {
      pushLog(
        state,
        `${player.name} used ${leader.name} (${leader.title}), but no matching weather card remained in deck.`,
        playerId,
      );
      return;
    }
    const [card] = player.deck.splice(idx, 1);
    applyWeatherCard(state, card!, playerId);
  };

  switch (player.leaderId) {
    case 'foltest_siege_master':
      player.board.siege.hornActive = true;
      pushLog(state, `${player.name} activated Foltest: The Siegemaster (Siege doubled)!`, playerId, 'horn');
      break;

    case 'foltest_lord_commander':
      clearActiveWeather(state, playerId);
      pushLog(state, `${player.name} activated Foltest: Lord Commander (Weather cleared)!`, playerId, 'clear');
      break;

    case 'foltest_king_of_temeria':
      pullWeatherFromDeck('fog');
      break;

    case 'foltest_steel_forged': {
      const destroyed = scorchEnemyRow(state, playerId, 'siege');
      pushLog(
        state,
        destroyed > 0
          ? `${player.name} activated Foltest: The Steel-Forged — scorched ${destroyed} enemy Siege unit(s)!`
          : `${player.name} activated Foltest: The Steel-Forged, but enemy Siege strength was below 10.`,
        playerId,
        'scorch',
      );
      break;
    }

    case 'emhyr_imperial_majesty':
      pullWeatherFromDeck('rain');
      break;

    case 'emhyr_relentless': {
      const oppUnits = opp.graveyard.filter((g) => {
        const d = getCardDef(g.definitionId);
        return d.type === 'unit' && !d.isHero;
      });
      if (oppUnits.length === 0) {
        pushLog(state, `${player.name} used Emhyr: The Relentless, but opponent's graveyard has no units.`, playerId);
      } else {
        state.pendingChoice = {
          type: 'leader_emhyr_relentless',
          playerId,
          candidates: oppUnits,
          prompt: "Choose a non-hero unit from your opponent's graveyard to add to your hand.",
        };
      }
      break;
    }

    case 'emhyr_emperor': {
      const revealed = shuffle([...opp.hand], rng).slice(0, 3);
      player.revealedOpponentCards = revealed;
      pushLog(
        state,
        `${player.name} used Emhyr: Emperor of Nilfgaard to inspect ${revealed.length} card(s) in ${opp.name}'s hand.`,
        playerId,
        'spy',
      );
      break;
    }

    case 'eredin_bringer_of_death':
      player.board.melee.hornActive = true;
      pushLog(state, `${player.name} activated Eredin: Bringer of Death (Melee doubled)!`, playerId, 'horn');
      break;

    case 'eredin_king_of_wild_hunt': {
      const myUnits = player.graveyard.filter((g) => {
        const d = getCardDef(g.definitionId);
        return d.type === 'unit' && !d.isHero;
      });
      if (myUnits.length === 0) {
        pushLog(state, `${player.name} used Eredin: King of the Wild Hunt, but graveyard has no units.`, playerId);
      } else {
        state.pendingChoice = {
          type: 'leader_eredin_restore',
          playerId,
          candidates: myUnits,
          prompt: 'Choose a non-hero unit from your graveyard to return to your hand.',
        };
      }
      break;
    }

    case 'eredin_commander_red_riders': {
      const weatherCards = player.deck.filter((c) => getCardDef(c.definitionId).type === 'weather');
      if (weatherCards.length === 0) {
        pushLog(state, `${player.name} used Eredin: Commander of the Red Riders, but no weather cards remain in deck.`, playerId);
      } else {
        state.pendingChoice = {
          type: 'leader_weather_pick',
          playerId,
          candidates: weatherCards,
          prompt: 'Choose a Weather card from your deck to play immediately.',
        };
      }
      break;
    }

    case 'francesca_beautiful':
      player.board.ranged.hornActive = true;
      pushLog(state, `${player.name} activated Francesca: The Beautiful (Ranged doubled)!`, playerId, 'horn');
      break;

    case 'francesca_pureblood':
      pullWeatherFromDeck('frost');
      break;

    case 'francesca_queen': {
      const destroyed = scorchEnemyRow(state, playerId, 'melee');
      pushLog(
        state,
        destroyed > 0
          ? `${player.name} activated Francesca: Queen of Dol Blathanna — scorched ${destroyed} enemy Melee unit(s)!`
          : `${player.name} activated Francesca: Queen of Dol Blathanna, but enemy Melee strength was below 10.`,
        playerId,
        'scorch',
      );
      break;
    }

    case 'crach_an_craite': {
      for (const pid of state.playerOrder) {
        const p = state.players[pid]!;
        p.deck.push(...p.graveyard);
        p.graveyard = [];
        p.deck = shuffle(p.deck, rng);
      }
      pushLog(
        state,
        `${player.name} activated Crach an Craite — both graveyards shuffled back into decks!`,
        playerId,
        'redraw',
      );
      break;
    }

    default:
      throw new Error(`Leader ability not implemented: ${player.leaderId}`);
  }
}

/**
 * Produces a strictly sanitized view for a specific player.
 * Opponent's hand and deck contents are NEVER leaked.
 */
export function getClientGameView(state: GameState, viewerId: string): ClientGameView {
  const me = state.players[viewerId];
  if (!me) {
    throw new Error(`Player ${viewerId} is not in match ${state.matchId}.`);
  }
  const oppId = getOpponentId(state, viewerId);
  const opp = state.players[oppId]!;

  const pendingForMe =
    state.pendingChoice && state.pendingChoice.playerId === viewerId
      ? state.pendingChoice
      : null;

  // Derive perspective-sensitive SFX so losers/inactive players hear the right audio
  let viewerSfx = state.lastSfx;
  if (viewerSfx === 'game_win' || viewerSfx === 'game_lose') {
    if (state.winnerId === viewerId) viewerSfx = 'game_win';
    else viewerSfx = 'game_lose';
  } else if (viewerSfx === 'round_win' || viewerSfx === 'round_lose') {
    const lastRound = state.roundHistory[state.roundHistory.length - 1];
    if (lastRound) {
      viewerSfx = lastRound.winnerId === viewerId ? 'round_win' : 'round_lose';
    }
  } else if (viewerSfx === 'turn_me' || viewerSfx === 'turn_op') {
    viewerSfx = state.activePlayerId === viewerId ? 'turn_me' : 'turn_op';
  }

  return {
    matchId: state.matchId,
    phase: state.phase,
    roundNumber: state.roundNumber,
    turnNumber: state.turnNumber,
    activePlayerId: state.activePlayerId,
    coinFlipChooserId: state.coinFlipChooserId,
    me: structuredClone(me),
    opponent: {
      id: opp.id,
      name: opp.name,
      faction: opp.faction,
      leaderId: opp.leaderId,
      leaderUsed: opp.leaderUsed,
      leaderDisabled: opp.leaderDisabled,
      gems: opp.gems,
      passed: opp.passed,
      handCount: opp.hand.length,
      deckCount: opp.deck.length,
      graveyard: structuredClone(opp.graveyard),
      board: structuredClone(opp.board),
      mulliganDone: opp.mulliganDone,
    },
    weather: structuredClone(state.weather),
    pendingChoice: pendingForMe ? structuredClone(pendingForMe) : null,
    opponentChoosing: Boolean(state.pendingChoice && state.pendingChoice.playerId !== viewerId),
    roundHistory: structuredClone(state.roundHistory),
    winnerId: state.winnerId,
    log: structuredClone(state.log),
    lastSfx: viewerSfx,
    scores: {
      me: getPlayerScores(state, viewerId),
      opponent: getPlayerScores(state, oppId),
    },
  };
}
