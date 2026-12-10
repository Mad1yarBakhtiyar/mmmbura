(() => {
  const SUIT_SYMBOLS = {
    spades: '♠',
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
  };

  const RANK_LABELS = {
    '6': '6',
    '7': '7',
    '8': '8',
    '9': '9',
    '10': '10',
    J: 'В',
    Q: 'Д',
    K: 'К',
    A: 'Т',
  };

  const RANK_STRENGTH = {
    '6': 0,
    '7': 1,
    '8': 2,
    '9': 3,
    J: 4,
    Q: 5,
    K: 6,
    '10': 7,
    A: 8,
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
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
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

  // --- Client-side Bura beating helper (for instant UI button state) ---
  function canBeatSingle(defCard, atkCard, trumpSuit) {
    if (defCard.suit === atkCard.suit) {
      return RANK_STRENGTH[defCard.rank] > RANK_STRENGTH[atkCard.rank];
    }
    return defCard.suit === trumpSuit && atkCard.suit !== trumpSuit;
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
      if (atkCards.every((atk, i) => canBeatSingle(perm[i], atk, trumpSuit))) {
        return true;
      }
    }
    return false;
  }

  // --- DOM References ---
  const $ = (id) => document.getElementById(id);

  const lobbyScreen = $('lobby-screen');
  const gameScreen = $('game-screen');
  const connectionBadge = $('connection-badge');
  const onlineCountEl = $('online-count');

  const playerNameInput = $('player-name');
  const targetWinsSelect = $('target-wins');
  const showScoreSelect = $('show-score');
  const roomPublicCheckbox = $('room-public');
  const joinCodeInput = $('join-code-input');
  const roomsListEl = $('rooms-list');

  const roomCodeDisplay = $('room-code-display');
  const waitingOverlay = $('waiting-overlay');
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

  // --- App State ---
  let ws = null;
  let currentRoomCode = null;
  let isBotRoom = false;
  let gameState = null;
  let selectedCardIds = new Set();
  let lastPhase = null;
  let pendingRoomFromUrl = new URLSearchParams(window.location.search).get('room');

  // Load saved player name
  const savedName = localStorage.getItem('bura_player_name') || `Игрок_${Math.floor(100 + Math.random() * 900)}`;
  playerNameInput.value = savedName;
  updateSoundButton();

  function updateSoundButton() {
    btnSound.textContent = soundEnabled ? '🔊' : '🔇';
  }

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = `toast${isError ? ' toast-error' : ''}`;
    el.textContent = text;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function getPlayerName() {
    const name = playerNameInput.value.trim() || 'Игрок';
    localStorage.setItem('bura_player_name', name);
    return name;
  }

  function getGameOptions() {
    return {
      name: getPlayerName(),
      targetWins: Number(targetWinsSelect.value) || 3,
      showScore: showScoreSelect.value === 'true',
      isPublic: roomPublicCheckbox.checked,
    };
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    } else {
      showToast('Нет подключения к серверу', true);
    }
  }

  function showScreen(screenName) {
    lobbyScreen.classList.toggle('active', screenName === 'lobby');
    gameScreen.classList.toggle('active', screenName === 'game');
  }

  // --- Card Rendering ---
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

  // --- Card Selection & Actions ---
  function handleCardClick(card) {
    if (!gameState || !gameState.isMyTurn) return;

    if (gameState.phase === 'attack') {
      if (selectedCardIds.has(card.id)) {
        selectedCardIds.delete(card.id);
      } else {
        // If already selected cards of a different suit, switch selection to this suit
        const hand = gameState.me.hand;
        const existingCards = hand.filter((c) => selectedCardIds.has(c.id));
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
          // Replace oldest selected card if needed === 1, else notify
          if (needed === 1) {
            selectedCardIds.clear();
          } else {
            const first = selectedCardIds.values().next().value;
            selectedCardIds.delete(first);
          }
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
    // Prune any selected IDs no longer in hand
    const handIdSet = new Set(hand.map((c) => c.id));
    for (const id of [...selectedCardIds]) {
      if (!handIdSet.has(id)) selectedCardIds.delete(id);
    }

    myHandEl.innerHTML = '';
    const canSelect = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');
    for (const card of hand) {
      const cardEl = createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canSelect,
        selected: selectedCardIds.has(card.id),
      });
      myHandEl.appendChild(cardEl);
    }

    // Action buttons
    const isAttack = gameState.phase === 'attack' && gameState.isMyTurn;
    const isDefend = gameState.phase === 'defend' && gameState.isMyTurn;

    btnAttack.classList.toggle('hidden', !isAttack);
    btnBeat.classList.toggle('hidden', !isDefend);
    btnDiscard.classList.toggle('hidden', !isDefend);
    btnDeclare31.classList.toggle('hidden', !gameState.me.canDeclareThirtyOne);
    btnDeclareBura.classList.toggle('hidden', !gameState.me.canDeclareBura);

    const selectedCards = hand.filter((c) => selectedCardIds.has(c.id));

    if (isAttack) {
      const validCount = selectedCards.length >= 1 && selectedCards.length <= 3;
      btnAttack.disabled = !validCount;
      btnAttack.textContent =
        selectedCards.length > 0
          ? `Пойти (${selectedCards.length})`
          : 'Выберите карты для хода';
    }

    if (isDefend) {
      const needed = gameState.table.attack.length;
      const exactCount = selectedCards.length === needed;
      const beats = exactCount && canBeatAll(selectedCards, gameState.table.attack, gameState.trumpSuit);

      btnBeat.disabled = !beats;
      btnBeat.textContent = beats ? '✓ Побить и забрать' : 'Побить';
      btnDiscard.disabled = !exactCount;
      btnDiscard.textContent = exactCount
        ? `Скинуть втёмную (${needed})`
        : `Выберите ${needed} карт(ы)`;
    }
  }

  // --- Full Game State Rendering ---
  function renderGame() {
    if (!gameState) return;
    showScreen('game');

    roomCodeDisplay.textContent = currentRoomCode || '-----';
    waitingCodeText.textContent = currentRoomCode || '-----';
    waitingOverlay.classList.toggle('hidden', gameState.phase !== 'waiting');

    chatPanel.classList.toggle('hidden', isBotRoom);

    // Topbar scores
    scoreMyName.textContent = gameState.me.name;
    scoreMyWins.textContent = gameState.me.wins;
    scoreOppWins.textContent = gameState.opponent.wins;
    scoreOppName.textContent = gameState.opponent.name;
    scoreTarget.textContent = `(до ${gameState.options.targetWins})`;

    // Opponent zone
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

    // My info
    myNameEl.textContent = gameState.me.name;
    myTricksCount.textContent = gameState.me.tricksCount;
    myScoreEl.textContent = gameState.me.score !== null ? gameState.me.score : 'скрыто';
    myTurnTag.classList.toggle('hidden', !gameState.isMyTurn);

    // Deck & Trump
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

    // Status banner
    statusBanner.classList.toggle('my-turn', gameState.isMyTurn);
    if (gameState.phase === 'waiting') {
      statusBanner.textContent = 'Ожидание подключения второго игрока…';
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
    } else if (gameState.phase === 'round_over' || gameState.phase === 'match_over') {
      statusBanner.textContent = 'Партия завершена';
    }

    // Table cards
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
          const atkEl = createCardElement(atk, { trumpSuit: gameState.trumpSuit });
          tableCardsEl.appendChild(atkEl);
        }
      }
    }

    // Trick outcome badge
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

    // Sound effects on phase transitions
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

    // Clear selection when turn changes
    if (!gameState.isMyTurn) {
      selectedCardIds.clear();
    }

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
      const iWonMatch = gameState.matchWinnerIdx === myIdx;
      summaryBadge.textContent = 'Матч завершён';
      summaryTitle.textContent = iWonMatch ? '🏆 Вы выиграли матч!' : 'Матч проигран';
    } else {
      summaryBadge.textContent = `Партия #${sum.roundNumber}`;
      if (sum.winnerIdx === null) {
        summaryTitle.textContent = 'Ничья!';
      } else if (sum.winnerIdx === myIdx) {
        summaryTitle.textContent = sum.reason === 'bura' ? '🔥 БУРА! Победа!' : '🎉 Победа в партии!';
      } else {
        summaryTitle.textContent = sum.reason === 'bura' ? 'Соперник собрал Буру' : 'Поражение в партии';
      }
    }

    summaryMessage.textContent = sum.message;
    sumMyName.textContent = gameState.me.name;
    sumMyPts.textContent = sum.scores[myIdx];
    sumOppName.textContent = gameState.opponent.name;
    sumOppPts.textContent = sum.scores[oppIdx];

    // Show revealed hands if any cards remained
    summaryHands.innerHTML = '';
    const oppCards = sum.hands[oppIdx] || [];
    if (oppCards.length > 0) {
      const row = document.createElement('div');
      row.className = 'summary-hand-row';
      row.innerHTML = `<span>Карты на руках у ${gameState.opponent.name}:</span>`;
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

  function renderLobbyRooms(rooms) {
    if (!rooms || rooms.length === 0) {
      roomsListEl.innerHTML =
        '<div class="empty-state">Открытых столов пока нет. Создайте свой или нажмите «Быстрая игра онлайн»!</div>';
      return;
    }

    roomsListEl.innerHTML = '';
    for (const room of rooms) {
      const item = document.createElement('div');
      item.className = 'room-item';
      item.innerHTML = `
        <div>
          <div class="room-item-title">${escapeHtml(room.hostName)}</div>
          <div class="room-item-meta">
            Код: <strong>${room.code}</strong> • До ${room.targetWins} побед • ${room.showScore ? 'С подсчётом' : 'По памяти'}
          </div>
        </div>
        <button class="btn btn-primary btn-sm" type="button">Войти</button>
      `;
      item.querySelector('button').addEventListener('click', () => {
        send({ type: 'join_room', code: room.code, name: getPlayerName() });
      });
      roomsListEl.appendChild(item);
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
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

  function copyInviteLink() {
    if (!currentRoomCode) return;
    const url = `${window.location.origin}/?room=${currentRoomCode}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(
        () => showToast(`Ссылка скопирована! Код: ${currentRoomCode}`),
        () => showToast(`Код комнаты: ${currentRoomCode}`)
      );
    } else {
      showToast(`Код комнаты: ${currentRoomCode}`);
    }
  }

  // --- WebSocket Connection ---
  function connect() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}`;
    connectionBadge.textContent = 'Подключение…';
    connectionBadge.className = 'badge badge-connecting';

    ws = new WebSocket(wsUrl);

    ws.addEventListener('open', () => {
      connectionBadge.textContent = 'Онлайн';
      connectionBadge.className = 'badge badge-connected';
      send({ type: 'set_name', name: getPlayerName() });

      if (pendingRoomFromUrl) {
        const code = pendingRoomFromUrl.trim().toUpperCase();
        pendingRoomFromUrl = null;
        window.history.replaceState({}, '', '/');
        send({ type: 'join_room', code, name: getPlayerName() });
      }
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome':
        case 'lobby_update':
          onlineCountEl.textContent = `Онлайн: ${msg.onlineCount ?? 1}`;
          renderLobbyRooms(msg.rooms);
          break;

        case 'game_state':
          currentRoomCode = msg.roomCode;
          isBotRoom = Boolean(msg.isBotRoom);
          gameState = msg.state;
          renderGame();
          break;

        case 'left_room':
          currentRoomCode = null;
          gameState = null;
          selectedCardIds.clear();
          chatMessages.innerHTML = '';
          summaryModal.classList.add('hidden');
          showScreen('lobby');
          renderLobbyRooms(msg.rooms);
          break;

        case 'opponent_left':
          showToast(msg.message || 'Соперник покинул стол', true);
          currentRoomCode = null;
          gameState = null;
          selectedCardIds.clear();
          chatMessages.innerHTML = '';
          summaryModal.classList.add('hidden');
          showScreen('lobby');
          send({ type: 'list_rooms' });
          break;

        case 'rematch_waiting':
          rematchStatus.textContent = `${msg.fromName} готов к реваншу…`;
          rematchStatus.classList.remove('hidden');
          break;

        case 'chat':
          appendChatMessage(
            msg.fromName,
            msg.text,
            gameState && msg.seatIdx === gameState.myIdx
          );
          break;

        case 'error':
          showToast(msg.message || 'Ошибка', true);
          break;
      }
    });

    ws.addEventListener('close', () => {
      connectionBadge.textContent = 'Переподключение…';
      connectionBadge.className = 'badge badge-error';
      setTimeout(connect, 2000);
    });
  }

  // --- UI Event Listeners ---
  $('btn-play-bot').addEventListener('click', () => {
    chatMessages.innerHTML = '';
    send({ type: 'play_bot', ...getGameOptions() });
  });

  $('btn-quick-play').addEventListener('click', () => {
    chatMessages.innerHTML = '';
    send({ type: 'quick_play', ...getGameOptions() });
  });

  $('btn-create-room').addEventListener('click', () => {
    chatMessages.innerHTML = '';
    send({ type: 'create_room', ...getGameOptions() });
  });

  $('btn-join-code').addEventListener('click', () => {
    const code = joinCodeInput.value.trim().toUpperCase();
    if (!code) {
      showToast('Введите код комнаты', true);
      return;
    }
    chatMessages.innerHTML = '';
    send({ type: 'join_room', code, name: getPlayerName() });
  });

  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btn-join-code').click();
  });

  $('btn-refresh-rooms').addEventListener('click', () => {
    send({ type: 'list_rooms' });
  });

  $('btn-leave-room').addEventListener('click', () => {
    send({ type: 'leave_room' });
  });

  $('btn-summary-lobby').addEventListener('click', () => {
    send({ type: 'leave_room' });
  });

  $('btn-copy-invite').addEventListener('click', copyInviteLink);
  $('btn-waiting-copy').addEventListener('click', copyInviteLink);

  btnAttack.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    send({ type: 'attack', cardIds: [...selectedCardIds] });
    selectedCardIds.clear();
  });

  btnBeat.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    send({ type: 'defend', cardIds: [...selectedCardIds], mode: 'beat' });
    selectedCardIds.clear();
  });

  btnDiscard.addEventListener('click', () => {
    if (selectedCardIds.size === 0) return;
    send({ type: 'defend', cardIds: [...selectedCardIds], mode: 'discard' });
    selectedCardIds.clear();
  });

  btnDeclare31.addEventListener('click', () => {
    send({ type: 'declare_31' });
  });

  btnDeclareBura.addEventListener('click', () => {
    send({ type: 'declare_bura' });
  });

  btnNextRound.addEventListener('click', () => {
    send({ type: 'next_round' });
  });

  btnRematch.addEventListener('click', () => {
    send({ type: 'rematch' });
  });

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    send({ type: 'chat', text });
    chatInput.value = '';
  });

  document.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      send({ type: 'chat', text: btn.dataset.emote });
    });
  });

  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem('bura_sound', String(soundEnabled));
    updateSoundButton();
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

  connect();
})();
