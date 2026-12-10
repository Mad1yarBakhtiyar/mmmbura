import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync('C:/Users/Madiy/.gemini/antigravity/scratch/bura-online/engine-browser.js', 'utf8');
const sandbox = { globalThis: {}, crypto: globalThis.crypto };
sandbox.window = sandbox;
vm.runInNewContext(code, sandbox);

const { BuraGame, chooseBotAction, findWinningPairing } = sandbox.BuraCore;

// 1. Test 1v1 and 2v2 across 3, 4, and 5 cards per hand
for (const mode of ['1v1', '2v2', 'ffa4']) {
  for (const handSize of [3, 4, 5]) {
    const g = new BuraGame({ mode, handSize, targetWins: 2 });
    for (let i = 0; i < g.playerCount; i++) {
      g.setPlayer(i, { id: `b${i}`, name: `Бот ${i + 1}`, isBot: true });
    }
    g.startMatch();
    assert.equal(g.players[0].hand.length, handSize);

    let steps = 0;
    while (g.phase !== 'match_over' && steps < 600) {
      steps++;
      if (g.phase === 'attack' || g.phase === 'defend') {
        const seat = g.turnSeatIdx;
        const act = chooseBotAction(g, seat);
        assert.ok(act, `Bot action required in ${mode} ${handSize}-card`);
        if (act.action === 'declare_bura') g.declareBura(seat);
        else if (act.action === 'declare_31') g.declareThirtyOne(seat);
        else if (act.action === 'attack') g.attack(seat, act.cardIds);
        else if (act.action === 'defend') g.defend(seat, act.cardIds, act.mode);
      } else if (g.phase === 'trick_result') {
        g.advanceAfterTrick();
      } else if (g.phase === 'round_over') {
        g.nextRound();
      }
    }
    assert.equal(g.phase, 'match_over', `Match must finish for ${mode} ${handSize}-card`);
    console.log(`✅ ${mode} (${handSize} карт): матч завершён за ${steps} шагов`);
  }
}

// 2. Test free discard even when player CAN beat + strict hidden cards for others
const gHide = new BuraGame({ mode: '1v1', handSize: 4, targetWins: 3 });
gHide.setPlayer(0, { id: 'p0', name: 'Алиса' });
gHide.setPlayer(1, { id: 'p1', name: 'Боб' });
gHide.startRound(0);
gHide.trumpSuit = 'spades';
gHide.players[0].hand = [
  { id: '6_hearts', rank: '6', suit: 'hearts' },
  { id: '7_clubs', rank: '7', suit: 'clubs' },
  { id: '8_clubs', rank: '8', suit: 'clubs' },
  { id: '9_clubs', rank: '9', suit: 'clubs' },
];
gHide.players[1].hand = [
  { id: 'A_hearts', rank: 'A', suit: 'hearts' }, // CAN beat 6_hearts!
  { id: '10_diamonds', rank: '10', suit: 'diamonds' },
  { id: 'K_diamonds', rank: 'K', suit: 'diamonds' },
  { id: 'Q_diamonds', rank: 'Q', suit: 'diamonds' },
];
gHide.attack(0, ['6_hearts']);
// Player 1 chooses to DISCARD A_hearts face-down even though it could beat 6_hearts!
gHide.defend(1, ['A_hearts'], 'discard');
assert.equal(gHide.table.trickWinnerSeat, 0, 'Атакующий должен забрать взятку при сбросе');

const stateForP0 = gHide.getStateForPlayer(0);
const stateForP1 = gHide.getStateForPlayer(1);
assert.equal(stateForP0.table.plays[1].cards, null, 'Игрок 0 НЕ должен видеть скинутые карты Игрока 1!');
assert.equal(stateForP0.table.plays[1].count, 1);
assert.equal(stateForP1.table.plays[1].cards[0].id, 'A_hearts', 'Игрок 1 видит свой собственный сброс');
console.log('✅ Свободный сброс + скрытие карт от соперника: OK');

// 3. Test exact pairing order preserved
const atk = [{ id: '6_hearts', rank: '6', suit: 'hearts' }, { id: '8_hearts', rank: '8', suit: 'hearts' }];
const def = [{ id: '9_hearts', rank: '9', suit: 'hearts' }, { id: '10_hearts', rank: '10', suit: 'hearts' }];
const pairing = findWinningPairing(def, atk, 'spades');
assert.equal(pairing[0].def.rank, '9');
assert.equal(pairing[1].def.rank, '10');
console.log('✅ Сохранение порядка выбора карт при отбое: OK');

// 4. Test Azi 27-card engine for 2, 3, and 4 players
const aziCode = fs.readFileSync('C:/Users/Madiy/.gemini/antigravity/scratch/bura-online/azi-engine.js', 'utf8');
vm.runInNewContext(aziCode, sandbox);
const { AziGame, chooseAziBotAction } = sandbox.AziCore;

for (const playerCount of [2, 3, 4, 5, 6]) {
  const ag = new AziGame({ playerCount, targetWins: 2, deckTheme: 'inferno' });
  for (let i = 0; i < playerCount; i++) {
    ag.setPlayer(i, { id: `ab${i}`, name: `Бот ${i + 1}`, isBot: true });
  }
  ag.startMatch();
  let steps = 0;
  while (ag.phase !== 'match_over' && steps < 400) {
    steps++;
    if (ag.phase === 'bidding' || ag.phase === 'play') {
      const seat = ag.turnSeatIdx;
      const act = chooseAziBotAction(ag, seat);
      assert.ok(act, `Azi bot action required (${playerCount}p)`);
      if (act.action === 'bid') ag.bid(seat, act.bidAction);
      else if (act.action === 'play_card') ag.playCard(seat, act.cardId);
    } else if (ag.phase === 'trick_result') {
      ag.advanceAfterTrick();
    } else if (ag.phase === 'round_over') {
      ag.nextRound();
    }
  }
  assert.equal(ag.phase, 'match_over', `Azi match must finish for ${playerCount} players`);
  console.log(`✅ АЗИ (${playerCount} игрока, 27 карт): матч завершён за ${steps} шагов`);
}
