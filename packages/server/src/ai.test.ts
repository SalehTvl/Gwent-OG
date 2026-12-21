import { describe, expect, it } from 'vitest';
import { applyAction, createGame, DEFAULT_DECKS } from '@gwent/shared';
import type { GameState } from '@gwent/shared';
import { chooseAiAction } from './ai.js';

function makePlayingState(): GameState {
  let state = createGame({
    matchId: 'ai-test',
    players: [
      { id: 'ai', name: 'AI', deck: DEFAULT_DECKS.northern_realms },
      { id: 'human', name: 'Human', deck: DEFAULT_DECKS.nilfgaard },
    ],
  });
  state = applyAction(state, 'ai', { type: 'FINISH_MULLIGAN' });
  state = applyAction(state, 'human', { type: 'FINISH_MULLIGAN' });
  state.activePlayerId = 'ai';
  return state;
}

describe('Gwent AI Heuristics', () => {
  it('passes immediately if opponent already passed and AI is ahead', () => {
    const state = makePlayingState();
    state.players.human!.passed = true;
    state.players.ai!.board.melee.units.push({ instanceId: 'u1', definitionId: 'neutral_geralt' });

    const action = chooseAiAction(state, 'ai');
    expect(action.type).toBe('PASS');
  });

  it('prioritizes playing Spy cards early', () => {
    const state = makePlayingState();
    state.players.ai!.hand = [
      { instanceId: 'u1', definitionId: 'nr_ves' },
      { instanceId: 'spy1', definitionId: 'nr_dijkstra' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({
      type: 'PLAY_CARD',
      cardInstanceId: 'spy1',
      targetRow: 'melee',
    });
  });

  it('uses Decoy to bounce an enemy spy sitting on its board', () => {
    const state = makePlayingState();
    state.players.ai!.board.melee.units.push({ instanceId: 'sp1', definitionId: 'ng_vattier' });
    state.players.ai!.hand = [
      { instanceId: 'dec1', definitionId: 'special_decoy' },
      { instanceId: 'u1', definitionId: 'nr_ves' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({
      type: 'PLAY_CARD',
      cardInstanceId: 'dec1',
      targetUnitInstanceId: 'sp1',
    });
  });

  it('plays Scorch when opponent has the highest non-hero unit (>=8)', () => {
    const state = makePlayingState();
    state.players.human!.board.ranged.units.push({
      instanceId: 'opp1',
      definitionId: 'ng_black_archer',
    });
    state.players.ai!.hand = [
      { instanceId: 'sc1', definitionId: 'special_scorch' },
      { instanceId: 'u1', definitionId: 'nr_ves' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({ type: 'PLAY_CARD', cardInstanceId: 'sc1' });
  });

  it('plays Commander\'s Horn on a strong non-hero row', () => {
    const state = makePlayingState();
    state.players.ai!.board.siege.units.push(
      { instanceId: 's1', definitionId: 'nr_catapult' },
      { instanceId: 's2', definitionId: 'nr_trebuchet' },
    );
    state.players.ai!.hand = [
      { instanceId: 'h1', definitionId: 'special_horn' },
      { instanceId: 'u1', definitionId: 'nr_ves' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({
      type: 'PLAY_CARD',
      cardInstanceId: 'h1',
      targetRow: 'siege',
    });
  });

  it('plays Clear Weather when weather hurts AI significantly more than opponent', () => {
    const state = makePlayingState();
    state.weather.frost = true;
    state.players.ai!.board.melee.units.push(
      { instanceId: 'm1', definitionId: 'nr_ves' },
      { instanceId: 'm2', definitionId: 'nr_siegfried' },
    );
    state.players.ai!.hand = [
      { instanceId: 'cw1', definitionId: 'weather_clear' },
      { instanceId: 'u1', definitionId: 'nr_yarpen' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({ type: 'PLAY_CARD', cardInstanceId: 'cw1' });
  });

  it('plays offensive Weather when opponent has a strong vulnerable row', () => {
    const state = makePlayingState();
    state.players.human!.board.ranged.units.push(
      { instanceId: 'r1', definitionId: 'ng_black_archer' },
      { instanceId: 'r2', definitionId: 'ng_assire' },
    );
    state.players.ai!.hand = [
      { instanceId: 'wf1', definitionId: 'weather_fog' },
      { instanceId: 'u1', definitionId: 'nr_yarpen' },
    ];
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({ type: 'PLAY_CARD', cardInstanceId: 'wf1' });
  });

  it('resolves medic_revive pending choice by picking highest priority graveyard unit', () => {
    const state = makePlayingState();
    state.pendingChoice = {
      type: 'medic_revive',
      playerId: 'ai',
      candidates: [
        { instanceId: 'g1', definitionId: 'nr_ves' },
        { instanceId: 'g2', definitionId: 'nr_thaler' },
      ],
      prompt: 'Revive',
    };
    const action = chooseAiAction(state, 'ai');
    expect(action).toEqual({
      type: 'RESOLVE_CHOICE',
      cardInstanceId: 'g2',
      targetRow: 'siege',
    });
  });

  it('does NOT waste Weather on Hero-only rows or Horn on rows with Dandelion', () => {
    const state = makePlayingState();
    // Opponent has Geralt (15 Hero) on melee -> immune to Frost
    state.players.human!.board.melee.units.push({ instanceId: 'h1', definitionId: 'neutral_geralt' });
    // AI already has Dandelion + units on melee -> row is already doubled
    state.players.ai!.board.melee.units.push(
      { instanceId: 'd1', definitionId: 'neutral_dandelion' },
      { instanceId: 'm1', definitionId: 'nr_ves' },
      { instanceId: 'm2', definitionId: 'nr_siegfried' },
    );
    state.players.ai!.hand = [
      { instanceId: 'wf1', definitionId: 'weather_frost' },
      { instanceId: 'horn1', definitionId: 'special_horn' },
      { instanceId: 'u1', definitionId: 'nr_yarpen' },
    ];
    const action = chooseAiAction(state, 'ai');
    // Should play Yarpen instead of wasting Frost or Horn
    expect(action).toEqual({
      type: 'PLAY_CARD',
      cardInstanceId: 'u1',
      targetRow: 'melee',
    });
  });
});
