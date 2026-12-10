// Authentic 27-card Azi (Ази) engine — Hits on fingers (Удары колодой: кон 3, повышение 5..200),
// True AZI replay (only players with >=1 trick get cards, 0-trick players spectate), Dealer, Endless rounds!
(function (global) {
  const AZI_SUITS = ['hearts', 'diamonds', 'spades']; // 27 cards (3 suits × 9 ranks)
  const AZI_RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const AZI_STRENGTH = { '6': 0, '7': 1, '8': 2, '9': 3, '10': 4, J: 5, Q: 6, K: 7, A: 8 };

  function randomInt(max) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function createAziDeck() {
    const deck = [];
    for (const suit of AZI_SUITS) {
      for (const rank of AZI_RANKS) {
        deck.push({ id: `${rank}_${suit}`, rank, suit, strength: AZI_STRENGTH[rank], points: 0 });
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function getAziLegalCards(hand, leadSuit, trumpSuit) {
    if (!leadSuit) return [...hand];
    const sameSuit = hand.filter((c) => c.suit === leadSuit);
    if (sameSuit.length > 0) return sameSuit;
    const trumps = hand.filter((c) => c.suit === trumpSuit);
    if (trumps.length > 0) return trumps;
    return [...hand];
  }

  function compareAziCards(a, b, leadSuit, trumpSuit) {
    const aTrump = a.suit === trumpSuit;
    const bTrump = b.suit === trumpSuit;
    if (aTrump && !bTrump) return 1;
    if (!aTrump && bTrump) return -1;
    if (aTrump && bTrump) return AZI_STRENGTH[a.rank] - AZI_STRENGTH[b.rank];
    const aLead = a.suit === leadSuit;
    const bLead = b.suit === leadSuit;
    if (aLead && !bLead) return 1;
    if (!aLead && bLead) return -1;
    if (aLead && bLead) return AZI_STRENGTH[a.rank] - AZI_STRENGTH[b.rank];
    return 0;
  }

  class AziGame {
    constructor(options = {}) {
      const playerCount = [2, 3, 4, 5, 6].includes(Number(options.playerCount)) ? Number(options.playerCount) : 3;
      const turnTimeoutSec = Math.min(40, Math.max(10, Number(options.turnTimeoutSec) || 20));
      this.options = {
        gameType: 'azi',
        playerCount,
        deckTheme: options.deckTheme || 'classic',
        turnTimeoutSec,
        baseHits: 3, // Кон = 3 удара
        minRaise: 5,
        maxRaise: 200,
      };
      this.playerCount = playerCount;
      this.players = [];
      for (let i = 0; i < playerCount; i++) {
        this.players.push({
          seatIdx: i,
          id: null,
          name: `Игрок ${i + 1}`,
          isBot: false,
          hand: [],
          committedHits: 3,   // How many hits this player has agreed to so far in current round
          roundHitsPenalty: 0, // Hits received at end of round
          totalHitsTaken: 0,   // Running total of hits across session
          folded: false,
          spectating: false,   // True during AZI replay if player had 0 tricks
          actedInBid: false,
          tricksWon: 0,
          wins: 0,
        });
      }

      this.phase = 'waiting'; // waiting | bidding | play | trick_result | round_over
      this.deck = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.currentHits = 3; // Current stake in hits (starts at 3, raises 5..200)
      this.dealerIdx = 0;
      this.dealerMessage = 'Дилер готовит колоду…';
      this.turnSeatIdx = 0;
      this.roundNumber = 0;
      this.dealSeq = 0;
      this.aziEventSeq = 0;
      this.isAziReplay = false;
      this.aziEligibleSeats = null; // Set of seatIdx eligible in AZI replay
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
    }

    createEmptyTable() {
      return {
        leadSuit: null,
        plays: [],
        trickWinnerSeat: null,
        lastPlaySeq: 0,
      };
    }

    setPlayer(seatIdx, { id, name, isBot = false }) {
      if (seatIdx < 0 || seatIdx >= this.playerCount) return;
      this.players[seatIdx] = {
        ...this.players[seatIdx],
        id,
        name: name || `Игрок ${seatIdx + 1}`,
        isBot: Boolean(isBot),
      };
    }

    startMatch() {
      for (const p of this.players) {
        p.wins = 0;
        p.totalHitsTaken = 0;
      }
      this.roundNumber = 0;
      this.isAziReplay = false;
      this.aziEligibleSeats = null;
      this.dealerIdx = randomInt(this.playerCount);
      this.startRound(false, null);
    }

    startRound(isAziReplay = false, eligibleSeats = null) {
      this.roundNumber += 1;
      this.dealSeq += 1;
      this.deck = createAziDeck();
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
      this.isAziReplay = Boolean(isAziReplay);
      this.aziEligibleSeats = eligibleSeats ? new Set(eligibleSeats) : null;

      if (!this.isAziReplay) {
        this.currentHits = this.options.baseHits; // 3 удара
        this.dealerIdx = (this.dealerIdx + 1) % this.playerCount;
      }

      for (const p of this.players) {
        p.hand = [];
        p.tricksWon = 0;
        p.roundHitsPenalty = 0;
        p.actedInBid = false;

        if (this.isAziReplay && this.aziEligibleSeats && !this.aziEligibleSeats.has(p.seatIdx)) {
          // 0-trick players sit out and watch the AZI replay!
          p.spectating = true;
          p.folded = true;
          p.committedHits = 0;
        } else {
          p.spectating = false;
          p.folded = false;
          p.committedHits = this.currentHits;
        }
      }

      // Dealer deals 3 cards ONLY to active (non-spectating) players!
      const participants = this.players.filter((p) => !p.spectating);
      for (let c = 0; c < 3; c++) {
        for (const p of participants) {
          if (this.deck.length > 0) p.hand.push(this.deck.pop());
        }
      }

      this.trumpCard = this.deck.pop();
      this.trumpSuit = this.trumpCard.suit;
      this.turnSeatIdx = this.nextActiveSeat(this.dealerIdx);

      const dealerName = this.players[this.dealerIdx].name;
      if (this.isAziReplay) {
        this.dealerMessage = `🎩 Дилер (${dealerName}) пересдал карты для AZI! Ставка: ${this.currentHits} ударов`;
        // During AZI replay, players can go straight into bidding (can raise further!) or play
        this.phase = 'bidding';
      } else {
        this.dealerMessage = `🎩 Дилер (${dealerName}) раздал карты! Кон: ${this.currentHits} удара`;
        this.phase = 'bidding';
      }
    }

    activePlayers() {
      return this.players.filter((p) => !p.folded && !p.spectating);
    }

    nextActiveSeat(fromSeat) {
      for (let step = 1; step <= this.playerCount; step++) {
        const idx = (fromSeat + step) % this.playerCount;
        if (!this.players[idx].folded && !this.players[idx].spectating) return idx;
      }
      return fromSeat;
    }

    /**
     * action: 'fold' | 'call' | 'raise'
     * raiseTo: target hits (5..200) when action === 'raise'
     */
    bid(seatIdx, action, raiseTo = null) {
      if (this.phase !== 'bidding') throw new Error('Торги уже завершены');
      if (seatIdx !== this.turnSeatIdx) throw new Error('Сейчас не ваша очередь');
      const p = this.players[seatIdx];
      if (p.folded || p.spectating) throw new Error('Вы не участвуете в торгах');

      if (action === 'fold') {
        // Player folds ("зассал и бросил") -> STILL takes whatever committedHits they already matched!
        p.folded = true;
        p.actedInBid = true;
        p.roundHitsPenalty = p.committedHits;
        p.totalHitsTaken += p.committedHits;
        this.dealerMessage = `🎩 ${p.name} сбросил карты — получает ${p.committedHits} удар(ов) по пальцам!`;
      } else if (action === 'call') {
        // Matches currentHits (if currentHits is 3 and player stays in, bump commitment to currentHits or 5?
        // User rule: "кон будет 3 удар и если ты бросаешь карту то 3 раза, а если продолжил играть тогда 5")
        if (this.currentHits === 3) {
          this.currentHits = 5;
          for (const other of this.activePlayers()) {
            if (other.seatIdx !== seatIdx) other.actedInBid = false;
          }
        }
        p.committedHits = this.currentHits;
        p.actedInBid = true;
        this.dealerMessage = `🎩 ${p.name} в игре (${p.committedHits} ударов)!`;
      } else if (action === 'raise') {
        const minValid = Math.max(this.options.minRaise, this.currentHits + 1);
        const target = Math.min(this.options.maxRaise, Math.max(minValid, Math.round(Number(raiseTo) || (this.currentHits + 5))));
        this.currentHits = target;
        p.committedHits = target;
        p.actedInBid = true;
        for (const other of this.activePlayers()) {
          if (other.seatIdx !== seatIdx) other.actedInBid = false;
        }
        this.dealerMessage = `🎩 ${p.name} поднял ставку до ${target} ударов!`;
      } else {
        throw new Error('Некорректное действие в торгах');
      }

      const active = this.activePlayers();
      if (active.length === 1) {
        const sole = active[0];
        this.finishRound(
          sole.seatIdx,
          'fold_win',
          `Все сбросили! ${sole.name} победил без боя (проигравшие получают свои удары)!`
        );
        return;
      }

      const allMatched = active.every((pl) => pl.actedInBid && pl.committedHits >= this.currentHits);
      if (allMatched) {
        this.phase = 'play';
        this.turnSeatIdx = this.nextActiveSeat(this.dealerIdx);
        this.table = this.createEmptyTable();
        this.dealerMessage = `🎩 Торги закрыты (${this.currentHits} ударов)! Первый ход: ${this.players[this.turnSeatIdx].name}`;
      } else {
        this.turnSeatIdx = this.nextActiveSeat(seatIdx);
      }
    }

    playCard(seatIdx, cardId) {
      if (this.phase !== 'play') throw new Error('Сейчас нельзя ходить');
      if (seatIdx !== this.turnSeatIdx) throw new Error('Сейчас не ваш ход');

      const p = this.players[seatIdx];
      const card = p.hand.find((c) => c.id === cardId);
      if (!card) throw new Error('Карта не найдена в руке');

      const legal = getAziLegalCards(p.hand, this.table.leadSuit, this.trumpSuit);
      if (!legal.some((c) => c.id === cardId)) {
        throw new Error('В Ази нужно ходить в масть захода, а при её отсутствии — козырем!');
      }

      p.hand = p.hand.filter((c) => c.id !== cardId);
      if (!this.table.leadSuit) this.table.leadSuit = card.suit;
      this.table.lastPlaySeq += 1;
      this.table.plays.push({ seatIdx, playerName: p.name, card });

      const active = this.activePlayers();
      if (this.table.plays.length >= active.length) {
        let winPlay = this.table.plays[0];
        for (let i = 1; i < this.table.plays.length; i++) {
          const cur = this.table.plays[i];
          if (compareAziCards(cur.card, winPlay.card, this.table.leadSuit, this.trumpSuit) > 0) {
            winPlay = cur;
          }
        }
        this.players[winPlay.seatIdx].tricksWon += 1;
        this.table.trickWinnerSeat = winPlay.seatIdx;
        this.phase = 'trick_result';
      } else {
        this.turnSeatIdx = this.nextActiveSeat(seatIdx);
      }
    }

    advanceAfterTrick() {
      if (this.phase !== 'trick_result') return;
      const winSeat = this.table.trickWinnerSeat;
      const winner = this.players[winSeat];

      // First to 2 tricks wins!
      if (winner.tricksWon >= 2) {
        this.finishRound(
          winSeat,
          'two_tricks',
          `🏆 ${winner.name} взял 2 взятки! Все остальные игроки получают удары по пальцам!`
        );
        return;
      }

      const active = this.activePlayers();
      if (active.every((p) => p.hand.length === 0)) {
        // Nobody reached 2 tricks -> TRUE AZI!
        // Only players with >= 1 trick play the AZI replay; players with 0 tricks become spectators!
        const trickHolders = active.filter((p) => p.tricksWon >= 1).map((p) => p.seatIdx);
        this.aziEventSeq += 1;
        this.aziEligibleSeats = new Set(trickHolders);
        const names = trickHolders.map((i) => this.players[i].name).join(', ');
        this.finishRound(
          null,
          'azi_tie',
          `🔥 AZI! Переигровка ТОЛЬКО для тех, у кого есть взятка: ${names}. Остальные смотрят!`
        );
        return;
      }

      this.table = this.createEmptyTable();
      this.turnSeatIdx = winSeat;
      this.phase = 'play';
    }

    finishRound(winnerSeatIdx, reason, message) {
      if (winnerSeatIdx !== null) {
        this.players[winnerSeatIdx].wins += 1;
        this.players[winnerSeatIdx].roundHitsPenalty = 0;

        // Every active non-winner loses and takes currentHits! (Folded players already got their committedHits)
        for (const p of this.players) {
          if (p.seatIdx === winnerSeatIdx || p.spectating) continue;
          if (!p.folded) {
            p.roundHitsPenalty = this.currentHits;
            p.totalHitsTaken += this.currentHits;
          }
        }
      }

      this.lastRoundSummary = {
        roundNumber: this.roundNumber,
        winnerSeatIdx,
        reason,
        message,
        currentHits: this.currentHits,
        isAziTie: winnerSeatIdx === null,
        aziEligibleSeats: this.aziEligibleSeats ? [...this.aziEligibleSeats] : null,
        standings: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          name: p.name,
          wins: p.wins,
          tricksWon: p.tricksWon,
          roundHitsPenalty: p.roundHitsPenalty,
          totalHitsTaken: p.totalHitsTaken,
          folded: p.folded,
          spectating: p.spectating,
        })),
      };

      // Endless mode: always stay in round_over so players can keep playing round after round!
      this.phase = 'round_over';
    }

    nextRound() {
      if (this.phase !== 'round_over') throw new Error('Раунд ещё не завершён');
      const isAzi = Boolean(this.lastRoundSummary?.isAziTie);
      const eligible = isAzi ? this.lastRoundSummary.aziEligibleSeats : null;
      this.startRound(isAzi, eligible);
    }

    getStateForPlayer(viewerIdx) {
      const me = this.players[viewerIdx];
      const revealAll = this.phase === 'round_over';
      const legalIds =
        this.phase === 'play' && this.turnSeatIdx === viewerIdx && !me.folded && !me.spectating
          ? getAziLegalCards(me.hand, this.table.leadSuit, this.trumpSuit).map((c) => c.id)
          : [];

      return {
        gameType: 'azi',
        phase: this.phase,
        roundNumber: this.roundNumber,
        dealSeq: this.dealSeq,
        aziEventSeq: this.aziEventSeq,
        isAziReplay: this.isAziReplay,
        dealerIdx: this.dealerIdx,
        dealerMessage: this.dealerMessage,
        options: this.options,
        mySeatIdx: viewerIdx,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn: (this.phase === 'bidding' || this.phase === 'play') && this.turnSeatIdx === viewerIdx && !me.spectating,
        currentHits: this.currentHits,
        trumpSuit: this.trumpSuit,
        trumpCard: this.trumpCard,
        seats: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          name: p.name,
          isBot: p.isBot,
          isDealer: p.seatIdx === this.dealerIdx,
          wins: p.wins,
          tricksWon: p.tricksWon,
          committedHits: p.committedHits,
          roundHitsPenalty: p.roundHitsPenalty,
          totalHitsTaken: p.totalHitsTaken,
          folded: p.folded,
          spectating: p.spectating,
          handCount: p.hand.length,
          hand: p.seatIdx === viewerIdx || revealAll ? p.hand : null,
          isTurn: (this.phase === 'bidding' || this.phase === 'play') && this.turnSeatIdx === p.seatIdx,
        })),
        me: {
          seatIdx: viewerIdx,
          name: me.name,
          hand: me.hand,
          legalCardIds: legalIds,
          wins: me.wins,
          tricksWon: me.tricksWon,
          committedHits: me.committedHits,
          totalHitsTaken: me.totalHitsTaken,
          folded: me.folded,
          spectating: me.spectating,
        },
        table: {
          leadSuit: this.table.leadSuit,
          plays: this.table.plays,
          trickWinnerSeat: this.table.trickWinnerSeat,
          lastPlaySeq: this.table.lastPlaySeq,
        },
        lastRoundSummary: this.lastRoundSummary,
      };
    }
  }

  function chooseAziBotAction(game, seatIdx) {
    const p = game.players[seatIdx];
    if (p.spectating || p.folded) return null;

    if (game.phase === 'bidding' && game.turnSeatIdx === seatIdx) {
      const trumpCount = p.hand.filter((c) => c.suit === game.trumpSuit).length;
      const highCount = p.hand.filter((c) => AZI_STRENGTH[c.rank] >= 6).length;
      const strength = trumpCount * 2 + highCount;

      if (game.currentHits >= 20 && strength < 3 && Math.random() < 0.6) {
        return { action: 'bid', bidAction: 'fold' };
      }
      if (game.currentHits >= 10 && strength < 2 && Math.random() < 0.5) {
        return { action: 'bid', bidAction: 'fold' };
      }
      if (strength >= 5 && game.currentHits < 25 && Math.random() < 0.35) {
        const nextRaise = game.currentHits < 10 ? 10 : Math.min(200, game.currentHits + 10);
        return { action: 'bid', bidAction: 'raise', raiseTo: nextRaise };
      }
      return { action: 'bid', bidAction: 'call' };
    }

    if (game.phase === 'play' && game.turnSeatIdx === seatIdx) {
      const legal = getAziLegalCards(p.hand, game.table.leadSuit, game.trumpSuit);
      if (!game.table.leadSuit) {
        const sorted = [...legal].sort((a, b) => {
          const at = a.suit === game.trumpSuit ? 10 : 0;
          const bt = b.suit === game.trumpSuit ? 10 : 0;
          return bt + AZI_STRENGTH[b.rank] - (at + AZI_STRENGTH[a.rank]);
        });
        return { action: 'play_card', cardId: sorted[0].id };
      }

      let bestTable = game.table.plays[0].card;
      for (let i = 1; i < game.table.plays.length; i++) {
        if (compareAziCards(game.table.plays[i].card, bestTable, game.table.leadSuit, game.trumpSuit) > 0) {
          bestTable = game.table.plays[i].card;
        }
      }
      const winners = legal
        .filter((c) => compareAziCards(c, bestTable, game.table.leadSuit, game.trumpSuit) > 0)
        .sort((a, b) => AZI_STRENGTH[a.rank] - AZI_STRENGTH[b.rank]);
      if (winners.length > 0) return { action: 'play_card', cardId: winners[0].id };

      const losers = [...legal].sort((a, b) => AZI_STRENGTH[a.rank] - AZI_STRENGTH[b.rank]);
      return { action: 'play_card', cardId: losers[0].id };
    }
    return null;
  }

  global.AziCore = {
    AziGame,
    chooseAziBotAction,
    getAziLegalCards,
    AZI_STRENGTH,
  };
})(typeof window !== 'undefined' ? window : globalThis);
