(() => {
  const { BuraGame, chooseBotAction, findWinningPairing } = window.BuraCore;
  const BuraAuth = window.BuraAuth;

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

  // --- Sound Engine ---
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

  function playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.07, delay = 0) {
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

  function playDealSound(count = 3) {
    for (let i = 0; i < Math.min(count, 5); i++) {
      playTone(260 + i * 35, 0.045, 'triangle', 0.05, i * 0.07);
    }
  }

  function playThrowSound() {
    playTone(340, 0.06, 'triangle', 0.07);
    playTone(480, 0.05, 'sine', 0.04, 0.025);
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

  function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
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

  const userPill = $('user-pill');
  const userPillName = $('user-pill-name');
  const userPillStats = $('user-pill-stats');
  const btnOpenAuth = $('btn-open-auth');
  const btnLogout = $('btn-logout');

  const playerNameInput = $('player-name');
  const gameModeSelect = $('game-mode');
  const handSizeSelect = $('hand-size');
  const targetWinsSelect = $('target-wins');
  const showScoreSelect = $('show-score');
  const joinCodeInput = $('join-code-input');

  const dbModeBadge = $('db-mode-badge');
  const tabTopWins = $('tab-top-wins');
  const tabTopPoints = $('tab-top-points');
  const leaderboardList = $('leaderboard-list');

  const roomCodeDisplay = $('room-code-display');
  const modePill = $('mode-pill');
  const waitingOverlay = $('waiting-overlay');
  const waitingTitle = $('waiting-title');
  const waitingSubtitle = $('waiting-subtitle');
  const waitingCodeText = $('waiting-code-text');
  const waitingPlayersList = $('waiting-players-list');
  const btnStartWithBots = $('btn-start-with-bots');

  const scoreTeam0Name = $('score-team0-name');
  const scoreTeam0Wins = $('score-team0-wins');
  const scoreTeam1Wins = $('score-team1-wins');
  const scoreTeam1Name = $('score-team1-name');
  const scoreTarget = $('score-target');

  const seatTopAvatar = $('seat-top-avatar');
  const seatTopName = $('seat-top-name');
  const seatTopTeam = $('seat-top-team');
  const seatTopTurn = $('seat-top-turn');
  const seatTopStats = $('seat-top-stats');
  const seatTopHand = $('seat-top-hand');

  const seatLeftZone = $('seat-left-zone');
  const seatLeftAvatar = $('seat-left-avatar');
  const seatLeftName = $('seat-left-name');
  const seatLeftTurn = $('seat-left-turn');
  const seatLeftHand = $('seat-left-hand');

  const seatRightZone = $('seat-right-zone');
  const seatRightAvatar = $('seat-right-avatar');
  const seatRightName = $('seat-right-name');
  const seatRightTurn = $('seat-right-turn');
  const seatRightHand = $('seat-right-hand');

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
  const myTeamBadge = $('my-team-badge');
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
  const sumT0Name = $('sum-t0-name');
  const sumT0Pts = $('sum-t0-pts');
  const sumT1Name = $('sum-t1-name');
  const sumT1Pts = $('sum-t1-pts');
  const summaryHands = $('summary-hands');
  const btnNextRound = $('btn-next-round');
  const btnRematch = $('btn-rematch');
  const rematchStatus = $('rematch-status');

  const authModal = $('auth-modal');
  const authModalTitle = $('auth-modal-title');
  const tabAuthLogin = $('tab-auth-login');
  const tabAuthRegister = $('tab-auth-register');
  const authForm = $('auth-form');
  const authUsernameGroup = $('auth-username-group');
  const authUsernameInput = $('auth-username');
  const authEmailLabel = $('auth-email-label');
  const authEmailInput = $('auth-email');
  const authPasswordInput = $('auth-password');
  const btnAuthSubmit = $('btn-auth-submit');
  const authHint = $('auth-hint');

  const rulesModal = $('rules-modal');
  const btnSound = $('btn-sound');
  const toastContainer = $('toast-container');

  // --- Session State ---
  let currentUser = null;
  let authMode = 'login'; // 'login' | 'register'
  let leaderboardSort = 'wins'; // 'wins' | 'total_points'

  let netMode = null; // 'bot' | 'host' | 'guest'
  let localGame = null;
  let peer = null;
  let guestConn = null; // guest -> host
  let hostConns = new Map(); // seatIdx -> DataConnection (for host)
  let lobbySeats = []; // [{ seatIdx, name, connected, isBot }]
  let currentRoomCode = null;
  let gameState = null;

  let selectedCardIds = []; // Ordered array so player controls exact card order!
  let lastPhase = null;
  let lastDealSeq = 0;
  let lastPlaySeq = 0;
  let trickTimer = null;
  let botTimer = null;
  let rematchReady = new Set();
  let matchStatsRecorded = false;
  let buraCountThisMatch = 0;

  // Init name & badges
  const savedName = localStorage.getItem('bura_player_name') || `Игрок_${Math.floor(100 + Math.random() * 900)}`;
  playerNameInput.value = savedName;
  btnSound.textContent = soundEnabled ? '🔊' : '🔇';

  if (typeof window.Peer !== 'undefined') {
    connectionBadge.textContent = '🟢 Онлайн готов (P2P + Бот)';
    connectionBadge.className = 'badge badge-connected';
  } else {
    connectionBadge.textContent = '🟡 Офлайн (доступен Бот)';
    connectionBadge.className = 'badge badge-connecting';
  }

  dbModeBadge.textContent = BuraAuth.isCloud ? '☁️ Supabase' : '💾 Локально';
  dbModeBadge.className = BuraAuth.isCloud ? 'badge badge-connected' : 'badge';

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
      mode: gameModeSelect.value === '2v2' ? '2v2' : '1v1',
      handSize: Number(handSizeSelect.value) || 4,
      targetWins: Number(targetWinsSelect.value) || 3,
      showScore: showScoreSelect.value === 'true',
    };
  }

  function showScreen(name) {
    lobbyScreen.classList.toggle('active', name === 'lobby');
    gameScreen.classList.toggle('active', name === 'game');
  }

  // --- Auth & Leaderboard ---
  async function refreshUserAndLeaderboard() {
    try {
      currentUser = await BuraAuth.getCurrentUser();
    } catch {
      currentUser = null;
    }

    if (currentUser) {
      userPill.classList.remove('hidden');
      btnOpenAuth.classList.add('hidden');
      userPillName.textContent = currentUser.username;
      userPillStats.textContent = `🏆${currentUser.wins || 0} • ⭐${currentUser.total_points || 0}`;
      playerNameInput.value = currentUser.username;
      localStorage.setItem('bura_player_name', currentUser.username);
    } else {
      userPill.classList.add('hidden');
      btnOpenAuth.classList.remove('hidden');
    }

    await refreshLeaderboard();
  }

  async function refreshLeaderboard() {
    try {
      const list = await BuraAuth.getLeaderboard(leaderboardSort, 20);
      if (!list || list.length === 0) {
        leaderboardList.innerHTML =
          '<div class="empty-state">Пока пусто. Зарегистрируйся и сыграй матч, чтобы занять 1-е место!</div>';
        return;
      }

      leaderboardList.innerHTML = '';
      list.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = 'lb-row';
        const rankClass = idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : '';
        const primaryMetric =
          leaderboardSort === 'wins'
            ? `🏆 ${p.wins} побед`
            : `⭐ ${p.total_points} очк.`;
        const secondaryMetric =
          leaderboardSort === 'wins'
            ? `Очков: ${p.total_points} • Игр: ${p.games_played}`
            : `Побед: ${p.wins} • Игр: ${p.games_played}`;
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}</div>
              <div class="lb-sub">${secondaryMetric}</div>
            </div>
          </div>
          <div class="lb-score">${primaryMetric}</div>
        `;
        leaderboardList.appendChild(row);
      });
    } catch (err) {
      leaderboardList.innerHTML = `<div class="empty-state">Ошибка загрузки топа: ${escapeHtml(err.message)}</div>`;
    }
  }

  function setAuthTab(tab) {
    authMode = tab;
    const isReg = tab === 'register';
    tabAuthLogin.classList.toggle('active', !isReg);
    tabAuthRegister.classList.toggle('active', isReg);
    authModalTitle.textContent = isReg ? 'Регистрация' : 'Вход в аккаунт';
    authUsernameGroup.classList.toggle('hidden', !isReg);
    authUsernameInput.required = isReg;
    authEmailLabel.textContent = isReg ? 'Email' : BuraAuth.isCloud ? 'Email' : 'Email или Никнейм';
    btnAuthSubmit.textContent = isReg ? 'Создать аккаунт' : 'Войти';
    authHint.textContent = BuraAuth.isCloud
      ? 'Подключено облако Supabase — твой профиль и топ синхронизируются для всех игроков!'
      : 'Локальный режим (добавьте ключи в supabase-config.js для общего облачного топа).';
  }

  // --- Network & Timers ---
  function clearTimers() {
    if (trickTimer) { clearTimeout(trickTimer); trickTimer = null; }
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  }

  function cleanupNetwork() {
    clearTimers();
    rematchReady.clear();
    if (guestConn) { try { guestConn.close(); } catch {} guestConn = null; }
    for (const c of hostConns.values()) { try { c.close(); } catch {} }
    hostConns.clear();
    if (peer) { try { peer.destroy(); } catch {} peer = null; }
    localGame = null;
    lobbySeats = [];
    currentRoomCode = null;
    gameState = null;
    netMode = null;
    lastPhase = null;
    lastDealSeq = 0;
    lastPlaySeq = 0;
    selectedCardIds = [];
    matchStatsRecorded = false;
    buraCountThisMatch = 0;
  }

  function leaveToLobby(toastMsg = null, isError = false) {
    if (guestConn && guestConn.open) {
      try { guestConn.send({ type: 'leave' }); } catch {}
    }
    for (const c of hostConns.values()) {
      if (c.open) { try { c.send({ type: 'leave' }); } catch {} }
    }
    cleanupNetwork();
    chatMessages.innerHTML = '';
    summaryModal.classList.add('hidden');
    waitingOverlay.classList.add('hidden');
    showScreen('lobby');
    refreshUserAndLeaderboard();
    if (toastMsg) showToast(toastMsg, isError);
  }

  // --- Authoritative Game Engine Helpers ---
  function syncAuthoritativeState() {
    if (!localGame) return;
    gameState = localGame.getStateForPlayer(0);
    renderGame();

    if (netMode === 'host') {
      for (const [seatIdx, c] of hostConns.entries()) {
        if (c && c.open) {
          c.send({
            type: 'game_state',
            roomCode: currentRoomCode,
            state: localGame.getStateForPlayer(seatIdx),
          });
        }
      }
    }
  }

  function broadcastLobbyRoster() {
    renderWaitingRoster();
    for (const c of hostConns.values()) {
      if (c && c.open) {
        c.send({ type: 'waiting_roster', roster: lobbySeats, roomCode: currentRoomCode });
      }
    }
  }

  function scheduleTrickAdvance() {
    if (trickTimer) clearTimeout(trickTimer);
    trickTimer = setTimeout(() => {
      trickTimer = null;
      if (!localGame || localGame.phase !== 'trick_result') return;
      localGame.advanceAfterTrick();
      syncAuthoritativeState();
      maybeScheduleBotTurn();
    }, 1450);
  }

  function maybeScheduleBotTurn() {
    if (!localGame || (netMode !== 'bot' && netMode !== 'host')) return;
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }

    const g = localGame;
    if (g.phase !== 'attack' && g.phase !== 'defend') return;
    const activePlayer = g.players[g.turnSeatIdx];
    if (!activePlayer || !activePlayer.isBot) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (!localGame) return;
      const seatIdx = localGame.turnSeatIdx;
      if (!localGame.players[seatIdx]?.isBot) return;
      try {
        const decision = chooseBotAction(localGame, seatIdx);
        if (!decision) return;
        if (decision.action === 'declare_bura') localGame.declareBura(seatIdx);
        else if (decision.action === 'declare_31') localGame.declareThirtyOne(seatIdx);
        else if (decision.action === 'attack') localGame.attack(seatIdx, decision.cardIds);
        else if (decision.action === 'defend') {
          localGame.defend(seatIdx, decision.cardIds, decision.mode);
          if (localGame.phase === 'trick_result') scheduleTrickAdvance();
        }
        syncAuthoritativeState();
        maybeScheduleBotTurn();
      } catch (err) {
        console.error(err);
      }
    }, 720);
  }

  function handleAuthoritativeAction(seatIdx, msg) {
    if (!localGame) return;
    try {
      switch (msg.type) {
        case 'attack':
          localGame.attack(seatIdx, msg.cardIds);
          syncAuthoritativeState();
          maybeScheduleBotTurn();
          break;
        case 'defend':
          localGame.defend(seatIdx, msg.cardIds, msg.mode || 'beat');
          syncAuthoritativeState();
          if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          else maybeScheduleBotTurn();
          break;
        case 'declare_bura':
          localGame.declareBura(seatIdx);
          if (seatIdx === 0) buraCountThisMatch += 1;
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
          maybeScheduleBotTurn();
          break;
        case 'rematch':
          if (localGame.phase !== 'match_over') return;
          matchStatsRecorded = false;
          buraCountThisMatch = 0;
          if (netMode === 'bot' || hostConns.size === 0) {
            localGame.startMatch();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
          } else {
            rematchReady.add(seatIdx);
            const humanCount = 1 + hostConns.size;
            if (rematchReady.size >= humanCount) {
              rematchReady.clear();
              localGame.startMatch();
              syncAuthoritativeState();
              maybeScheduleBotTurn();
            } else {
              const fromName = localGame.players[seatIdx].name;
              const txt = `${fromName} готов к реваншу (${rematchReady.size}/${humanCount})…`;
              rematchStatus.textContent = txt;
              rematchStatus.classList.remove('hidden');
              for (const c of hostConns.values()) {
                if (c.open) c.send({ type: 'rematch_waiting', text: txt });
              }
            }
          }
          break;
      }
    } catch (err) {
      const errMsg = err?.message || 'Ошибка хода';
      if (seatIdx === 0) showToast(errMsg, true);
      else {
        const c = hostConns.get(seatIdx);
        if (c && c.open) c.send({ type: 'error', message: errMsg });
      }
    }
  }

  function dispatchMyAction(msg) {
    if (netMode === 'bot' || netMode === 'host') {
      handleAuthoritativeAction(0, msg);
    } else if (netMode === 'guest') {
      if (guestConn && guestConn.open) {
        if (msg.type === 'declare_bura') buraCountThisMatch += 1;
        if (msg.type === 'rematch') { matchStatsRecorded = false; buraCountThisMatch = 0; }
        guestConn.send(msg);
      } else {
        showToast('Соединение с комнатой потеряно', true);
      }
    }
  }

  // --- Mode 1: Play vs Bot (1v1 or 2v2!) ---
  function startBotGame() {
    cleanupNetwork();
    netMode = 'bot';
    const opts = getGameOptions();
    currentRoomCode = 'БОТ';
    chatMessages.innerHTML = '';

    localGame = new BuraGame(opts);
    localGame.setPlayer(0, { id: 'me', name: getPlayerName(), isBot: false });
    if (opts.mode === '2v2') {
      localGame.setPlayer(1, { id: 'bot1', name: 'Бот Азамат', isBot: true });
      localGame.setPlayer(2, { id: 'bot2', name: 'Напарник Бот', isBot: true });
      localGame.setPlayer(3, { id: 'bot3', name: 'Бот Тимур', isBot: true });
    } else {
      localGame.setPlayer(1, { id: 'bot1', name: 'Бот Мастер', isBot: true });
    }
    localGame.startMatch();
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  // --- Mode 2: Host P2P Room (1v1 or 2v2!) ---
  function createFriendRoom() {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить PeerJS. Проверьте интернет или играйте с Ботом.', true);
      return;
    }

    cleanupNetwork();
    netMode = 'host';
    const opts = getGameOptions();
    currentRoomCode = generateRoomCode();
    chatMessages.innerHTML = '';

    localGame = new BuraGame(opts);
    const totalSeats = localGame.playerCount;
    // Preferred join order in 2v2: seat 2 (partner) or seat 1 (opponent) -> fill 1, 2, 3
    lobbySeats = [];
    for (let i = 0; i < totalSeats; i++) {
      const isHost = i === 0;
      lobbySeats.push({
        seatIdx: i,
        teamIdx: i % 2,
        name: isHost ? getPlayerName() : 'Ожидание…',
        connected: isHost,
        isBot: false,
      });
      localGame.setPlayer(i, {
        id: isHost ? 'host' : null,
        name: isHost ? getPlayerName() : `Игрок ${i + 1}`,
        isBot: false,
      });
    }

    waitingTitle.textContent = opts.mode === '2v2' ? 'Комната 2×2 — ожидание друзей' : 'Ожидание друга…';
    waitingSubtitle.textContent = 'Отправьте код комнаты или ссылку друзьям:';
    btnStartWithBots.classList.toggle('hidden', opts.mode !== '2v2');

    gameState = localGame.getStateForPlayer(0);
    renderGame();
    renderWaitingRoster();

    const peerId = ROOM_PREFIX + currentRoomCode;
    peer = new window.Peer(peerId, PEER_CONFIG);

    peer.on('open', () => {
      showToast(`Комната ${currentRoomCode} создана!`);
    });

    peer.on('connection', (incoming) => {
      if (localGame.phase !== 'waiting') {
        incoming.on('open', () => {
          incoming.send({ type: 'error', message: 'Игра в этой комнате уже идёт' });
          setTimeout(() => incoming.close(), 300);
        });
        return;
      }

      const emptySeat = lobbySeats.find((s) => !s.connected);
      if (!emptySeat) {
        incoming.on('open', () => {
          incoming.send({ type: 'error', message: 'Комната уже заполнена' });
          setTimeout(() => incoming.close(), 300);
        });
        return;
      }

      const seatIdx = emptySeat.seatIdx;
      hostConns.set(seatIdx, incoming);
      emptySeat.connected = true;

      incoming.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'hello') {
          const guestName = String(data.name || 'Друг').trim().slice(0, 20) || 'Друг';
          emptySeat.name = guestName;
          localGame.setPlayer(seatIdx, { id: `guest_${seatIdx}`, name: guestName, isBot: false });
          showToast(`${guestName} зашёл за стол!`);
          broadcastLobbyRoster();

          if (lobbySeats.every((s) => s.connected)) {
            localGame.startMatch();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
          }
        } else if (data.type === 'chat') {
          const text = String(data.text || '').trim().slice(0, 120);
          if (!text) return;
          const fromName = localGame.players[seatIdx].name;
          appendChatMessage(fromName, text, false);
          for (const [otherSeat, c] of hostConns.entries()) {
            if (c.open) c.send({ type: 'chat', fromName, text, senderSeat: seatIdx });
          }
        } else if (data.type === 'leave') {
          handleGuestDisconnect(seatIdx);
        } else {
          handleAuthoritativeAction(seatIdx, data);
        }
      });

      incoming.on('close', () => handleGuestDisconnect(seatIdx));
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') createFriendRoom();
      else showToast(`Ошибка сети: ${err.type || err.message}`, true);
    });
  }

  function handleGuestDisconnect(seatIdx) {
    if (netMode !== 'host' || !localGame) return;
    if (!hostConns.has(seatIdx)) return;
    hostConns.delete(seatIdx);

    if (localGame.phase === 'waiting') {
      const slot = lobbySeats.find((s) => s.seatIdx === seatIdx);
      if (slot) {
        slot.connected = false;
        slot.name = 'Ожидание…';
      }
      broadcastLobbyRoster();
      showToast('Игрок вышел из комнаты');
    } else {
      // Mid-game disconnect: in 2v2 replace with Bot so match continues smoothly; in 1v1 return to lobby
      if (localGame.options.mode === '2v2') {
        localGame.players[seatIdx].isBot = true;
        localGame.players[seatIdx].name += ' (Бот)';
        showToast('Игрок отключился — его заменил Бот');
        syncAuthoritativeState();
        maybeScheduleBotTurn();
      } else {
        leaveToLobby('Соперник покинул стол', true);
      }
    }
  }

  function startHostRoomWithBots() {
    if (netMode !== 'host' || !localGame || localGame.phase !== 'waiting') return;
    const botNames = ['Бот Мастер', 'Бот Азамат', 'Бот Тимур'];
    let b = 0;
    for (const slot of lobbySeats) {
      if (!slot.connected) {
        const bName = botNames[b++ % botNames.length];
        slot.connected = true;
        slot.isBot = true;
        slot.name = bName;
        localGame.setPlayer(slot.seatIdx, { id: `bot_${slot.seatIdx}`, name: bName, isBot: true });
      }
    }
    localGame.startMatch();
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  // --- Mode 3: Join Friend's Room ---
  function joinFriendRoom(rawCode) {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить PeerJS. Проверьте интернет.', true);
      return;
    }

    const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      showToast('Введите 5-значный код комнаты', true);
      return;
    }

    cleanupNetwork();
    netMode = 'guest';
    currentRoomCode = code;
    chatMessages.innerHTML = '';

    showScreen('game');
    roomCodeDisplay.textContent = code;
    waitingCodeText.textContent = code;
    waitingTitle.textContent = `Подключение к комнате ${code}…`;
    waitingSubtitle.textContent = 'Устанавливаем прямое P2P-соединение…';
    waitingPlayersList.innerHTML = '';
    btnStartWithBots.classList.add('hidden');
    waitingOverlay.classList.remove('hidden');

    peer = new window.Peer(undefined, PEER_CONFIG);

    const connectTimeout = setTimeout(() => {
      if (netMode === 'guest' && (!guestConn || !guestConn.open)) {
        leaveToLobby(`Не удалось подключиться к комнате ${code}. Проверьте код!`, true);
      }
    }, 12000);

    peer.on('open', () => {
      guestConn = peer.connect(ROOM_PREFIX + code, { reliable: true });

      guestConn.on('open', () => {
        clearTimeout(connectTimeout);
        guestConn.send({ type: 'hello', name: getPlayerName() });
      });

      guestConn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'waiting_roster') {
          lobbySeats = data.roster || [];
          waitingTitle.textContent = 'Вы в комнате — ждём остальных…';
          renderWaitingRoster();
        } else if (data.type === 'game_state') {
          gameState = data.state;
          renderGame();
        } else if (data.type === 'rematch_waiting') {
          rematchStatus.textContent = data.text || 'Ожидание реванша…';
          rematchStatus.classList.remove('hidden');
        } else if (data.type === 'chat') {
          appendChatMessage(data.fromName, data.text, gameState && data.senderSeat === gameState.mySeatIdx);
        } else if (data.type === 'error') {
          showToast(data.message || 'Ошибка', true);
        } else if (data.type === 'leave') {
          leaveToLobby('Хост закрыл комнату', true);
        }
      });

      guestConn.on('close', () => {
        clearTimeout(connectTimeout);
        if (netMode === 'guest') leaveToLobby('Соединение с комнатой разорвано', true);
      });
    });

    peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      if (err.type === 'peer-unavailable') leaveToLobby(`Комната ${code} не найдена!`, true);
      else leaveToLobby(`Ошибка подключения: ${err.type || err.message}`, true);
    });
  }

  function renderWaitingRoster() {
    if (!lobbySeats || lobbySeats.length === 0) {
      waitingPlayersList.innerHTML = '';
      return;
    }
    waitingPlayersList.innerHTML = '';
    for (const s of lobbySeats) {
      const row = document.createElement('div');
      row.className = 'waiting-player-row';
      const teamLabel = lobbySeats.length === 4
        ? (s.teamIdx === 0 ? '<span class="team-badge team-a">Команда А</span>' : '<span class="team-badge team-b">Команда Б</span>')
        : '';
      row.innerHTML = `<span>${escapeHtml(s.name)}</span><span>${teamLabel} ${s.connected ? '✅' : '⏳'}</span>`;
      waitingPlayersList.appendChild(row);
    }
  }

  // --- Card Rendering & Selection ---
  function isRedSuit(suit) {
    return suit === 'hearts' || suit === 'diamonds';
  }

  function createCardElement(card, { trumpSuit = null, selectable = false, selectedOrder = 0, showPoints = true, dealDelayMs = null, throwAnim = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card';
    if (isRedSuit(card.suit)) el.classList.add('red');
    if (trumpSuit && card.suit === trumpSuit) el.classList.add('trump-card-glow');
    if (selectedOrder > 0) el.classList.add('selected');
    if (dealDelayMs !== null) {
      el.classList.add('card-deal-anim');
      el.style.animationDelay = `${dealDelayMs}ms`;
    }
    if (throwAnim) el.classList.add('card-throw-anim');

    const rankText = RANK_LABELS[card.rank] || card.rank;
    const suitSym = SUIT_SYMBOLS[card.suit] || '';

    el.innerHTML = `
      ${selectedOrder > 0 ? `<span class="card-order-badge">${selectedOrder}</span>` : ''}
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

  function createCardBackElement({ dealDelayMs = null, throwAnim = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card-back';
    if (dealDelayMs !== null) {
      el.classList.add('card-deal-anim');
      el.style.animationDelay = `${dealDelayMs}ms`;
    }
    if (throwAnim) el.classList.add('card-throw-anim');
    return el;
  }

  function handleCardClick(card) {
    if (!gameState || !gameState.isMyTurn) return;

    const existingIdx = selectedCardIds.indexOf(card.id);
    if (gameState.phase === 'attack') {
      if (existingIdx !== -1) {
        selectedCardIds.splice(existingIdx, 1);
      } else {
        const hand = gameState.me.hand;
        if (selectedCardIds.length > 0) {
          const firstCard = hand.find((c) => c.id === selectedCardIds[0]);
          if (firstCard && firstCard.suit !== card.suit) {
            selectedCardIds = [];
          }
        }
        selectedCardIds.push(card.id);
      }
      playTone(430, 0.04, 'sine', 0.04);
      renderHandAndActions(false);
    } else if (gameState.phase === 'defend') {
      const needed = gameState.table.attackCount;
      if (existingIdx !== -1) {
        selectedCardIds.splice(existingIdx, 1);
      } else {
        if (selectedCardIds.length >= needed) {
          selectedCardIds.shift();
        }
        selectedCardIds.push(card.id);
      }
      playTone(430, 0.04, 'sine', 0.04);
      renderHandAndActions(false);
    }
  }

  function renderHandAndActions(animateDeal = false) {
    if (!gameState) return;
    const hand = gameState.me.hand || [];
    const handIdSet = new Set(hand.map((c) => c.id));
    selectedCardIds = selectedCardIds.filter((id) => handIdSet.has(id));

    myHandEl.innerHTML = '';
    const canSelect = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');
    hand.forEach((card, i) => {
      const selIdx = selectedCardIds.indexOf(card.id);
      myHandEl.appendChild(
        createCardElement(card, {
          trumpSuit: gameState.trumpSuit,
          selectable: canSelect,
          selectedOrder: selIdx !== -1 ? selIdx + 1 : 0,
          dealDelayMs: animateDeal ? i * 80 : null,
        })
      );
    });

    const isAttack = gameState.phase === 'attack' && gameState.isMyTurn;
    const isDefend = gameState.phase === 'defend' && gameState.isMyTurn;

    btnAttack.classList.toggle('hidden', !isAttack);
    btnBeat.classList.toggle('hidden', !isDefend);
    btnDiscard.classList.toggle('hidden', !isDefend);
    btnDeclare31.classList.toggle('hidden', !gameState.me.canDeclareThirtyOne);
    btnDeclareBura.classList.toggle('hidden', !gameState.me.canDeclareBura);

    const selectedCards = selectedCardIds
      .map((id) => hand.find((c) => c.id === id))
      .filter(Boolean);

    if (isAttack) {
      btnAttack.disabled = selectedCards.length < 1;
      btnAttack.textContent = selectedCards.length > 0 ? `Пойти (${selectedCards.length})` : 'Выберите карты для хода';
    }

    if (isDefend) {
      const needed = gameState.table.attackCount;
      const exactCount = selectedCards.length === needed;
      const beats =
        exactCount &&
        Boolean(findWinningPairing(selectedCards, gameState.table.currentWinningCards, gameState.trumpSuit));
      const partnerWinning =
        gameState.options.mode === '2v2' &&
        gameState.table.currentWinningTeam === gameState.myTeamIdx;

      btnBeat.disabled = !beats;
      btnBeat.textContent = beats ? '✓ Побить и забрать' : 'Побить';

      // ALWAYS allow free discard even when player can beat!
      btnDiscard.disabled = !exactCount;
      if (!exactCount) {
        btnDiscard.textContent = `Выберите ${needed} карт(ы)`;
      } else if (partnerWinning) {
        btnDiscard.textContent = `🤝 Дать очки напарнику (${needed})`;
      } else {
        btnDiscard.textContent = `🙈 Скинуть втёмную (${needed})`;
      }
    }
  }

  function renderOtherSeat(seat, { avatarEl, nameEl, turnEl, handEl, statsEl, teamEl }, is2v2, animateDeal) {
    avatarEl.textContent = seat.isBot ? '🤖' : '👤';
    nameEl.textContent = seat.name;
    turnEl.classList.toggle('hidden', !seat.isTurn);

    if (teamEl) {
      if (is2v2) {
        const isPartner = seat.teamIdx === gameState.myTeamIdx;
        teamEl.textContent = isPartner ? 'Напарник (Ком. А)' : 'Команда Б';
        teamEl.className = `team-badge ${isPartner ? 'team-a' : 'team-b'}`;
      } else {
        teamEl.textContent = '';
        teamEl.className = 'team-badge hidden';
      }
    }

    if (statsEl) {
      const team = gameState.teams[seat.teamIdx];
      const scoreTxt = team.score !== null ? ` • Очки: ${team.score}` : '';
      statsEl.innerHTML = `Взятки: <strong>${team.tricksCount}</strong> карт${scoreTxt}`;
    }

    handEl.innerHTML = '';
    if (seat.hand) {
      seat.hand.forEach((c, i) => {
        handEl.appendChild(
          createCardElement(c, {
            trumpSuit: gameState.trumpSuit,
            showPoints: false,
            dealDelayMs: animateDeal ? i * 70 : null,
          })
        );
      });
    } else {
      for (let i = 0; i < seat.handCount; i++) {
        handEl.appendChild(createCardBackElement({ dealDelayMs: animateDeal ? i * 70 : null }));
      }
    }
  }

  function renderGame() {
    if (!gameState) return;
    showScreen('game');

    const is2v2 = gameState.options.mode === '2v2';
    const animateDeal = gameState.dealSeq > lastDealSeq && gameState.phase !== 'waiting';
    if (animateDeal) {
      lastDealSeq = gameState.dealSeq;
      playDealSound(gameState.options.handSize);
    }

    const animateThrow = gameState.table.lastPlaySeq > lastPlaySeq;
    if (animateThrow) {
      lastPlaySeq = gameState.table.lastPlaySeq;
      playThrowSound();
    }

    roomCodeDisplay.textContent = currentRoomCode || '-----';
    waitingCodeText.textContent = currentRoomCode || '-----';
    modePill.textContent = `${is2v2 ? '2×2' : '1×1'} • ${gameState.options.handSize} карт`;
    waitingOverlay.classList.toggle('hidden', gameState.phase !== 'waiting');
    chatPanel.classList.toggle('hidden', netMode === 'bot');

    // Team scoreboard (always show My Team on the left!)
    const myTeam = gameState.teams[gameState.myTeamIdx];
    const oppTeam = gameState.teams[1 - gameState.myTeamIdx];
    scoreTeam0Name.textContent = myTeam.name;
    scoreTeam0Wins.textContent = myTeam.wins;
    scoreTeam1Wins.textContent = oppTeam.wins;
    scoreTeam1Name.textContent = oppTeam.name;
    scoreTarget.textContent = `(до ${gameState.options.targetWins})`;

    // Map seats relative to me (Bottom = mySeatIdx)
    const nSeats = gameState.seats.length;
    if (is2v2) {
      const leftSeat = gameState.seats[(gameState.mySeatIdx + 1) % nSeats];
      const topSeat = gameState.seats[(gameState.mySeatIdx + 2) % nSeats];
      const rightSeat = gameState.seats[(gameState.mySeatIdx + 3) % nSeats];

      seatLeftZone.classList.remove('hidden');
      seatRightZone.classList.remove('hidden');
      renderOtherSeat(topSeat, { avatarEl: seatTopAvatar, nameEl: seatTopName, turnEl: seatTopTurn, handEl: seatTopHand, statsEl: seatTopStats, teamEl: seatTopTeam }, true, animateDeal);
      renderOtherSeat(leftSeat, { avatarEl: seatLeftAvatar, nameEl: seatLeftName, turnEl: seatLeftTurn, handEl: seatLeftHand }, true, animateDeal);
      renderOtherSeat(rightSeat, { avatarEl: seatRightAvatar, nameEl: seatRightName, turnEl: seatRightTurn, handEl: seatRightHand }, true, animateDeal);
    } else {
      const oppSeat = gameState.seats[(gameState.mySeatIdx + 1) % 2];
      seatLeftZone.classList.add('hidden');
      seatRightZone.classList.add('hidden');
      renderOtherSeat(oppSeat, { avatarEl: seatTopAvatar, nameEl: seatTopName, turnEl: seatTopTurn, handEl: seatTopHand, statsEl: seatTopStats, teamEl: seatTopTeam }, false, animateDeal);
    }

    // My info
    myNameEl.textContent = gameState.me.name;
    myTeamBadge.classList.toggle('hidden', !is2v2);
    myTricksCount.textContent = myTeam.tricksCount;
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
    }

    // Status Banner
    const activePlayer = gameState.seats[gameState.turnSeatIdx];
    statusBanner.classList.toggle('my-turn', gameState.isMyTurn);
    if (gameState.phase === 'waiting') {
      statusBanner.textContent = 'Ожидание подключения игроков…';
    } else if (gameState.phase === 'attack') {
      statusBanner.textContent = gameState.isMyTurn
        ? `Ваш ход: выберите от 1 до ${gameState.options.handSize} карт одной масти`
        : `Ходит ${activePlayer.name}…`;
    } else if (gameState.phase === 'defend') {
      statusBanner.textContent = gameState.isMyTurn
        ? `Ваш ответ: выберите ${gameState.table.attackCount} карт(ы) — побить или скинуть втёмную`
        : `Отвечает ${activePlayer.name}…`;
    } else if (gameState.phase === 'trick_result') {
      const winnerSeat = gameState.seats[gameState.table.trickWinnerSeat];
      statusBanner.textContent = `Взятку забирает ${winnerSeat.name}!`;
    } else {
      statusBanner.textContent = 'Партия завершена';
    }

    // Table Plays (shows who attacked, who beat face-up, and face-down hidden cards when someone discarded!)
    tableCardsEl.innerHTML = '';
    const plays = gameState.table.plays || [];
    plays.forEach((play, idx) => {
      const isNewest = animateThrow && idx === plays.length - 1;
      const isWinning = play.seatIdx === gameState.table.currentWinningSeat;
      const group = document.createElement('div');
      group.className = `play-group${isWinning ? ' winning-play' : ''}`;

      const modeTag =
        play.mode === 'attack'
          ? 'Ход'
          : play.mode === 'beat'
          ? 'Побил ✓'
          : 'Скинул втёмную';
      const label = document.createElement('div');
      label.className = 'play-group-label';
      label.textContent = `${play.playerName} • ${modeTag}`;
      group.appendChild(label);

      const cardsWrap = document.createElement('div');
      cardsWrap.className = 'play-group-cards';

      if (play.cards) {
        // Face-up cards (attack, beat, or my own discard)
        play.cards.forEach((c) => {
          cardsWrap.appendChild(
            createCardElement(c, {
              trumpSuit: gameState.trumpSuit,
              throwAnim: isNewest,
            })
          );
        });
      } else {
        // Other player discarded -> strictly face-down, hidden!
        for (let i = 0; i < play.count; i++) {
          cardsWrap.appendChild(createCardBackElement({ throwAnim: isNewest }));
        }
      }

      group.appendChild(cardsWrap);
      tableCardsEl.appendChild(group);
    });

    // Trick outcome
    if (gameState.phase === 'trick_result') {
      const myTeamWon = gameState.table.trickWinnerTeam === gameState.myTeamIdx;
      const ptsText = gameState.table.trickPoints !== null ? ` (+${gameState.table.trickPoints} очк.)` : '';
      trickOutcomeEl.textContent = myTeamWon
        ? `Ваша команда забирает взятку${ptsText}`
        : `Взятку забрали соперники${ptsText}`;
      trickOutcomeEl.className = `trick-outcome ${myTeamWon ? 'win' : 'lose'}`;
    } else {
      trickOutcomeEl.classList.add('hidden');
    }

    // Sounds & stats on phase change
    if (lastPhase !== gameState.phase) {
      if (gameState.phase === 'trick_result') {
        if (gameState.table.trickWinnerTeam === gameState.myTeamIdx) playWinSound();
      }
      if (gameState.phase === 'round_over' || gameState.phase === 'match_over') {
        const sum = gameState.lastRoundSummary;
        if (sum && sum.winnerTeamIdx === gameState.myTeamIdx) playWinSound();
        else if (sum && sum.winnerTeamIdx !== null) playLoseSound();
      }
      if (gameState.phase === 'match_over' && !matchStatsRecorded) {
        matchStatsRecorded = true;
        const iWonMatch = gameState.matchWinnerTeamIdx === gameState.myTeamIdx;
        const ptsEarned = gameState.teams[gameState.myTeamIdx].totalMatchPoints || 0;
        BuraAuth.recordMatchResult({
          won: iWonMatch,
          pointsEarned: ptsEarned,
          buraCount: buraCountThisMatch,
        }).then(() => refreshUserAndLeaderboard()).catch(() => {});
      }
      lastPhase = gameState.phase;
    }

    if (!gameState.isMyTurn) selectedCardIds = [];
    renderHandAndActions(animateDeal);
    renderSummaryModal();
  }

  function renderSummaryModal() {
    const show = gameState.phase === 'round_over' || gameState.phase === 'match_over';
    summaryModal.classList.toggle('hidden', !show);
    if (!show || !gameState.lastRoundSummary) return;

    const sum = gameState.lastRoundSummary;
    const isMatchOver = gameState.phase === 'match_over';
    const myTeamIdx = gameState.myTeamIdx;
    const oppTeamIdx = 1 - myTeamIdx;

    if (isMatchOver) {
      summaryBadge.textContent = 'Матч завершён';
      summaryTitle.textContent = gameState.matchWinnerTeamIdx === myTeamIdx ? '🏆 Победа в матче!' : 'Матч проигран';
    } else {
      summaryBadge.textContent = `Партия #${sum.roundNumber}`;
      if (sum.winnerTeamIdx === null) summaryTitle.textContent = 'Ничья!';
      else if (sum.winnerTeamIdx === myTeamIdx) summaryTitle.textContent = sum.reason === 'bura' ? '🔥 БУРА! Победа!' : '🎉 Победа в партии!';
      else summaryTitle.textContent = sum.reason === 'bura' ? 'Соперники собрали Буру' : 'Поражение в партии';
    }

    summaryMessage.textContent = sum.message;
    sumT0Name.textContent = gameState.teams[myTeamIdx].name;
    sumT0Pts.textContent = sum.scores[myTeamIdx];
    sumT1Name.textContent = gameState.teams[oppTeamIdx].name;
    sumT1Pts.textContent = sum.scores[oppTeamIdx];

    summaryHands.innerHTML = '';
    for (const h of sum.hands || []) {
      if (h.seatIdx === gameState.mySeatIdx || h.cards.length === 0) continue;
      const row = document.createElement('div');
      row.className = 'summary-hand-row';
      row.innerHTML = `<span>Карты на руках у ${escapeHtml(h.name)}:</span>`;
      const box = document.createElement('div');
      box.className = 'summary-hand-cards';
      for (const c of h.cards) {
        box.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false }));
      }
      row.appendChild(box);
      summaryHands.appendChild(row);
    }

    btnNextRound.classList.toggle('hidden', isMatchOver);
    btnRematch.classList.toggle('hidden', !isMatchOver);
    rematchStatus.classList.add('hidden');
  }

  function appendChatMessage(fromName, text, isMe) {
    const msg = document.createElement('div');
    msg.className = `chat-msg${isMe ? ' me' : ''}`;
    msg.innerHTML = `<div class="chat-msg-author">${escapeHtml(fromName)}</div><div>${escapeHtml(text)}</div>`;
    chatMessages.appendChild(msg);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function sendChat(text) {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return;
    if (netMode === 'host') {
      const fromName = localGame.players[0].name;
      appendChatMessage(fromName, clean, true);
      for (const c of hostConns.values()) {
        if (c.open) c.send({ type: 'chat', fromName, text: clean, senderSeat: 0 });
      }
    } else if (netMode === 'guest' && guestConn && guestConn.open) {
      guestConn.send({ type: 'chat', text: clean });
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
        () => showToast(isWeb ? `Ссылка скопирована! Код: ${currentRoomCode}` : `Код скопирован: ${currentRoomCode}`),
        () => showToast(`Код комнаты: ${currentRoomCode}`)
      );
    } else {
      showToast(`Код комнаты: ${currentRoomCode}`);
    }
  }

  // --- Event Listeners ---
  $('btn-play-bot').addEventListener('click', startBotGame);
  $('btn-create-room').addEventListener('click', createFriendRoom);
  $('btn-start-with-bots').addEventListener('click', startHostRoomWithBots);
  $('btn-join-code').addEventListener('click', () => joinFriendRoom(joinCodeInput.value));
  joinCodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinFriendRoom(joinCodeInput.value); });

  $('btn-leave-room').addEventListener('click', () => leaveToLobby());
  $('btn-summary-lobby').addEventListener('click', () => leaveToLobby());
  $('btn-copy-invite').addEventListener('click', copyInviteLink);
  $('btn-waiting-copy').addEventListener('click', copyInviteLink);

  btnAttack.addEventListener('click', () => {
    if (selectedCardIds.length === 0) return;
    dispatchMyAction({ type: 'attack', cardIds: [...selectedCardIds] });
    selectedCardIds = [];
  });
  btnBeat.addEventListener('click', () => {
    if (selectedCardIds.length === 0) return;
    dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'beat' });
    selectedCardIds = [];
  });
  btnDiscard.addEventListener('click', () => {
    if (selectedCardIds.length === 0) return;
    dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'discard' });
    selectedCardIds = [];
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

  // Leaderboard tabs
  tabTopWins.addEventListener('click', () => {
    leaderboardSort = 'wins';
    tabTopWins.classList.add('active');
    tabTopPoints.classList.remove('active');
    refreshLeaderboard();
  });
  tabTopPoints.addEventListener('click', () => {
    leaderboardSort = 'total_points';
    tabTopPoints.classList.add('active');
    tabTopWins.classList.remove('active');
    refreshLeaderboard();
  });

  // Auth modal
  btnOpenAuth.addEventListener('click', () => {
    setAuthTab('login');
    authModal.classList.remove('hidden');
  });
  $('btn-close-auth').addEventListener('click', () => authModal.classList.add('hidden'));
  authModal.addEventListener('click', (e) => { if (e.target === authModal) authModal.classList.add('hidden'); });
  tabAuthLogin.addEventListener('click', () => setAuthTab('login'));
  tabAuthRegister.addEventListener('click', () => setAuthTab('register'));

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    btnAuthSubmit.disabled = true;
    try {
      if (authMode === 'register') {
        await BuraAuth.register({
          username: authUsernameInput.value,
          email: authEmailInput.value,
          password: authPasswordInput.value,
        });
        showToast('Аккаунт создан! Добро пожаловать!');
      } else {
        await BuraAuth.login({
          emailOrUsername: authEmailInput.value,
          password: authPasswordInput.value,
        });
        showToast('Вы вошли в аккаунт!');
      }
      authModal.classList.add('hidden');
      authForm.reset();
      await refreshUserAndLeaderboard();
    } catch (err) {
      showToast(err?.message || 'Ошибка авторизации', true);
    } finally {
      btnAuthSubmit.disabled = false;
    }
  });

  btnLogout.addEventListener('click', async () => {
    await BuraAuth.logout();
    showToast('Вы вышли из аккаунта');
    await refreshUserAndLeaderboard();
  });

  // Rules modal
  const openRules = () => rulesModal.classList.remove('hidden');
  const closeRules = () => rulesModal.classList.add('hidden');
  $('btn-rules-lobby').addEventListener('click', openRules);
  $('btn-rules-game').addEventListener('click', openRules);
  $('btn-close-rules').addEventListener('click', closeRules);
  rulesModal.addEventListener('click', (e) => { if (e.target === rulesModal) closeRules(); });

  // Initial load
  refreshUserAndLeaderboard();

  const roomFromUrl = new URLSearchParams(window.location.search).get('room');
  if (roomFromUrl) {
    joinCodeInput.value = roomFromUrl.toUpperCase();
    setTimeout(() => joinFriendRoom(roomFromUrl), 250);
  }
})();
