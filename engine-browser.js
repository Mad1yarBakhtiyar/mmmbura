// Browser-ready Bura (31) game engine + AI bot
// Supports: 1v1, 2v2 teams, and 4-player FFA (каждый сам за себя), 3/4/5 cards, turnTimeoutSec, free hidden discard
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

  function findWinningPairing(defCards, targetCards, trumpSuit) {
    if (!Array.isArray(defCards) || !Array.isArray(targetCards)) return null;
    if (defCards.length === 0 || defCards.length !== targetCards.length) return null;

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
    const firstSuit = hand[0].suit;
    // Все карты одной масти (неважно, козырь или нет!)
    if (hand.every((c) => c.suit === firstSuit)) return true;
    // В режиме 5 карт также 4+ козыря считаются Бурой
    if (handSize >= 5 && hand.filter((c) => c.suit === trumpSuit).length >= 4) return true;
    return false;
  }

  class BuraGame {
    constructor(options = {}) {
      const mode = ['1v1', '2v2', 'ffa4'].includes(options.mode) ? options.mode : '1v1';
      const handSize = [3, 4, 5].includes(Number(options.handSize)) ? Number(options.handSize) : 4;
      const turnTimeoutSec = Math.min(40, Math.max(10, Number(options.turnTimeoutSec) || 20));
      this.options = {
        gameType: 'bura',
        mode,
        handSize,
        targetWins: Number(options.targetWins) || 3,
        showScore: options.showScore !== false,
        deckTheme: options.deckTheme || 'classic',
        turnTimeoutSec,
      };
      this.playerCount = mode === '1v1' ? 2 : 4;
      this.teamCount = mode === 'ffa4' ? 4 : 2;
      this.players = [];
      for (let i = 0; i < this.playerCount; i++) {
        this.players.push({
          seatIdx: i,
          teamIdx: mode === 'ffa4' ? i : i % 2,
          id: null,
          name: `Игрок ${i + 1}`,
          isBot: false,
          hand: [],
        });
      }
      this.teams = [];
      for (let t = 0; t < this.teamCount; t++) {
        this.teams.push({
          teamIdx: t,
          name: mode === '2v2' ? (t === 0 ? 'Команда А' : 'Команда Б') : `Игрок ${t + 1}`,
          tricks: [],
          wins: 0,
          totalMatchPoints: 0,
        });
      }

      this.phase = 'waiting';
      this.deck = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.leaderIdx = 0;
      this.turnSeatIdx = 0;
      this.roundNumber = 0;
      this.dealSeq = 0;
      this.buraEventSeq = 0;
      this.buraEventBy = null;
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
      this.matchWinnerTeamIdx = null;
    }

    createEmptyTable() {
      return {
        attackCount: 0,
        plays: [],
        currentWinningSeat: null,
        currentWinningCards: [],
        trickWinnerSeat: null,
        trickWinnerTeam: null,
        trickPoints: 0,
        lastPlaySeq: 0,
        isBuraAttack: false,
      };
    }

    setPlayer(seatIdx, { id, name, isBot = false }) {
      if (seatIdx < 0 || seatIdx >= this.playerCount) return;
      const teamIdx = this.options.mode === 'ffa4' ? seatIdx : seatIdx % 2;
      this.players[seatIdx] = {
        seatIdx,
        teamIdx,
        id,
        name: name || `Игрок ${seatIdx + 1}`,
        isBot: Boolean(isBot),
        hand: [],
      };
      if (this.options.mode !== '2v2') {
        this.teams[teamIdx].name = this.players[seatIdx].name;
      }
    }

    startMatch() {
      for (const t of this.teams) {
        t.wins = 0;
        t.totalMatchPoints = 0;
      }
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
      for (const t of this.teams) t.tricks = [];
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;

      for (let c = 0; c < this.options.handSize; c++) {
        for (let i = 0; i < this.playerCount; i++) {
          if (this.deck.length > 0) this.players[i].hand.push(this.deck.pop());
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
        if (!pairing) throw new Error('Выбранные карты не перебивают текущую взятку');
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

      const neededPerPlayer = this.options.handSize - this.players[winnerSeat].hand.length;
      const maxEvenDraws = Math.floor(this.deck.length / this.playerCount);
      const drawCount = Math.min(neededPerPlayer, maxEvenDraws);

      for (let d = 0; d < drawCount; d++) {
        for (let offset = 0; offset < this.playerCount; offset++) {
          const seat = (winnerSeat + offset) % this.playerCount;
          if (this.deck.length > 0) this.players[seat].hand.push(this.deck.pop());
        }
      }

      this.leaderIdx = winnerSeat;
      this.turnSeatIdx = winnerSeat;
      this.table = this.createEmptyTable();

      if (this.players.every((p) => p.hand.length === 0)) {
        const scores = this.teams.map((t) => cardsPoints(t.tricks));
        const maxScore = Math.max(...scores);
        const topTeams = scores.map((s, i) => (s === maxScore ? i : -1)).filter((i) => i !== -1);
        if (topTeams.length === 1) {
          const w = topTeams[0];
          this.finishRound(w, 'deck_end', `${this.teams[w].name} набрал больше всех очков (${maxScore})!`);
        } else {
          this.finishRound(null, 'draw', `Ничья по очкам (${maxScore})`);
        }
        return;
      }

      this.phase = 'attack';
    }

    canDeclareBura(seatIdx) {
      const player = this.players[seatIdx];
      if (!player) return false;
      if (this.phase !== 'attack' && this.phase !== 'defend') return false;
      if (this.phase === 'defend' && this.table.isBuraAttack) return false;
      if (this.table.plays.some((p) => p.seatIdx === seatIdx)) return false;
      return hasBura(player.hand, this.trumpSuit, this.options.handSize);
    }

    declareBura(seatIdx) {
      if (this.phase !== 'attack' && this.phase !== 'defend') {
        throw new Error('Сейчас нельзя объявить Буру');
      }
      if (this.phase === 'defend' && this.table.isBuraAttack) {
        throw new Error('Бура уже объявлена в этой взятке');
      }
      if (this.table.plays.some((p) => p.seatIdx === seatIdx)) {
        throw new Error('Вы уже походили в этой взятке');
      }
      const hand = this.players[seatIdx].hand;
      if (!hasBura(hand, this.trumpSuit, this.options.handSize)) {
        throw new Error('Для Буры все карты на руках должны быть одной масти');
      }

      // If another player already started a non-Bura trick, return their table cards to hands
      // so the player with Bura immediately interrupts and attacks out of turn.
      if (this.phase === 'defend' && this.table.plays.length > 0) {
        for (const play of this.table.plays) {
          this.players[play.seatIdx].hand.push(...play.cards);
        }
        this.table = this.createEmptyTable();
        this.phase = 'attack';
      }

      this.leaderIdx = seatIdx;
      this.turnSeatIdx = seatIdx;

      // Throw all same-suit Bura cards onto the table & show Bura meme — game continues!
      const allSameSuit = hand.every((c) => c.suit === hand[0].suit);
      const buraCards = allSameSuit
        ? hand
        : hand.filter((c) => c.suit === this.trumpSuit);

      this.buraEventSeq += 1;
      this.buraEventBy = this.players[seatIdx].name;
      const table = this.attack(seatIdx, buraCards.map((c) => c.id));
      this.table.isBuraAttack = true;
      return table;
    }

    declareWinOver60(seatIdx) {
      if (this.phase !== 'attack' || seatIdx !== this.turnSeatIdx) {
        throw new Error('Завершить игру можно только на своём ходе');
      }
      const teamIdx = this.players[seatIdx].teamIdx;
      const score = cardsPoints(this.teams[teamIdx].tricks);
      if (score <= 60) {
        throw new Error(`Для досрочного завершения нужно больше 60 очков (сейчас ${score})`);
      }
      this.finishRound(
        teamIdx,
        'over_60_win',
        `${this.players[seatIdx].name} завершил партию досрочно — набрано ${score} очков (> 60)!`
      );
    }

    finishRound(winnerTeamIdx, reason, message) {
      const scores = this.teams.map((t) => cardsPoints(t.tricks));
      for (let t = 0; t < this.teamCount; t++) {
        this.teams[t].totalMatchPoints += scores[t];
      }
      if (winnerTeamIdx !== null) this.teams[winnerTeamIdx].wins += 1;

      this.lastRoundSummary = {
        roundNumber: this.roundNumber,
        winnerTeamIdx,
        reason,
        message,
        scores,
        hands: this.players.map((p) => ({ seatIdx: p.seatIdx, name: p.name, teamIdx: p.teamIdx, cards: [...p.hand] })),
        wins: this.teams.map((t) => t.wins),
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
      const nextFirst = typeof winTeam === 'number' ? winTeam % this.playerCount : randomInt(this.playerCount);
      this.startRound(nextFirst);
    }

    getStateForPlayer(viewerIdx) {
      const me = this.players[viewerIdx];
      const myTeamIdx = me.teamIdx;
      const revealAll = this.phase === 'round_over' || this.phase === 'match_over';
      const myTeamScore = cardsPoints(this.teams[myTeamIdx].tricks);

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

      return {
        gameType: 'bura',
        phase: this.phase,
        roundNumber: this.roundNumber,
        dealSeq: this.dealSeq,
        buraEventSeq: this.buraEventSeq,
        buraEventBy: this.buraEventBy,
        options: this.options,
        mySeatIdx: viewerIdx,
        myTeamIdx,
        leaderIdx: this.leaderIdx,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn: (this.phase === 'attack' || this.phase === 'defend') && this.turnSeatIdx === viewerIdx,
        deckCount: this.deck.length,
        trumpSuit: this.trumpSuit,
        trumpCard: this.deck.length > 0 ? this.trumpCard : null,
        seats: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          teamIdx: p.teamIdx,
          name: p.name,
          isBot: p.isBot,
          wins: this.teams[p.teamIdx].wins,
          handCount: p.hand.length,
          hand: p.seatIdx === viewerIdx || revealAll ? p.hand : null,
          isTurn: (this.phase === 'attack' || this.phase === 'defend') && this.turnSeatIdx === p.seatIdx,
        })),
        teams: this.teams.map((t) => ({
          teamIdx: t.teamIdx,
          name: t.name,
          wins: t.wins,
          tricksCount: t.tricks.length,
          totalMatchPoints: t.totalMatchPoints,
          score: (t.teamIdx === myTeamIdx && this.options.showScore) || revealAll ? cardsPoints(t.tricks) : null,
        })),
        me: {
          seatIdx: viewerIdx,
          teamIdx: myTeamIdx,
          name: me.name,
          hand: me.hand,
          score: this.options.showScore || revealAll ? myTeamScore : null,
          canDeclareBura: this.canDeclareBura(viewerIdx),
          canDeclareThirtyOne:
            this.phase === 'attack' &&
            this.turnSeatIdx === viewerIdx &&
            myTeamScore > 60,
        },
        table: {
          attackCount: this.table.attackCount,
          plays: sanitizedPlays,
          currentWinningSeat: this.table.currentWinningSeat,
          currentWinningTeam:
            this.table.currentWinningSeat !== null ? this.players[this.table.currentWinningSeat].teamIdx : null,
          currentWinningCards: this.table.currentWinningCards,
          trickWinnerSeat: this.table.trickWinnerSeat,
          trickWinnerTeam: this.table.trickWinnerTeam,
          trickPoints: this.table.trickWinnerTeam === myTeamIdx || revealAll ? this.table.trickPoints : null,
          lastPlaySeq: this.table.lastPlaySeq,
        },
        lastRoundSummary: this.lastRoundSummary,
        matchWinnerTeamIdx: this.matchWinnerTeamIdx,
      };
    }
  }

  // --- AI Bot ---
  function combinations(arr, k) {
    if (k === 0) return [[]];
    if (arr.length < k) return [];
    const result = [];
    function helper(start, current) {
      if (current.length === k) { result.push([...current]); return; }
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

    if (game.canDeclareBura(botSeatIdx)) {
      return { action: 'declare_bura' };
    }

    if (game.phase === 'attack' && game.turnSeatIdx === botSeatIdx) {
      if (cardsPoints(myTeam.tricks) > 60) return { action: 'declare_win_60' };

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
          for (const subset of combinations(sorted, k)) candidates.push({ suit, cards: subset });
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

        if (!isTrump && count >= 2) score += count * 12 + avgStrength * 1.5 + (cand.cards.some((c) => c.rank === 'A') ? 6 : 0);
        else if (!isTrump && count === 1) score += cand.cards[0].rank === 'A' ? 10 : pts === 0 ? 9 - avgStrength * 0.4 : 4 - pts * 0.3;
        else score += count >= 2 ? 11 + avgStrength : game.deck.length <= 8 ? 8 + avgStrength * 0.6 : -5 - pts * 0.5;

        if (score > bestScore) { bestScore = score; best = cand; }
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

      if (partnerIsWinning && game.table.plays.length === game.playerCount - 1) {
        let bestFeed = subsets[0];
        let bestFeedScore = -Infinity;
        for (const subset of subsets) {
          const s = cardsPoints(subset) * 2 - subset.filter((c) => c.suit === trumpSuit).length * 14;
          if (s > bestFeedScore) { bestFeedScore = s; bestFeed = subset; }
        }
        return { action: 'defend', cardIds: bestFeed.map((c) => c.id), mode: 'discard' };
      }

      let bestBeat = null;
      let bestBeatCost = Infinity;
      let bestDiscard = subsets[0];
      let bestDiscardCost = Infinity;

      for (const subset of subsets) {
        const cost = subset.reduce((sum, c) => sum + cardKeepValue(c, trumpSuit), 0);
        if (cost < bestDiscardCost) { bestDiscardCost = cost; bestDiscard = subset; }
        if (findWinningPairing(subset, targetCards, trumpSuit) && cost < bestBeatCost) {
          bestBeatCost = cost; bestBeat = subset;
        }
      }

      if (bestBeat && !partnerIsWinning) {
        const myScore = cardsPoints(myTeam.tricks);
        const tablePts = cardsPoints(game.table.plays.flatMap((p) => p.cards));
        const gainPts = tablePts + cardsPoints(bestBeat);
        const usesHighTrump = bestBeat.some((c) => c.suit === trumpSuit && (c.rank === 'A' || c.rank === '10'));
        if (myScore + gainPts > 60 || tablePts >= 4 || !usesHighTrump || game.deck.length <= 8 || bestDiscardCost > 18) {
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
