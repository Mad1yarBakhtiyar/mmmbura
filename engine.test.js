import assert from 'node:assert/strict';
import {
  BuraGame,
  canBeatSingle,
  cardsPoints,
  createDeck,
  findWinningPairing,
  hasBura,
  isValidAttack,
} from '../server/engine.js';
import { chooseBotAction } from '../server/bot.js';
import { createBuraServer } from '../server/index.js';

function card(rank, suit) {
  return { id: `${rank}_${suit}`, rank, suit };
}

async function runTests() {
  console.log('1. Проверка колоды (36 карт, 120 очков)...');
  const deck = createDeck();
  assert.equal(deck.length, 36);
  assert.equal(cardsPoints(deck), 120);

  console.log('2. Проверка старшинства карт Буры (10 > К, козырь бьёт туза)...');
  assert.equal(canBeatSingle(card('10', 'hearts'), card('K', 'hearts'), 'spades'), true);
  assert.equal(canBeatSingle(card('K', 'hearts'), card('10', 'hearts'), 'spades'), false);
  assert.equal(canBeatSingle(card('A', 'hearts'), card('10', 'hearts'), 'spades'), true);
  assert.equal(canBeatSingle(card('6', 'spades'), card('A', 'hearts'), 'spades'), true);
  assert.equal(canBeatSingle(card('6', 'spades'), card('7', 'spades'), 'spades'), false);

  console.log('3. Проверка отбоя 2–3 карт (findWinningPairing)...');
  const atk2 = [card('K', 'hearts'), card('8', 'hearts')];
  const def2 = [card('9', 'hearts'), card('10', 'hearts')];
  const pair2 = findWinningPairing(def2, atk2, 'spades');
  assert.ok(pair2, 'Должна найтись выигрышная пара');
  assert.equal(pair2[0].def.rank, '10');
  assert.equal(pair2[1].def.rank, '9');

  const badDef2 = [card('7', 'hearts'), card('10', 'hearts')];
  assert.equal(findWinningPairing(badDef2, atk2, 'spades'), null);

  console.log('4. Проверка валидации хода и Буры...');
  assert.equal(isValidAttack([card('6', 'clubs'), card('A', 'clubs')]), true);
  assert.equal(isValidAttack([card('6', 'clubs'), card('A', 'hearts')]), false);
  assert.equal(
    hasBura([card('6', 'spades'), card('10', 'spades'), card('A', 'spades')], 'spades'),
    true
  );
  assert.equal(
    hasBura([card('6', 'spades'), card('10', 'spades'), card('A', 'hearts')], 'spades'),
    false
  );

  console.log('5. Проверка заявки Буры и 31...');
  const g1 = new BuraGame({ targetWins: 3 });
  g1.setPlayer(0, { id: 'p0', name: 'Алиса' });
  g1.setPlayer(1, { id: 'p1', name: 'Боб' });
  g1.startRound(0);
  g1.trumpSuit = 'spades';
  g1.players[0].hand = [card('6', 'spades'), card('J', 'spades'), card('A', 'spades')];
  g1.declareBura(0);
  assert.equal(g1.phase, 'round_over');
  assert.equal(g1.lastRoundSummary.winnerIdx, 0);
  assert.equal(g1.lastRoundSummary.reason, 'bura');

  const g2 = new BuraGame({ targetWins: 3 });
  g2.setPlayer(0, { id: 'p0', name: 'Алиса' });
  g2.setPlayer(1, { id: 'p1', name: 'Боб' });
  g2.startRound(0);
  g2.players[0].tricks = [card('A', 'hearts'), card('10', 'hearts'), card('10', 'clubs')]; // 31 pts
  g2.declareThirtyOne(0);
  assert.equal(g2.lastRoundSummary.winnerIdx, 0);
  assert.equal(g2.lastRoundSummary.reason, 'thirty_one_win');

  const g3 = new BuraGame({ targetWins: 3 });
  g3.setPlayer(0, { id: 'p0', name: 'Алиса' });
  g3.setPlayer(1, { id: 'p1', name: 'Боб' });
  g3.startRound(0);
  g3.players[0].tricks = [card('A', 'hearts'), card('10', 'hearts')]; // 21 pts < 31
  g3.declareThirtyOne(0);
  assert.equal(g3.lastRoundSummary.winnerIdx, 1);
  assert.equal(g3.lastRoundSummary.reason, 'thirty_one_fail');

  console.log('6. Симуляция полного матча Бот против Бота (5 матчей)...');
  for (let m = 0; m < 5; m++) {
    const sim = new BuraGame({ targetWins: 2 });
    sim.setPlayer(0, { id: 'b0', name: 'Бот 1', isBot: true });
    sim.setPlayer(1, { id: 'b1', name: 'Бот 2', isBot: true });
    sim.startMatch();

    let steps = 0;
    while (sim.phase !== 'match_over' && steps < 500) {
      steps++;
      if (sim.phase === 'attack') {
        const act = chooseBotAction(sim, sim.attackerIdx);
        assert.ok(act);
        if (act.action === 'declare_bura') sim.declareBura(sim.attackerIdx);
        else if (act.action === 'declare_31') sim.declareThirtyOne(sim.attackerIdx);
        else sim.attack(sim.attackerIdx, act.cardIds);
      } else if (sim.phase === 'defend') {
        const act = chooseBotAction(sim, sim.defenderIdx);
        assert.ok(act && act.action === 'defend');
        sim.defend(sim.defenderIdx, act.cardIds, act.mode);
      } else if (sim.phase === 'trick_result') {
        sim.advanceAfterTrick();
      } else if (sim.phase === 'round_over') {
        sim.nextRound();
      }
    }
    assert.equal(sim.phase, 'match_over', 'Матч должен корректно завершиться');
  }

  console.log('7. Интеграционный тест HTTP + WebSocket мультиплеера...');
  const srv = createBuraServer({ trickDelayMs: 50, botDelayMs: 50 });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = srv.httpServer.address();

  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);

    const openWs = () =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}`);
        const queue = [];
        let waiter = null;
        ws.addEventListener('message', (ev) => {
          const data = JSON.parse(ev.data);
          if (waiter) {
            const fn = waiter;
            waiter = null;
            fn(data);
          } else {
            queue.push(data);
          }
        });
        ws.nextMsg = (predicate = () => true) =>
          new Promise((res, rej) => {
            const timeout = setTimeout(() => rej(new Error('WS timeout')), 4000);
            const check = (msg) => {
              if (predicate(msg)) {
                clearTimeout(timeout);
                res(msg);
              } else {
                waiter = check;
              }
            };
            while (queue.length > 0) {
              const item = queue.shift();
              if (predicate(item)) {
                clearTimeout(timeout);
                res(item);
                return;
              }
            }
            waiter = check;
          });
        ws.addEventListener('open', () => resolve(ws));
        ws.addEventListener('error', reject);
      });

    const c1 = await openWs();
    const c2 = await openWs();

    await c1.nextMsg((m) => m.type === 'welcome');
    await c2.nextMsg((m) => m.type === 'welcome');

    c1.send(JSON.stringify({ type: 'create_room', name: 'Иван', targetWins: 3, isPublic: true }));
    const created = await c1.nextMsg((m) => m.type === 'game_state');
    assert.equal(created.state.phase, 'waiting');
    const code = created.roomCode;

    c2.send(JSON.stringify({ type: 'join_room', code, name: 'Мария' }));
    const s1 = await c1.nextMsg((m) => m.type === 'game_state' && m.state.phase === 'attack');
    const s2 = await c2.nextMsg((m) => m.type === 'game_state' && m.state.phase === 'attack');

    // Verify no opponent hand leak
    assert.equal(s1.state.opponent.hand, null);
    assert.equal(s2.state.opponent.hand, null);
    assert.equal(s1.state.me.hand.length, 3);
    assert.equal(s2.state.me.hand.length, 3);

    // Attacker plays 1 card, defender discards 1 card
    const attackerWs = s1.state.isMyTurn ? c1 : c2;
    const defenderWs = s1.state.isMyTurn ? c2 : c1;
    const attackerState = s1.state.isMyTurn ? s1.state : s2.state;
    const defenderState = s1.state.isMyTurn ? s2.state : s1.state;

    attackerWs.send(
      JSON.stringify({ type: 'attack', cardIds: [attackerState.me.hand[0].id] })
    );
    const defTurn = await defenderWs.nextMsg((m) => m.type === 'game_state' && m.state.phase === 'defend');
    assert.equal(defTurn.state.table.attack.length, 1);

    defenderWs.send(
      JSON.stringify({
        type: 'defend',
        cardIds: [defenderState.me.hand[0].id],
        mode: 'discard',
      })
    );
    const trickRes = await attackerWs.nextMsg(
      (m) => m.type === 'game_state' && m.state.phase === 'trick_result'
    );
    assert.equal(trickRes.state.table.defended, false);
    assert.equal(trickRes.state.table.discardedCount, 1);

    const nextTurn = await attackerWs.nextMsg(
      (m) => m.type === 'game_state' && m.state.phase === 'attack'
    );
    assert.equal(nextTurn.state.me.hand.length, 3);
    assert.equal(nextTurn.state.deckCount, 28);

    c1.close();
    c2.close();
  } finally {
    srv.close();
  }

  console.log('✅ Все тесты успешно пройдены!');
}

runTests().catch((err) => {
  console.error('❌ Тест провален:', err);
  process.exit(1);
});
