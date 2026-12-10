import {
  cardPoints,
  cardsPoints,
  findWinningPairing,
  hasBura,
  RANK_STRENGTH,
} from './engine.js';

function combinations(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const result = [];
  function helper(start, current) {
    if (current.length === k) {
      result.push([...current]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      current.push(arr[i]);
      helper(i + 1, current);
      current.pop();
    }
  }
  helper(0, []);
  return result;
}

function cardKeepValue(card, trumpSuit) {
  const isTrump = card.suit === trumpSuit;
  return (
    (isTrump ? 25 : 0) +
    cardPoints(card) * 1.4 +
    RANK_STRENGTH[card.rank] * 0.8
  );
}

/**
 * Decides the best action for the AI bot given the BuraGame instance and bot's seat index.
 * Returns one of:
 *   { action: 'declare_bura' }
 *   { action: 'declare_31' }
 *   { action: 'attack', cardIds: string[] }
 *   { action: 'defend', cardIds: string[], mode: 'beat' | 'discard' }
 */
export function chooseBotAction(game, botIdx) {
  const bot = game.players[botIdx];
  const hand = bot.hand;
  const trumpSuit = game.trumpSuit;

  if (game.phase === 'attack' && game.attackerIdx === botIdx) {
    // 1. Instant win with Bura
    if (hasBura(hand, trumpSuit)) {
      return { action: 'declare_bura' };
    }

    // 2. Declare 31 if we already have >= 31 points
    const currentScore = cardsPoints(bot.tricks);
    if (currentScore >= 31) {
      return { action: 'declare_31' };
    }

    // 3. Group cards by suit
    const bySuit = new Map();
    for (const card of hand) {
      if (!bySuit.has(card.suit)) bySuit.set(card.suit, []);
      bySuit.get(card.suit).push(card);
    }

    // Generate all valid attack candidates (1..3 cards of same suit)
    const candidates = [];
    for (const [suit, cards] of bySuit.entries()) {
      const sorted = [...cards].sort(
        (a, b) => RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]
      );
      // All non-empty subsets of this suit
      for (let k = 1; k <= sorted.length; k++) {
        for (const subset of combinations(sorted, k)) {
          candidates.push({ suit, cards: subset });
        }
      }
    }

    // Score each candidate attack
    let best = candidates[0];
    let bestScore = -Infinity;

    for (const cand of candidates) {
      const isTrump = cand.suit === trumpSuit;
      const pts = cardsPoints(cand.cards);
      const count = cand.cards.length;
      const avgStrength =
        cand.cards.reduce((s, c) => s + RANK_STRENGTH[c.rank], 0) / count;

      let score = 0;

      // Multi-card non-trump attacks are strong (harder for opponent to beat all)
      if (!isTrump && count >= 2) {
        score += count * 12 + avgStrength * 1.5;
        // Slightly prefer leading points if backed by high cards (A/10)
        if (cand.cards.some((c) => c.rank === 'A')) score += 6;
      } else if (!isTrump && count === 1) {
        // Single non-trump: prefer low-point probe or Ace
        if (cand.cards[0].rank === 'A') {
          score += 10;
        } else if (pts === 0) {
          score += 9 - avgStrength * 0.4;
        } else {
          // Risky to lead lone 10 or K/Q/J
          score += 4 - pts * 0.3;
        }
      } else {
        // Trump lead: prefer when we have multiple trumps or high trumps late game
        if (count >= 2) {
          score += 11 + avgStrength;
        } else if (game.deck.length <= 6) {
          score += 8 + avgStrength * 0.6;
        } else {
          // Save single trump for defense
          score -= 5 + pts * 0.5;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    return {
      action: 'attack',
      cardIds: best.cards.map((c) => c.id),
    };
  }

  if (game.phase === 'defend' && game.defenderIdx === botIdx) {
    const attackCards = game.table.attack;
    const n = attackCards.length;
    const attackPts = cardsPoints(attackCards);
    const subsets = combinations(hand, n);

    let bestBeat = null;
    let bestBeatCost = Infinity;

    for (const subset of subsets) {
      const pairing = findWinningPairing(subset, attackCards, trumpSuit);
      if (pairing) {
        const cost = subset.reduce(
          (sum, c) => sum + cardKeepValue(c, trumpSuit),
          0
        );
        if (cost < bestBeatCost) {
          bestBeatCost = cost;
          bestBeat = subset;
        }
      }
    }

    // Find cheapest discard option
    let bestDiscard = subsets[0];
    let bestDiscardCost = Infinity;
    for (const subset of subsets) {
      const cost = subset.reduce(
        (sum, c) => sum + cardKeepValue(c, trumpSuit),
        0
      );
      if (cost < bestDiscardCost) {
        bestDiscardCost = cost;
        bestDiscard = subset;
      }
    }

    if (bestBeat) {
      const myScore = cardsPoints(bot.tricks);
      const gainPts = attackPts + cardsPoints(bestBeat);
      const usesHighTrump = bestBeat.some(
        (c) => c.suit === trumpSuit && (c.rank === 'A' || c.rank === '10')
      );

      // Beat if it gives points, gets us to 31, or doesn't waste a high trump on 0-point junk
      const worthBeating =
        myScore + gainPts >= 31 ||
        attackPts >= 4 ||
        !usesHighTrump ||
        game.deck.length <= 6 ||
        bestDiscardCost > 18;

      if (worthBeating) {
        return {
          action: 'defend',
          cardIds: bestBeat.map((c) => c.id),
          mode: 'beat',
        };
      }
    }

    return {
      action: 'defend',
      cardIds: bestDiscard.map((c) => c.id),
      mode: 'discard',
    };
  }

  return null;
}
