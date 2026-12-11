// Authentic Durak engine + AI Bot
// Supports: 24 / 36 / 52 card decks, Подкидной & Переводной modes, 2–6 players, and Neighbor throw-in!
(function (global) {
  const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANKS_52 = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const RANKS_36 = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const RANKS_24 = ['9', '10', 'J', 'Q', 'K', 'A'];

  const DURAK_STRENGTH = {
    '2': 0, '3': 1, '4': 2, '5': 3, '6': 4, '7': 5, '8': 6,
    '9': 7, '10': 8, J: 9, Q: 10, K: 11, A: 12,
  };

  function randomInt(max) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function createDurakDeck(deckSize = 36) {
    const ranks = deckSize === 52 ? RANKS_52 : deckSize === 24 ? RANKS_24 : RANKS_36;
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of ranks) {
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
      const deckSize = [24, 36, 52].includes(Number(options.deckSize)) ? Number(options.deckSize) : 36;
      const maxPlayers = deckSize === 24 ? 4 : 6;
      const reqPlayers = [2, 3, 4, 5, 6].includes(Number(options.playerCount)) ? Number(options.playerCount) : 2;
      const playerCount = Math.min(reqPlayers, maxPlayers);
      const durakMode = options.durakMode === 'perevodnoy' ? 'perevodnoy' : 'podkidnoy';
      const turnTimeoutSec = Math.min(40, Math.max(10, Number(options.turnTimeoutSec) || 20));

      this.options = {
        gameType: 'durak',
        playerCount,
        deckSize,
        handLimit: deckSize === 52 ? 7 : 6,
        durakMode, // 'podkidnoy' | 'perevodnoy'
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
          out: false,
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
      this.passedThrowers = new Set();
      this.defenderTaking = false;
      this.isFirstBout = true;
      this.lastDurakSeatIdx = null;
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

    // All active players except the defender can throw in matching ranks (clockwise starting from attackerIdx)
    getThrowerSeats() {
      const list = [];
      for (let step = 0; step < this.playerCount; step++) {
        const idx = (this.attackerIdx + step) % this.playerCount;
        if (idx !== this.defenderIdx && !this.players[idx].out) {
          list.push(idx);
        }
      }
      return list;
    }

    getMaxBoutCards() {
      // First bout limit is 5 cards, subsequent bouts up to 6 cards!
      return this.isFirstBout ? 5 : 6;
    }

    startMatch() {
      for (const p of this.players) p.wins = 0;
      this.roundNumber = 0;
      this.lastDurakSeatIdx = null;
      this.startRound();
    }

    startRound() {
      this.roundNumber += 1;
      this.dealSeq += 1;
      this.deck = createDurakDeck(this.options.deckSize);
      this.discardPile = [];
      this.table = this.createEmptyTable();
      this.passedThrowers.clear();
      this.defenderTaking = false;
      this.isFirstBout = true;
      this.lastRoundSummary = null;

      for (const p of this.players) {
        p.hand = [];
        p.out = false;
      }

      const handLimit = this.options.handLimit || 6;
      for (let c = 0; c < handLimit; c++) {
        for (let i = 0; i < this.playerCount; i++) {
          if (this.deck.length > 0) this.players[i].hand.push(this.deck.pop());
        }
      }

      this.trumpCard = this.deck[0] || this.players[0].hand[0];
      this.trumpSuit = this.trumpCard.suit;

      if (this.roundNumber > 1 && this.lastDurakSeatIdx !== null) {
        // Subsequent rounds: "из-под дурака" — player to the left of previous Durak leads!
        this.attackerIdx = (this.lastDurakSeatIdx + 1) % this.playerCount;
      } else {
        // First round: lowest trump card holder attacks first!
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
      }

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

    canSeatThrowMore(seatIdx, requireCard = false) {
      if (this.phase !== 'attack') return false;
      const defender = this.players[this.defenderIdx];
      const unbeatenCount = this.getUnbeatenIndices().length;
      if (this.table.pairs.length >= this.getMaxBoutCards()) return false;
      if (unbeatenCount >= defender.hand.length) return false;

      if (this.table.pairs.length === 0) {
        return seatIdx === this.attackerIdx && this.players[seatIdx].hand.length > 0;
      }
      if (!this.getThrowerSeats().includes(seatIdx)) return false;
      if (this.passedThrowers.has(seatIdx)) return false;
      if (!requireCard) return true;
      const allowed = this.getAllowedThrowInRanks();
      return this.players[seatIdx].hand.some((c) => allowed.has(c.rank));
    }

    canTransfer(seatIdx) {
      if (this.options.durakMode !== 'perevodnoy') return false;
      if (this.phase !== 'defend' || seatIdx !== this.defenderIdx) return false;
      if (this.table.pairs.length === 0 || this.table.pairs.length >= this.getMaxBoutCards()) return false;
      // Transfer only allowed when NO cards have been beaten yet!
      if (this.table.pairs.some((p) => p.def !== null)) return false;

      const nextDef = this.nextActiveSeat(this.defenderIdx);
      if (nextDef === this.defenderIdx) return false;
      // Next defender must have enough cards to beat all transferred cards
      if (this.players[nextDef].hand.length < this.table.pairs.length + 1) return false;

      const reqRank = this.table.pairs[0].atk.rank;
      return this.players[seatIdx].hand.some((c) => c.rank === reqRank);
    }

    getTransferableCardIds(seatIdx) {
      if (!this.canTransfer(seatIdx)) return [];
      const reqRank = this.table.pairs[0].atk.rank;
      return this.players[seatIdx].hand.filter((c) => c.rank === reqRank).map((c) => c.id);
    }

    attackCard(seatIdx, cardId) {
      if (this.phase !== 'attack' || seatIdx !== this.turnSeatIdx) {
        throw new Error('Сейчас не ваша очередь ходить/подкидывать');
      }
      if (this.table.pairs.length === 0 && seatIdx !== this.attackerIdx) {
        throw new Error('Первый ход делает атакующий');
      }

      const defender = this.players[this.defenderIdx];
      if (this.table.pairs.length >= this.getMaxBoutCards() || this.getUnbeatenIndices().length >= defender.hand.length) {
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
      this.passedThrowers.clear();

      if (this.defenderTaking) {
        // Defender already declared "Беру" — stay in throw-in phase until neighbors confirm or limit reached!
        this.advanceToNextThrowerOrBito();
      } else {
        this.phase = 'defend';
        this.turnSeatIdx = this.defenderIdx;
      }
    }

    transferCard(seatIdx, cardId) {
      if (!this.canTransfer(seatIdx)) {
        throw new Error('Перевод сейчас невозможен');
      }
      const p = this.players[seatIdx];
      const card = p.hand.find((c) => c.id === cardId);
      if (!card || card.rank !== this.table.pairs[0].atk.rank) {
        throw new Error('Для перевода нужна карта того же номинала!');
      }

      p.hand = p.hand.filter((c) => c.id !== cardId);
      this.table.pairs.push({ atk: card, def: null });
      this.table.lastPlaySeq += 1;
      this.passedThrowers.clear();

      // Shift attacker & defender clockwise!
      const prevDef = this.defenderIdx;
      this.attackerIdx = prevDef;
      this.defenderIdx = this.nextActiveSeat(prevDef);
      this.turnSeatIdx = this.defenderIdx;
      this.phase = 'defend';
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
        this.passedThrowers.clear();
        this.advanceToNextThrowerOrBito();
      }
    }

    advanceToNextThrowerOrBito() {
      const throwers = this.getThrowerSeats();
      this.phase = 'attack';
      for (const s of throwers) {
        // Always ask human neighbors even if they have no matching cards; bots only need a turn if they have a matching card
        const isBot = this.players[s].isBot;
        if (this.canSeatThrowMore(s, isBot)) {
          this.turnSeatIdx = s;
          return;
        }
      }
      this.resolveBout(this.defenderTaking);
    }

    bito(seatIdx) {
      if (this.phase !== 'attack' || seatIdx !== this.turnSeatIdx) {
        throw new Error('Сейчас не ваша очередь');
      }
      if (this.table.pairs.length === 0) {
        throw new Error('Сначала нужно положить хотя бы одну карту');
      }
      if (!this.defenderTaking && this.getUnbeatenIndices().length > 0) {
        throw new Error('Сначала все карты на столе должны быть побиты');
      }
      this.passedThrowers.add(seatIdx);
      this.advanceToNextThrowerOrBito();
    }

    takeCards(seatIdx) {
      if (this.phase !== 'defend' || seatIdx !== this.defenderIdx) {
        throw new Error('Взять карты может только отбивающийся');
      }
      this.defenderTaking = true;
      this.passedThrowers.clear();
      this.advanceToNextThrowerOrBito();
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

      const drawOrder = [this.attackerIdx];
      for (let step = 1; step < this.playerCount; step++) {
        const idx = (this.attackerIdx + step) % this.playerCount;
        if (idx !== this.defenderIdx) drawOrder.push(idx);
      }
      drawOrder.push(this.defenderIdx);

      let dealtAny = false;
      const handLimit = this.options.handLimit || 6;
      for (const idx of drawOrder) {
        const p = this.players[idx];
        if (p.out) continue;
        while (p.hand.length < handLimit && this.deck.length > 0) {
          p.hand.push(this.deck.pop());
          dealtAny = true;
        }
      }
      if (dealtAny) this.dealSeq += 1;
      if (!defenderTook) this.isFirstBout = false;

      if (this.deck.length === 0) {
        for (const p of this.players) {
          if (!p.out && p.hand.length === 0) p.out = true;
        }
      }

      const remaining = this.activeSeats();
      if (remaining.length <= 1) {
        const durakSeat = remaining.length === 1 ? remaining[0] : null;
        this.lastDurakSeatIdx = durakSeat;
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

      if (defenderTook) {
        this.attackerIdx = this.nextActiveSeat(this.defenderIdx);
      } else {
        this.attackerIdx = this.players[this.defenderIdx].out
          ? this.nextActiveSeat(this.defenderIdx)
          : this.defenderIdx;
      }
      this.defenderIdx = this.nextActiveSeat(this.attackerIdx);
      this.turnSeatIdx = this.attackerIdx;
      this.passedThrowers.clear();
      this.defenderTaking = false;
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
      const transferableIds = this.getTransferableCardIds(viewerIdx);
      const throwers = this.getThrowerSeats();

      let legalCardIds = [];
      if (this.phase === 'attack' && this.turnSeatIdx === viewerIdx) {
        legalCardIds = this.table.pairs.length === 0
          ? me.hand.map((c) => c.id)
          : me.hand.filter((c) => allowedRanks.has(c.rank)).map((c) => c.id);
      } else if (this.phase === 'defend' && this.defenderIdx === viewerIdx) {
        const unbeaten = this.getUnbeatenIndices();
        const beatIds = me.hand
          .filter((c) => unbeaten.some((i) => canBeatDurak(c, this.table.pairs[i].atk, this.trumpSuit)))
          .map((c) => c.id);
        legalCardIds = [...new Set([...beatIds, ...transferableIds])];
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
        defenderTaking: this.defenderTaking,
        turnSeatIdx: this.turnSeatIdx,
        isMyTurn: (this.phase === 'attack' || this.phase === 'defend') && this.turnSeatIdx === viewerIdx,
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
          isNeighborThrower: this.table.pairs.length > 0 && throwers.includes(p.seatIdx) && p.seatIdx !== this.attackerIdx,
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
          transferableCardIds: transferableIds,
          canTransfer: transferableIds.length > 0,
          canBito:
            this.phase === 'attack' &&
            this.turnSeatIdx === viewerIdx &&
            this.table.pairs.length > 0 &&
            (this.defenderTaking || this.getUnbeatenIndices().length === 0),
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
    return (c.suit === trumpSuit ? 25 : 0) + DURAK_STRENGTH[c.rank];
  }

  function chooseDurakBotAction(game, seatIdx) {
    const p = game.players[seatIdx];
    if (p.out) return null;

    if (game.phase === 'attack' && game.turnSeatIdx === seatIdx) {
      if (game.table.pairs.length === 0) {
        const sorted = [...p.hand].sort((a, b) => cardCost(a, game.trumpSuit) - cardCost(b, game.trumpSuit));
        return { action: 'durak_attack', cardId: sorted[0].id };
      }

      if (game.canSeatThrowMore(seatIdx, true)) {
        const allowed = game.getAllowedThrowInRanks();
        const candidates = p.hand
          .filter((c) => allowed.has(c.rank))
          .sort((a, b) => cardCost(a, game.trumpSuit) - cardCost(b, game.trumpSuit));
        if (candidates.length > 0 && (candidates[0].suit !== game.trumpSuit || game.deck.length <= 4)) {
          return { action: 'durak_attack', cardId: candidates[0].id };
        }
      }
      return { action: 'durak_bito' };
    }

    if (game.phase === 'defend' && game.defenderIdx === seatIdx) {
      // In Переводной mode, prefer transferring with a non-trump matching rank!
      if (game.canTransfer(seatIdx)) {
        const transferIds = game.getTransferableCardIds(seatIdx);
        const nonTrumpTransfer = p.hand.find((c) => transferIds.includes(c.id) && c.suit !== game.trumpSuit);
        if (nonTrumpTransfer) {
          return { action: 'durak_transfer', cardId: nonTrumpTransfer.id };
        }
      }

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
