(() => {
  const { BuraGame, chooseBotAction, findWinningPairing } = window.BuraCore;
  const { AziGame, chooseAziBotAction } = window.AziCore;
  const { applyCardSprite, applyBackSprite, DECK_THEMES } = window.BuraDecks;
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
  const playDealSound = (n = 3) => { for (let i = 0; i < Math.min(n, 5); i++) playTone(260 + i * 35, 0.045, 'triangle', 0.05, i * 0.07); };
  const playThrowSound = () => { playTone(340, 0.06, 'triangle', 0.07); playTone(480, 0.05, 'sine', 0.04, 0.025); };
  const playWinSound = () => { playTone(523.25, 0.12, 'triangle', 0.08, 0); playTone(659.25, 0.14, 'triangle', 0.08, 0.09); playTone(783.99, 0.2, 'triangle', 0.09, 0.18); };
  const playLoseSound = () => { playTone(330, 0.14, 'sine', 0.07, 0); playTone(260, 0.2, 'sine', 0.07, 0.11); };

  function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }
  function escapeHtml(str) {
    return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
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

  const navPlay = $('nav-play');
  const navFriends = $('nav-friends');
  const navRatings = $('nav-ratings');
  const friendsBadge = $('friends-badge');
  const viewPlay = $('view-play');
  const viewFriends = $('view-friends');
  const viewRatings = $('view-ratings');

  const chooseGameBura = $('choose-game-bura');
  const chooseGameAzi = $('choose-game-azi');
  const buraSettingsBox = $('bura-settings-box');
  const aziSettingsBox = $('azi-settings-box');
  const showScoreGroup = $('show-score-group');

  const playerNameInput = $('player-name');
  const gameModeSelect = $('game-mode');
  const handSizeSelect = $('hand-size');
  const aziPlayersSelect = $('azi-players');
  const targetWinsSelect = $('target-wins');
  const showScoreSelect = $('show-score');
  const joinCodeInput = $('join-code-input');

  const dbModeBadge = $('db-mode-badge');
  const miniTabBura = $('mini-tab-bura');
  const miniTabAzi = $('mini-tab-azi');
  const miniLeaderboardList = $('mini-leaderboard-list');

  const ratingGameBura = $('rating-game-bura');
  const ratingGameAzi = $('rating-game-azi');
  const buraSortBar = $('bura-sort-bar');
  const fullLeaderboardList = $('full-leaderboard-list');

  // Friends & DM DOM
  const friendsAuthGate = $('friends-auth-gate');
  const friendsGrid = $('friends-grid');
  const friendSearchInput = $('friend-search-input');
  const friendSearchResults = $('friend-search-results');
  const friendRequestsSection = $('friend-requests-section');
  const friendRequestsList = $('friend-requests-list');
  const friendsListEl = $('friends-list');
  const dmHeaderTitle = $('dm-header-title');
  const dmInviteActions = $('dm-invite-actions');
  const dmMessagesEl = $('dm-messages');
  const dmForm = $('dm-form');
  const dmInput = $('dm-input');

  // Table DOM
  const roomCodeDisplay = $('room-code-display');
  const modePill = $('mode-pill');
  const buraScoreboard = $('bura-scoreboard');
  const aziScoreboard = $('azi-scoreboard');
  const aziPotDisplay = $('azi-pot-display');
  const aziTargetDisplay = $('azi-target-display');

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
  const seatLeftStats = $('seat-left-stats');
  const seatLeftHand = $('seat-left-hand');

  const seatRightZone = $('seat-right-zone');
  const seatRightAvatar = $('seat-right-avatar');
  const seatRightName = $('seat-right-name');
  const seatRightTurn = $('seat-right-turn');
  const seatRightStats = $('seat-right-stats');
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
  const btnAziCall = $('btn-azi-call');
  const btnAziRaise = $('btn-azi-raise');
  const btnAziFold = $('btn-azi-fold');

  const myHandEl = $('my-hand');
  const myNameEl = $('my-name');
  const myTeamBadge = $('my-team-badge');
  const myTurnTag = $('my-turn-tag');
  const myStatsLine = $('my-stats-line');

  const chatPanel = $('chat-panel');
  const chatMessages = $('chat-messages');
  const chatForm = $('chat-form');
  const chatInput = $('chat-input');

  const summaryModal = $('summary-modal');
  const summaryBadge = $('summary-badge');
  const summaryTitle = $('summary-title');
  const summaryMessage = $('summary-message');
  const summaryScores = $('summary-scores');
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

  // --- App State ---
  let currentUser = null;
  let authMode = 'login';
  let selectedGameType = 'bura'; // 'bura' | 'azi'
  let selectedDeckTheme = localStorage.getItem('bura_deck_theme') || 'classic';
  let miniRatingGame = 'bura';
  let fullRatingGame = 'bura';
  let buraRatingSort = 'rating';

  let activeFriend = null; // { id, username }
  let dmPollTimer = null;

  let netMode = null; // 'bot' | 'host' | 'guest'
  let activeGameType = 'bura'; // 'bura' | 'azi'
  let localGame = null;
  let peer = null;
  let guestConn = null;
  let hostConns = new Map();
  let lobbySeats = [];
  let currentRoomCode = null;
  let gameState = null;

  let selectedCardIds = [];
  let lastPhase = null;
  let lastDealSeq = 0;
  let lastPlaySeq = 0;
  let trickTimer = null;
  let botTimer = null;
  let rematchReady = new Set();
  let matchStatsRecorded = false;
  let buraCountThisMatch = 0;

  // Init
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

  function syncDeckPickerUI() {
    document.querySelectorAll('.deck-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.deck === selectedDeckTheme);
    });
  }
  syncDeckPickerUI();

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

  function getSelectedOptions(overrideGameType = null) {
    const gType = overrideGameType || selectedGameType;
    if (gType === 'azi') {
      return {
        gameType: 'azi',
        playerCount: Number(aziPlayersSelect.value) || 3,
        targetWins: Number(targetWinsSelect.value) || 3,
        deckTheme: selectedDeckTheme,
      };
    }
    return {
      gameType: 'bura',
      mode: gameModeSelect.value === '2v2' ? '2v2' : '1v1',
      handSize: Number(handSizeSelect.value) || 4,
      targetWins: Number(targetWinsSelect.value) || 3,
      showScore: showScoreSelect.value === 'true',
      deckTheme: selectedDeckTheme,
    };
  }

  function showScreen(name) {
    lobbyScreen.classList.toggle('active', name === 'lobby');
    gameScreen.classList.toggle('active', name === 'game');
  }

  function switchLobbyTab(tab) {
    navPlay.classList.toggle('active', tab === 'play');
    navFriends.classList.toggle('active', tab === 'friends');
    navRatings.classList.toggle('active', tab === 'ratings');
    viewPlay.classList.toggle('active', tab === 'play');
    viewFriends.classList.toggle('active', tab === 'friends');
    viewRatings.classList.toggle('active', tab === 'ratings');

    if (tab === 'friends') {
      refreshFriendsView();
      startDmPolling();
    } else {
      stopDmPolling();
    }
    if (tab === 'ratings') refreshFullLeaderboard();
  }

  // --- Auth & Leaderboards ---
  async function refreshUserAndLeaderboards() {
    try { currentUser = await BuraAuth.getCurrentUser(); } catch { currentUser = null; }

    if (currentUser) {
      userPill.classList.remove('hidden');
      btnOpenAuth.classList.add('hidden');
      userPillName.textContent = currentUser.username;
      userPillStats.textContent = `🃏${currentUser.wins || 0}/${currentUser.losses || 0} • 🔥${currentUser.azi_wins || 0}`;
      playerNameInput.value = currentUser.username;
      localStorage.setItem('bura_player_name', currentUser.username);
    } else {
      userPill.classList.add('hidden');
      btnOpenAuth.classList.remove('hidden');
    }

    await Promise.all([refreshMiniLeaderboard(), refreshFullLeaderboard(), refreshFriendsBadge()]);
  }

  function renderLeaderboardItems(container, list, gameType, sortBy = 'rating') {
    if (!list || list.length === 0) {
      container.innerHTML = '<div class="empty-state">Пока пусто. Зарегистрируйтесь и сыграйте матч!</div>';
      return;
    }
    container.innerHTML = '';
    list.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'lb-row';
      const rankClass = idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : '';
      if (gameType === 'azi') {
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}</div>
              <div class="lb-sub">Поражений: ${p.azi_losses || 0} • Игр: ${p.azi_games || 0}</div>
            </div>
          </div>
          <div class="lb-score">🔥 ${p.azi_wins || 0} побед</div>
        `;
      } else {
        const primary =
          sortBy === 'wins'
            ? `🏆 ${p.wins} побед`
            : sortBy === 'total_points'
            ? `⭐ ${p.total_points} очк.`
            : `⚡ ${p.rating} рейт.`;
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}</div>
              <div class="lb-sub">Побед: ${p.wins} • Поражений: ${p.losses} • Очков: ${p.total_points}</div>
            </div>
          </div>
          <div class="lb-score">${primary}</div>
        `;
      }
      container.appendChild(row);
    });
  }

  async function refreshMiniLeaderboard() {
    try {
      const list = miniRatingGame === 'azi'
        ? await BuraAuth.getAziLeaderboard(10)
        : await BuraAuth.getBuraLeaderboard('rating', 10);
      renderLeaderboardItems(miniLeaderboardList, list, miniRatingGame, 'rating');
    } catch (err) {
      miniLeaderboardList.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
  }

  async function refreshFullLeaderboard() {
    buraSortBar.classList.toggle('hidden', fullRatingGame !== 'bura');
    try {
      const list = fullRatingGame === 'azi'
        ? await BuraAuth.getAziLeaderboard(30)
        : await BuraAuth.getBuraLeaderboard(buraRatingSort, 30);
      renderLeaderboardItems(fullLeaderboardList, list, fullRatingGame, buraRatingSort);
    } catch (err) {
      fullLeaderboardList.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
  }

  // --- Friends & DM Chat ---
  async function refreshFriendsBadge() {
    if (!currentUser || !BuraAuth.isCloud) {
      friendsBadge.classList.add('hidden');
      return;
    }
    try {
      const { incoming } = await BuraAuth.getFriendships();
      if (incoming.length > 0) {
        friendsBadge.textContent = String(incoming.length);
        friendsBadge.classList.remove('hidden');
      } else {
        friendsBadge.classList.add('hidden');
      }
    } catch {}
  }

  async function refreshFriendsView() {
    const loggedIn = Boolean(currentUser && BuraAuth.isCloud);
    friendsAuthGate.classList.toggle('hidden', loggedIn);
    friendsGrid.classList.toggle('hidden', !loggedIn);
    if (!loggedIn) return;

    try {
      const { accepted, incoming } = await BuraAuth.getFriendships();
      if (incoming.length > 0) {
        friendsBadge.textContent = String(incoming.length);
        friendsBadge.classList.remove('hidden');
        friendRequestsSection.classList.remove('hidden');
        friendRequestsList.innerHTML = '';
        for (const req of incoming) {
          const row = document.createElement('div');
          row.className = 'friend-row';
          row.innerHTML = `
            <div>
              <div class="lb-name">${escapeHtml(req.username)}</div>
              <div class="lb-sub">Хочет добавить вас в друзья</div>
            </div>
            <div class="friend-actions">
              <button class="btn btn-success btn-xs btn-accept" type="button">Принять</button>
              <button class="btn btn-ghost btn-xs btn-decline" type="button">✕</button>
            </div>
          `;
          row.querySelector('.btn-accept').addEventListener('click', async () => {
            await BuraAuth.acceptFriendRequest(req.friendshipId);
            showToast(`${req.username} теперь в друзьях!`);
            refreshFriendsView();
          });
          row.querySelector('.btn-decline').addEventListener('click', async () => {
            await BuraAuth.removeFriend(req.friendshipId);
            refreshFriendsView();
          });
          friendRequestsList.appendChild(row);
        }
      } else {
        friendsBadge.classList.add('hidden');
        friendRequestsSection.classList.add('hidden');
      }

      if (accepted.length === 0) {
        friendsListEl.innerHTML = '<div class="empty-state">У вас пока нет друзей. Найдите кента по нику выше!</div>';
      } else {
        friendsListEl.innerHTML = '';
        for (const fr of accepted) {
          const row = document.createElement('div');
          row.className = `friend-row${activeFriend && activeFriend.id === fr.id ? ' active' : ''}`;
          row.innerHTML = `
            <div>
              <div class="lb-name">👤 ${escapeHtml(fr.username)}</div>
              <div class="lb-sub">Бура: ${fr.wins || 0}W/${fr.losses || 0}L • Ази: ${fr.azi_wins || 0}W</div>
            </div>
            <div class="friend-actions">
              <button class="btn btn-primary btn-xs btn-open-dm" type="button">Чат</button>
              <button class="btn btn-ghost btn-xs btn-del-fr" type="button" title="Удалить">✕</button>
            </div>
          `;
          row.addEventListener('click', (e) => {
            if (e.target.closest('.btn-del-fr')) return;
            openDmWithFriend(fr);
          });
          row.querySelector('.btn-del-fr').addEventListener('click', async (e) => {
            e.stopPropagation();
            await BuraAuth.removeFriend(fr.friendshipId);
            if (activeFriend && activeFriend.id === fr.id) activeFriend = null;
            refreshFriendsView();
          });
          friendsListEl.appendChild(row);
        }
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function openDmWithFriend(friend) {
    activeFriend = friend;
    dmHeaderTitle.textContent = `💬 Чат: ${friend.username}`;
    dmInviteActions.classList.remove('hidden');
    dmForm.classList.remove('hidden');
    refreshFriendsView();
    await loadDmMessages();
  }

  async function loadDmMessages() {
    if (!activeFriend || !currentUser) return;
    try {
      const msgs = await BuraAuth.getDirectMessages(activeFriend.id);
      if (msgs.length === 0) {
        dmMessagesEl.innerHTML = `<div class="empty-state">Напишите ${escapeHtml(activeFriend.username)} или позовите его в игру!</div>`;
        return;
      }
      dmMessagesEl.innerHTML = '';
      for (const m of msgs) {
        const isMe = m.sender_id === currentUser.id;
        const b = document.createElement('div');
        b.className = `dm-bubble${isMe ? ' me' : ''}`;
        let html = `<div>${escapeHtml(m.content)}</div>`;
        if (m.invite_code) {
          const gLabel = m.invite_game === 'azi' ? '🔥 Ази' : '🃏 Бура';
          html += `
            <div class="dm-invite-card">
              <span>${gLabel} • Код: <strong>${escapeHtml(m.invite_code)}</strong></span>
              <button class="btn btn-gold btn-xs btn-join-invite" type="button">Войти</button>
            </div>
          `;
        }
        b.innerHTML = html;
        const joinBtn = b.querySelector('.btn-join-invite');
        if (joinBtn) {
          joinBtn.addEventListener('click', () => joinFriendRoom(m.invite_code));
        }
        dmMessagesEl.appendChild(b);
      }
      dmMessagesEl.scrollTop = dmMessagesEl.scrollHeight;
    } catch {}
  }

  function startDmPolling() {
    stopDmPolling();
    dmPollTimer = setInterval(() => {
      if (activeFriend) loadDmMessages();
      refreshFriendsBadge();
    }, 4000);
  }

  function stopDmPolling() {
    if (dmPollTimer) { clearInterval(dmPollTimer); dmPollTimer = null; }
  }

  async function inviteFriendToGame(gameType) {
    if (!activeFriend) return;
    const code = createFriendRoom(gameType);
    if (!code) return;
    const label = gameType === 'azi' ? 'Ази (27 карт)' : 'Буру';
    try {
      await BuraAuth.sendDirectMessage(
        activeFriend.id,
        `Погнали в ${label}! Заходи в комнату ${code}`,
        { inviteCode: code, inviteGame: gameType }
      );
      showToast(`Приглашение отправлено другу ${activeFriend.username}!`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // --- Network & Game Session ---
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
    if (guestConn && guestConn.open) { try { guestConn.send({ type: 'leave' }); } catch {} }
    for (const c of hostConns.values()) { if (c.open) { try { c.send({ type: 'leave' }); } catch {} } }
    cleanupNetwork();
    chatMessages.innerHTML = '';
    summaryModal.classList.add('hidden');
    waitingOverlay.classList.add('hidden');
    showScreen('lobby');
    refreshUserAndLeaderboards();
    if (toastMsg) showToast(toastMsg, isError);
  }

  function syncAuthoritativeState() {
    if (!localGame) return;
    gameState = localGame.getStateForPlayer(0);
    renderGame();

    if (netMode === 'host') {
      for (const [seatIdx, c] of hostConns.entries()) {
        if (c && c.open) {
          c.send({ type: 'game_state', roomCode: currentRoomCode, state: localGame.getStateForPlayer(seatIdx) });
        }
      }
    }
  }

  function broadcastLobbyRoster() {
    renderWaitingRoster();
    for (const c of hostConns.values()) {
      if (c && c.open) c.send({ type: 'waiting_roster', roster: lobbySeats, roomCode: currentRoomCode });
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
    const isPlayablePhase = activeGameType === 'azi'
      ? (g.phase === 'bidding' || g.phase === 'play')
      : (g.phase === 'attack' || g.phase === 'defend');
    if (!isPlayablePhase) return;

    const activePlayer = g.players[g.turnSeatIdx];
    if (!activePlayer || !activePlayer.isBot) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (!localGame) return;
      const seatIdx = localGame.turnSeatIdx;
      if (!localGame.players[seatIdx]?.isBot) return;
      try {
        if (activeGameType === 'azi') {
          const dec = chooseAziBotAction(localGame, seatIdx);
          if (!dec) return;
          if (dec.action === 'bid') localGame.bid(seatIdx, dec.bidAction);
          else if (dec.action === 'play_card') {
            localGame.playCard(seatIdx, dec.cardId);
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          }
        } else {
          const dec = chooseBotAction(localGame, seatIdx);
          if (!dec) return;
          if (dec.action === 'declare_bura') localGame.declareBura(seatIdx);
          else if (dec.action === 'declare_31') localGame.declareThirtyOne(seatIdx);
          else if (dec.action === 'attack') localGame.attack(seatIdx, dec.cardIds);
          else if (dec.action === 'defend') {
            localGame.defend(seatIdx, dec.cardIds, dec.mode);
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          }
        }
        syncAuthoritativeState();
        maybeScheduleBotTurn();
      } catch (err) { console.error(err); }
    }, 700);
  }

  function handleAuthoritativeAction(seatIdx, msg) {
    if (!localGame) return;
    try {
      if (activeGameType === 'azi') {
        switch (msg.type) {
          case 'azi_bid':
            localGame.bid(seatIdx, msg.bidAction);
            syncAuthoritativeState();
            maybeScheduleBotTurn();
            break;
          case 'azi_play':
            localGame.playCard(seatIdx, msg.cardId);
            syncAuthoritativeState();
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
            else maybeScheduleBotTurn();
            break;
          case 'next_round':
            if (localGame.phase !== 'round_over') return;
            localGame.nextRound();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
            break;
          case 'rematch':
            handleRematch(seatIdx);
            break;
        }
      } else {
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
            handleRematch(seatIdx);
            break;
        }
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

  function handleRematch(seatIdx) {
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
        for (const c of hostConns.values()) if (c.open) c.send({ type: 'rematch_waiting', text: txt });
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

  // --- Start Bot Game (Bura or Azi) ---
  function startBotGame() {
    cleanupNetwork();
    netMode = 'bot';
    const opts = getSelectedOptions();
    activeGameType = opts.gameType;
    currentRoomCode = 'БОТ';
    chatMessages.innerHTML = '';

    localGame = activeGameType === 'azi' ? new AziGame(opts) : new BuraGame(opts);
    localGame.setPlayer(0, { id: 'me', name: getPlayerName(), isBot: false });
    const botNames = ['Бот Азамат', 'Бот Мастер', 'Бот Тимур'];
    for (let i = 1; i < localGame.playerCount; i++) {
      const label = activeGameType === 'bura' && opts.mode === '2v2' && i === 2 ? 'Напарник Бот' : botNames[(i - 1) % botNames.length];
      localGame.setPlayer(i, { id: `bot${i}`, name: label, isBot: true });
    }
    localGame.startMatch();
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  // --- Create P2P Friend Room (Bura or Azi) ---
  function createFriendRoom(overrideGameType = null) {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить PeerJS. Проверьте интернет или играйте с Ботом.', true);
      return null;
    }

    cleanupNetwork();
    stopDmPolling();
    netMode = 'host';
    const opts = getSelectedOptions(overrideGameType);
    activeGameType = opts.gameType;
    currentRoomCode = generateRoomCode();
    chatMessages.innerHTML = '';

    localGame = activeGameType === 'azi' ? new AziGame(opts) : new BuraGame(opts);
    const totalSeats = localGame.playerCount;
    lobbySeats = [];
    for (let i = 0; i < totalSeats; i++) {
      const isHost = i === 0;
      lobbySeats.push({
        seatIdx: i,
        teamIdx: activeGameType === 'bura' && opts.mode === '2v2' ? i % 2 : null,
        name: isHost ? getPlayerName() : 'Ожидание…',
        connected: isHost,
        isBot: false,
      });
      localGame.setPlayer(i, { id: isHost ? 'host' : null, name: isHost ? getPlayerName() : `Игрок ${i + 1}`, isBot: false });
    }

    waitingTitle.textContent = activeGameType === 'azi'
      ? `Комната АЗИ (${totalSeats} игрока) — ждём друзей`
      : (opts.mode === '2v2' ? 'Комната БУРА 2×2 — ждём друзей' : 'Комната БУРА 1×1 — ждём друга');
    waitingSubtitle.textContent = 'Отправьте код комнаты или ссылку друзьям:';
    btnStartWithBots.classList.toggle('hidden', totalSeats <= 2);

    gameState = localGame.getStateForPlayer(0);
    renderGame();
    renderWaitingRoster();

    peer = new window.Peer(ROOM_PREFIX + currentRoomCode, PEER_CONFIG);
    peer.on('open', () => showToast(`Комната ${currentRoomCode} создана!`));

    peer.on('connection', (incoming) => {
      if (localGame.phase !== 'waiting') {
        incoming.on('open', () => { incoming.send({ type: 'error', message: 'Игра уже идёт' }); setTimeout(() => incoming.close(), 300); });
        return;
      }
      const emptySeat = lobbySeats.find((s) => !s.connected);
      if (!emptySeat) {
        incoming.on('open', () => { incoming.send({ type: 'error', message: 'Комната заполнена' }); setTimeout(() => incoming.close(), 300); });
        return;
      }
      const seatIdx = emptySeat.seatIdx;
      hostConns.set(seatIdx, incoming);
      emptySeat.connected = true;

      incoming.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'hello') {
          const gName = String(data.name || 'Друг').trim().slice(0, 20) || 'Друг';
          emptySeat.name = gName;
          localGame.setPlayer(seatIdx, { id: `guest_${seatIdx}`, name: gName, isBot: false });
          showToast(`${gName} зашёл за стол!`);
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
          for (const c of hostConns.values()) if (c.open) c.send({ type: 'chat', fromName, text, senderSeat: seatIdx });
        } else if (data.type === 'leave') {
          handleGuestDisconnect(seatIdx);
        } else {
          handleAuthoritativeAction(seatIdx, data);
        }
      });
      incoming.on('close', () => handleGuestDisconnect(seatIdx));
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') createFriendRoom(overrideGameType);
      else showToast(`Ошибка сети: ${err.type || err.message}`, true);
    });

    return currentRoomCode;
  }

  function handleGuestDisconnect(seatIdx) {
    if (netMode !== 'host' || !localGame || !hostConns.has(seatIdx)) return;
    hostConns.delete(seatIdx);
    if (localGame.phase === 'waiting') {
      const slot = lobbySeats.find((s) => s.seatIdx === seatIdx);
      if (slot) { slot.connected = false; slot.name = 'Ожидание…'; }
      broadcastLobbyRoster();
      showToast('Игрок вышел из комнаты');
    } else if (localGame.playerCount > 2) {
      localGame.players[seatIdx].isBot = true;
      localGame.players[seatIdx].name += ' (Бот)';
      showToast('Игрок отключился — его заменил Бот');
      syncAuthoritativeState();
      maybeScheduleBotTurn();
    } else {
      leaveToLobby('Соперник покинул стол', true);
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

  function joinFriendRoom(rawCode) {
    if (typeof window.Peer === 'undefined') {
      showToast('Не удалось загрузить PeerJS. Проверьте интернет.', true);
      return;
    }
    const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { showToast('Введите 5-значный код комнаты', true); return; }

    cleanupNetwork();
    stopDmPolling();
    netMode = 'guest';
    currentRoomCode = code;
    chatMessages.innerHTML = '';

    showScreen('game');
    roomCodeDisplay.textContent = code;
    waitingCodeText.textContent = code;
    waitingTitle.textContent = `Подключение к комнате ${code}…`;
    waitingSubtitle.textContent = 'Устанавливаем P2P-соединение…';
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
          activeGameType = gameState.gameType === 'azi' ? 'azi' : 'bura';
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
      guestConn.on('close', () => { clearTimeout(connectTimeout); if (netMode === 'guest') leaveToLobby('Соединение разорвано', true); });
    });

    peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      if (err.type === 'peer-unavailable') leaveToLobby(`Комната ${code} не найдена!`, true);
      else leaveToLobby(`Ошибка подключения: ${err.type || err.message}`, true);
    });
  }

  function renderWaitingRoster() {
    waitingPlayersList.innerHTML = '';
    for (const s of lobbySeats) {
      const row = document.createElement('div');
      row.className = 'waiting-player-row';
      const teamLabel = s.teamIdx !== null && s.teamIdx !== undefined
        ? (s.teamIdx === 0 ? '<span class="team-badge team-a">Команда А</span>' : '<span class="team-badge team-b">Команда Б</span>')
        : '';
      row.innerHTML = `<span>${escapeHtml(s.name)}</span><span>${teamLabel} ${s.connected ? '✅' : '⏳'}</span>`;
      waitingPlayersList.appendChild(row);
    }
  }

  // --- Card Rendering (with custom Deck Themes!) ---
  const isRedSuit = (suit) => suit === 'hearts' || suit === 'diamonds';
  const currentDeckTheme = () => gameState?.options?.deckTheme || selectedDeckTheme || 'classic';

  function createCardElement(card, { trumpSuit = null, selectable = false, selectedOrder = 0, showPoints = true, dealDelayMs = null, throwAnim = false, illegal = false, onClick = null } = {}) {
    const el = document.createElement('div');
    el.className = 'card';
    if (isRedSuit(card.suit)) el.classList.add('red');
    if (trumpSuit && card.suit === trumpSuit) el.classList.add('trump-card-glow');
    if (selectedOrder > 0) el.classList.add('selected');
    if (illegal) el.classList.add('azi-illegal');
    if (dealDelayMs !== null) { el.classList.add('card-deal-anim'); el.style.animationDelay = `${dealDelayMs}ms`; }
    if (throwAnim) el.classList.add('card-throw-anim');

    const themeId = currentDeckTheme();
    const usedSprite = applyCardSprite(el, themeId, card);

    const rankText = RANK_LABELS[card.rank] || card.rank;
    const suitSym = SUIT_SYMBOLS[card.suit] || '';

    el.innerHTML = `
      ${selectedOrder > 0 ? `<span class="card-order-badge">${selectedOrder}</span>` : ''}
      ${!usedSprite ? `
        <div class="card-corner"><span class="card-rank">${rankText}</span><span class="card-suit-sm">${suitSym}</span></div>
        <div class="card-center-suit">${suitSym}</div>
        <div class="card-corner bottom"><span class="card-rank">${rankText}</span><span class="card-suit-sm">${suitSym}</span></div>
      ` : ''}
      ${showPoints && card.points > 0 ? `<span class="card-pts-tag">+${card.points}</span>` : ''}
    `;

    if (selectable && !illegal) {
      el.addEventListener('click', () => (onClick ? onClick(card) : handleBuraCardClick(card)));
    }
    return el;
  }

  function createCardBackElement({ dealDelayMs = null, throwAnim = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card-back';
    applyBackSprite(el, currentDeckTheme());
    if (dealDelayMs !== null) { el.classList.add('card-deal-anim'); el.style.animationDelay = `${dealDelayMs}ms`; }
    if (throwAnim) el.classList.add('card-throw-anim');
    return el;
  }

  function handleBuraCardClick(card) {
    if (!gameState || !gameState.isMyTurn) return;
    const idx = selectedCardIds.indexOf(card.id);
    if (gameState.phase === 'attack') {
      if (idx !== -1) selectedCardIds.splice(idx, 1);
      else {
        const firstCard = gameState.me.hand.find((c) => c.id === selectedCardIds[0]);
        if (firstCard && firstCard.suit !== card.suit) selectedCardIds = [];
        selectedCardIds.push(card.id);
      }
      playTone(430, 0.04, 'sine', 0.04);
      renderBuraHandAndActions(false);
    } else if (gameState.phase === 'defend') {
      const needed = gameState.table.attackCount;
      if (idx !== -1) selectedCardIds.splice(idx, 1);
      else {
        if (selectedCardIds.length >= needed) selectedCardIds.shift();
        selectedCardIds.push(card.id);
      }
      playTone(430, 0.04, 'sine', 0.04);
      renderBuraHandAndActions(false);
    }
  }

  function renderBuraHandAndActions(animateDeal = false) {
    const hand = gameState.me.hand || [];
    const handIdSet = new Set(hand.map((c) => c.id));
    selectedCardIds = selectedCardIds.filter((id) => handIdSet.has(id));

    myHandEl.innerHTML = '';
    const canSelect = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');
    hand.forEach((card, i) => {
      const selIdx = selectedCardIds.indexOf(card.id);
      myHandEl.appendChild(createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canSelect,
        selectedOrder: selIdx !== -1 ? selIdx + 1 : 0,
        dealDelayMs: animateDeal ? i * 80 : null,
      }));
    });

    const isAttack = gameState.phase === 'attack' && gameState.isMyTurn;
    const isDefend = gameState.phase === 'defend' && gameState.isMyTurn;

    btnAttack.classList.toggle('hidden', !isAttack);
    btnBeat.classList.toggle('hidden', !isDefend);
    btnDiscard.classList.toggle('hidden', !isDefend);
    btnDeclare31.classList.toggle('hidden', !gameState.me.canDeclareThirtyOne);
    btnDeclareBura.classList.toggle('hidden', !gameState.me.canDeclareBura);
    btnAziCall.classList.add('hidden');
    btnAziRaise.classList.add('hidden');
    btnAziFold.classList.add('hidden');

    const selectedCards = selectedCardIds.map((id) => hand.find((c) => c.id === id)).filter(Boolean);
    if (isAttack) {
      btnAttack.disabled = selectedCards.length < 1;
      btnAttack.textContent = selectedCards.length > 0 ? `Пойти (${selectedCards.length})` : 'Выберите карты для хода';
    }
    if (isDefend) {
      const needed = gameState.table.attackCount;
      const exactCount = selectedCards.length === needed;
      const beats = exactCount && Boolean(findWinningPairing(selectedCards, gameState.table.currentWinningCards, gameState.trumpSuit));
      const partnerWinning = gameState.options.mode === '2v2' && gameState.table.currentWinningTeam === gameState.myTeamIdx;

      btnBeat.disabled = !beats;
      btnBeat.textContent = beats ? '✓ Побить и забрать' : 'Побить';
      btnDiscard.disabled = !exactCount;
      btnDiscard.textContent = !exactCount
        ? `Выберите ${needed} карт(ы)`
        : partnerWinning
        ? `🤝 Дать очки напарнику (${needed})`
        : `🙈 Скинуть втёмную (${needed})`;
    }
  }

  function renderAziHandAndActions(animateDeal = false) {
    const hand = gameState.me.hand || [];
    const legalSet = new Set(gameState.me.legalCardIds || []);
    const canPlay = gameState.phase === 'play' && gameState.isMyTurn && !gameState.me.folded;

    myHandEl.innerHTML = '';
    hand.forEach((card, i) => {
      const isLegal = !canPlay || legalSet.has(card.id);
      myHandEl.appendChild(createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canPlay,
        illegal: canPlay && !isLegal,
        showPoints: false,
        dealDelayMs: animateDeal ? i * 80 : null,
        onClick: (c) => dispatchMyAction({ type: 'azi_play', cardId: c.id }),
      }));
    });

    btnAttack.classList.add('hidden');
    btnBeat.classList.add('hidden');
    btnDiscard.classList.add('hidden');
    btnDeclare31.classList.add('hidden');
    btnDeclareBura.classList.add('hidden');

    const isBidding = gameState.phase === 'bidding' && gameState.isMyTurn;
    btnAziCall.classList.toggle('hidden', !isBidding);
    btnAziRaise.classList.toggle('hidden', !isBidding);
    btnAziFold.classList.toggle('hidden', !isBidding);
    if (isBidding) {
      const callAmt = gameState.me.callAmount || 0;
      btnAziCall.textContent = callAmt > 0 ? `✓ Уравнять (+${callAmt})` : '✓ Играю';
      btnAziRaise.disabled = gameState.me.chips < callAmt + 50;
    }
  }

  function renderSeatGeneric(seat, els, { isBura2v2 = false, isAzi = false, animateDeal = false }) {
    els.avatarEl.textContent = seat.isBot ? '🤖' : '👤';
    els.nameEl.textContent = seat.name;
    els.turnEl.classList.toggle('hidden', !seat.isTurn);

    if (els.teamEl) {
      if (isBura2v2) {
        const isPartner = seat.teamIdx === gameState.myTeamIdx;
        els.teamEl.textContent = isPartner ? 'Напарник (Ком. А)' : 'Команда Б';
        els.teamEl.className = `team-badge ${isPartner ? 'team-a' : 'team-b'}`;
      } else if (isAzi && seat.folded) {
        els.teamEl.textContent = 'Пас';
        els.teamEl.className = 'team-badge team-b';
      } else {
        els.teamEl.textContent = '';
        els.teamEl.className = 'team-badge hidden';
      }
    }

    if (els.statsEl) {
      if (isAzi) {
        els.statsEl.innerHTML = `Взяток: <strong>${seat.tricksWon}/2</strong> • Побед: <strong>${seat.wins}</strong> • ${seat.chips}🪙`;
      } else {
        const team = gameState.teams[seat.teamIdx];
        const scoreTxt = team.score !== null ? ` • Очки: ${team.score}` : '';
        els.statsEl.innerHTML = `Взятки: <strong>${team.tricksCount}</strong> карт${scoreTxt}`;
      }
    }

    els.handEl.innerHTML = '';
    if (seat.hand) {
      seat.hand.forEach((c, i) => {
        els.handEl.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false, dealDelayMs: animateDeal ? i * 70 : null }));
      });
    } else {
      for (let i = 0; i < seat.handCount; i++) {
        els.handEl.appendChild(createCardBackElement({ dealDelayMs: animateDeal ? i * 70 : null }));
      }
    }
  }

  function renderGame() {
    if (!gameState) return;
    showScreen('game');

    const isAzi = gameState.gameType === 'azi';
    const isBura2v2 = !isAzi && gameState.options.mode === '2v2';
    const animateDeal = gameState.dealSeq > lastDealSeq && gameState.phase !== 'waiting';
    if (animateDeal) { lastDealSeq = gameState.dealSeq; playDealSound(isAzi ? 3 : gameState.options.handSize); }
    const animateThrow = gameState.table.lastPlaySeq > lastPlaySeq;
    if (animateThrow) { lastPlaySeq = gameState.table.lastPlaySeq; playThrowSound(); }

    roomCodeDisplay.textContent = currentRoomCode || '-----';
    waitingCodeText.textContent = currentRoomCode || '-----';
    const deckName = DECK_THEMES[currentDeckTheme()]?.name || 'Классика';
    modePill.textContent = isAzi
      ? `АЗИ • ${gameState.options.playerCount} игр. • ${deckName}`
      : `БУРА ${isBura2v2 ? '2×2' : '1×1'} • ${gameState.options.handSize} карт • ${deckName}`;

    waitingOverlay.classList.toggle('hidden', gameState.phase !== 'waiting');
    chatPanel.classList.toggle('hidden', netMode === 'bot');
    buraScoreboard.classList.toggle('hidden', isAzi);
    aziScoreboard.classList.toggle('hidden', !isAzi);

    // Update deck back sprite
    deckBackEl.className = 'card-back deck-back';
    deckBackEl.style.backgroundImage = '';
    applyBackSprite(deckBackEl, currentDeckTheme());

    if (isAzi) {
      aziPotDisplay.textContent = gameState.pot;
      aziTargetDisplay.textContent = `(до ${gameState.options.targetWins} побед)`;
    } else {
      const myTeam = gameState.teams[gameState.myTeamIdx];
      const oppTeam = gameState.teams[1 - gameState.myTeamIdx];
      scoreTeam0Name.textContent = myTeam.name;
      scoreTeam0Wins.textContent = myTeam.wins;
      scoreTeam1Wins.textContent = oppTeam.wins;
      scoreTeam1Name.textContent = oppTeam.name;
      scoreTarget.textContent = `(до ${gameState.options.targetWins})`;
    }

    // Seat mapping (2, 3, or 4 players!)
    const seats = gameState.seats;
    const n = seats.length;
    if (n === 2) {
      seatLeftZone.classList.add('hidden');
      seatRightZone.classList.add('hidden');
      renderSeatGeneric(seats[(gameState.mySeatIdx + 1) % 2], { avatarEl: seatTopAvatar, nameEl: seatTopName, turnEl: seatTopTurn, handEl: seatTopHand, statsEl: seatTopStats, teamEl: seatTopTeam }, { isAzi, animateDeal });
    } else if (n === 3) {
      seatLeftZone.classList.remove('hidden');
      seatRightZone.classList.remove('hidden');
      seatTopHand.innerHTML = '';
      seatTopName.textContent = 'Стол АЗИ (3 игрока)';
      seatTopStats.textContent = gameState.isAziCarryover ? '🔥 Переигровка АЗИ!' : 'Возьми 2 взятки!';
      seatTopTurn.classList.add('hidden');
      seatTopTeam.classList.add('hidden');
      renderSeatGeneric(seats[(gameState.mySeatIdx + 1) % 3], { avatarEl: seatLeftAvatar, nameEl: seatLeftName, turnEl: seatLeftTurn, handEl: seatLeftHand, statsEl: seatLeftStats }, { isAzi, animateDeal });
      renderSeatGeneric(seats[(gameState.mySeatIdx + 2) % 3], { avatarEl: seatRightAvatar, nameEl: seatRightName, turnEl: seatRightTurn, handEl: seatRightHand, statsEl: seatRightStats }, { isAzi, animateDeal });
    } else {
      seatLeftZone.classList.remove('hidden');
      seatRightZone.classList.remove('hidden');
      renderSeatGeneric(seats[(gameState.mySeatIdx + 1) % 4], { avatarEl: seatLeftAvatar, nameEl: seatLeftName, turnEl: seatLeftTurn, handEl: seatLeftHand, statsEl: seatLeftStats }, { isBura2v2, isAzi, animateDeal });
      renderSeatGeneric(seats[(gameState.mySeatIdx + 2) % 4], { avatarEl: seatTopAvatar, nameEl: seatTopName, turnEl: seatTopTurn, handEl: seatTopHand, statsEl: seatTopStats, teamEl: seatTopTeam }, { isBura2v2, isAzi, animateDeal });
      renderSeatGeneric(seats[(gameState.mySeatIdx + 3) % 4], { avatarEl: seatRightAvatar, nameEl: seatRightName, turnEl: seatRightTurn, handEl: seatRightHand, statsEl: seatRightStats }, { isBura2v2, isAzi, animateDeal });
    }

    // My info
    myNameEl.textContent = gameState.me.name;
    myTeamBadge.classList.toggle('hidden', !isBura2v2);
    myTurnTag.classList.toggle('hidden', !gameState.isMyTurn);
    if (isAzi) {
      myStatsLine.innerHTML = `Взяток: <strong>${gameState.me.tricksWon}/2</strong> • Побед: <strong>${gameState.me.wins}</strong> • Фишки: <strong>${gameState.me.chips}🪙</strong>`;
    } else {
      const myTeam = gameState.teams[gameState.myTeamIdx];
      myStatsLine.innerHTML = `Взятки: <strong>${myTeam.tricksCount}</strong> карт • Очки: <strong>${gameState.me.score !== null ? gameState.me.score : 'скрыто'}</strong>`;
    }

    // Deck & Trump
    deckCountEl.textContent = isAzi ? '27' : gameState.deckCount;
    deckBackEl.classList.toggle('empty', !isAzi && gameState.deckCount === 0);
    trumpCardSlot.innerHTML = '';
    if (gameState.trumpCard) {
      trumpCardSlot.appendChild(createCardElement(gameState.trumpCard, { showPoints: false }));
    }
    if (gameState.trumpSuit) {
      trumpSuitBadge.textContent = SUIT_SYMBOLS[gameState.trumpSuit];
      trumpSuitBadge.className = `trump-suit-badge ${isRedSuit(gameState.trumpSuit) ? 'suit-red' : 'suit-black'}`;
    }

    // Status Banner & Table Cards
    const activePlayer = seats[gameState.turnSeatIdx];
    statusBanner.classList.toggle('my-turn', gameState.isMyTurn);
    tableCardsEl.innerHTML = '';

    if (isAzi) {
      if (gameState.phase === 'waiting') statusBanner.textContent = 'Ожидание подключения игроков…';
      else if (gameState.phase === 'bidding') statusBanner.textContent = gameState.isMyTurn ? 'Торги: нажмите «Играю», «Повысить» или «Пас»' : `Торги: думает ${activePlayer.name}…`;
      else if (gameState.phase === 'play') statusBanner.textContent = gameState.isMyTurn ? 'Ваш ход в Ази: кликните по доступной карте' : `Ходит ${activePlayer.name}…`;
      else if (gameState.phase === 'trick_result') statusBanner.textContent = `Взятку забирает ${seats[gameState.table.trickWinnerSeat].name}!`;
      else statusBanner.textContent = 'Раунд завершён';

      (gameState.table.plays || []).forEach((p, idx) => {
        const isNewest = animateThrow && idx === gameState.table.plays.length - 1;
        const group = document.createElement('div');
        group.className = `play-group${gameState.table.trickWinnerSeat === p.seatIdx ? ' winning-play' : ''}`;
        group.innerHTML = `<div class="play-group-label">${escapeHtml(p.playerName)}</div>`;
        const cw = document.createElement('div');
        cw.className = 'play-group-cards';
        cw.appendChild(createCardElement(p.card, { trumpSuit: gameState.trumpSuit, showPoints: false, throwAnim: isNewest }));
        group.appendChild(cw);
        tableCardsEl.appendChild(group);
      });

      if (gameState.phase === 'trick_result') {
        const iWon = gameState.table.trickWinnerSeat === gameState.mySeatIdx;
        trickOutcomeEl.textContent = iWon ? 'Вы забрали взятку!' : `Взятку забрал ${seats[gameState.table.trickWinnerSeat].name}`;
        trickOutcomeEl.className = `trick-outcome ${iWon ? 'win' : 'lose'}`;
      } else trickOutcomeEl.classList.add('hidden');
    } else {
      if (gameState.phase === 'waiting') statusBanner.textContent = 'Ожидание подключения игроков…';
      else if (gameState.phase === 'attack') statusBanner.textContent = gameState.isMyTurn ? `Ваш ход: выберите от 1 до ${gameState.options.handSize} карт одной масти` : `Ходит ${activePlayer.name}…`;
      else if (gameState.phase === 'defend') statusBanner.textContent = gameState.isMyTurn ? `Ваш ответ: выберите ${gameState.table.attackCount} карт(ы) — побить или скинуть втёмную` : `Отвечает ${activePlayer.name}…`;
      else if (gameState.phase === 'trick_result') statusBanner.textContent = `Взятку забирает ${seats[gameState.table.trickWinnerSeat].name}!`;
      else statusBanner.textContent = 'Партия завершена';

      (gameState.table.plays || []).forEach((play, idx) => {
        const isNewest = animateThrow && idx === gameState.table.plays.length - 1;
        const isWinning = play.seatIdx === gameState.table.currentWinningSeat;
        const group = document.createElement('div');
        group.className = `play-group${isWinning ? ' winning-play' : ''}`;
        const modeTag = play.mode === 'attack' ? 'Ход' : play.mode === 'beat' ? 'Побил ✓' : 'Скинул втёмную';
        group.innerHTML = `<div class="play-group-label">${escapeHtml(play.playerName)} • ${modeTag}</div>`;
        const cw = document.createElement('div');
        cw.className = 'play-group-cards';
        if (play.cards) {
          play.cards.forEach((c) => cw.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, throwAnim: isNewest })));
        } else {
          for (let i = 0; i < play.count; i++) cw.appendChild(createCardBackElement({ throwAnim: isNewest }));
        }
        group.appendChild(cw);
        tableCardsEl.appendChild(group);
      });

      if (gameState.phase === 'trick_result') {
        const myTeamWon = gameState.table.trickWinnerTeam === gameState.myTeamIdx;
        const ptsText = gameState.table.trickPoints !== null ? ` (+${gameState.table.trickPoints} очк.)` : '';
        trickOutcomeEl.textContent = myTeamWon ? `Ваша команда забирает взятку${ptsText}` : `Взятку забрали соперники${ptsText}`;
        trickOutcomeEl.className = `trick-outcome ${myTeamWon ? 'win' : 'lose'}`;
      } else trickOutcomeEl.classList.add('hidden');
    }

    // Sounds & Rating recording
    if (lastPhase !== gameState.phase) {
      if (gameState.phase === 'trick_result') {
        const wonTrick = isAzi ? gameState.table.trickWinnerSeat === gameState.mySeatIdx : gameState.table.trickWinnerTeam === gameState.myTeamIdx;
        if (wonTrick) playWinSound();
      }
      if (gameState.phase === 'round_over' || gameState.phase === 'match_over') {
        const sum = gameState.lastRoundSummary;
        const wonRound = isAzi ? sum?.winnerSeatIdx === gameState.mySeatIdx : sum?.winnerTeamIdx === gameState.myTeamIdx;
        if (wonRound) playWinSound();
        else if (sum && (isAzi ? sum.winnerSeatIdx !== null : sum.winnerTeamIdx !== null)) playLoseSound();
      }
      if (gameState.phase === 'match_over' && !matchStatsRecorded) {
        matchStatsRecorded = true;
        if (isAzi) {
          BuraAuth.recordAziResult({ won: gameState.matchWinnerSeatIdx === gameState.mySeatIdx })
            .then(() => refreshUserAndLeaderboards()).catch(() => {});
        } else {
          const iWon = gameState.matchWinnerTeamIdx === gameState.myTeamIdx;
          const ptsEarned = gameState.teams[gameState.myTeamIdx].totalMatchPoints || 0;
          BuraAuth.recordBuraResult({ won: iWon, pointsEarned: ptsEarned, buraCount: buraCountThisMatch })
            .then(() => refreshUserAndLeaderboards()).catch(() => {});
        }
      }
      lastPhase = gameState.phase;
    }

    if (!gameState.isMyTurn) selectedCardIds = [];
    if (isAzi) renderAziHandAndActions(animateDeal);
    else renderBuraHandAndActions(animateDeal);
    renderSummaryModal();
  }

  function renderSummaryModal() {
    const show = gameState.phase === 'round_over' || gameState.phase === 'match_over';
    summaryModal.classList.toggle('hidden', !show);
    if (!show || !gameState.lastRoundSummary) return;

    const sum = gameState.lastRoundSummary;
    const isAzi = gameState.gameType === 'azi';
    const isMatchOver = gameState.phase === 'match_over';

    summaryScores.innerHTML = '';
    summaryHands.innerHTML = '';

    if (isAzi) {
      if (isMatchOver) {
        summaryBadge.textContent = 'Матч АЗИ завершён';
        summaryTitle.textContent = gameState.matchWinnerSeatIdx === gameState.mySeatIdx ? '🏆 Вы выиграли матч АЗИ!' : 'Матч АЗИ завершён';
      } else {
        summaryBadge.textContent = `Раунд #${sum.roundNumber}`;
        summaryTitle.textContent = sum.isAziTie ? '🔥 АЗИ! Переигровка!' : (sum.winnerSeatIdx === gameState.mySeatIdx ? '🎉 Вы забрали кон!' : 'Кон забрал соперник');
      }
      summaryMessage.textContent = sum.message;
      for (const st of sum.standings || []) {
        const box = document.createElement('div');
        box.className = 'summary-score-box';
        box.innerHTML = `<span>${escapeHtml(st.name)}</span><strong>${st.wins} 🏆</strong><small>${st.chips}🪙 • взяток: ${st.tricksWon}</small>`;
        summaryScores.appendChild(box);
      }
    } else {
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
      summaryScores.innerHTML = `
        <div class="summary-score-box"><span>${escapeHtml(gameState.teams[myTeamIdx].name)}</span><strong>${sum.scores[myTeamIdx]}</strong><small>очков</small></div>
        <div class="summary-score-box"><span>${escapeHtml(gameState.teams[oppTeamIdx].name)}</span><strong>${sum.scores[oppTeamIdx]}</strong><small>очков</small></div>
      `;
      for (const h of sum.hands || []) {
        if (h.seatIdx === gameState.mySeatIdx || h.cards.length === 0) continue;
        const row = document.createElement('div');
        row.className = 'summary-hand-row';
        row.innerHTML = `<span>Карты на руках у ${escapeHtml(h.name)}:</span>`;
        const box = document.createElement('div');
        box.className = 'summary-hand-cards';
        for (const c of h.cards) box.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false }));
        row.appendChild(box);
        summaryHands.appendChild(row);
      }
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

  function sendTableChat(text) {
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return;
    if (netMode === 'host') {
      const fromName = localGame.players[0].name;
      appendChatMessage(fromName, clean, true);
      for (const c of hostConns.values()) if (c.open) c.send({ type: 'chat', fromName, text: clean, senderSeat: 0 });
    } else if (netMode === 'guest' && guestConn && guestConn.open) {
      guestConn.send({ type: 'chat', text: clean });
    }
  }

  function copyInviteLink() {
    if (!currentRoomCode || currentRoomCode === 'БОТ') return;
    const isWeb = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const textToCopy = isWeb ? `${window.location.origin}${window.location.pathname}?room=${currentRoomCode}` : currentRoomCode;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(textToCopy).then(
        () => showToast(isWeb ? `Ссылка скопирована! Код: ${currentRoomCode}` : `Код скопирован: ${currentRoomCode}`),
        () => showToast(`Код комнаты: ${currentRoomCode}`)
      );
    } else showToast(`Код комнаты: ${currentRoomCode}`);
  }

  // --- Event Listeners ---
  navPlay.addEventListener('click', () => switchLobbyTab('play'));
  navFriends.addEventListener('click', () => switchLobbyTab('friends'));
  navRatings.addEventListener('click', () => switchLobbyTab('ratings'));

  chooseGameBura.addEventListener('click', () => {
    selectedGameType = 'bura';
    chooseGameBura.classList.add('active');
    chooseGameAzi.classList.remove('active');
    buraSettingsBox.classList.remove('hidden');
    aziSettingsBox.classList.add('hidden');
    showScoreGroup.classList.remove('hidden');
  });
  chooseGameAzi.addEventListener('click', () => {
    selectedGameType = 'azi';
    chooseGameAzi.classList.add('active');
    chooseGameBura.classList.remove('active');
    buraSettingsBox.classList.add('hidden');
    aziSettingsBox.classList.remove('hidden');
    showScoreGroup.classList.add('hidden');
  });

  document.querySelectorAll('.deck-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDeckTheme = btn.dataset.deck;
      localStorage.setItem('bura_deck_theme', selectedDeckTheme);
      syncDeckPickerUI();
    });
  });

  $('btn-play-bot').addEventListener('click', startBotGame);
  $('btn-create-room').addEventListener('click', () => createFriendRoom());
  $('btn-start-with-bots').addEventListener('click', startHostRoomWithBots);
  $('btn-join-code').addEventListener('click', () => joinFriendRoom(joinCodeInput.value));
  joinCodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinFriendRoom(joinCodeInput.value); });

  $('btn-leave-room').addEventListener('click', () => leaveToLobby());
  $('btn-summary-lobby').addEventListener('click', () => leaveToLobby());
  $('btn-copy-invite').addEventListener('click', copyInviteLink);
  $('btn-waiting-copy').addEventListener('click', copyInviteLink);

  btnAttack.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'attack', cardIds: [...selectedCardIds] }); selectedCardIds = []; } });
  btnBeat.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'beat' }); selectedCardIds = []; } });
  btnDiscard.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'discard' }); selectedCardIds = []; } });
  btnDeclare31.addEventListener('click', () => dispatchMyAction({ type: 'declare_31' }));
  btnDeclareBura.addEventListener('click', () => dispatchMyAction({ type: 'declare_bura' }));
  btnAziCall.addEventListener('click', () => dispatchMyAction({ type: 'azi_bid', bidAction: 'call' }));
  btnAziRaise.addEventListener('click', () => dispatchMyAction({ type: 'azi_bid', bidAction: 'raise' }));
  btnAziFold.addEventListener('click', () => dispatchMyAction({ type: 'azi_bid', bidAction: 'fold' }));
  btnNextRound.addEventListener('click', () => dispatchMyAction({ type: 'next_round' }));
  btnRematch.addEventListener('click', () => dispatchMyAction({ type: 'rematch' }));

  chatForm.addEventListener('submit', (e) => { e.preventDefault(); sendTableChat(chatInput.value); chatInput.value = ''; });
  document.querySelectorAll('.emote-btn').forEach((btn) => btn.addEventListener('click', () => sendTableChat(btn.dataset.emote)));

  // Friends & DM events
  $('btn-friend-search').addEventListener('click', async () => {
    try {
      const res = await BuraAuth.searchUsers(friendSearchInput.value);
      friendSearchResults.innerHTML = '';
      if (res.length === 0) {
        friendSearchResults.innerHTML = '<div class="empty-state" style="padding:12px;">Игроки не найдены</div>';
        return;
      }
      for (const u of res) {
        const row = document.createElement('div');
        row.className = 'friend-row';
        row.innerHTML = `
          <div><div class="lb-name">${escapeHtml(u.username)}</div><div class="lb-sub">Бура: ${u.wins || 0}W • Ази: ${u.azi_wins || 0}W</div></div>
          <button class="btn btn-gold btn-xs" type="button">+ Добавить</button>
        `;
        row.querySelector('button').addEventListener('click', async () => {
          try {
            await BuraAuth.sendFriendRequest(u.id);
            showToast(`Заявка отправлена игроку ${u.username}!`);
            friendSearchResults.innerHTML = '';
            friendSearchInput.value = '';
          } catch (err) { showToast(err.message, true); }
        });
        friendSearchResults.appendChild(row);
      }
    } catch (err) { showToast(err.message, true); }
  });
  friendSearchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-friend-search').click(); });

  dmForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeFriend) return;
    const txt = dmInput.value.trim();
    if (!txt) return;
    dmInput.value = '';
    try {
      await BuraAuth.sendDirectMessage(activeFriend.id, txt);
      await loadDmMessages();
    } catch (err) { showToast(err.message, true); }
  });

  $('btn-dm-invite-bura').addEventListener('click', () => inviteFriendToGame('bura'));
  $('btn-dm-invite-azi').addEventListener('click', () => inviteFriendToGame('azi'));

  // Rating tabs
  miniTabBura.addEventListener('click', () => { miniRatingGame = 'bura'; miniTabBura.classList.add('active'); miniTabAzi.classList.remove('active'); refreshMiniLeaderboard(); });
  miniTabAzi.addEventListener('click', () => { miniRatingGame = 'azi'; miniTabAzi.classList.add('active'); miniTabBura.classList.remove('active'); refreshMiniLeaderboard(); });

  ratingGameBura.addEventListener('click', () => { fullRatingGame = 'bura'; ratingGameBura.classList.add('active'); ratingGameAzi.classList.remove('active'); refreshFullLeaderboard(); });
  ratingGameAzi.addEventListener('click', () => { fullRatingGame = 'azi'; ratingGameAzi.classList.add('active'); ratingGameBura.classList.remove('active'); refreshFullLeaderboard(); });

  document.querySelectorAll('.sort-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      buraRatingSort = btn.dataset.sort;
      document.querySelectorAll('.sort-pill').forEach((b) => b.classList.toggle('active', b === btn));
      refreshFullLeaderboard();
    });
  });

  // Auth modal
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
      ? 'Подключено облако Supabase — друзья, чат и общий топ работают для всех!'
      : 'Локальный режим.';
  }

  btnOpenAuth.addEventListener('click', () => { setAuthTab('login'); authModal.classList.remove('hidden'); });
  $('btn-close-auth').addEventListener('click', () => authModal.classList.add('hidden'));
  authModal.addEventListener('click', (e) => { if (e.target === authModal) authModal.classList.add('hidden'); });
  tabAuthLogin.addEventListener('click', () => setAuthTab('login'));
  tabAuthRegister.addEventListener('click', () => setAuthTab('register'));

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    btnAuthSubmit.disabled = true;
    try {
      if (authMode === 'register') {
        await BuraAuth.register({ username: authUsernameInput.value, email: authEmailInput.value, password: authPasswordInput.value });
        showToast('Аккаунт создан!');
      } else {
        await BuraAuth.login({ emailOrUsername: authEmailInput.value, password: authPasswordInput.value });
        showToast('Вы вошли в аккаунт!');
      }
      authModal.classList.add('hidden');
      authForm.reset();
      await refreshUserAndLeaderboards();
    } catch (err) { showToast(err?.message || 'Ошибка авторизации', true); }
    finally { btnAuthSubmit.disabled = false; }
  });

  btnLogout.addEventListener('click', async () => {
    await BuraAuth.logout();
    activeFriend = null;
    showToast('Вы вышли из аккаунта');
    await refreshUserAndLeaderboards();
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
  rulesModal.addEventListener('click', (e) => { if (e.target === rulesModal) closeRules(); });

  refreshUserAndLeaderboards();

  const roomFromUrl = new URLSearchParams(window.location.search).get('room');
  if (roomFromUrl) {
    joinCodeInput.value = roomFromUrl.toUpperCase();
    setTimeout(() => joinFriendRoom(roomFromUrl), 250);
  }
})();
