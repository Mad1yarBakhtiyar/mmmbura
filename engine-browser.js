// Browser-ready Bura (31) game engine + AI bot
// Supports: 1v1 and 2v2 team battles, 3 / 4 / 5 cards per hand, free beat/discard, hidden discards
(function (global) {
  const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANKS = ['6', '7', '8', '9', 'J', 'Q', 'K', '10', 'A'];

  const RANK_STRENGTH = {
    '6': 0, '7': 1, '8': 2, '9': 3, J: 4, Q: 5, K: 6, '10': 7, A: 8,
  };

  const RANK_POINTS = {
    '6': 0, '7': 0, '8': 0, '9': 0, J: 2, Q: 3, K: 4, '10': 10, A: 11,
  };

  function randomInt(max) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function createDeck() {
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

  function shuffle(cards) {
    const arr = [...cards];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function cardPoints(card) {
    return RANK_POINTS[card.rank] ?? 0;
  }

  function cardsPoints(cards) {
    let total = 0;
    for (const c of cards) total += cardPoints(c);
    return total;
  }

  function canBeatSingle(defCard, atkCard, trumpSuit) {
    if (defCard.suit === atkCard.suit) {
      return RANK_STRENGTH[defCard.rank] > RANK_STRENGTH[atkCard.rank];
    }
    return defCard.suit === trumpSuit && atkCard.suit !== trumpSuit;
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
   * Checks if defCards can beat targetCards 1-to-1.
   * Respects the player's chosen order FIRST if it already beats every card!
   * Otherwise finds any valid winning permutation.
   */
  function findWinningPairing(defCards, targetCards, trumpSuit) {
    if (!Array.isArray(defCards) || !Array.isArray(targetCards)) return null;
    if (defCards.length === 0 || defCards.length !== targetCards.length) return null;

    // 1. Respect player's exact selection order if valid
    let directValid = true;
    for (let i = 0; i < targetCards.length; i++) {
      if (!canBeatSingle(defCards[i], targetCards[i], trumpSuit)) {
        directValid = false;
        break;
      }
    }
    if (directValid) {
      return targetCards.map((atk, i) => ({ atk, def: defCards[i] }));
    }

    // 2. Otherwise search permutations (max 5! = 120)
    for (const perm of getPermutations(defCards)) {
      let allBeat = true;
      for (let i = 0; i < targetCards.length; i++) {
        if (!canBeatSingle(perm[i], targetCards[i], trumpSuit)) {
          allBeat = false;
          break;
        }
      }
      if (allBeat) {
        return targetCards.map((atk, i) => ({ atk, def: perm[i] }));
      }
    }
    return null;
  }

  function isValidAttack(cards, maxCards = 3) {
    if (!Array.isArray(cards) || cards.length < 1 || cards.length > maxCards) return false;
    const firstSuit = cards[0].suit;
    return cards.every((c) => c.suit === firstSuit);
  }

  function hasBura(hand, trumpSuit, handSize = 3) {
    if (!Array.isArray(hand) || hand.length < handSize) return false;
    const trumpCount = hand.filter((c) => c.suit === trumpSuit).length;
    // In 3-card: 3 trumps; in 4-card: 4 trumps; in 5-card: 4+ trumps (or all 5)
    const needed = handSize >= 5 ? 4 : handSize;
    return trumpCount >= needed;
  }

  class BuraGame {
    constructor(options = {}) {
      const mode = options.mode === '2v2' ? '2v2' : '1v1';
      const handSize = [3, 4, 5].includes(Number(options.handSize)) ? Number(options.handSize) : 3;
      this.options = {
        gameType: 'bura',
        mode,
        handSize,
        targetWins: Number(options.targetWins) || 3,
        showScore: options.showScore !== false,
        deckTheme: options.deckTheme || 'classic',
      };
      this.playerCount = mode === '2v2' ? 4 : 2;
      this.players = [];
      for (let i = 0; i < this.playerCount; i++) {
        this.players.push({
          seatIdx: i,
          teamIdx: i % 2, // 1v1: 0 vs 1; 2v2: Team 0 (seats 0, 2) vs Team 1 (seats 1, 3)
          id: null,
          name: `Игрок ${i + 1}`,
          isBot: false,
          hand: [],
        });
      }
      this.teams = [
        { teamIdx: 0, name: mode === '2v2' ? 'Команда А' : 'Игрок 1', tricks: [], wins: 0, totalMatchPoints: 0 },
        { teamIdx: 1, name: mode === '2v2' ? 'Команда Б' : 'Игрок 2', tricks: [], wins: 0, totalMatchPoints: 0 },
      ];

      this.phase = 'waiting'; // waiting | attack | defend | trick_result | round_over | match_over
      this.deck = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.leaderIdx = 0;
      this.turnSeatIdx = 0;
      this.roundNumber = 0;
      this.dealSeq = 0;
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
      this.matchWinnerTeamIdx = null;
    }

    createEmptyTable() {
      return {
        attackCount: 0,
        plays: [], // { seatIdx, mode: 'attack'|'beat'|'discard', cards, pairing, count }
        currentWinningSeat: null,
        currentWinningCards: [],
        trickWinnerSeat: null,
        trickWinnerTeam: null,
        trickPoints: 0,
        lastPlaySeq: 0,
      };
    }

    setPlayer(seatIdx, { id, name, isBot = false }) {
      if (seatIdx < 0 || seatIdx >= this.playerCount) return;
      this.players[seatIdx] = {
        seatIdx,
        teamIdx: seatIdx % 2,
        id,
        name: name || `Игрок ${seatIdx + 1}`,
        isBot: Boolean(isBot),
        hand: [],
      };
      if (this.options.mode === '1v1') {
        this.teams[seatIdx].name = this.players[seatIdx].name;
      }
    }

    startMatch() {
      this.teams[0].wins = 0;
      this.teams[1].wins = 0;
      this.teams[0].totalMatchPoints = 0;
      this.teams[1].totalMatchPoints = 0;
      this.roundNumber = 0;
      this.matchWinnerTeamIdx = null;
      this.lastRoundSummary = null;
      this.startRound(randomInt(this.playerCount));
    }

    startRound(firstLeaderIdx) {
      this.roundNumber += 1;
      this.dealSeq += 1;
      this.deck = shuffle(createDeck());
      for (const p of this.players) p.hand = [];
      this.teams[0].tricks = [];
      this.teams[1].tricks = [];
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;

      // Deal handSize cards to each player
      for (let c = 0; c < this.options.handSize; c++) {
        for (let i = 0; i < this.playerCount; i++) {
          if (this.deck.length > 0) {
            this.players[i].hand.push(this.deck.pop());
          }
        }
      }

      this.trumpCard = this.deck[0] || this.players[0].hand[0];
      this.trumpSuit = this.trumpCard.suit;
      this.leaderIdx = typeof firstLeaderIdx === 'number' ? firstLeaderIdx % this.playerCount : randomInt(this.playerCount);
      this.turnSeatIdx = this.leaderIdx;
      this.phase = 'attack';
    }

    extractCardsFromHand(seatIdx, cardIds) {
      if (!Array.isArray(cardIds) || cardIds.length === 0) throw new Error('Выберите карты для хода');
      const uniqueIds = new Set(cardIds);
      if (uniqueIds.size !== cardIds.length) throw new Error('Дублирующиеся карты');
      const hand = this.players[seatIdx].hand;
      return cardIds.map((id) => {
        const card = hand.find((c) => c.id === id);
        if (!card) throw new Error('Карта не найдена в руке');
        return card;
      });
    }

    removeCardsFromHand(seatIdx, cardIds) {
      const idSet = new Set(cardIds);
      this.players[seatIdx].hand = this.players[seatIdx].hand.filter((c) => !idSet.has(c.id));
    }

    attack(seatIdx, cardIds) {
      if (this.phase !== 'attack') throw new Error('Сейчас нельзя ходить');
      if (seatIdx !== this.turnSeatIdx) throw new Error('Сейчас не ваш ход');

      const selected = this.extractCardsFromHand(seatIdx, cardIds);
      if (!isValidAttack(selected, this.options.handSize)) {
        throw new Error(`Можно ходить от 1 до ${this.options.handSize} карт одной масти`);
      }

      // Ensure all players have at least selected.length cards (late game safety)
      const minHand = Math.min(...this.players.map((p) => p.hand.length));
      if (selected.length > minHand) {
        throw new Error(`Сейчас можно положить не больше ${minHand} карт(ы)`);
      }

      this.removeCardsFromHand(seatIdx, cardIds);
      this.table = this.createEmptyTable();
      this.table.attackCount = selected.length;
      this.table.currentWinningSeat = seatIdx;
      this.table.currentWinningCards = selected;
      this.table.lastPlaySeq = 1;
      this.table.plays.push({
        seatIdx,
        mode: 'attack',
        cards: selected,
        pairing: null,
        count: selected.length,
      });

      this.turnSeatIdx = (seatIdx + 1) % this.playerCount;
      this.phase = 'defend';
      return this.table;
    }

    defend(seatIdx, cardIds, mode = 'beat') {
      if (this.phase !== 'defend') throw new Error('Сейчас нельзя отвечать');
      if (seatIdx !== this.turnSeatIdx) throw new Error('Сейчас не ваша очередь');

      const selected = this.extractCardsFromHand(seatIdx, cardIds);
      if (selected.length !== this.table.attackCount) {
        throw new Error(`Нужно выбрать ровно ${this.table.attackCount} карт(ы)`);
      }

      let pairing = null;
      if (mode === 'beat') {
        pairing = findWinningPairing(selected, this.table.currentWinningCards, this.trumpSuit);
        if (!pairing) {
          throw new Error('Выбранные карты не перебивают текущую взятку');
        }
        this.table.currentWinningSeat = seatIdx;
        this.table.currentWinningCards = selected;
      } else if (mode !== 'discard') {
        throw new Error('Некорректный режим ответа');
      }

      this.removeCardsFromHand(seatIdx, cardIds);
      this.table.lastPlaySeq += 1;
      this.table.plays.push({
        seatIdx,
        mode,
        cards: selected,
        pairing,
        count: selected.length,
      });

      // Check if all players have played in this trick
      if (this.table.plays.length >= this.playerCount) {
        const winnerSeat = this.table.currentWinningSeat;
        const winnerTeam = this.players[winnerSeat].teamIdx;
        const allCards = this.table.plays.flatMap((p) => p.cards);
        const pts = cardsPoints(allCards);

        this.teams[winnerTeam].tricks.push(...allCards);
        this.table.trickWinnerSeat = winnerSeat;
        this.table.trickWinnerTeam = winnerTeam;
        this.table.trickPoints = pts;
        this.phase = 'trick_result';
      } else {
        this.turnSeatIdx = (seatIdx + 1) % this.playerCount;
      }

      return this.table;
    }

    advanceAfterTrick() {
      if (this.phase !== 'trick_result') return;

      const winnerSeat = this.table.trickWinnerSeat;
      this.dealSeq += 1;

      // Deal evenly so every player keeps the exact same hand size
      const neededPerPlayer = this.options.handSize - this.players[winnerSeat].hand.length;
      const maxEvenDraws = Math.floor(this.deck.length / this.playerCount);
      const drawCount = Math.min(neededPerPlayer, maxEvenDraws);

      for (let d = 0; d < drawCount; d++) {
        for (let offset = 0; offset < this.playerCount; offset++) {
          const seat = (winnerSeat + offset) % this.playerCount;
          if (this.deck.length > 0) {
            this.players[seat].hand.push(this.deck.pop());
          }
        }
      }

      this.leaderIdx = winnerSeat;
      this.turnSeatIdx = winnerSeat;
      this.table = this.createEmptyTable();

      if (this.players.every((p) => p.hand.length === 0)) {
        const t0 = cardsPoints(this.teams[0].tricks);
        const t1 = cardsPoints(this.teams[1].tricks);
        if (t0 > t1) {
          this.finishRound(0, 'deck_end', `${this.teams[0].name} набрали больше очков (${t0} против ${t1})`);
        } else if (t1 > t0) {
          this.finishRound(1, 'deck_end', `${this.teams[1].name} набрали больше очков (${t1} против ${t0})`);
        } else {
          this.finishRound(null, 'draw', `Ничья по очкам (${t0} : ${t1})`);
        }
        return;
      }

      this.phase = 'attack';
    }

    declareBura(seatIdx) {
      if (this.phase !== 'attack' || seatIdx !== this.turnSeatIdx) {
        throw new Error('Объявить Буру можно только на своём ходе');
      }
      if (!hasBura(this.players[seatIdx].hand, this.trumpSuit, this.options.handSize)) {
        throw new Error('Недостаточно козырей для Буры');
      }
      const teamIdx = this.players[seatIdx].teamIdx;
      this.finishRound(
        teamIdx,
        'bura',
        `${this.players[seatIdx].name} объявил БУРУ!`
      );
    }

    declareThirtyOne(seatIdx) {
      if (this.phase !== 'attack' || seatIdx !== this.turnSeatIdx) {
        throw new Error('Заявить 31 можно только на своём ходе');
      }
      const teamIdx = this.players[seatIdx].teamIdx;
      const score = cardsPoints(this.teams[teamIdx].tricks);
      if (score >= 31) {
        this.finishRound(
          teamIdx,
          'thirty_one_win',
          `${this.players[seatIdx].name} заявил «31» — у команды ${score} очков!`
        );
      } else {
        const oppTeam = 1 - teamIdx;
        this.finishRound(
          oppTeam,
          'thirty_one_fail',
          `${this.players[seatIdx].name} заявил «31», но было только ${score} очков — победа уходит ${this.teams[oppTeam].name}!`
        );
      }
    }

    finishRound(winnerTeamIdx, reason, message) {
      const scores = [
        cardsPoints(this.teams[0].tricks),
        cardsPoints(this.teams[1].tricks),
      ];
      this.teams[0].totalMatchPoints += scores[0];
      this.teams[1].totalMatchPoints += scores[1];

      if (winnerTeamIdx !== null) {
        this.teams[winnerTeamIdx].wins += 1;
      }

      this.lastRoundSummary = {
        roundNumber: this.roundNumber,
        winnerTeamIdx,
        reason,
        message,
        scores,
        hands: this.players.map((p) => ({ seatIdx: p.seatIdx, name: p.name, teamIdx: p.teamIdx, cards: [...p.hand] })),
        wins: [this.teams[0].wins, this.teams[1].wins],
      };

      if (winnerTeamIdx !== null && this.teams[winnerTeamIdx].wins >= this.options.targetWins) {
        this.matchWinnerTeamIdx = winnerTeamIdx;
        this.phase = 'match_over';
      } else {
        this.phase = 'round_over';
      }
    }

    nextRound() {
      if (this.phase !== 'round_over') throw new Error('Партия ещё не завершена');
      const winTeam = this.lastRoundSummary?.winnerTeamIdx;
      const nextFirst = winTeam === 0 || winTeam === 1 ? winTeam : randomInt(this.playerCount);
      this.startRound(nextFirst);
    }

    getStateForPlayer(viewerIdx) {
      const me = this.players[viewerIdx];
      const myTeamIdx = me.teamIdx;
      const oppTeamIdx = 1 - myTeamIdx;
      const revealAll = this.phase === 'round_over' || this.phase === 'match_over';

      const myTeamScore = cardsPoints(this.teams[myTeamIdx].tricks);
      const oppTeamScore = cardsPoints(this.teams[oppTeamIdx].tricks);

      // Sanitize table plays: NEVER reveal discarded cards of other players!
      const sanitizedPlays = this.table.plays.map((play) => {
        const isHiddenDiscard = play.mode === 'discard' && play.seatIdx !== viewerIdx && !revealAll;
        return {
          seatIdx: play.seatIdx,
          playerName: this.players[play.seatIdx].name,
          teamIdx: this.players[play.seatIdx].teamIdx,
          mode: play.mode,
          count: play.count,
          cards: isHiddenDiscard ? null : play.cards,
          pairing: play.mode === 'beat' ? play.pairing : null,
        };
      });

      const seats = this.players.map((p) => ({
        seatIdx: p.seatIdx,
        teamIdx: p.teamIdx,
        name: p.name,
        isBot: p.isBot,
        handCount: p.hand.length,
        hand: p.seatIdx === viewerIdx || revealAll ? p.hand : null,
        isTurn:
          (this.phase === 'attack' || this.phase === 'defend') &&
          this.turnSeatIdx === p.seatIdx,
      }));

      return {
        phase: this.phase,
        roundNumber: this.roundNumber,
        dealSeq: this.dealSeq,
        options: this.options,
        mySeatIdx: viewerIdx,
        myTeamIdx,
        leaderIdx: this.leaderIdx,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn:
          (this.phase === 'attack' || this.phase === 'defend') &&
          this.turnSeatIdx === viewerIdx,
        deckCount: this.deck.length,
        trumpSuit: this.trumpSuit,
        trumpCard: this.deck.length > 0 ? this.trumpCard : null,
        seats,
        teams: [
          {
            teamIdx: 0,
            name: this.teams[0].name,
            wins: this.teams[0].wins,
            tricksCount: this.teams[0].tricks.length,
            totalMatchPoints: this.teams[0].totalMatchPoints,
            score:
              (myTeamIdx === 0 && this.options.showScore) || revealAll
                ? cardsPoints(this.teams[0].tricks)
                : null,
          },
          {
            teamIdx: 1,
            name: this.teams[1].name,
            wins: this.teams[1].wins,
            tricksCount: this.teams[1].tricks.length,
            totalMatchPoints: this.teams[1].totalMatchPoints,
            score:
              (myTeamIdx === 1 && this.options.showScore) || revealAll
                ? cardsPoints(this.teams[1].tricks)
                : null,
          },
        ],
        me: {
          seatIdx: viewerIdx,
          teamIdx: myTeamIdx,
          name: me.name,
          hand: me.hand,
          score: this.options.showScore || revealAll ? myTeamScore : null,
          canDeclareBura:
            this.phase === 'attack' &&
            this.turnSeatIdx === viewerIdx &&
            hasBura(me.hand, this.trumpSuit, this.options.handSize),
          canDeclareThirtyOne:
            this.phase === 'attack' &&
            this.turnSeatIdx === viewerIdx &&
            this.teams[myTeamIdx].tricks.length > 0,
        },
        table: {
          attackCount: this.table.attackCount,
          plays: sanitizedPlays,
          currentWinningSeat: this.table.currentWinningSeat,
          currentWinningTeam:
            this.table.currentWinningSeat !== null
              ? this.players[this.table.currentWinningSeat].teamIdx
              : null,
          currentWinningCards: this.table.currentWinningCards,
          trickWinnerSeat: this.table.trickWinnerSeat,
          trickWinnerTeam: this.table.trickWinnerTeam,
          trickPoints:
            this.table.trickWinnerTeam === myTeamIdx || revealAll
              ? this.table.trickPoints
              : null,
          lastPlaySeq: this.table.lastPlaySeq,
        },
        lastRoundSummary: this.lastRoundSummary,
        matchWinnerTeamIdx: this.matchWinnerTeamIdx,
      };
    }
  }

  // --- AI Bot (supports 1v1 and 2v2 team awareness!) ---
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
    return (card.suit === trumpSuit ? 25 : 0) + cardPoints(card) * 1.4 + RANK_STRENGTH[card.rank] * 0.8;
  }

  function chooseBotAction(game, botSeatIdx) {
    const bot = game.players[botSeatIdx];
    const myTeam = game.teams[bot.teamIdx];
    const hand = bot.hand;
    const trumpSuit = game.trumpSuit;

    if (game.phase === 'attack' && game.turnSeatIdx === botSeatIdx) {
      if (hasBura(hand, trumpSuit, game.options.handSize)) return { action: 'declare_bura' };
      if (cardsPoints(myTeam.tricks) >= 31) return { action: 'declare_31' };

      const minHand = Math.min(...game.players.map((p) => p.hand.length));
      const bySuit = new Map();
      for (const c of hand) {
        if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
        bySuit.get(c.suit).push(c);
      }

      const candidates = [];
      for (const [suit, cards] of bySuit.entries()) {
        const sorted = [...cards].sort((a, b) => RANK_STRENGTH[a.rank] - RANK_STRENGTH[b.rank]);
        const maxK = Math.min(sorted.length, minHand, game.options.handSize);
        for (let k = 1; k <= maxK; k++) {
          for (const subset of combinations(sorted, k)) {
            candidates.push({ suit, cards: subset });
          }
        }
      }

      let best = candidates[0];
      let bestScore = -Infinity;
      for (const cand of candidates) {
        const isTrump = cand.suit === trumpSuit;
        const pts = cardsPoints(cand.cards);
        const count = cand.cards.length;
        const avgStrength = cand.cards.reduce((s, c) => s + RANK_STRENGTH[c.rank], 0) / count;
        let score = 0;

        if (!isTrump && count >= 2) {
          score += count * 12 + avgStrength * 1.5 + (cand.cards.some((c) => c.rank === 'A') ? 6 : 0);
        } else if (!isTrump && count === 1) {
          score += cand.cards[0].rank === 'A' ? 10 : pts === 0 ? 9 - avgStrength * 0.4 : 4 - pts * 0.3;
        } else {
          score += count >= 2 ? 11 + avgStrength : game.deck.length <= 8 ? 8 + avgStrength * 0.6 : -5 - pts * 0.5;
        }

        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      return { action: 'attack', cardIds: best.cards.map((c) => c.id) };
    }

    if (game.phase === 'defend' && game.turnSeatIdx === botSeatIdx) {
      const targetCards = game.table.currentWinningCards;
      const n = game.table.attackCount;
      const subsets = combinations(hand, n);

      const partnerIsWinning =
        game.options.mode === '2v2' &&
        game.table.currentWinningSeat !== null &&
        game.players[game.table.currentWinningSeat].teamIdx === bot.teamIdx;

      // In 2v2: if our partner is currently winning the trick, feed them high non-trump points ("дать очки")!
      if (partnerIsWinning && game.table.plays.length === game.playerCount - 1) {
        let bestFeed = subsets[0];
        let bestFeedScore = -Infinity;
        for (const subset of subsets) {
          const pts = cardsPoints(subset);
          const trumpPenalty = subset.filter((c) => c.suit === trumpSuit).length * 14;
          const s = pts * 2 - trumpPenalty;
          if (s > bestFeedScore) {
            bestFeedScore = s;
            bestFeed = subset;
          }
        }
        return { action: 'defend', cardIds: bestFeed.map((c) => c.id), mode: 'discard' };
      }

      let bestBeat = null;
      let bestBeatCost = Infinity;
      let bestDiscard = subsets[0];
      let bestDiscardCost = Infinity;

      for (const subset of subsets) {
        const cost = subset.reduce((sum, c) => sum + cardKeepValue(c, trumpSuit), 0);
        if (cost < bestDiscardCost) {
          bestDiscardCost = cost;
          bestDiscard = subset;
        }
        if (findWinningPairing(subset, targetCards, trumpSuit) && cost < bestBeatCost) {
          bestBeatCost = cost;
          bestBeat = subset;
        }
      }

      if (bestBeat && !partnerIsWinning) {
        const myScore = cardsPoints(myTeam.tricks);
        const tablePts = cardsPoints(game.table.plays.flatMap((p) => p.cards));
        const gainPts = tablePts + cardsPoints(bestBeat);
        const usesHighTrump = bestBeat.some(
          (c) => c.suit === trumpSuit && (c.rank === 'A' || c.rank === '10')
        );
        if (
          myScore + gainPts >= 31 ||
          tablePts >= 4 ||
          !usesHighTrump ||
          game.deck.length <= 8 ||
          bestDiscardCost > 18
        ) {
          return { action: 'defend', cardIds: bestBeat.map((c) => c.id), mode: 'beat' };
        }
      }

      return { action: 'defend', cardIds: bestDiscard.map((c) => c.id), mode: 'discard' };
    }

    return null;
  }

  global.BuraCore = {
    BuraGame,
    chooseBotAction,
    canBeatSingle,
    findWinningPairing,
    hasBura,
    cardsPoints,
    RANK_STRENGTH,
    RANK_POINTS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
