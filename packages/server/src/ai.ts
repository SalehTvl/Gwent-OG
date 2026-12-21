import {
  getCardDef,
  getPlayerScores,
  getUnitEffectiveStrength,
  LEADERS,
} from '@gwent/shared';
import type { CombatRow, GameState, PlayerAction } from '@gwent/shared';

const ALL_ROWS: CombatRow[] = ['melee', 'ranged', 'siege'];

export function chooseAiAction(state: GameState, aiId: string): PlayerAction {
  const ai = state.players[aiId];
  if (!ai) {
    return { type: 'PASS' };
  }
  const oppId = state.playerOrder[0] === aiId ? state.playerOrder[1] : state.playerOrder[0];
  const opp = state.players[oppId]!;

  // 1. Coin flip choice (Scoia'tael perk): let opponent go first for card advantage
  if (state.phase === 'coin_flip_choice') {
    return { type: 'CHOOSE_FIRST_PLAYER', firstPlayerId: oppId };
  }

  // 2. Mulligan: redraw excess weather or weakest non-spy/non-medic unit
  if (state.phase === 'mulligan') {
    if (ai.mulliganRemaining > 0 && ai.deck.length > 0) {
      const candidate = ai.hand.find((c) => {
        const d = getCardDef(c.definitionId);
        return d.type === 'weather' || (d.type === 'unit' && !d.isHero && !d.ability && d.strength <= 4);
      });
      if (candidate) {
        return { type: 'MULLIGAN_CARD', cardInstanceId: candidate.instanceId };
      }
    }
    return { type: 'FINISH_MULLIGAN' };
  }

  // 3. Pending choice resolution
  if (state.pendingChoice && state.pendingChoice.playerId === aiId) {
    const choice = state.pendingChoice;
    if (choice.type === 'medic_revive' || choice.type === 'leader_emhyr_relentless' || choice.type === 'leader_eredin_restore') {
      const candidates = choice.candidates ?? [];
      if (candidates.length === 0) {
        return { type: 'RESOLVE_CHOICE', skip: true };
      }
      // Prefer spies, then medics, then highest strength
      const sorted = [...candidates].sort((a, b) => {
        const da = getCardDef(a.definitionId);
        const db = getCardDef(b.definitionId);
        const scoreA = (da.ability === 'spy' ? 50 : da.ability === 'medic' ? 30 : 0) + da.strength;
        const scoreB = (db.ability === 'spy' ? 50 : db.ability === 'medic' ? 30 : 0) + db.strength;
        return scoreB - scoreA;
      });
      const best = sorted[0]!;
      const bestDef = getCardDef(best.definitionId);
      return {
        type: 'RESOLVE_CHOICE',
        cardInstanceId: best.instanceId,
        targetRow: bestDef.rows[0],
      };
    }

    if (choice.type === 'leader_weather_pick') {
      const candidates = choice.candidates ?? [];
      const pick = candidates[0];
      if (!pick) return { type: 'RESOLVE_CHOICE', skip: true };
      return { type: 'RESOLVE_CHOICE', cardInstanceId: pick.instanceId };
    }

    if (choice.type === 'decoy_target') {
      const targetId = choice.validTargetIds?.[0];
      if (!targetId) return { type: 'RESOLVE_CHOICE', skip: true };
      return { type: 'RESOLVE_CHOICE', targetUnitInstanceId: targetId };
    }
  }

  // 4. Playing phase
  const myScore = getPlayerScores(state, aiId).total;
  const oppScore = getPlayerScores(state, oppId).total;
  const oppPassed = opp.passed;

  // If opponent already passed and we are winning (or tied as Nilfgaard), pass immediately!
  const winningTie = myScore === oppScore && ai.faction === 'nilfgaard' && opp.faction !== 'nilfgaard';
  if (oppPassed && (myScore > oppScore || winningTie)) {
    return { type: 'PASS' };
  }

  // If we have 0 cards left, use leader if available and helpful, otherwise pass
  if (ai.hand.length === 0) {
    if (!ai.leaderUsed && !ai.leaderDisabled && !LEADERS[ai.leaderId]?.passive) {
      return { type: 'USE_LEADER' };
    }
    return { type: 'PASS' };
  }

  // Strategic pass in Round 1 when far behind (>25 pts) and still have 2 gems (save cards for R2/R3)
  if (
    state.roundNumber === 1 &&
    ai.gems === 2 &&
    !oppPassed &&
    oppScore - myScore >= 26 &&
    ai.hand.length <= opp.hand.length
  ) {
    return { type: 'PASS' };
  }

  // Strategic pass if opponent passed and gap is huge (>22) while we have 2 gems and few cards
  if (oppPassed && ai.gems === 2 && oppScore - myScore > 25 && ai.hand.length <= 4) {
    return { type: 'PASS' };
  }

  // Priority 1: Play Spies early (when not opponent-passed and winning)
  const spyCard = ai.hand.find((c) => getCardDef(c.definitionId).ability === 'spy');
  if (spyCard && (!oppPassed || state.roundNumber < 3)) {
    const def = getCardDef(spyCard.definitionId);
    return { type: 'PLAY_CARD', cardInstanceId: spyCard.instanceId, targetRow: def.rows[0] };
  }

  // Priority 2: Use Decoy on a spy sitting on our board!
  const decoyCard = ai.hand.find((c) => getCardDef(c.definitionId).ability === 'decoy');
  if (decoyCard) {
    for (const r of ALL_ROWS) {
      const spyOnMyBoard = ai.board[r].units.find((u) => {
        const d = getCardDef(u.definitionId);
        return !d.isHero && (d.ability === 'spy' || d.ability === 'medic');
      });
      if (spyOnMyBoard) {
        return {
          type: 'PLAY_CARD',
          cardInstanceId: decoyCard.instanceId,
          targetUnitInstanceId: spyOnMyBoard.instanceId,
        };
      }
    }
  }

  // Priority 3: Scorch if opponent owns the highest non-hero unit(s) (>= 8 strength) and we don't
  const scorchCard = ai.hand.find((c) => getCardDef(c.definitionId).ability === 'scorch_board' && getCardDef(c.definitionId).type === 'special');
  if (scorchCard) {
    let myMax = 0;
    let oppMax = 0;
    for (const r of ALL_ROWS) {
      for (const u of ai.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (d.type === 'unit' && !d.isHero) {
          myMax = Math.max(myMax, getUnitEffectiveStrength(state, aiId, r, u.instanceId));
        }
      }
      for (const u of opp.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (d.type === 'unit' && !d.isHero) {
          oppMax = Math.max(oppMax, getUnitEffectiveStrength(state, oppId, r, u.instanceId));
        }
      }
    }
    if (oppMax >= 8 && oppMax > myMax) {
      return { type: 'PLAY_CARD', cardInstanceId: scorchCard.instanceId };
    }
  }

  // Priority 4: Clear Weather if weather hurts us more than opponent
  const clearCard = ai.hand.find((c) => getCardDef(c.definitionId).weather === 'clear');
  if (clearCard && (state.weather.frost || state.weather.fog || state.weather.rain)) {
    let myAffected = 0;
    let oppAffected = 0;
    const checks: Array<[CombatRow, boolean]> = [
      ['melee', state.weather.frost],
      ['ranged', state.weather.fog],
      ['siege', state.weather.rain],
    ];
    for (const [r, active] of checks) {
      if (!active) continue;
      for (const u of ai.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (!d.isHero && d.strength > 1) myAffected += d.strength - 1;
      }
      for (const u of opp.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (!d.isHero && d.strength > 1) oppAffected += d.strength - 1;
      }
    }
    if (myAffected > oppAffected + 4) {
      return { type: 'PLAY_CARD', cardInstanceId: clearCard.instanceId };
    }
  }

  // Priority 5: Commander's Horn on a row with >= 10 non-hero strength (skip if Horn or Horn-unit already present)
  const hornCard = ai.hand.find((c) => getCardDef(c.definitionId).id === 'special_horn');
  if (hornCard) {
    let bestRow: CombatRow | null = null;
    let bestGain = 9;
    for (const r of ALL_ROWS) {
      if (ai.board[r].hornActive) continue;
      const hasHornUnit = ai.board[r].units.some(
        (u) => getCardDef(u.definitionId).ability === 'commanders_horn',
      );
      if (hasHornUnit) continue;
      let nonHeroSum = 0;
      for (const u of ai.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (d.type === 'unit' && !d.isHero) {
          nonHeroSum += getUnitEffectiveStrength(state, aiId, r, u.instanceId);
        }
      }
      if (nonHeroSum > bestGain) {
        bestGain = nonHeroSum;
        bestRow = r;
      }
    }
    if (bestRow) {
      return { type: 'PLAY_CARD', cardInstanceId: hornCard.instanceId, targetRow: bestRow };
    }
  }

  // Priority 6: Offensive Weather if opponent has >= 12 non-hero strength in that row and we have less
  const weatherHand = ai.hand.filter((c) => {
    const w = getCardDef(c.definitionId).weather;
    return w && w !== 'clear';
  });
  for (const wc of weatherHand) {
    const w = getCardDef(wc.definitionId).weather!;
    const rows: CombatRow[] =
      w === 'frost' ? ['melee'] : w === 'fog' ? ['ranged'] : w === 'rain' ? ['siege'] : ['ranged', 'siege'];
    let oppLoss = 0;
    let myLoss = 0;
    for (const r of rows) {
      if ((r === 'melee' && state.weather.frost) || (r === 'ranged' && state.weather.fog) || (r === 'siege' && state.weather.rain)) {
        continue;
      }
      for (const u of opp.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (d.type === 'unit' && !d.isHero) {
          const eff = getUnitEffectiveStrength(state, oppId, r, u.instanceId);
          if (eff > 1) oppLoss += eff - 1;
        }
      }
      for (const u of ai.board[r].units) {
        const d = getCardDef(u.definitionId);
        if (d.type === 'unit' && !d.isHero) {
          const eff = getUnitEffectiveStrength(state, aiId, r, u.instanceId);
          if (eff > 1) myLoss += eff - 1;
        }
      }
    }
    if (oppLoss >= 12 && oppLoss > myLoss + 6) {
      return { type: 'PLAY_CARD', cardInstanceId: wc.instanceId };
    }
  }

  // Priority 7: Play best unit card (prefer muster / bond / medic with graveyard / solid units)
  const units = ai.hand.filter((c) => getCardDef(c.definitionId).type === 'unit');
  if (units.length > 0) {
    const hasGraveyardTarget = ai.graveyard.some((g) => {
      const d = getCardDef(g.definitionId);
      return d.type === 'unit' && !d.isHero;
    });

    const scored = units.map((c) => {
      const d = getCardDef(c.definitionId);
      let score = d.strength;
      if (d.ability === 'muster') score += 8;
      if (d.ability === 'tight_bond') score += 5;
      if (d.ability === 'medic' && hasGraveyardTarget) score += 10;
      if (d.ability === 'morale_boost') score += 4;
      // Save Heroes slightly for later rounds if we're in Round 1 and not desperate
      if (d.isHero && state.roundNumber === 1 && !oppPassed) score -= 3;
      return { card: c, def: d, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0]!;
    // Pick best row for agile units (avoid weathered row if possible)
    let targetRow = chosen.def.rows[0]!;
    if (chosen.def.rows.length > 1) {
      const unweathered = chosen.def.rows.find(
        (r) => !(r === 'melee' && state.weather.frost) && !(r === 'ranged' && state.weather.fog),
      );
      if (unweathered) targetRow = unweathered;
    }

    return {
      type: 'PLAY_CARD',
      cardInstanceId: chosen.card.instanceId,
      targetRow,
    };
  }

  // Priority 8: Use Leader if still available
  if (!ai.leaderUsed && !ai.leaderDisabled && !LEADERS[ai.leaderId]?.passive) {
    return { type: 'USE_LEADER' };
  }

  // Otherwise pass
  return { type: 'PASS' };
}
