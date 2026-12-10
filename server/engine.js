import crypto from 'node:crypto';

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS = ['6', '7', '8', '9', 'J', 'Q', 'K', '10', 'A'];

export const RANK_STRENGTH = {
  '6': 0,
  '7': 1,
  '8': 2,
  '9': 3,
  'J': 4,
  'Q': 5,
  'K': 6,
  '10': 7,
  'A': 8,
};

export const RANK_POINTS = {
  '6': 0,
  '7': 0,
  '8': 0,
  '9': 0,
  'J': 2,
  'Q': 3,
  'K': 4,
  '10': 10,
  'A': 11,
};

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank}_${suit}`,
        rank,
        suit,
        points: RANK_POINTS[rank],
        strength: RANK_STRENGTH[rank],
      });
    }
  }
  return deck;
}

export function shuffle(cards) {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function cardPoints(card) {
  return RANK_POINTS[card.rank] ?? 0;
}

export function cardsPoints(cards) {
  let total = 0;
  for (const c of cards) total += cardPoints(c);
  return total;
}

export function canBeatSingle(defCard, atkCard, trumpSuit) {
  if (defCard.suit === atkCard.suit) {
    return RANK_STRENGTH[defCard.rank] > RANK_STRENGTH[atkCard.rank];
  }
  if (defCard.suit === trumpSuit && atkCard.suit !== trumpSuit) {
    return true;
  }
  return false;
}

function getPermutations(arr) {
  if (arr.length <= 1) return [arr];
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const perm of getPermutations(rest)) {
      result.push([arr[i], ...perm]);
    }
  }
  return result;
}

/**
 * Finds a 1-to-1 pairing where every defCard beats its paired atkCard.
 * Returns array of { atk, def } in order of atkCards, or null if impossible.
 */
export function findWinningPairing(defCards, atkCards, trumpSuit) {
  if (!Array.isArray(defCards) || !Array.isArray(atkCards)) return null;
  if (defCards.length === 0 || defCards.length !== atkCards.length) return null;

  const perms = getPermutations(defCards);
  for (const perm of perms) {
    let allBeat = true;
    for (let i = 0; i < atkCards.length; i++) {
      if (!canBeatSingle(perm[i], atkCards[i], trumpSuit)) {
        allBeat = false;
        break;
      }
    }
    if (allBeat) {
      return atkCards.map((atk, i) => ({ atk, def: perm[i] }));
    }
  }
  return null;
}

export function isValidAttack(cards) {
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 3) {
    return false;
  }
  const firstSuit = cards[0].suit;
  return cards.every((c) => c.suit === firstSuit);
}

export function hasBura(hand, trumpSuit) {
  return (
    Array.isArray(hand) &&
    hand.length === 3 &&
    hand.every((c) => c.suit === trumpSuit)
  );
}

export class BuraGame {
  constructor(options = {}) {
    this.options = {
      targetWins: Number(options.targetWins) || 3,
      showScore: options.showScore !== false,
    };
    this.players = [
      { id: null, name: 'Игрок 1', isBot: false, hand: [], tricks: [], wins: 0 },
      { id: null, name: 'Игрок 2', isBot: false, hand: [], tricks: [], wins: 0 },
    ];
    this.phase = 'waiting'; // waiting | attack | defend | trick_result | round_over | match_over
    this.deck = [];
    this.trumpCard = null;
    this.trumpSuit = null;
    this.attackerIdx = 0;
    this.roundNumber = 0;
    this.table = this.createEmptyTable();
    this.lastRoundSummary = null;
    this.matchWinnerIdx = null;
    this.lastEvent = null;
  }

  createEmptyTable() {
    return {
      attack: [],
      defend: [],
      pairing: null,
      defended: false,
      discardedCount: 0,
      trickWinnerIdx: null,
      trickPoints: 0,
    };
  }

  get defenderIdx() {
    return 1 - this.attackerIdx;
  }

  setPlayer(idx, { id, name, isBot = false }) {
    this.players[idx] = {
      id,
      name,
      isBot,
      hand: [],
      tricks: [],
      wins: 0,
    };
  }

  startMatch() {
    this.players[0].wins = 0;
    this.players[1].wins = 0;
    this.roundNumber = 0;
    this.matchWinnerIdx = null;
    this.lastRoundSummary = null;
    const firstAttacker = crypto.randomInt(0, 2);
    this.startRound(firstAttacker);
  }

  startRound(firstAttackerIdx) {
    this.roundNumber += 1;
    this.deck = shuffle(createDeck());
    this.players[0].hand = [];
    this.players[0].tricks = [];
    this.players[1].hand = [];
    this.players[1].tricks = [];
    this.table = this.createEmptyTable();
    this.lastRoundSummary = null;

    // Deal 3 cards to each player
    for (let i = 0; i < 3; i++) {
      this.players[0].hand.push(this.deck.pop());
      this.players[1].hand.push(this.deck.pop());
    }

    // Bottom card of deck (index 0) is the face-up trump card
    this.trumpCard = this.deck[0];
    this.trumpSuit = this.trumpCard.suit;

    this.attackerIdx =
      typeof firstAttackerIdx === 'number'
        ? firstAttackerIdx
        : crypto.randomInt(0, 2);
    this.phase = 'attack';
    this.lastEvent = {
      type: 'round_started',
      roundNumber: this.roundNumber,
      attackerIdx: this.attackerIdx,
      trumpSuit: this.trumpSuit,
    };
  }

  extractCardsFromHand(playerIdx, cardIds) {
    if (!Array.isArray(cardIds) || cardIds.length === 0) {
      throw new Error('Выберите карты для хода');
    }
    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== cardIds.length) {
      throw new Error('Дублирующиеся карты');
    }
    const hand = this.players[playerIdx].hand;
    const selected = [];
    for (const id of cardIds) {
      const card = hand.find((c) => c.id === id);
      if (!card) {
        throw new Error('Карта не найдена в руке');
      }
      selected.push(card);
    }
    return selected;
  }

  removeCardsFromHand(playerIdx, cardIds) {
    const idSet = new Set(cardIds);
    this.players[playerIdx].hand = this.players[playerIdx].hand.filter(
      (c) => !idSet.has(c.id)
    );
  }

  attack(playerIdx, cardIds) {
    if (this.phase !== 'attack') {
      throw new Error('Сейчас нельзя ходить');
    }
    if (playerIdx !== this.attackerIdx) {
      throw new Error('Сейчас не ваш ход');
    }
    const selected = this.extractCardsFromHand(playerIdx, cardIds);
    if (!isValidAttack(selected)) {
      throw new Error('Можно ходить 1–3 картами одной масти');
    }

    this.removeCardsFromHand(playerIdx, cardIds);
    this.table = this.createEmptyTable();
    this.table.attack = selected;
    this.phase = 'defend';
    this.lastEvent = {
      type: 'attack',
      playerIdx,
      count: selected.length,
      suit: selected[0].suit,
    };
    return this.table;
  }

  defend(playerIdx, cardIds, mode = 'beat') {
    if (this.phase !== 'defend') {
      throw new Error('Сейчас нельзя отбиваться');
    }
    if (playerIdx !== this.defenderIdx) {
      throw new Error('Сейчас не ваша очередь отбиваться');
    }

    const selected = this.extractCardsFromHand(playerIdx, cardIds);
    if (selected.length !== this.table.attack.length) {
      throw new Error(
        `Нужно выбрать ровно ${this.table.attack.length} карт(ы)`
      );
    }

    let defended = false;
    let pairing = null;

    if (mode === 'beat') {
      pairing = findWinningPairing(selected, this.table.attack, this.trumpSuit);
      if (!pairing) {
        throw new Error('Выбранные карты не бьют ход соперника');
      }
      defended = true;
    } else if (mode === 'discard') {
      defended = false;
    } else {
      throw new Error('Некорректный режим ответа');
    }

    this.removeCardsFromHand(playerIdx, cardIds);

    const trickWinnerIdx = defended ? this.defenderIdx : this.attackerIdx;
    const wonCards = [...this.table.attack, ...selected];
    const trickPoints = cardsPoints(wonCards);

    this.players[trickWinnerIdx].tricks.push(...wonCards);

    this.table.defend = defended ? selected : [];
    this.table.pairing = pairing;
    this.table.defended = defended;
    this.table.discardedCount = defended ? 0 : selected.length;
    this.table.trickWinnerIdx = trickWinnerIdx;
    this.table.trickPoints = trickPoints;
    this.phase = 'trick_result';

    this.lastEvent = {
      type: defended ? 'trick_beaten' : 'trick_discarded',
      attackerIdx: this.attackerIdx,
      defenderIdx: this.defenderIdx,
      trickWinnerIdx,
      trickPoints,
    };

    return this.table;
  }

  advanceAfterTrick() {
    if (this.phase !== 'trick_result') return;

    const winnerIdx = this.table.trickWinnerIdx;
    const loserIdx = 1 - winnerIdx;

    // Winner draws first up to 3 cards, then loser draws up to 3 cards
    for (const idx of [winnerIdx, loserIdx]) {
      while (this.players[idx].hand.length < 3 && this.deck.length > 0) {
        this.players[idx].hand.push(this.deck.pop());
      }
    }

    this.attackerIdx = winnerIdx;
    this.table = this.createEmptyTable();

    // If no cards left anywhere, finish the round automatically
    if (
      this.players[0].hand.length === 0 &&
      this.players[1].hand.length === 0
    ) {
      const p0 = cardsPoints(this.players[0].tricks);
      const p1 = cardsPoints(this.players[1].tricks);
      if (p0 > p1) {
        this.finishRound(0, 'deck_end', `${this.players[0].name} набрал больше очков (${p0} против ${p1})`);
      } else if (p1 > p0) {
        this.finishRound(1, 'deck_end', `${this.players[1].name} набрал больше очков (${p1} против ${p0})`);
      } else {
        this.finishRound(null, 'draw', `Ничья по очкам (${p0} : ${p1})`);
      }
      return;
    }

    this.phase = 'attack';
  }

  declareBura(playerIdx) {
    if (this.phase !== 'attack' || playerIdx !== this.attackerIdx) {
      throw new Error('Объявить Буру можно только на своём ходе');
    }
    if (!hasBura(this.players[playerIdx].hand, this.trumpSuit)) {
      throw new Error('У вас нет 3 козырей для Буры');
    }

    this.finishRound(
      playerIdx,
      'bura',
      `${this.players[playerIdx].name} объявил БУРУ (3 козыря на руках)!`
    );
  }

  declareThirtyOne(playerIdx) {
    if (this.phase !== 'attack' || playerIdx !== this.attackerIdx) {
      throw new Error('Заявить 31 можно только на своём ходе');
    }

    const score = cardsPoints(this.players[playerIdx].tricks);
    if (score >= 31) {
      this.finishRound(
        playerIdx,
        'thirty_one_win',
        `${this.players[playerIdx].name} заявил «31» и набрал ${score} очков!`
      );
    } else {
      const opponentIdx = 1 - playerIdx;
      this.finishRound(
        opponentIdx,
        'thirty_one_fail',
        `${this.players[playerIdx].name} заявил «31», но у него только ${score} очков — победа переходит к ${this.players[opponentIdx].name}!`
      );
    }
  }

  finishRound(winnerIdx, reason, message) {
    const scores = [
      cardsPoints(this.players[0].tricks),
      cardsPoints(this.players[1].tricks),
    ];

    if (winnerIdx !== null) {
      this.players[winnerIdx].wins += 1;
    }

    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      winnerIdx,
      reason,
      message,
      scores,
      hands: [
        [...this.players[0].hand],
        [...this.players[1].hand],
      ],
      wins: [this.players[0].wins, this.players[1].wins],
    };

    if (
      winnerIdx !== null &&
      this.players[winnerIdx].wins >= this.options.targetWins
    ) {
      this.matchWinnerIdx = winnerIdx;
      this.phase = 'match_over';
    } else {
      this.phase = 'round_over';
    }

    this.lastEvent = {
      type: 'round_over',
      winnerIdx,
      reason,
      message,
    };
  }

  nextRound() {
    if (this.phase !== 'round_over') {
      throw new Error('Партия ещё не завершена');
    }
    const nextFirst =
      this.lastRoundSummary && this.lastRoundSummary.winnerIdx !== null
        ? this.lastRoundSummary.winnerIdx
        : crypto.randomInt(0, 2);
    this.startRound(nextFirst);
  }

  getStateForPlayer(playerIdx) {
    const oppIdx = 1 - playerIdx;
    const me = this.players[playerIdx];
    const opp = this.players[oppIdx];
    const revealAll = this.phase === 'round_over' || this.phase === 'match_over';

    const myScore = cardsPoints(me.tricks);
    const oppScore = cardsPoints(opp.tricks);

    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      options: this.options,
      myIdx: playerIdx,
      attackerIdx: this.attackerIdx,
      defenderIdx: this.defenderIdx,
      isMyTurn:
        (this.phase === 'attack' && this.attackerIdx === playerIdx) ||
        (this.phase === 'defend' && this.defenderIdx === playerIdx),
      deckCount: this.deck.length,
      trumpSuit: this.trumpSuit,
      trumpCard: this.deck.length > 0 ? this.trumpCard : null,
      me: {
        name: me.name,
        wins: me.wins,
        hand: me.hand,
        tricksCount: me.tricks.length,
        score: this.options.showScore || revealAll ? myScore : null,
        canDeclareBura:
          this.phase === 'attack' &&
          this.attackerIdx === playerIdx &&
          hasBura(me.hand, this.trumpSuit),
        canDeclareThirtyOne:
          this.phase === 'attack' &&
          this.attackerIdx === playerIdx &&
          me.tricks.length > 0,
      },
      opponent: {
        name: opp.name,
        isBot: opp.isBot,
        wins: opp.wins,
        handCount: opp.hand.length,
        hand: revealAll ? opp.hand : null,
        tricksCount: opp.tricks.length,
        score: revealAll ? oppScore : null,
      },
      table: {
        attack: this.table.attack,
        defend: this.table.defend,
        pairing: this.table.pairing,
        defended: this.table.defended,
        discardedCount: this.table.discardedCount,
        trickWinnerIdx: this.table.trickWinnerIdx,
        trickPoints:
          this.table.defended ||
          this.table.trickWinnerIdx === playerIdx ||
          revealAll
            ? this.table.trickPoints
            : null,
      },
      lastRoundSummary: this.lastRoundSummary,
      matchWinnerIdx: this.matchWinnerIdx,
      lastEvent: this.lastEvent,
    };
  }
}
