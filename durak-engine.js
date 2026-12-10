// Authentic Подкидной Дурак (Durak) engine + AI Bot (36 cards, 2–6 players)
(function (global) {
  const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const DURAK_STRENGTH = { '6': 0, '7': 1, '8': 2, '9': 3, '10': 4, J: 5, Q: 6, K: 7, A: 8 };

  function randomInt(max) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function createDurakDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ id: `${rank}_${suit}`, rank, suit, strength: DURAK_STRENGTH[rank], points: 0 });
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function canBeatDurak(defCard, atkCard, trumpSuit) {
    if (defCard.suit === atkCard.suit) {
      return DURAK_STRENGTH[defCard.rank] > DURAK_STRENGTH[atkCard.rank];
    }
    return defCard.suit === trumpSuit && atkCard.suit !== trumpSuit;
  }

  class DurakGame {
    constructor(options = {}) {
      const playerCount = [2, 3, 4, 5, 6].includes(Number(options.playerCount)) ? Number(options.playerCount) : 2;
      const turnTimeoutSec = Math.min(40, Math.max(10, Number(options.turnTimeoutSec) || 20));
      this.options = {
        gameType: 'durak',
        playerCount,
        deckTheme: options.deckTheme || 'classic',
        turnTimeoutSec,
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
          out: false, // true when player has emptied hand & won!
          wins: 0,
        });
      }

      this.phase = 'waiting'; // waiting | attack | defend | bout_end | round_over
      this.deck = [];
      this.discardPile = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.attackerIdx = 0;
      this.defenderIdx = 1;
      this.turnSeatIdx = 0;
      this.roundNumber = 0;
      this.dealSeq = 0;
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;
    }

    createEmptyTable() {
      return {
        pairs: [], // [{ atk: card, def: card | null }]
        lastPlaySeq: 0,
        outcomeText: '',
        defenderTook: false,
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

    activeSeats() {
      return this.players.filter((p) => !p.out).map((p) => p.seatIdx);
    }

    nextActiveSeat(fromSeat) {
      for (let step = 1; step <= this.playerCount; step++) {
        const idx = (fromSeat + step) % this.playerCount;
        if (!this.players[idx].out) return idx;
      }
      return fromSeat;
    }

    startMatch() {
      for (const p of this.players) p.wins = 0;
      this.roundNumber = 0;
      this.startRound();
    }

    startRound() {
      this.roundNumber += 1;
      this.dealSeq += 1;
      this.deck = createDurakDeck();
      this.discardPile = [];
      this.table = this.createEmptyTable();
      this.lastRoundSummary = null;

      for (const p of this.players) {
        p.hand = [];
        p.out = false;
      }

      for (let c = 0; c < 6; c++) {
        for (let i = 0; i < this.playerCount; i++) {
          if (this.deck.length > 0) this.players[i].hand.push(this.deck.pop());
        }
      }

      this.trumpCard = this.deck[0] || this.players[0].hand[0];
      this.trumpSuit = this.trumpCard.suit;

      // Lowest trump card holder attacks first!
      let lowestSeat = 0;
      let lowestVal = 999;
      for (const p of this.players) {
        for (const card of p.hand) {
          if (card.suit === this.trumpSuit && DURAK_STRENGTH[card.rank] < lowestVal) {
            lowestVal = DURAK_STRENGTH[card.rank];
            lowestSeat = p.seatIdx;
          }
        }
      }

      this.attackerIdx = lowestSeat;
      this.defenderIdx = this.nextActiveSeat(this.attackerIdx);
      this.turnSeatIdx = this.attackerIdx;
      this.phase = 'attack';
    }

    getAllowedThrowInRanks() {
      const ranks = new Set();
      for (const pair of this.table.pairs) {
        ranks.add(pair.atk.rank);
        if (pair.def) ranks.add(pair.def.rank);
      }
      return ranks;
    }

    getUnbeatenIndices() {
      const res = [];
      this.table.pairs.forEach((p, idx) => { if (!p.def) res.push(idx); });
      return res;
    }

    canAttackOrThrowIn(seatIdx) {
      if (this.phase !== 'attack') return false;
      if (seatIdx !== this.attackerIdx) return false;
      const defender = this.players[this.defenderIdx];
      const unbeatenCount = this.getUnbeatenIndices().length;
      if (this.table.pairs.length >= 6) return false;
      if (unbeatenCount >= defender.hand.length) return false;
      return true;
    }

    attackCard(seatIdx, cardId) {
      if (this.phase !== 'attack' || seatIdx !== this.attackerIdx) {
        throw new Error('Сейчас не ваш ход в атаке');
      }
      if (!this.canAttackOrThrowIn(seatIdx)) {
        throw new Error('Больше подкидывать нельзя — нажмите «Бито»');
      }

      const p = this.players[seatIdx];
      const card = p.hand.find((c) => c.id === cardId);
      if (!card) throw new Error('Карта не найдена в руке');

      if (this.table.pairs.length > 0) {
        const allowed = this.getAllowedThrowInRanks();
        if (!allowed.has(card.rank)) {
          throw new Error('Подкидывать можно только карты того же номинала, что уже на столе!');
        }
      }

      p.hand = p.hand.filter((c) => c.id !== cardId);
      this.table.pairs.push({ atk: card, def: null });
      this.table.lastPlaySeq += 1;

      this.phase = 'defend';
      this.turnSeatIdx = this.defenderIdx;
    }

    defendCard(seatIdx, cardId, targetIdx = null) {
      if (this.phase !== 'defend' || seatIdx !== this.defenderIdx) {
        throw new Error('Сейчас не ваша очередь отбиваться');
      }
      const p = this.players[seatIdx];
      const card = p.hand.find((c) => c.id === cardId);
      if (!card) throw new Error('Карта не найдена в руке');

      const unbeaten = this.getUnbeatenIndices();
      if (unbeaten.length === 0) throw new Error('Все карты уже побиты');

      let idxToBeat = targetIdx;
      if (idxToBeat === null || idxToBeat === undefined || !this.table.pairs[idxToBeat] || this.table.pairs[idxToBeat].def) {
        // Auto-find first unbeaten card that this card can beat
        idxToBeat = unbeaten.find((i) => canBeatDurak(card, this.table.pairs[i].atk, this.trumpSuit));
        if (idxToBeat === undefined) {
          throw new Error('Эта карта не бьёт карту на столе!');
        }
      } else if (!canBeatDurak(card, this.table.pairs[idxToBeat].atk, this.trumpSuit)) {
        throw new Error('Эта карта не бьёт выбранную карту!');
      }

      p.hand = p.hand.filter((c) => c.id !== cardId);
      this.table.pairs[idxToBeat].def = card;
      this.table.lastPlaySeq += 1;

      if (this.getUnbeatenIndices().length === 0) {
        // Defender beat all cards! Check if defender emptied hand or max 6 reached
        const defender = this.players[this.defenderIdx];
        const attacker = this.players[this.attackerIdx];
        const canThrowMore =
          this.table.pairs.length < 6 &&
          defender.hand.length > 0 &&
          attacker.hand.some((c) => this.getAllowedThrowInRanks().has(c.rank));

        if (!canThrowMore) {
          this.resolveBout(false);
        } else {
          this.phase = 'attack';
          this.turnSeatIdx = this.attackerIdx;
        }
      }
    }

    bito(seatIdx) {
      if (this.phase !== 'attack' || seatIdx !== this.attackerIdx) {
        throw new Error('Только атакующий может сказать «Бито»');
      }
      if (this.table.pairs.length === 0 || this.getUnbeatenIndices().length > 0) {
        throw new Error('Сначала все карты на столе должны быть побиты');
      }
      this.resolveBout(false);
    }

    takeCards(seatIdx) {
      if (this.phase !== 'defend' || seatIdx !== this.defenderIdx) {
        throw new Error('Взять карты может только отбивающийся');
      }
      this.resolveBout(true);
    }

    resolveBout(defenderTook) {
      const allTableCards = [];
      for (const pair of this.table.pairs) {
        allTableCards.push(pair.atk);
        if (pair.def) allTableCards.push(pair.def);
      }

      if (defenderTook) {
        this.players[this.defenderIdx].hand.push(...allTableCards);
        this.table.defenderTook = true;
        this.table.outcomeText = `${this.players[this.defenderIdx].name} забрал карты (${allTableCards.length})`;
      } else {
        this.discardPile.push(...allTableCards);
        this.table.defenderTook = false;
        this.table.outcomeText = '✓ Бито! Карты ушли в отбой';
      }

      this.phase = 'bout_end';
    }

    advanceAfterBout() {
      if (this.phase !== 'bout_end') return;
      const defenderTook = this.table.defenderTook;

      // Draw up to 6 cards: attacker first, then other active players, defender LAST!
      const drawOrder = [this.attackerIdx];
      for (let step = 1; step < this.playerCount; step++) {
        const idx = (this.attackerIdx + step) % this.playerCount;
        if (idx !== this.defenderIdx) drawOrder.push(idx);
      }
      drawOrder.push(this.defenderIdx);

      let dealtAny = false;
      for (const idx of drawOrder) {
        const p = this.players[idx];
        if (p.out) continue;
        while (p.hand.length < 6 && this.deck.length > 0) {
          p.hand.push(this.deck.pop());
          dealtAny = true;
        }
      }
      if (dealtAny) this.dealSeq += 1;

      // Check who emptied their hand when deck is empty
      if (this.deck.length === 0) {
        for (const p of this.players) {
          if (!p.out && p.hand.length === 0) {
            p.out = true;
          }
        }
      }

      const remaining = this.activeSeats();
      if (remaining.length <= 1) {
        const durakSeat = remaining.length === 1 ? remaining[0] : null;
        for (const p of this.players) {
          if (p.seatIdx !== durakSeat) p.wins += 1;
        }
        this.table = this.createEmptyTable();
        this.lastRoundSummary = {
          roundNumber: this.roundNumber,
          durakSeatIdx: durakSeat,
          message:
            durakSeat !== null
              ? `🤡 ${this.players[durakSeat].name} остался в ДУРАКАХ! Остальные победили!`
              : '🤝 Ничья — все вышли одновременно!',
          standings: this.players.map((p) => ({
            seatIdx: p.seatIdx,
            name: p.name,
            isDurak: p.seatIdx === durakSeat,
            wins: p.wins,
            cardsLeft: p.hand.length,
          })),
        };
        this.phase = 'round_over';
        return;
      }

      // Next attacker: if defender took cards, defender skips and next active player attacks; else defender attacks!
      if (defenderTook) {
        this.attackerIdx = this.nextActiveSeat(this.defenderIdx);
      } else {
        this.attackerIdx = this.players[this.defenderIdx].out
          ? this.nextActiveSeat(this.defenderIdx)
          : this.defenderIdx;
      }
      this.defenderIdx = this.nextActiveSeat(this.attackerIdx);
      this.turnSeatIdx = this.attackerIdx;
      this.table = this.createEmptyTable();
      this.phase = 'attack';
    }

    nextRound() {
      if (this.phase !== 'round_over') throw new Error('Игра ещё не завершена');
      this.startRound();
    }

    getStateForPlayer(viewerIdx) {
      const me = this.players[viewerIdx];
      const revealAll = this.phase === 'round_over';
      const allowedRanks = this.getAllowedThrowInRanks();

      // Legal cards for viewer to play right now
      let legalCardIds = [];
      if (this.phase === 'attack' && this.attackerIdx === viewerIdx && this.canAttackOrThrowIn(viewerIdx)) {
        legalCardIds = this.table.pairs.length === 0
          ? me.hand.map((c) => c.id)
          : me.hand.filter((c) => allowedRanks.has(c.rank)).map((c) => c.id);
      } else if (this.phase === 'defend' && this.defenderIdx === viewerIdx) {
        const unbeaten = this.getUnbeatenIndices();
        legalCardIds = me.hand
          .filter((c) => unbeaten.some((i) => canBeatDurak(c, this.table.pairs[i].atk, this.trumpSuit)))
          .map((c) => c.id);
      }

      return {
        gameType: 'durak',
        phase: this.phase,
        roundNumber: this.roundNumber,
        dealSeq: this.dealSeq,
        options: this.options,
        mySeatIdx: viewerIdx,
        attackerIdx: this.attackerIdx,
        defenderIdx: this.defenderIdx,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn: (this.phase === 'attack' && this.attackerIdx === viewerIdx) || (this.phase === 'defend' && this.defenderIdx === viewerIdx),
        deckCount: this.deck.length,
        discardCount: this.discardPile.length,
        trumpSuit: this.trumpSuit,
        trumpCard: this.deck.length > 0 ? this.trumpCard : null,
        seats: this.players.map((p) => ({
          seatIdx: p.seatIdx,
          name: p.name,
          isBot: p.isBot,
          out: p.out,
          wins: p.wins,
          isAttacker: p.seatIdx === this.attackerIdx,
          isDefender: p.seatIdx === this.defenderIdx,
          handCount: p.hand.length,
          hand: p.seatIdx === viewerIdx || revealAll ? p.hand : null,
          isTurn: (this.phase === 'attack' || this.phase === 'defend') && this.turnSeatIdx === p.seatIdx,
        })),
        me: {
          seatIdx: viewerIdx,
          name: me.name,
          hand: me.hand,
          out: me.out,
          wins: me.wins,
          legalCardIds,
          canBito:
            this.phase === 'attack' &&
            this.attackerIdx === viewerIdx &&
            this.table.pairs.length > 0 &&
            this.getUnbeatenIndices().length === 0,
          canTake: this.phase === 'defend' && this.defenderIdx === viewerIdx,
        },
        table: {
          pairs: this.table.pairs,
          lastPlaySeq: this.table.lastPlaySeq,
          outcomeText: this.table.outcomeText,
          defenderTook: this.table.defenderTook,
        },
        lastRoundSummary: this.lastRoundSummary,
      };
    }
  }

  function cardCost(c, trumpSuit) {
    return (c.suit === trumpSuit ? 20 : 0) + DURAK_STRENGTH[c.rank];
  }

  function chooseDurakBotAction(game, seatIdx) {
    const p = game.players[seatIdx];
    if (p.out) return null;

    if (game.phase === 'attack' && game.attackerIdx === seatIdx) {
      if (game.table.pairs.length === 0) {
        const sorted = [...p.hand].sort((a, b) => cardCost(a, game.trumpSuit) - cardCost(b, game.trumpSuit));
        return { action: 'durak_attack', cardId: sorted[0].id };
      }

      if (game.canAttackOrThrowIn(seatIdx)) {
        const allowed = game.getAllowedThrowInRanks();
        const candidates = p.hand
          .filter((c) => allowed.has(c.rank))
          .sort((a, b) => cardCost(a, game.trumpSuit) - cardCost(b, game.trumpSuit));
        // Throw in non-trumps or low trumps when deck is almost empty
        if (candidates.length > 0 && (candidates[0].suit !== game.trumpSuit || game.deck.length <= 4)) {
          return { action: 'durak_attack', cardId: candidates[0].id };
        }
      }
      return { action: 'durak_bito' };
    }

    if (game.phase === 'defend' && game.defenderIdx === seatIdx) {
      const unbeaten = game.getUnbeatenIndices();
      if (unbeaten.length === 0) return null;
      const targetIdx = unbeaten[0];
      const atkCard = game.table.pairs[targetIdx].atk;
      const beaters = p.hand
        .filter((c) => canBeatDurak(c, atkCard, game.trumpSuit))
        .sort((a, b) => cardCost(a, game.trumpSuit) - cardCost(b, game.trumpSuit));

      if (beaters.length > 0) {
        return { action: 'durak_defend', cardId: beaters[0].id, targetIdx };
      }
      return { action: 'durak_take' };
    }

    return null;
  }

  global.DurakCore = {
    DurakGame,
    chooseDurakBotAction,
    canBeatDurak,
    DURAK_STRENGTH,
  };
})(typeof window !== 'undefined' ? window : globalThis);
