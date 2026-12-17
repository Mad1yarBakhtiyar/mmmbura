// Animate the actual game elements, keeping fan angles and drag transforms intact.
window.TableMotion = class TableMotion {
  constructor(table) {
    this.table = table;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.reset();
  }

  reset() {
    this.hands = new Map();
    this.played = new Set();
    this.turn = null;
    this.phase = null;
  }

  center(el) {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  fly(card, from, delay, deal) {
    const target = this.center(card);
    const x = from.x - target.x;
    const y = from.y - target.y;
    const spin = Math.sign(x || y) * (deal ? 28 : 13);
    card.animate([
      { translate: x + 'px ' + y + 'px', rotate: spin + 'deg', scale: deal ? .6 : .86, opacity: 0 },
      { offset: .13, opacity: 1 },
      { offset: .52, translate: x * .36 + 'px ' + (y * .36 - 24) + 'px', scale: 1.08, rotate: spin * .4 + 'deg' },
      { offset: .86, translate: '0px 3px', scale: .984, rotate: '-1deg' },
      { translate: '0px 0px', rotate: '0deg', scale: 1, opacity: 1 }
    ], { delay, duration: deal ? 345 : 390, easing: 'ease-out', fill: 'backwards' });
  }

  update(state, deal, throwing) {
    const { table, seats, mySeatIdx, phase } = state;
    const animate = !this.reduced.matches && !!Element.prototype.animate;
    const deck = this.table.querySelector('#deck-back');
    const cards = [...this.table.querySelectorAll('#table-cards .card, #table-cards .card-back')];
    const players = seats.map(seat => {
      const mine = seat.seatIdx === mySeatIdx;
      const zone = this.table.querySelector(mine ? '.my-zone' : '[data-seat="' + seat.seatIdx + '"]');
      const hand = zone.querySelector('.hand, .opp-seat-hand');
      return { seat, mine, zone, hand, avatar: zone.querySelector('.char-avatar') };
    });
    const player = index => players.find(p => p.seat.seatIdx === index);
    const opening = !this.hands.size || ['waiting', 'round_over', 'match_over'].includes(this.phase);
    const start = this.center(deck);
    if (animate && deal && opening) {
      deck.animate([{ rotate: '0deg' }, { rotate: '-13deg' }, { rotate: '8deg' }, { rotate: '0deg' }], { duration: 280 });
    }

    for (const { seat, hand, mine } of players) {
      const visible = [...hand.children];
      const old = this.hands.get(seat.seatIdx) || [];
      const ids = visible.map(card => card.dataset.cardId);
      if (animate && deal) {
        const incoming = visible.filter((card, i) => opening || (mine ? !old.includes(ids[i]) : i >= old.length));
        incoming.forEach((card, i) => this.fly(card, start, i * 74 + seat.seatIdx * 21, true));
      }
      this.hands.set(seat.seatIdx, ids);
    }

    if (animate && throwing) {
      const actor = player(table.plays?.at(-1)?.seatIdx ?? this.turn);
      if (actor) {
        const origin = this.center(actor.hand);
        cards.filter(card => state.gameType === 'durak'
          ? !this.played.has(card.dataset.cardId)
          : card.classList.contains('card-throw-anim')
        ).forEach((card, i) => this.fly(card, origin, i * 42, false));
      }
    }
    this.played = new Set(cards.map(card => card.dataset.cardId));

    const ended = phase === 'trick_result' || phase === 'bout_end';
    const defender = players.find(p => p.seat.isDefender);
    const recipient = phase === 'bout_end' ? (table.defenderTook ? defender : null) : player(table.trickWinnerSeat);
    if (ended) {
      for (const p of players) {
        let mood;
        if (phase === 'bout_end') {
          if (p === defender) mood = table.defenderTook ? 'loss' : 'win';
        } else if (recipient) {
          const team = state.options.mode === '2v2' && p.seat.teamIdx === recipient.seat.teamIdx;
          mood = p === recipient || team ? 'win' : 'loss';
        }
        if (mood) p.avatar.dataset.mood = mood;
      }
      if (animate && this.phase !== phase) {
        const dest = this.center(recipient?.avatar || deck);
        cards.forEach((card, i) => {
          const pos = this.center(card);
          card.animate([
            { translate: '0px 0px', scale: 1, rotate: '0deg', opacity: 1 },
            { offset: .2, translate: '0px -10px', scale: 1.04, opacity: 1 },
            { translate: (dest.x - pos.x) + 'px ' + (dest.y - pos.y) + 'px', scale: .18, rotate: '22deg', opacity: 0 }
          ], { duration: 490, delay: 1580 + i * 22, easing: 'ease-in-out', fill: 'forwards' });
        });
      }
    }
    this.turn = state.turnSeatIdx;
    this.phase = phase;
  }
};
