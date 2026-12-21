export type FactionId =
  | 'northern_realms'
  | 'nilfgaard'
  | 'monsters'
  | 'scoiatael'
  | 'skellige';

export type CombatRow = 'melee' | 'ranged' | 'siege';

export type CardType = 'unit' | 'special' | 'weather';

export type CardAbility =
  | 'spy'
  | 'medic'
  | 'tight_bond'
  | 'morale_boost'
  | 'muster'
  | 'scorch_row'
  | 'scorch_board'
  | 'commanders_horn'
  | 'decoy'
  | 'mardroeme'
  | 'berserker'
  | 'avenger';

export type WeatherEffect = 'frost' | 'fog' | 'rain' | 'storm' | 'clear';

export type ArtArchetype =
  | 'witcher'
  | 'sorceress'
  | 'knight'
  | 'archer'
  | 'siege'
  | 'spy'
  | 'medic'
  | 'monster'
  | 'vampire'
  | 'crone'
  | 'elf'
  | 'dwarf'
  | 'viking'
  | 'ship'
  | 'beast'
  | 'weather_frost'
  | 'weather_fog'
  | 'weather_rain'
  | 'weather_clear'
  | 'weather_storm'
  | 'special_horn'
  | 'special_scorch'
  | 'special_decoy'
  | 'special_mardroeme'
  | 'leader';

export interface CardDefinition {
  id: string;
  name: string;
  faction: FactionId | 'neutral';
  type: CardType;
  /** Valid combat rows for unit cards (agile units have ['melee', 'ranged']) */
  rows: CombatRow[];
  strength: number;
  isHero: boolean;
  ability?: CardAbility;
  weather?: WeatherEffect;
  bondGroup?: string;
  musterGroup?: string;
  /** Optional: summons cards belonging to this musterGroup without itself being summoned by that group (e.g. Gaunter O'Dimm -> Darkness) */
  musterSummonsGroup?: string;
  /** For berserker / avenger transformations */
  transformsInto?: string;
  /** Maximum copies allowed in a deck (matches Witcher 3 collection) */
  maxCopies: number;
  quote: string;
  archetype: ArtArchetype;
  /** Optional: true for token cards summoned by transformations (not collectible) */
  isToken?: boolean;
}

export interface LeaderDefinition {
  id: string;
  name: string;
  title: string;
  faction: FactionId;
  description: string;
  passive?: boolean;
}

export interface FactionInfo {
  id: FactionId;
  name: string;
  subtitle: string;
  perkTitle: string;
  perkDescription: string;
  primaryColor: string;
  accentColor: string;
}

export interface CardInstance {
  instanceId: string;
  definitionId: string;
  /** Tracks original owner for shared zones such as active weather cards */
  ownerId?: string;
}

export interface RowState {
  units: CardInstance[];
  hornActive: boolean;
  hornCard?: CardInstance;
  mardroemeActive: boolean;
}

export interface BoardSide {
  melee: RowState;
  ranged: RowState;
  siege: RowState;
}

export interface DeckConfig {
  faction: FactionId;
  leaderId: string;
  cardIds: string[];
}

export type GamePhase =
  | 'coin_flip_choice' // Scoia'tael player chooses who goes first
  | 'mulligan'         // Both players may redraw up to 2 cards
  | 'playing'          // Active round turns
  | 'round_end'        // Brief summary between rounds (auto or ready)
  | 'game_over';       // Match finished

export type PendingChoiceType =
  | 'medic_revive'
  | 'decoy_target'
  | 'leader_emhyr_relentless'
  | 'leader_eredin_restore'
  | 'leader_weather_pick'
  | 'agile_row';

export interface PendingChoice {
  type: PendingChoiceType;
  playerId: string;
  /** Optional source card instance being resolved */
  sourceCardInstanceId?: string;
  /** Candidate cards (e.g. graveyard units or weather cards in deck) */
  candidates?: CardInstance[];
  /** Valid target rows if choosing row */
  validRows?: CombatRow[];
  /** Valid board unit instanceIds for decoy */
  validTargetIds?: string[];
  prompt: string;
}

export interface RoundResult {
  roundNumber: number;
  scores: Record<string, number>;
  winnerId: string | null; // null = draw (both lose a gem)
  reason?: string;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  playerId?: string;
  message: string;
  sfx?: SfxType;
}

export type SfxType =
  | 'card'
  | 'hero'
  | 'spy'
  | 'medic'
  | 'horn'
  | 'morale'
  | 'bond'
  | 'muster'
  | 'scorch'
  | 'frost'
  | 'fog'
  | 'rain'
  | 'clear'
  | 'redraw'
  | 'pass'
  | 'turn_me'
  | 'turn_op'
  | 'round_win'
  | 'round_lose'
  | 'game_win'
  | 'game_lose'
  | 'game_start'
  | 'decoy';

export interface PlayerState {
  id: string;
  name: string;
  faction: FactionId;
  leaderId: string;
  leaderUsed: boolean;
  leaderDisabled: boolean;
  gems: number; // starts at 2
  passed: boolean;
  hand: CardInstance[];
  deck: CardInstance[];
  graveyard: CardInstance[];
  board: BoardSide;
  mulliganRemaining: number;
  mulliganDone: boolean;
  /** Cards revealed temporarily (e.g. Emhyr Emperor of Nilfgaard) */
  revealedOpponentCards?: CardInstance[];
}

export interface GameState {
  matchId: string;
  phase: GamePhase;
  roundNumber: number;
  turnNumber: number;
  playerOrder: [string, string];
  activePlayerId: string;
  /** Who gets to choose first player (if Scoia'tael perk applies) */
  coinFlipChooserId: string | null;
  players: Record<string, PlayerState>;
  weather: {
    frost: boolean;
    fog: boolean;
    rain: boolean;
    cards: CardInstance[];
  };
  pendingChoice: PendingChoice | null;
  roundHistory: RoundResult[];
  winnerId: string | null;
  log: GameLogEntry[];
  lastSfx?: SfxType;
  /** Monotonic counter for deterministic card instance IDs */
  nextInstanceSeq: number;
}

/** Sanitized view sent to a specific player (never leaks opponent hand/deck) */
export interface SanitizedOpponentState {
  id: string;
  name: string;
  faction: FactionId;
  leaderId: string;
  leaderUsed: boolean;
  leaderDisabled: boolean;
  gems: number;
  passed: boolean;
  handCount: number;
  deckCount: number;
  graveyard: CardInstance[];
  board: BoardSide;
  mulliganDone: boolean;
}

export interface ClientGameView {
  matchId: string;
  phase: GamePhase;
  roundNumber: number;
  turnNumber: number;
  activePlayerId: string;
  coinFlipChooserId: string | null;
  me: PlayerState;
  opponent: SanitizedOpponentState;
  weather: GameState['weather'];
  /** Only populated if pendingChoice belongs to `me` */
  pendingChoice: PendingChoice | null;
  /** Indicates if opponent is making a choice */
  opponentChoosing: boolean;
  roundHistory: RoundResult[];
  winnerId: string | null;
  log: GameLogEntry[];
  lastSfx?: SfxType;
  scores: {
    me: { melee: number; ranged: number; siege: number; total: number };
    opponent: { melee: number; ranged: number; siege: number; total: number };
  };
}

export type PlayerAction =
  | { type: 'CHOOSE_FIRST_PLAYER'; firstPlayerId: string }
  | { type: 'MULLIGAN_CARD'; cardInstanceId: string }
  | { type: 'FINISH_MULLIGAN' }
  | {
      type: 'PLAY_CARD';
      cardInstanceId: string;
      targetRow?: CombatRow;
      targetUnitInstanceId?: string;
    }
  | { type: 'USE_LEADER' }
  | { type: 'PASS' }
  | {
      type: 'RESOLVE_CHOICE';
      cardInstanceId?: string;
      targetRow?: CombatRow;
      targetUnitInstanceId?: string;
      skip?: boolean;
    }
  | { type: 'FORFEIT' };
