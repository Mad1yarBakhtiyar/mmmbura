// Authentic 27-card Azi (Ази) card game engine + AI bot
// 3 suits (hearts, diamonds, spades), ranks 6..A, 2-4 players, bidding (Кон/Торги), 3 tricks, first to 2 tricks wins, tie = АЗИ!
(function (global) {
  const AZI_SUITS = ['hearts', 'diamonds', 'spades']; // 3 suits × 9 ranks = 27 cards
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
        targetWins: Number(options.targetWins) || 3,
        deckTheme: options.deckTheme || 'classic',
        turnTimeoutSec,
        ante: 50,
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
          chips: 1000,
          currentBet: 0,
          folded: false,
          actedInBid: false,
          tricksWon: 0,
          wins: 0,
        });
      }

      this.phase = 'waiting'; // waiting | bidding | play | trick_result | round_over | match_over
      this.deck = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.pot = 0;
      this.currentBet = 0;
      this.dealerIdx = 0;
      this.turnSeatIdx = 0;
      this.roundNumber = 0;
      this.dealSeq = 0;
      this.isAziCarryover = false;
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
      this.matchWinnerSeatIdx = null;
    }

    createEmptyTable() {
      return {
        leadSuit: null,
        plays: [], // { seatIdx, playerName, card }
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
        p.chips = 1000;
        p.wins = 0;
      }
      this.pot = 0;
      this.roundNumber = 0;
      this.isAziCarryover = false;
      this.matchWinnerSeatIdx = null;
      this.dealerIdx = randomInt(this.playerCount);
      this.startRound(false);
    }

    startRound(carryoverPot = false) {
      this.roundNumber += 1;
      this.dealSeq += 1;
      this.deck = createAziDeck();
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;

      if (!carryoverPot) {
        this.pot = 0;
        this.isAziCarryover = false;
      } else {
        this.isAziCarryover = true;
      }

      for (const p of this.players) {
        p.hand = [];
        p.folded = false;
        p.actedInBid = false;
        p.tricksWon = 0;
        p.currentBet = 0;
        const ante = Math.min(p.chips, this.options.ante);
        p.chips -= ante;
        this.pot += ante;
      }

      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < this.playerCount; i++) {
          this.players[i].hand.push(this.deck.pop());
        }
      }

      this.trumpCard = this.deck.pop();
      this.trumpSuit = this.trumpCard.suit;
      this.currentBet = 0;
      this.dealerIdx = (this.dealerIdx + 1) % this.playerCount;
      this.turnSeatIdx = (this.dealerIdx + 1) % this.playerCount;
      this.phase = 'bidding';
    }

    activePlayers() {
      return this.players.filter((p) => !p.folded);
    }

    nextActiveSeat(fromSeat) {
      for (let step = 1; step <= this.playerCount; step++) {
        const idx = (fromSeat + step) % this.playerCount;
        if (!this.players[idx].folded) return idx;
      }
      return fromSeat;
    }

    bid(seatIdx, action) {
      if (this.phase !== 'bidding') throw new Error('Торги уже завершены');
      if (seatIdx !== this.turnSeatIdx) throw new Error('Сейчас не ваша очередь');
      const p = this.players[seatIdx];
      if (p.folded) throw new Error('Вы уже спасовали');

      if (action === 'fold') {
        p.folded = true;
        p.actedInBid = true;
      } else if (action === 'call') {
        const diff = Math.max(0, this.currentBet - p.currentBet);
        const pay = Math.min(p.chips, diff);
        p.chips -= pay;
        p.currentBet += pay;
        this.pot += pay;
        p.actedInBid = true;
      } else if (action === 'raise') {
        const raiseAmt = 50;
        const target = this.currentBet + raiseAmt;
        const diff = Math.max(0, target - p.currentBet);
        const pay = Math.min(p.chips, diff);
        p.chips -= pay;
        p.currentBet += pay;
        this.pot += pay;
        this.currentBet = Math.max(this.currentBet, p.currentBet);
        // Others need to respond to raise
        for (const other of this.players) {
          if (!other.folded && other.seatIdx !== seatIdx) other.actedInBid = false;
        }
        p.actedInBid = true;
      } else {
        throw new Error('Некорректное действие в торгах');
      }

      const active = this.activePlayers();
      if (active.length === 1) {
        const sole = active[0];
        this.finishRound(
          sole.seatIdx,
          'fold_win',
          `Все спасовали — ${sole.name} забирает кон (${this.pot} фишек)!`
        );
        return;
      }

      const allActed = active.every((pl) => pl.actedInBid && (pl.currentBet >= this.currentBet || pl.chips === 0));
      if (allActed) {
        this.phase = 'play';
        this.turnSeatIdx = this.nextActiveSeat(this.dealerIdx);
        this.table = this.createEmptyTable();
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
        // Determine trick winner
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

      // First to 2 tricks wins immediately!
      if (winner.tricksWon >= 2) {
        this.finishRound(
          winSeat,
          'two_tricks',
          `${winner.name} взял 2 взятки и забирает кон (${this.pot} фишек)!`
        );
        return;
      }

      // If hands are empty and nobody got 2 tricks -> АЗИ!
      const active = this.activePlayers();
      if (active.every((p) => p.hand.length === 0)) {
        this.finishRound(
          null,
          'azi_tie',
          `🔥 АЗИ! Никто не взял 2 взятки — кон (${this.pot} фишек) переходит на следующий раунд!`
        );
        return;
      }

      this.table = this.createEmptyTable();
      this.turnSeatIdx = winSeat;
      this.phase = 'play';
    }

    finishRound(winnerSeatIdx, reason, message) {
      if (winnerSeatIdx !== null) {
        this.players[winnerSeatIdx].chips += this.pot;
        this.players[winnerSeatIdx].wins += 1;
      }

      this.lastRoundSummary = {
        roundNumber: this.roundNumber,
        winnerSeatIdx,
        reason,
        message,
        pot: this.pot,
        isAziTie: winnerSeatIdx === null,
        standings: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          name: p.name,
          wins: p.wins,
          tricksWon: p.tricksWon,
          chips: p.chips,
          folded: p.folded,
        })),
      };

      if (winnerSeatIdx !== null && this.players[winnerSeatIdx].wins >= this.options.targetWins) {
        this.matchWinnerSeatIdx = winnerSeatIdx;
        this.phase = 'match_over';
      } else {
        this.phase = 'round_over';
      }
    }

    nextRound() {
      if (this.phase !== 'round_over') throw new Error('Раунд ещё не завершён');
      const carry = Boolean(this.lastRoundSummary?.isAziTie);
      this.startRound(carry);
    }

    getStateForPlayer(viewerIdx) {
      const me = this.players[viewerIdx];
      const revealAll = this.phase === 'round_over' || this.phase === 'match_over';
      const legalIds =
        this.phase === 'play' && this.turnSeatIdx === viewerIdx
          ? getAziLegalCards(me.hand, this.table.leadSuit, this.trumpSuit).map((c) => c.id)
          : [];

      return {
        gameType: 'azi',
        phase: this.phase,
        roundNumber: this.roundNumber,
        dealSeq: this.dealSeq,
        options: this.options,
        mySeatIdx: viewerIdx,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn: (this.phase === 'bidding' || this.phase === 'play') && this.turnSeatIdx === viewerIdx,
        pot: this.pot,
        currentBet: this.currentBet,
        isAziCarryover: this.isAziCarryover,
        trumpSuit: this.trumpSuit,
        trumpCard: this.trumpCard,
        seats: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          name: p.name,
          isBot: p.isBot,
          chips: p.chips,
          wins: p.wins,
          tricksWon: p.tricksWon,
          folded: p.folded,
          handCount: p.hand.length,
          hand: p.seatIdx === viewerIdx || revealAll ? p.hand : null,
          isTurn: (this.phase === 'bidding' || this.phase === 'play') && this.turnSeatIdx === p.seatIdx,
        })),
        me: {
          seatIdx: viewerIdx,
          name: me.name,
          hand: me.hand,
          legalCardIds: legalIds,
          chips: me.chips,
          wins: me.wins,
          tricksWon: me.tricksWon,
          folded: me.folded,
          callAmount: Math.max(0, this.currentBet - me.currentBet),
        },
        table: {
          leadSuit: this.table.leadSuit,
          plays: this.table.plays,
          trickWinnerSeat: this.table.trickWinnerSeat,
          lastPlaySeq: this.table.lastPlaySeq,
        },
        lastRoundSummary: this.lastRoundSummary,
        matchWinnerSeatIdx: this.matchWinnerSeatIdx,
      };
    }
  }

  function chooseAziBotAction(game, seatIdx) {
    const p = game.players[seatIdx];
    if (game.phase === 'bidding' && game.turnSeatIdx === seatIdx) {
      const trumpCount = p.hand.filter((c) => c.suit === game.trumpSuit).length;
      const highCount = p.hand.filter((c) => AZI_STRENGTH[c.rank] >= 6).length;
      const strength = trumpCount * 2 + highCount;
      if (game.currentBet > 0 && strength < 2 && Math.random() < 0.55) {
        return { action: 'bid', bidAction: 'fold' };
      }
      if (strength >= 4 && game.currentBet < 100 && p.chips >= 100 && Math.random() < 0.45) {
        return { action: 'bid', bidAction: 'raise' };
      }
      return { action: 'bid', bidAction: 'call' };
    }

    if (game.phase === 'play' && game.turnSeatIdx === seatIdx) {
      const legal = getAziLegalCards(p.hand, game.table.leadSuit, game.trumpSuit);
      // If leading, play strongest trump or highest card
      if (!game.table.leadSuit) {
        const sorted = [...legal].sort((a, b) => {
          const at = a.suit === game.trumpSuit ? 10 : 0;
          const bt = b.suit === game.trumpSuit ? 10 : 0;
          return bt + AZI_STRENGTH[b.rank] - (at + AZI_STRENGTH[a.rank]);
        });
        return { action: 'play_card', cardId: sorted[0].id };
      }

      // Following: find current winning card on table
      let bestTable = game.table.plays[0].card;
      for (let i = 1; i < game.table.plays.length; i++) {
        if (compareAziCards(game.table.plays[i].card, bestTable, game.table.leadSuit, game.trumpSuit) > 0) {
          bestTable = game.table.plays[i].card;
        }
      }
      const winners = legal
        .filter((c) => compareAziCards(c, bestTable, game.table.leadSuit, game.trumpSuit) > 0)
        .sort((a, b) => AZI_STRENGTH[a.rank] - AZI_STRENGTH[b.rank]);
      if (winners.length > 0) {
        return { action: 'play_card', cardId: winners[0].id };
      }
      // Otherwise dump lowest legal card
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
