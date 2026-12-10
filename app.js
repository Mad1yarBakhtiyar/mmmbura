(() => {
  const { BuraGame, chooseBotAction, canBeatSingle, RANK_STRENGTH } = window.BuraCore;

  const SUIT_SYMBOLS = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
  const RANK_LABELS = { '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', J: 'В', Q: 'Д', K: 'К', A: 'Т' };
  const ROOM_PREFIX = 'bura31-room-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const PEER_CONFIG = {
    debug: 0,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
      ],
    },
  };

  // --- Sound Engine (Web Audio API) ---
  let soundEnabled = localStorage.getItem('bura_sound') !== 'false';
  let audioCtx = null;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.08, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function playCardSound() {
    playTone(320, 0.06, 'triangle', 0.07);
    playTone(460, 0.05, 'sine', 0.04, 0.02);
  }

  function playWinSound() {
    playTone(523.25, 0.12, 'triangle', 0.08, 0);
    playTone(659.25, 0.14, 'triangle', 0.08, 0.09);
    playTone(783.99, 0.2, 'triangle', 0.09, 0.18);
  }

  function playLoseSound() {
    playTone(330, 0.14, 'sine', 0.07, 0);
    playTone(260, 0.2, 'sine', 0.07, 0.11);
  }

  // --- Helpers ---
  function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return code;
  }

  function getPermutations(arr) {
    if (arr.length <= 1) return [arr];
    const res = [];
    for (let i = 0; i < arr.length; i++) {
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      for (const p of getPermutations(rest)) res.push([arr[i], ...p]);
    }
    return res;
  }

  function canBeatAll(defCards, atkCards, trumpSuit) {
    if (defCards.length === 0 || defCards.length !== atkCards.length) return false;
    for (const perm of getPermutations(defCards)) {
      if (atkCards.every((atk, i) => canBeatSingle(perm[i], atk, trumpSuit))) return true;
    }
    return false;
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  // --- DOM ---
  const $ = (id) => document.getElementById(id);
  const lobbyScreen = $('lobby-screen');
  const gameScreen = $('game-screen');
  const connectionBadge = $('connection-badge');

  const playerNameInput = $('player-name');
  const targetWinsSelect = $('target-wins');
  const showScoreSelect = $('show-score');
  const joinCodeInput = $('join-code-input');

  const roomCodeDisplay = $('room-code-display');
  const waitingOverlay = $('waiting-overlay');
  const waitingTitle = $('waiting-title');
  const waitingSubtitle = $('waiting-subtitle');
  const waitingCodeText = $('waiting-code-text');

  const scoreMyName = $('score-my-name');
  const scoreMyWins = $('score-my-wins');
  const scoreOppWins = $('score-opp-wins');
  const scoreOppName = $('score-opp-name');
  const scoreTarget = $('score-target');

  const oppAvatar = $('opp-avatar');
  const oppNameEl = $('opp-name');
  const oppTurnTag = $('opp-turn-tag');
  const oppTricksCount = $('opp-tricks-count');
  const oppScoreWrap = $('opp-score-wrap');
  const oppScoreEl = $('opp-score');
  const opponentHandEl = $('opponent-hand');

  const deckBackEl = $('deck-back');
  const deckCountEl = $('deck-count');
  const trumpCardSlot = $('trump-card-slot');
  const trumpSuitBadge = $('trump-suit-badge');

  const statusBanner = $('status-banner');
  const tableCardsEl = $('table-cards');
  const trickOutcomeEl = $('trick-outcome');

  const btnAttack = $('btn-attack');
  const btnBeat = $('btn-beat');
  const btnDiscard = $('btn-discard');
  const btnDeclare31 = $('btn-declare-31');
  const btnDeclareBura = $('btn-declare-bura');

  const myHandEl = $('my-hand');
  const myNameEl = $('my-name');
  const myTurnTag = $('my-turn-tag');
  const myTricksCount = $('my-tricks-count');
  const myScoreEl = $('my-score');

  const chatPanel = $('chat-panel');
  const chatMessages = $('chat-messages');
  const chatForm = $('chat-form');
  const chatInput = $('chat-input');

  const summaryModal = $('summary-modal');
  const summaryBadge = $('summary-badge');
  const summaryTitle = $('summary-title');
  const summaryMessage = $('summary-message');
  const sumMyName = $('sum-my-name');
  const sumMyPts = $('sum-my-pts');
  const sumOppName = $('sum-opp-name');
  const sumOppPts = $('sum-opp-pts');
  const summaryHands = $('summary-hands');
  const btnNextRound = $('btn-next-round');
  const btnRematch = $('btn-rematch');
  const rematchStatus = $('rematch-status');

  const rulesModal = $('rules-modal');
  const btnSound = $('btn-sound');
  const toastContainer = $('toast-container');

  // --- Session State ---
  let mode = null; // 'bot' | 'host' | 'guest'
  let localGame = null;
  let peer = null;
  let conn = null;
  let currentRoomCode = null;
  let gameState = null;
  let selectedCardIds = new Set();
  let lastPhase = null;
  let trickTimer = null;
  let botTimer = null;
  let rematchReady = new Set();

  // Init player name & sound
  const savedName = localStorage.getItem('bura_player_name') || `Игрок_${Math.floor(100 + Math.random() * 900)}`;
  playerNameInput.value = savedName;
  btnSound.textContent = soundEnabled ? '🔊' : '🔇';

  function updateOnlineBadge() {
    if (typeof window.Peer !== 'undefined') {
      connectionBadge.textContent = '🟢 Онлайн готов (P2P + Бот)';
      connectionBadge.className = 'badge badge-connected';
    } else {
      connectionBadge.textContent = '🟡 Офлайн (доступен Бот)';
      connectionBadge.className = 'badge badge-connecting';
    }
  }
  updateOnlineBadge();

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = `toast${isError ? ' toast-error' : ''}`;
    el.textContent = text;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function getPlayerName() {
    const name = playerNameInput.value.trim().slice(0, 20) || 'Игрок';
    localStorage.setItem('bura_player_name', name);
    return name;
  }

  function getGameOptions() {
    return {
      targetWins: Number(targetWinsSelect.value) || 3,
      showScore: showScoreSelect.value === 'true',
    };
  }

  function showScreen(name) {
    lobbyScreen.classList.toggle('active', name === 'lobby');
    gameScreen.classList.toggle('active', name === 'game');
  }

  function clearTimers() {
    if (trickTimer) { clearTimeout(trickTimer); trickTimer = null; }
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  }

  function cleanupNetwork() {
    clearTimers();
    rematchReady.clear();
    if (conn) {
      try { conn.close(); } catch {}
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    localGame = null;
    currentRoomCode = null;
    gameState = null;
    mode = null;
    lastPhase = null;
    selectedCardIds.clear();
  }

  function leaveToLobby(toastMsg = null, isError = false) {
    if (conn && conn.open) {
      try { conn.send({ type: 'leave' }); } catch {}
    }
    cleanupNetwork();
    chatMessages.innerHTML = '';
    summaryModal.classList.add('hidden');
    waitingOverlay.classList.add('hidden');
    showScreen('lobby');
    if (toastMsg) showToast(toastMsg, isError);
  }

  // --- Authoritative Game Engine Helpers (Bot & Host) ---
  function syncAuthoritativeState() {
    if (!localGame) return;
    gameState = localGame.getStateForPlayer(0);
    renderGame();

    if (mode === 'host' && conn && conn.open) {
      conn.send({
        type: 'game_state',
        roomCode: currentRoomCode,
        state: localGame.getStateForPlayer(1),
      });
    }
  }

  function scheduleTrickAdvance() {
    if (trickTimer) clearTimeout(trickTimer);
    trickTimer = setTimeout(() => {
      trickTimer = null;
      if (!localGame || localGame.phase !== 'trick_result') return;
      localGame.advanceAfterTrick();
      syncAuthoritativeState();
      if (mode === 'bot') maybeScheduleBotTurn();
    }, 1350);
  }

  function maybeScheduleBotTurn() {
    if (mode !== 'bot' || !localGame) return;
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }

    const g = localGame;
    const isBotTurn =
      (g.phase === 'attack' && g.attackerIdx === 1) ||
      (g.phase === 'defend' && g.defenderIdx === 1);
    if (!isBotTurn) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (!localGame || mode !== 'bot') return;
      try {
        const decision = chooseBotAction(localGame, 1);
        if (!decision) return;
        if (decision.action === 'declare_bura') localGame.declareBura(1);
        else if (decision.action === 'declare_31') localGame.declareThirtyOne(1);
        else if (decision.action === 'attack') localGame.attack(1, decision.cardIds);
        else if (decision.action === 'defend') {
          localGame.defend(1, decision.cardIds, decision.mode);
          scheduleTrickAdvance();
        }
        syncAuthoritativeState();
      } catch (err) {
        console.error(err);
      }
    }, 750);
  }

  function handleAuthoritativeAction(seatIdx, msg) {
    if (!localGame) return;
    try {
      switch (msg.type) {
        case 'attack':
          localGame.attack(seatIdx, msg.cardIds);
          syncAuthoritativeState();
          if (mode === 'bot') maybeScheduleBotTurn();
          break;
        case 'defend':
          localGame.defend(seatIdx, msg.cardIds, msg.mode || 'beat');
          syncAuthoritativeState();
          scheduleTrickAdvance();
          break;
        case 'declare_bura':
          localGame.declareBura(seatIdx);
          syncAuthoritativeState();
          break;
        case 'declare_31':
          localGame.declareThirtyOne(seatIdx);
          syncAuthoritativeState();
          break;
        case 'next_round':
          if (localGame.phase !== 'round_over') return;
          localGame.nextRound();
          syncAuthoritativeState();
          if (mode === 'bot') maybeScheduleBotTurn();
          break;
        case 'rematch':
          if (localGame.phase !== 'match_over') return;
          if (mode === 'bot') {
            localGame.startMatch();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
          } else {
            rematchReady.add(seatIdx);
            if (rematchReady.size >= 2) {
              rematchReady.clear();
              localGame.startMatch();
              syncAuthoritativeState();
            } else {
              const fromName = localGame.players[seatIdx].name;
              rematchStatus.textContent = `${fromName} готов к реваншу…`;
              rematchStatus.classList.remove('hidden');
              if (conn && conn.open) conn.send({ type: 'rematch_waiting', fromName });
            }
          }
          break;
      }
    } catch (err) {
      const errMsg = err?.message || 'Ошибка хода';
      if (seatIdx === 0) showToast(errMsg, true);
      else if (conn && conn.open) conn.send({ type: 'error', message: errMsg });
    }
  }

  function dispatchMyAction(msg) {
    if (mode === 'bot' || mode === 'host') {
      handleAuthoritativeAction(0, msg);
    } else if (mode === 'guest') {
      if (conn && conn.open) {
        conn.send(msg);
      } else {
        showToast('Соединение с комнатой потеряно', true);
      }
    }
  }

  // --- Mode 1: Play vs Bot (100% local, instant) ---
  function startBotGame() {
    cleanupNetwork();
    mode = 'bot';
    currentRoomCode = 'БОТ';
    chatMessages.innerHTML = '';

    localGame = new BuraGame(getGameOptions());
    localGame.setPlayer(0, { id: 'me', name: getPlayerName(), isBot: false });
    localGame.setPlayer(1, { id: 'bot', name: 'Бот Мастер', isBot: true });
    localGame.startMatch();
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  // --- Mode 2: Host P2P Room for Friends (PeerJS / WebRTC) ---
  function createFriendRoom() {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить модуль онлайн-связи (PeerJS). Проверьте интернет или играйте с Ботом.', true);
      return;
    }

    cleanupNetwork();
    mode = 'host';
    currentRoomCode = generateRoomCode();
    chatMessages.innerHTML = '';

    localGame = new BuraGame(getGameOptions());
    localGame.setPlayer(0, { id: 'host', name: getPlayerName(), isBot: false });
    localGame.setPlayer(1, { id: 'guest', name: 'Ожидание друга…', isBot: false });

    waitingTitle.textContent = 'Ожидание друга…';
    waitingSubtitle.textContent = 'Отправьте другу код комнаты или ссылку-приглашение:';
    gameState = localGame.getStateForPlayer(0);
    renderGame();

    const peerId = ROOM_PREFIX + currentRoomCode;
    peer = new window.Peer(peerId, PEER_CONFIG);

    peer.on('open', () => {
      showToast(`Комната ${currentRoomCode} создана! Отправьте код другу.`);
    });

    peer.on('connection', (incoming) => {
      if (conn && conn.open) {
        incoming.close();
        return;
      }
      conn = incoming;

      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'hello') {
          const guestName = String(data.name || 'Друг').trim().slice(0, 20) || 'Друг';
          localGame.setPlayer(1, { id: 'guest', name: guestName, isBot: false });
          localGame.startMatch();
          showToast(`${guestName} подключился к столу!`);
          syncAuthoritativeState();
        } else if (data.type === 'chat') {
          const text = String(data.text || '').trim().slice(0, 120);
          if (!text) return;
          const fromName = localGame.players[1].name;
          appendChatMessage(fromName, text, false);
          if (conn && conn.open) conn.send({ type: 'chat', fromName, text, isHost: false });
        } else if (data.type === 'leave') {
          leaveToLobby('Друг покинул стол', true);
        } else {
          handleAuthoritativeAction(1, data);
        }
      });

      conn.on('close', () => {
        if (mode === 'host') leaveToLobby('Друг отключился от стола', true);
      });
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        createFriendRoom();
      } else {
        showToast(`Ошибка сети: ${err.type || err.message}`, true);
      }
    });
  }

  // --- Mode 3: Join Friend's Room by Code (PeerJS / WebRTC) ---
  function joinFriendRoom(rawCode) {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить модуль онлайн-связи (PeerJS). Проверьте интернет.', true);
      return;
    }

    const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      showToast('Введите 5-значный код комнаты', true);
      return;
    }

    cleanupNetwork();
    mode = 'guest';
    currentRoomCode = code;
    chatMessages.innerHTML = '';

    // Show waiting screen while connecting
    showScreen('game');
    roomCodeDisplay.textContent = code;
    waitingCodeText.textContent = code;
    waitingTitle.textContent = `Подключение к комнате ${code}…`;
    waitingSubtitle.textContent = 'Устанавливаем прямое P2P-соединение с другом…';
    waitingOverlay.classList.remove('hidden');

    peer = new window.Peer(undefined, PEER_CONFIG);

    const connectTimeout = setTimeout(() => {
      if (mode === 'guest' && (!conn || !conn.open)) {
        leaveToLobby(`Не удалось подключиться к комнате ${code}. Проверьте код!`, true);
      }
    }, 12000);

    peer.on('open', () => {
      conn = peer.connect(ROOM_PREFIX + code, { reliable: true });

      conn.on('open', () => {
        clearTimeout(connectTimeout);
        conn.send({ type: 'hello', name: getPlayerName() });
      });

      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'game_state') {
          gameState = data.state;
          renderGame();
        } else if (data.type === 'rematch_waiting') {
          rematchStatus.textContent = `${data.fromName} готов к реваншу…`;
          rematchStatus.classList.remove('hidden');
        } else if (data.type === 'chat') {
          appendChatMessage(data.fromName, data.text, data.isHost === false);
        } else if (data.type === 'error') {
          showToast(data.message || 'Ошибка', true);
        } else if (data.type === 'leave') {
          leaveToLobby('Хост закрыл комнату', true);
        }
      });

      conn.on('close', () => {
        clearTimeout(connectTimeout);
        if (mode === 'guest') leaveToLobby('Соединение с хостом разорвано', true);
      });

      conn.on('error', () => {
        clearTimeout(connectTimeout);
        if (mode === 'guest') leaveToLobby('Ошибка подключения к комнате', true);
      });
    });

    peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      if (err.type === 'peer-unavailable') {
        leaveToLobby(`Комната ${code} не найдена! Проверьте код у друга.`, true);
      } else {
        leaveToLobby(`Ошибка подключения: ${err.type || err.message}`, true);
      }
    });
  }

  // --- Card UI ---
  function isRedSuit(suit) {
    return suit === 'hearts' || suit === 'diamonds';
  }

  function createCardElement(card, { trumpSuit = null, selectable = false, selected = false, showPoints = true } = {}) {
    const el = document.createElement('div');
    el.className = 'card';
    if (isRedSuit(card.suit)) el.classList.add('red');
    if (trumpSuit && card.suit === trumpSuit) el.classList.add('trump-card-glow');
    if (selected) el.classList.add('selected');

    const rankText = RANK_LABELS[card.rank] || card.rank;
    const suitSym = SUIT_SYMBOLS[card.suit] || '';

    el.innerHTML = `
      <div class="card-corner">
        <span class="card-rank">${rankText}</span>
        <span class="card-suit-sm">${suitSym}</span>
      </div>
      ${showPoints && card.points > 0 ? `<span class="card-pts-tag">+${card.points}</span>` : ''}
      <div class="card-center-suit">${suitSym}</div>
      <div class="card-corner bottom">
        <span class="card-rank">${rankText}</span>
        <span class="card-suit-sm">${suitSym}</span>
      </div>
    `;

    if (selectable) {
      el.addEventListener('click', () => handleCardClick(card));
    }
    return el;
  }

  function createCardBackElement() {
    const el = document.createElement('div');
    el.className = 'card-back';
    return el;
  }

  function handleCardClick(card) {
    if (!gameState || !gameState.isMyTurn) return;

    if (gameState.phase === 'attack') {
      if (selectedCardIds.has(card.id)) {
        selectedCardIds.delete(card.id);
      } else {
        const existingCards = gameState.me.hand.filter((c) => selectedCardIds.has(c.id));
        if (existingCards.length > 0 && existingCards[0].suit !== card.suit) {
          selectedCardIds.clear();
        }
        selectedCardIds.add(card.id);
      }
      playTone(420, 0.04, 'sine', 0.04);
      renderHandAndActions();
    } else if (gameState.phase === 'defend') {
      const needed = gameState.table.attack.length;
      if (selectedCardIds.has(card.id)) {
        selectedCardIds.delete(card.id);
      } else {
        if (selectedCardIds.size >= needed) {
          if (needed === 1) selectedCardIds.clear();
          else selectedCardIds.delete(selectedCardIds.values().next().value);
        }
        selectedCardIds.add(card.id);
      }
      playTone(420, 0.04, 'sine', 0.04);
      renderHandAndActions();
    }
  }

  function renderHandAndActions() {
    if (!gameState) return;
    const hand = gameState.me.hand || [];
    const handIdSet = new Set(hand.map((c) => c.id));
    for (const id of [...selectedCardIds]) {
      if (!handIdSet.has(id)) selectedCardIds.delete(id);
    }

    myHandEl.innerHTML = '';
    const canSelect = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');
    for (const card of hand) {
      myHandEl.appendChild(
        createCardElement(card, {
          trumpSuit: gameState.trumpSuit,
          selectable: canSelect,
          selected: selectedCardIds.has(card.id),
        })
      );
    }

    const isAttack = gameState.phase === 'attack' && gameState.isMyTurn;
    const isDefend = gameState.phase === 'defend' && gameState.isMyTurn;

    btnAttack.classList.toggle('hidden', !isAttack);
    btnBeat.classList.toggle('hidden', !isDefend);
    btnDiscard.classList.toggle('hidden', !isDefend);
    btnDeclare31.classList.toggle('hidden', !gameState.me.canDeclareThirtyOne);
    btnDeclareBura.classList.toggle('hidden', !gameState.me.canDeclareBura);

    const selectedCards = hand.filter((c) => selectedCardIds.has(c.id));

    if (isAttack) {
      btnAttack.disabled = selectedCards.length < 1 || selectedCards.length > 3;
      btnAttack.textContent = selectedCards.length > 0 ? `Пойти (${selectedCards.length})` : 'Выберите карты для хода';
    }

    if (isDefend) {
      const needed = gameState.table.attack.length;
      const exactCount = selectedCards.length === needed;
      const beats = exactCount && canBeatAll(selectedCards, gameState.table.attack, gameState.trumpSuit);

      btnBeat.disabled = !beats;
      btnBeat.textContent = beats ? '✓ Побить и забрать' : 'Побить';
      btnDiscard.disabled = !exactCount;
      btnDiscard.textContent = exactCount ? `Скинуть втёмную (${needed})` : `Выберите ${needed} карт(ы)`;
    }
  }

  function renderGame() {
    if (!gameState) return;
    showScreen('game');

    roomCodeDisplay.textContent = currentRoomCode || '-----';
    waitingCodeText.textContent = currentRoomCode || '-----';
    waitingOverlay.classList.toggle('hidden', gameState.phase !== 'waiting');
    chatPanel.classList.toggle('hidden', mode === 'bot');

    scoreMyName.textContent = gameState.me.name;
    scoreMyWins.textContent = gameState.me.wins;
    scoreOppWins.textContent = gameState.opponent.wins;
    scoreOppName.textContent = gameState.opponent.name;
    scoreTarget.textContent = `(до ${gameState.options.targetWins})`;

    oppAvatar.textContent = gameState.opponent.isBot ? '🤖' : '👤';
    oppNameEl.textContent = gameState.opponent.name;
    oppTricksCount.textContent = gameState.opponent.tricksCount;
    const oppIsActive =
      (gameState.phase === 'attack' && gameState.attackerIdx !== gameState.myIdx) ||
      (gameState.phase === 'defend' && gameState.defenderIdx !== gameState.myIdx);
    oppTurnTag.classList.toggle('hidden', !oppIsActive);

    if (gameState.opponent.score !== null) {
      oppScoreWrap.classList.remove('hidden');
      oppScoreEl.textContent = gameState.opponent.score;
    } else {
      oppScoreWrap.classList.add('hidden');
    }

    opponentHandEl.innerHTML = '';
    if (gameState.opponent.hand) {
      for (const c of gameState.opponent.hand) {
        opponentHandEl.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false }));
      }
    } else {
      for (let i = 0; i < gameState.opponent.handCount; i++) {
        opponentHandEl.appendChild(createCardBackElement());
      }
    }

    myNameEl.textContent = gameState.me.name;
    myTricksCount.textContent = gameState.me.tricksCount;
    myScoreEl.textContent = gameState.me.score !== null ? gameState.me.score : 'скрыто';
    myTurnTag.classList.toggle('hidden', !gameState.isMyTurn);

    deckCountEl.textContent = gameState.deckCount;
    deckBackEl.classList.toggle('empty', gameState.deckCount === 0);

    trumpCardSlot.innerHTML = '';
    if (gameState.trumpCard) {
      trumpCardSlot.appendChild(createCardElement(gameState.trumpCard, { showPoints: false }));
    }

    if (gameState.trumpSuit) {
      trumpSuitBadge.textContent = SUIT_SYMBOLS[gameState.trumpSuit];
      trumpSuitBadge.className = `trump-suit-badge ${isRedSuit(gameState.trumpSuit) ? 'suit-red' : 'suit-black'}`;
    } else {
      trumpSuitBadge.textContent = '—';
      trumpSuitBadge.className = 'trump-suit-badge';
    }

    statusBanner.classList.toggle('my-turn', gameState.isMyTurn);
    if (gameState.phase === 'waiting') {
      statusBanner.textContent = 'Ожидание подключения друга…';
    } else if (gameState.phase === 'attack') {
      statusBanner.textContent = gameState.isMyTurn
        ? 'Ваш ход: выберите 1–3 карты одной масти'
        : `Ходит ${gameState.opponent.name}…`;
    } else if (gameState.phase === 'defend') {
      const n = gameState.table.attack.length;
      statusBanner.textContent = gameState.isMyTurn
        ? `Ваш ответ: выберите ${n} карт(ы), чтобы побить или скинуть втёмную`
        : `${gameState.opponent.name} отбивается…`;
    } else if (gameState.phase === 'trick_result') {
      const iWon = gameState.table.trickWinnerIdx === gameState.myIdx;
      statusBanner.textContent = iWon ? 'Вы забираете взятку!' : `${gameState.opponent.name} забирает взятку`;
    } else {
      statusBanner.textContent = 'Партия завершена';
    }

    tableCardsEl.innerHTML = '';
    const tbl = gameState.table;
    if (tbl.attack && tbl.attack.length > 0) {
      if (tbl.defended && tbl.pairing) {
        for (const pair of tbl.pairing) {
          const wrap = document.createElement('div');
          wrap.className = 'trick-pair';
          const atkEl = createCardElement(pair.atk, { trumpSuit: gameState.trumpSuit });
          atkEl.classList.add('card-atk');
          const defEl = createCardElement(pair.def, { trumpSuit: gameState.trumpSuit });
          defEl.classList.add('card-def');
          wrap.appendChild(atkEl);
          wrap.appendChild(defEl);
          tableCardsEl.appendChild(wrap);
        }
      } else if (tbl.discardedCount > 0) {
        for (let i = 0; i < tbl.attack.length; i++) {
          const wrap = document.createElement('div');
          wrap.className = 'trick-pair';
          const atkEl = createCardElement(tbl.attack[i], { trumpSuit: gameState.trumpSuit });
          atkEl.classList.add('card-atk');
          const backEl = createCardBackElement();
          backEl.classList.add('card-def');
          wrap.appendChild(atkEl);
          wrap.appendChild(backEl);
          tableCardsEl.appendChild(wrap);
        }
      } else {
        for (const atk of tbl.attack) {
          tableCardsEl.appendChild(createCardElement(atk, { trumpSuit: gameState.trumpSuit }));
        }
      }
    }

    if (gameState.phase === 'trick_result') {
      const iWon = tbl.trickWinnerIdx === gameState.myIdx;
      const ptsText = tbl.trickPoints !== null ? ` (+${tbl.trickPoints} очк.)` : '';
      trickOutcomeEl.textContent = tbl.defended
        ? `${iWon ? 'Вы побили' : `${gameState.opponent.name} побил`}${ptsText}`
        : `${iWon ? 'Соперник скинул — взятка ваша' : 'Вы скинули втёмную'}${ptsText}`;
      trickOutcomeEl.className = `trick-outcome ${iWon ? 'win' : 'lose'}`;
    } else {
      trickOutcomeEl.classList.add('hidden');
    }

    if (lastPhase !== gameState.phase) {
      if (gameState.phase === 'defend') playCardSound();
      if (gameState.phase === 'trick_result') {
        if (tbl.trickWinnerIdx === gameState.myIdx) playWinSound();
        else playCardSound();
      }
      if (gameState.phase === 'round_over' || gameState.phase === 'match_over') {
        const sum = gameState.lastRoundSummary;
        if (sum && sum.winnerIdx === gameState.myIdx) playWinSound();
        else if (sum && sum.winnerIdx !== null) playLoseSound();
      }
      lastPhase = gameState.phase;
    }

    if (!gameState.isMyTurn) selectedCardIds.clear();
    renderHandAndActions();
    renderSummaryModal();
  }

  function renderSummaryModal() {
    const show = gameState.phase === 'round_over' || gameState.phase === 'match_over';
    summaryModal.classList.toggle('hidden', !show);
    if (!show || !gameState.lastRoundSummary) return;

    const sum = gameState.lastRoundSummary;
    const isMatchOver = gameState.phase === 'match_over';
    const myIdx = gameState.myIdx;
    const oppIdx = 1 - myIdx;

    if (isMatchOver) {
      summaryBadge.textContent = 'Матч завершён';
      summaryTitle.textContent = gameState.matchWinnerIdx === myIdx ? '🏆 Вы выиграли матч!' : 'Матч проигран';
    } else {
      summaryBadge.textContent = `Партия #${sum.roundNumber}`;
      if (sum.winnerIdx === null) summaryTitle.textContent = 'Ничья!';
      else if (sum.winnerIdx === myIdx) summaryTitle.textContent = sum.reason === 'bura' ? '🔥 БУРА! Победа!' : '🎉 Победа в партии!';
      else summaryTitle.textContent = sum.reason === 'bura' ? 'Соперник собрал Буру' : 'Поражение в партии';
    }

    summaryMessage.textContent = sum.message;
    sumMyName.textContent = gameState.me.name;
    sumMyPts.textContent = sum.scores[myIdx];
    sumOppName.textContent = gameState.opponent.name;
    sumOppPts.textContent = sum.scores[oppIdx];

    summaryHands.innerHTML = '';
    const oppCards = sum.hands[oppIdx] || [];
    if (oppCards.length > 0) {
      const row = document.createElement('div');
      row.className = 'summary-hand-row';
      row.innerHTML = `<span>Карты на руках у ${escapeHtml(gameState.opponent.name)}:</span>`;
      const cardsBox = document.createElement('div');
      cardsBox.className = 'summary-hand-cards';
      for (const c of oppCards) {
        cardsBox.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false }));
      }
      row.appendChild(cardsBox);
      summaryHands.appendChild(row);
    }

    btnNextRound.classList.toggle('hidden', isMatchOver);
    btnRematch.classList.toggle('hidden', !isMatchOver);
    rematchStatus.classList.add('hidden');
  }

  function appendChatMessage(fromName, text, isMe) {
    const msg = document.createElement('div');
    msg.className = `chat-msg${isMe ? ' me' : ''}`;
    msg.innerHTML = `
      <div class="chat-msg-author">${escapeHtml(fromName)}</div>
      <div>${escapeHtml(text)}</div>
    `;
    chatMessages.appendChild(msg);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function sendChat(text) {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean || !conn || !conn.open) return;
    if (mode === 'host') {
      const fromName = localGame.players[0].name;
      appendChatMessage(fromName, clean, true);
      conn.send({ type: 'chat', fromName, text: clean, isHost: true });
    } else if (mode === 'guest') {
      conn.send({ type: 'chat', text: clean });
    }
  }

  function copyInviteLink() {
    if (!currentRoomCode || currentRoomCode === 'БОТ') return;
    const isWeb = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const textToCopy = isWeb
      ? `${window.location.origin}${window.location.pathname}?room=${currentRoomCode}`
      : currentRoomCode;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy).then(
        () => showToast(isWeb ? `Ссылка скопирована! Код: ${currentRoomCode}` : `Код комнаты скопирован: ${currentRoomCode}`),
        () => showToast(`Код комнаты: ${currentRoomCode}`)
      );
    } else {
      showToast(`Код комнаты: ${currentRoomCode}`);
    }
  }

  // --- Event Listeners ---
  $('btn-play-bot').addEventListener('click', startBotGame);
  $('btn-create-room').addEventListener('click', createFriendRoom);
  $('btn-join-code').addEventListener('click', () => joinFriendRoom(joinCodeInput.value));
  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinFriendRoom(joinCodeInput.value);
  });

  $('btn-leave-room').addEventListener('click', () => leaveToLobby());
  $('btn-summary-lobby').addEventListener('click', () => leaveToLobby());
  $('btn-copy-invite').addEventListener('click', copyInviteLink);
  $('btn-waiting-copy').addEventListener('click', copyInviteLink);

  btnAttack.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    dispatchMyAction({ type: 'attack', cardIds: [...selectedCardIds] });
    selectedCardIds.clear();
  });

  btnBeat.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'beat' });
    selectedCardIds.clear();
  });

  btnDiscard.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'discard' });
    selectedCardIds.clear();
  });

  btnDeclare31.addEventListener('click', () => dispatchMyAction({ type: 'declare_31' }));
  btnDeclareBura.addEventListener('click', () => dispatchMyAction({ type: 'declare_bura' }));
  btnNextRound.addEventListener('click', () => dispatchMyAction({ type: 'next_round' }));
  btnRematch.addEventListener('click', () => dispatchMyAction({ type: 'rematch' }));

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendChat(chatInput.value);
    chatInput.value = '';
  });

  document.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendChat(btn.dataset.emote));
  });

  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem('bura_sound', String(soundEnabled));
    btnSound.textContent = soundEnabled ? '🔊' : '🔇';
    if (soundEnabled) playTone(520, 0.08);
  });

  const openRules = () => rulesModal.classList.remove('hidden');
  const closeRules = () => rulesModal.classList.add('hidden');
  $('btn-rules-lobby').addEventListener('click', openRules);
  $('btn-rules-game').addEventListener('click', openRules);
  $('btn-close-rules').addEventListener('click', closeRules);
  rulesModal.addEventListener('click', (e) => {
    if (e.target === rulesModal) closeRules();
  });

  // Auto-join if opened via invite link ?room=CODE
  const roomFromUrl = new URLSearchParams(window.location.search).get('room');
  if (roomFromUrl) {
    joinCodeInput.value = roomFromUrl.toUpperCase();
    setTimeout(() => joinFriendRoom(roomFromUrl), 200);
  }
})();
