import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../engine-browser.js', import.meta.url), 'utf8');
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
        else if (act.action === 'declare_win_60') g.declareWinOver60(seat);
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
const aziCode = fs.readFileSync(new URL('../azi-engine.js', import.meta.url), 'utf8');
vm.runInNewContext(aziCode, sandbox);
const { AziGame, chooseAziBotAction } = sandbox.AziCore;

for (const playerCount of [2, 3, 4, 5, 6]) {
  const ag = new AziGame({ playerCount, deckTheme: 'inferno' });
  for (let i = 0; i < playerCount; i++) {
    ag.setPlayer(i, { id: `ab${i}`, name: `Бот ${i + 1}`, isBot: true });
  }
  ag.startMatch();
  let roundsFinished = 0;
  let steps = 0;
  while (roundsFinished < 3 && steps < 400) {
    steps++;
    if (ag.phase === 'bidding' || ag.phase === 'play') {
      const seat = ag.turnSeatIdx;
      const act = chooseAziBotAction(ag, seat);
      assert.ok(act, `Azi bot action required (${playerCount}p)`);
      if (act.action === 'bid') ag.bid(seat, act.bidAction, act.raiseTo ?? null);
      else if (act.action === 'play_card') ag.playCard(seat, act.cardId);
    } else if (ag.phase === 'trick_result') {
      ag.advanceAfterTrick();
    } else if (ag.phase === 'round_over') {
      roundsFinished++;
      ag.nextRound();
    }
  }
  assert.equal(roundsFinished, 3, `Azi endless rounds must keep going for ${playerCount} players`);
  console.log(`✅ АЗИ (${playerCount} игрока, бесконечные раунды, удары): 3 раунда за ${steps} шагов`);
}

// 5. Test exact fold penalty rule: call 10, raise to 20, fold -> STILL gets 10 hits!
const agPen = new AziGame({ playerCount: 3 });
agPen.setPlayer(0, { id: 'p0', name: 'Алиса' });
agPen.setPlayer(1, { id: 'p1', name: 'Боб' });
agPen.setPlayer(2, { id: 'p2', name: 'Кайрат' });
agPen.startMatch();
const s0 = agPen.turnSeatIdx;
agPen.bid(s0, 'raise', 10); // s0 raises to 10
const s1 = agPen.turnSeatIdx;
agPen.bid(s1, 'call'); // s1 matches 10
const s2 = agPen.turnSeatIdx;
agPen.bid(s2, 'raise', 20); // s2 raises to 20
agPen.bid(s0, 'fold'); // s0 folds after committing 10 -> must take 10 hits!
assert.equal(agPen.players[s0].roundHitsPenalty, 10, 'Сбросивший после уравнивания 10 должен получить 10 ударов!');
console.log('✅ АЗИ правило «уравнял 10 → подняли 20 → сбросил = 10 ударов»: OK');

// 6. Test TRUE AZI replay: only players with >=1 trick get cards; 0-trick player spectates!
const agAzi = new AziGame({ playerCount: 4 });
for (let i = 0; i < 4; i++) agAzi.setPlayer(i, { id: `p${i}`, name: `Игрок ${i + 1}` });
agAzi.startMatch();
// Simulate 3 players with 1 trick each and player 3 with 0 tricks at end of round
agAzi.phase = 'trick_result';
agAzi.players[0].tricksWon = 1; agAzi.players[0].hand = [];
agAzi.players[1].tricksWon = 1; agAzi.players[1].hand = [];
agAzi.players[2].tricksWon = 1; agAzi.players[2].hand = [];
agAzi.players[3].tricksWon = 0; agAzi.players[3].hand = [];
agAzi.table.trickWinnerSeat = 2;
agAzi.advanceAfterTrick();
assert.equal(agAzi.aziEventSeq, 1, 'Должно сработать событие AZI');
assert.equal(agAzi.lastRoundSummary.isAziTie, true);
agAzi.nextRound();
assert.equal(agAzi.players[0].hand.length, 3);
assert.equal(agAzi.players[1].hand.length, 3);
assert.equal(agAzi.players[2].hand.length, 3);
assert.equal(agAzi.players[3].spectating, true, 'Игрок с 0 взяток должен наблюдать в AZI!');
assert.equal(agAzi.players[3].hand.length, 0, 'Наблюдателю в AZI карты не раздаются!');
console.log('✅ АЗИ переигровка только для взяточников (0 взяток = наблюдатель): OK');

// 7. Test Bura works for ALL cards of ANY single suit (even non-trump!)
const { hasBura } = sandbox.BuraCore;
assert.equal(
  hasBura(
    [
      { id: '6_hearts', rank: '6', suit: 'hearts' },
      { id: '9_hearts', rank: '9', suit: 'hearts' },
      { id: 'K_hearts', rank: 'K', suit: 'hearts' },
      { id: 'A_hearts', rank: 'A', suit: 'hearts' },
    ],
    'spades',
    4
  ),
  true,
  '4 карты одной некозырной масти должны считаться Бурой!'
);
console.log('✅ Бура для всех карт одной масти (даже не козырь): OK');

// 8. Test Подкидной Дурак (2, 3, 4, 5, 6 players)
const durakCode = fs.readFileSync(new URL('../durak-engine.js', import.meta.url), 'utf8');
vm.runInNewContext(durakCode, sandbox);
const { DurakGame, chooseDurakBotAction } = sandbox.DurakCore;

for (const deckSize of [24, 36, 52]) {
  for (const durakMode of ['podkidnoy', 'perevodnoy']) {
    const playerCount = deckSize === 24 ? 3 : 4;
    const dg = new DurakGame({ playerCount, deckSize, durakMode, deckTheme: 'fantasy' });
    for (let i = 0; i < playerCount; i++) {
      dg.setPlayer(i, { id: `db${i}`, name: `Бот ${i + 1}`, isBot: true });
    }
    dg.startMatch();
    let steps = 0;
    while (dg.phase !== 'round_over' && steps < 900) {
      steps++;
      if (dg.phase === 'attack' || dg.phase === 'defend') {
        const seat = dg.turnSeatIdx;
        const act = chooseDurakBotAction(dg, seat);
        assert.ok(act, `Durak bot action required (${deckSize}/${durakMode})`);
        if (act.action === 'durak_attack') dg.attackCard(seat, act.cardId);
        else if (act.action === 'durak_transfer') dg.transferCard(seat, act.cardId);
        else if (act.action === 'durak_defend') dg.defendCard(seat, act.cardId, act.targetIdx);
        else if (act.action === 'durak_bito') dg.bito(seat);
        else if (act.action === 'durak_take') dg.takeCards(seat);
      } else if (dg.phase === 'bout_end') {
        dg.advanceAfterBout();
      }
    }
    assert.equal(dg.phase, 'round_over', `Durak must finish for ${deckSize} cards / ${durakMode}`);
    console.log(`✅ ДУРАК (${deckSize} карт, ${durakMode}, ${playerCount} чел.): завершён за ${steps} шагов`);
  }
}

// 9. Explicit test for Transfer (Перевод) and Right Neighbor Throw-In (Соседи подкидывают)
const dgTr = new DurakGame({ playerCount: 3, deckSize: 36, durakMode: 'perevodnoy' });
dgTr.setPlayer(0, { id: 'p0', name: 'Алиса' });
dgTr.setPlayer(1, { id: 'p1', name: 'Боб' });
dgTr.setPlayer(2, { id: 'p2', name: 'Кайрат' });
dgTr.startRound();
dgTr.attackerIdx = 0; dgTr.defenderIdx = 1; dgTr.turnSeatIdx = 0; dgTr.trumpSuit = 'spades';
dgTr.players[0].hand = [{ id: '9_hearts', rank: '9', suit: 'hearts' }, { id: 'K_clubs', rank: 'K', suit: 'clubs' }];
dgTr.players[1].hand = [{ id: '9_diamonds', rank: '9', suit: 'diamonds' }, { id: 'A_hearts', rank: 'A', suit: 'hearts' }];
dgTr.players[2].hand = [{ id: '10_hearts', rank: '10', suit: 'hearts' }, { id: '10_diamonds', rank: '10', suit: 'diamonds' }, { id: 'J_clubs', rank: 'J', suit: 'clubs' }];
dgTr.attackCard(0, '9_hearts');
assert.equal(dgTr.canTransfer(1), true, 'Игрок 1 должен иметь право перевести девяткой');
dgTr.transferCard(1, '9_diamonds');
assert.equal(dgTr.attackerIdx, 1, 'После перевода атакующим становится игрок 1');
assert.equal(dgTr.defenderIdx, 2, 'После перевода отбивающимся становится игрок 2');
assert.equal(dgTr.table.pairs.length, 2, 'На столе должно быть 2 непобитых девятки');
console.log('✅ Переводной Дурак (перевод на соседа): OK');

// Right neighbor throw-in + Bito confirmation even with NO matching cards + Beru throw-in test
const dgNb = new DurakGame({ playerCount: 3, deckSize: 36, durakMode: 'podkidnoy' });
dgNb.setPlayer(0, { id: 'p0', name: 'Алиса', isBot: false });
dgNb.setPlayer(1, { id: 'p1', name: 'Боб', isBot: false });
dgNb.setPlayer(2, { id: 'p2', name: 'Кайрат', isBot: false });
dgNb.startRound();
dgNb.attackerIdx = 0; dgNb.defenderIdx = 1; dgNb.turnSeatIdx = 0; dgNb.trumpSuit = 'spades';
dgNb.players[0].hand = [{ id: '8_hearts', rank: '8', suit: 'hearts' }, { id: 'K_clubs', rank: 'K', suit: 'clubs' }];
dgNb.players[1].hand = [{ id: '10_hearts', rank: '10', suit: 'hearts' }, { id: 'Q_clubs', rank: 'Q', suit: 'clubs' }];
dgNb.players[2].hand = [{ id: 'J_diamonds', rank: 'J', suit: 'diamonds' }, { id: 'A_clubs', rank: 'A', suit: 'clubs' }]; // NO matching cards!
dgNb.attackCard(0, '8_hearts');
dgNb.defendCard(1, '10_hearts', 0);
// Player 0 is asked Bito first -> clicks Bito -> Player 2 MUST also be asked Bito even with NO matching cards!
assert.equal(dgNb.phase, 'attack');
assert.equal(dgNb.turnSeatIdx, 0);
dgNb.bito(0);
assert.equal(dgNb.phase, 'attack', 'Не должно закрыться до ответа соседа!');
assert.equal(dgNb.turnSeatIdx, 2, 'Сосед справа (Игрок 2) должен подтвердить Бито даже без карт на подкид!');
dgNb.bito(2);
assert.equal(dgNb.phase, 'bout_end', 'После Бито от обоих соседей заход завершается');
console.log('✅ Подтверждение Бито от соседа (даже без карт на подкид): OK');

// Test "Беру" -> both neighbors asked to throw in вдогонку or confirm!
const dgTk = new DurakGame({ playerCount: 3, deckSize: 36, durakMode: 'podkidnoy' });
dgTk.setPlayer(0, { id: 'p0', name: 'Алиса', isBot: false });
dgTk.setPlayer(1, { id: 'p1', name: 'Боб', isBot: false });
dgTk.setPlayer(2, { id: 'p2', name: 'Кайрат', isBot: false });
dgTk.startRound();
dgTk.attackerIdx = 0; dgTk.defenderIdx = 1; dgTk.turnSeatIdx = 0; dgTk.trumpSuit = 'spades';
dgTk.players[0].hand = [{ id: '7_hearts', rank: '7', suit: 'hearts' }, { id: '7_clubs', rank: '7', suit: 'clubs' }];
dgTk.players[1].hand = [{ id: '6_diamonds', rank: '6', suit: 'diamonds' }, { id: '6_clubs', rank: '6', suit: 'clubs' }, { id: '8_clubs', rank: '8', suit: 'clubs' }];
dgTk.players[2].hand = [{ id: 'A_diamonds', rank: 'A', suit: 'diamonds' }]; // NO matching 7
dgTk.attackCard(0, '7_hearts');
dgTk.takeCards(1); // Defender says "Беру!"
assert.equal(dgTk.defenderTaking, true);
assert.equal(dgTk.phase, 'attack');
assert.equal(dgTk.turnSeatIdx, 0, 'Атакующий может подкинуть вдогонку');
dgTk.attackCard(0, '7_clubs'); // Throws in 7♣ вдогонку!
dgTk.bito(0); // Attacker done
assert.equal(dgTk.turnSeatIdx, 2, 'Сосед справа тоже спрашивается при Беру даже без карт!');
dgTk.bito(2); // Right neighbor confirms
assert.equal(dgTk.phase, 'bout_end');
assert.equal(dgTk.table.defenderTook, true);
console.log('✅ Подкид вдогонку и подтверждение от обоих соседей при «Беру»: OK');

// 7. Out-of-turn Bura in 2v2 (during attack phase when another player has the turn)
const gBura2v2 = new BuraGame({ mode: '2v2', handSize: 4, targetWins: 3 });
for (let i = 0; i < 4; i++) gBura2v2.setPlayer(i, { id: `p${i}`, name: `Игрок ${i + 1}`, isBot: i === 2 });
gBura2v2.startRound(0); // Player 0's turn to attack
gBura2v2.trumpSuit = 'spades';
gBura2v2.players[0].hand = [
  { id: '6_hearts', rank: '6', suit: 'hearts' },
  { id: '7_clubs', rank: '7', suit: 'clubs' },
  { id: '8_diamonds', rank: '8', suit: 'diamonds' },
  { id: '9_spades', rank: '9', suit: 'spades' },
];
gBura2v2.players[1].hand = [
  { id: '7_hearts', rank: '7', suit: 'hearts' },
  { id: '8_clubs', rank: '8', suit: 'clubs' },
  { id: '9_diamonds', rank: '9', suit: 'diamonds' },
  { id: '10_spades', rank: '10', suit: 'spades' },
];
gBura2v2.players[2].hand = [
  { id: '6_clubs', rank: '6', suit: 'clubs' },
  { id: '9_clubs', rank: '9', suit: 'clubs' },
  { id: '10_clubs', rank: '10', suit: 'clubs' },
  { id: 'A_clubs', rank: 'A', suit: 'clubs' },
]; // All same suit -> BURA!
gBura2v2.players[3].hand = [
  { id: '8_hearts', rank: '8', suit: 'hearts' },
  { id: 'J_clubs', rank: 'J', suit: 'clubs' },
  { id: 'Q_diamonds', rank: 'Q', suit: 'diamonds' },
  { id: 'K_spades', rank: 'K', suit: 'spades' },
];
assert.equal(gBura2v2.turnSeatIdx, 0);
assert.equal(gBura2v2.getStateForPlayer(2).me.canDeclareBura, true, 'Игрок 2 должен мочь кинуть Буру без очереди в 2v2');
assert.equal(chooseBotAction(gBura2v2, 2)?.action, 'declare_bura', 'Бот с Бурой должен кидать Буру вне очереди');
gBura2v2.declareBura(2);
assert.equal(gBura2v2.phase, 'defend');
assert.equal(gBura2v2.leaderIdx, 2);
assert.equal(gBura2v2.turnSeatIdx, 3, 'После Буры игрока 2 очередь переходит к игроку 3');
assert.equal(gBura2v2.table.attackCount, 4);
assert.equal(gBura2v2.table.isBuraAttack, true);
assert.equal(gBura2v2.players[2].hand.length, 0);
console.log('✅ Бура без очереди в 2v2 (фаза атаки + бот): OK');

// 8. Out-of-turn Bura in ffa4 interrupting an already-started non-Bura trick (cards returned cleanly)
const gBuraFfa = new BuraGame({ mode: 'ffa4', handSize: 4, targetWins: 3 });
for (let i = 0; i < 4; i++) gBuraFfa.setPlayer(i, { id: `f${i}`, name: `Игрок ${i + 1}` });
gBuraFfa.startRound(0);
gBuraFfa.trumpSuit = 'spades';
gBuraFfa.players[0].hand = [
  { id: '6_hearts', rank: '6', suit: 'hearts' },
  { id: '7_clubs', rank: '7', suit: 'clubs' },
  { id: '8_diamonds', rank: '8', suit: 'diamonds' },
  { id: '9_spades', rank: '9', suit: 'spades' },
];
gBuraFfa.players[1].hand = [
  { id: '7_hearts', rank: '7', suit: 'hearts' },
  { id: '8_clubs', rank: '8', suit: 'clubs' },
  { id: '9_diamonds', rank: '9', suit: 'diamonds' },
  { id: '10_spades', rank: '10', suit: 'spades' },
];
gBuraFfa.players[2].hand = [
  { id: '6_diamonds', rank: '6', suit: 'diamonds' },
  { id: '7_diamonds', rank: '7', suit: 'diamonds' },
  { id: 'J_diamonds', rank: 'J', suit: 'diamonds' },
  { id: 'Q_diamonds', rank: 'Q', suit: 'diamonds' },
]; // Player 2 also has Bura
gBuraFfa.players[3].hand = [
  { id: '9_hearts', rank: '9', suit: 'hearts' },
  { id: '10_hearts', rank: '10', suit: 'hearts' },
  { id: 'J_hearts', rank: 'J', suit: 'hearts' },
  { id: 'A_hearts', rank: 'A', suit: 'hearts' },
]; // Player 3 has Bura
gBuraFfa.attack(0, ['6_hearts']); // Player 0 attacks before Player 3 clicks Bura
assert.equal(gBuraFfa.phase, 'defend');
assert.equal(gBuraFfa.players[0].hand.length, 3);
assert.equal(gBuraFfa.getStateForPlayer(3).me.canDeclareBura, true, 'Игрок 3 может перебить Бурой без очереди в ffa4');
gBuraFfa.declareBura(3);
assert.equal(gBuraFfa.players[0].hand.length, 4, 'Карта Игрока 0 должна вернуться в руку при перехвате Бурой');
assert.equal(gBuraFfa.players[3].hand.length, 0);
assert.equal(gBuraFfa.turnSeatIdx, 0, 'После Буры игрока 3 очередь защиты переходит к игроку 0');
assert.equal(gBuraFfa.table.attackCount, 4);
assert.equal(gBuraFfa.getStateForPlayer(2).me.canDeclareBura, false, 'Вторая Бура не должна отменять уже брошенную Буру');
console.log('✅ Бура без очереди в 4 сам за себя (перехват начатого хода + защита от отмены Буры): OK');
