(() => {
  const { BuraGame, chooseBotAction, findWinningPairing, canBeatSingle } = window.BuraCore;
  const { AziGame, chooseAziBotAction } = window.AziCore;
  const { DurakGame, chooseDurakBotAction, canBeatDurak } = window.DurakCore;
  const { applyCardSprite, applyBackSprite, renderCartoonCard, DECK_THEMES } = window.BuraDecks;
  const { CHARACTERS, getAvatarSvg } = window.BuraAvatars;
  const BuraAuth = window.BuraAuth;

  const SUIT_SYMBOLS = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
  const RANK_LABELS = { '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', J: 'В', Q: 'Д', K: 'К', A: 'Т' };
  const ROOM_PREFIX = 'bura31-room-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const BOT_DELAY_MS = 1350;
  const TRICK_PAUSE_MS = 2600;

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
  const playDealSound = (n = 3) => { for (let i = 0; i < Math.min(n, 5); i++) playTone(250 + i * 35, 0.055, 'triangle', 0.05, i * 0.1); };
  const playThrowSound = () => { playTone(320, 0.07, 'triangle', 0.08); playTone(460, 0.06, 'sine', 0.05, 0.03); };
  const playSlamSound = () => { playTone(190, 0.09, 'sawtooth', 0.08); playTone(520, 0.08, 'triangle', 0.07, 0.04); };
  const playWinSound = () => { playTone(523.25, 0.14, 'triangle', 0.08, 0); playTone(659.25, 0.16, 'triangle', 0.08, 0.1); playTone(783.99, 0.24, 'triangle', 0.09, 0.2); };
  const playLoseSound = () => { playTone(330, 0.14, 'sine', 0.07, 0); playTone(260, 0.22, 'sine', 0.07, 0.12); };
  const playMemeSound = () => {
    playTone(392, 0.12, 'sawtooth', 0.07, 0);
    playTone(523.25, 0.14, 'sawtooth', 0.08, 0.1);
    playTone(659.25, 0.16, 'triangle', 0.09, 0.2);
    playTone(783.99, 0.3, 'triangle', 0.1, 0.3);
  };

  // --- Background Club Lounge Music (Web Audio API, zero external MP3s!) ---
  let musicEnabled = false;
  let musicTimer = null;
  let musicStep = 0;
  const LOUNGE_CHORDS = [
    [220.0, 261.63, 329.63, 392.0],   // Am7
    [174.61, 220.0, 261.63, 329.63],  // Fmaj7
    [196.0, 246.94, 293.66, 349.23],  // G7
    [164.81, 196.0, 246.94, 293.66],  // Em7
  ];

  function playLoungeChord() {
    if (!musicEnabled) return;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const chord = LOUNGE_CHORDS[musicStep % LOUNGE_CHORDS.length];
    musicStep++;
    chord.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.0001, now + i * 0.06);
      gain.gain.linearRampToValueAtTime(0.022, now + i * 0.06 + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.9);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + 3.0);
    });
  }

  function setClubMusic(on) {
    musicEnabled = Boolean(on);
    if (btnMusic) btnMusic.classList.toggle('btn-music-on', musicEnabled);
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    if (musicEnabled) {
      playLoungeChord();
      musicTimer = setInterval(playLoungeChord, 3100);
    }
  }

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
  const navRooms = $('nav-rooms');
  const navFriends = $('nav-friends');
  const navRatings = $('nav-ratings');
  const friendsBadge = $('friends-badge');
  const viewPlay = $('view-play');
  const viewRooms = $('view-rooms');
  const viewFriends = $('view-friends');
  const viewRatings = $('view-ratings');
  const openRoomsList = $('open-rooms-list');

  const chooseGameBura = $('choose-game-bura');
  const chooseGameAzi = $('choose-game-azi');
  const chooseGameDurak = $('choose-game-durak');
  const buraSettingsBox = $('bura-settings-box');
  const aziSettingsBox = $('azi-settings-box');
  const aziDeckInfoGroup = $('azi-deck-info-group');
  const durakSettingsBox = $('durak-settings-box');
  const durakDeckSizeSelect = $('durak-deck-size');
  const durakModeSelect = $('durak-mode');
  const multiDeckInfo = $('multi-deck-info');
  const showScoreGroup = $('show-score-group');

  const playerNameInput = $('player-name');
  const gameModeSelect = $('game-mode');
  const handSizeSelect = $('hand-size');
  const aziPlayersSelect = $('azi-players');
  const targetWinsSelect = $('target-wins');
  const turnTimeoutSelect = $('turn-timeout');
  const showScoreSelect = $('show-score');
  const beatStyleSelect = $('beat-style-select');
  const btnBeatStyle = $('btn-beat-style');
  const joinCodeInput = $('join-code-input');

  const dbModeBadge = $('db-mode-badge');
  const miniTabBura = $('mini-tab-bura');
  const miniTabAzi = $('mini-tab-azi');
  const miniTabDurak = $('mini-tab-durak');
  const miniLeaderboardList = $('mini-leaderboard-list');

  const ratingGameBura = $('rating-game-bura');
  const ratingGameAzi = $('rating-game-azi');
  const ratingGameDurak = $('rating-game-durak');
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

  const seatZoneTop = $('seat-zone-top');
  const seatZoneLeft = $('seat-zone-left');
  const seatZoneRight = $('seat-zone-right');
  const feltTableEl = $('felt-table');
  const centerDropZone = $('center-drop-zone');
  const discardDropZone = $('discard-drop-zone');

  const deckBackEl = $('deck-back');
  const deckCountEl = $('deck-count');
  const trumpCardSlot = $('trump-card-slot');
  const trumpSuitBadge = $('trump-suit-badge');

  const statusBanner = $('status-banner');
  const dealerBanner = $('dealer-banner');
  const turnTimerBox = $('turn-timer-box');
  const turnTimerText = $('turn-timer-text');
  const tableCardsEl = $('table-cards');
  const trickOutcomeEl = $('trick-outcome');

  const btnAttack = $('btn-attack');
  const btnDragDone = $('btn-drag-done');
  const btnDragUndo = $('btn-drag-undo');
  const btnBeat = $('btn-beat');
  const btnDiscard = $('btn-discard');
  const btnDeclare31 = $('btn-declare-31');
  const btnDeclareBura = $('btn-declare-bura');
  const btnDurakTransfer = $('btn-durak-transfer');
  const btnDurakBito = $('btn-durak-bito');
  const btnDurakTake = $('btn-durak-take');
  const btnAziCall = $('btn-azi-call');
  const aziRaiseBox = $('azi-raise-box');
  const aziRaiseInput = $('azi-raise-input');
  const btnAziRaise = $('btn-azi-raise');
  const btnAziFold = $('btn-azi-fold');

  const myHandEl = $('my-hand');
  const myAvatarEl = $('my-avatar');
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
  const btnSendWinMeme = $('btn-send-win-meme');
  const btnNextRound = $('btn-next-round');
  const btnRematch = $('btn-rematch');
  const rematchStatus = $('rematch-status');

  const memeOverlay = $('meme-overlay');
  const memeCaption = $('meme-caption');
  const memeImg = $('meme-img');
  const aziSplashOverlay = $('azi-splash-overlay');
  const aziSplashSub = $('azi-splash-sub');

  const authModal = $('auth-modal');
  const authModalTitle = $('auth-modal-title');
  const tabAuthLogin = $('tab-auth-login');
  const tabAuthRegister = $('tab-auth-register');
  const authForm = $('auth-form');
  const authUsernameInput = $('auth-username');
  const authPasswordInput = $('auth-password');
  const btnAuthSubmit = $('btn-auth-submit');
  const authHint = $('auth-hint');

  const rulesModal = $('rules-modal');
  const decksModal = $('decks-modal');
  const tablesModal = $('tables-modal');
  const avatarsModal = $('avatars-modal');
  const avatarPickerGrid = $('avatar-picker-grid');
  const selectedDeckLabel = $('selected-deck-label');
  const selectedTableLabel = $('selected-table-label');
  const selectedAvatarLabel = $('selected-avatar-label');
  const vfxLayer = $('vfx-layer');
  const btnMusic = $('btn-music');
  const btnSound = $('btn-sound');
  const toastContainer = $('toast-container');

  // --- App State ---
  let currentUser = null;
  let authMode = 'login';
  let selectedGameType = 'bura';
  let selectedDeckTheme = localStorage.getItem('bura_deck_theme') || 'classic';
  let selectedTableTheme = localStorage.getItem('bura_table_theme') || 'steppe';
  let selectedAvatarIdx = Number(localStorage.getItem('bura_avatar_idx')) || 0;
  let seatAvatarMap = {}; // seatIdx -> avatarIdx
  let beatStyle = localStorage.getItem('bura_beat_style') || 'stack'; // 'stack' (сверху) | 'side' (рядом)
  let timerSide = localStorage.getItem('bura_timer_side') || 'right'; // 'right' | 'left'
  let miniRatingGame = 'bura';
  let fullRatingGame = 'bura';
  let buraRatingSort = 'rating';

  let activeFriend = null;
  let dmPollTimer = null;

  let netMode = null; // 'bot' | 'host' | 'guest'
  let activeGameType = 'bura';
  let localGame = null;
  let peer = null;
  let guestConn = null;
  let hostConns = new Map();
  let lobbySeats = [];
  let myWaitingSeatIdx = 0;
  let pendingPartnerReq = null; // { fromSeat, fromName, toSeat }
  let currentRoomCode = null;
  let gameState = null;

  let selectedCardIds = [];
  let dragAttackCards = []; // Cards manually dragged onto table during Bura attack (confirmed with "Всё")
  let dragBeatMap = new Map(); // targetIdx -> card (for dragging cards directly onto opponent's cards!)
  let lastPhase = null;
  let lastDealSeq = 0;
  let lastPlaySeq = 0;
  let lastBuraEventSeq = 0;
  let lastAziEventSeq = 0;
  let lastTurnKey = '';
  let turnDeadlineMs = 0;
  let turnTimerInterval = null;
  let memeHideTimer = null;
  let aziSplashTimer = null;
  let winMemeSentForRound = false;
  let lastAziRecordedRound = 0;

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
    connectionBadge.textContent = 'Онлайн';
    connectionBadge.className = 'badge badge-connected';
  } else {
    connectionBadge.textContent = 'Офлайн';
    connectionBadge.className = 'badge badge-connecting';
  }
  dbModeBadge.textContent = BuraAuth.isCloud ? 'Общий рейтинг' : 'На устройстве';
  dbModeBadge.className = BuraAuth.isCloud ? 'badge badge-connected' : 'badge';

  function syncBeatStyleUI() {
    if (beatStyleSelect) beatStyleSelect.value = beatStyle;
    if (btnBeatStyle) btnBeatStyle.textContent = beatStyle === 'stack' ? 'Сверху' : 'Рядом';
  }
  syncBeatStyleUI();

  const TABLE_THEME_NAMES = {
    steppe: 'Дала', city: 'Киберпанк', vip: 'VIP Клуб', islands: 'Тропики', west: 'Дикий Запад', mafia: 'Мафия',
    emerald: 'Изумруд', ruby: 'Рубин', neon: 'Неон'
  };
  if (!Object.hasOwn(TABLE_THEME_NAMES, selectedTableTheme)) selectedTableTheme = 'steppe';
  $('scene-picker').innerHTML = Object.entries(TABLE_THEME_NAMES).map(([id, name]) =>
    `<button type="button" class="table-theme-option" data-table-theme="${id}">
      <span class="scene-art" aria-hidden="true"></span><span>${name}</span>
    </button>`
  ).join('');
  const tableMotion = new window.TableMotion(feltTableEl);


  function syncTableThemeUI() {
    feltTableEl.dataset.tableTheme = selectedTableTheme;
    $('club-preview').dataset.tableTheme = selectedTableTheme;
    document.querySelectorAll('.table-theme-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.tableTheme === selectedTableTheme);
      b.setAttribute('aria-pressed', String(b.dataset.tableTheme === selectedTableTheme));
    });
    if (selectedTableLabel) selectedTableLabel.textContent = `${TABLE_THEME_NAMES[selectedTableTheme] || 'Изумруд'} ▾`;
  }
  syncTableThemeUI();

  function renderAvatarPicker() {
    if (!avatarPickerGrid) return;
    avatarPickerGrid.innerHTML = '';
    CHARACTERS.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `avatar-option${idx === selectedAvatarIdx ? ' active' : ''}`;
      btn.setAttribute("aria-pressed", String(idx === selectedAvatarIdx));
      btn.innerHTML = `<div class="char-avatar">${ch.svg}</div><span>${escapeHtml(ch.title)}</span>`;
      btn.addEventListener('click', () => {
        selectedAvatarIdx = idx;
        localStorage.setItem('bura_avatar_idx', String(idx));
        renderAvatarPicker();
        avatarsModal?.classList.add('hidden');
        showToast(`Выбран персонаж: ${ch.title}`);
      });
      avatarPickerGrid.appendChild(btn);
    });
    $('club-preview').innerHTML = getAvatarSvg(selectedAvatarIdx);
    if (selectedAvatarLabel) {
      selectedAvatarLabel.textContent = `${CHARACTERS[selectedAvatarIdx]?.title.split(' ')[0] || 'Дон'} ▾`;
    }
  }
  renderAvatarPicker();

  // --- VFX Helpers (Confetti, Floating +Points, Flying Emotes) ---
  function spawnConfetti() {
    if (!vfxLayer) return;
    const colors = ['#fde047', '#f97316', '#22c55e', '#38bdf8', '#ec4899', '#a855f7'];
    for (let i = 0; i < 38; i++) {
      const p = document.createElement('div');
      p.className = 'confetti-piece';
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = `${(Math.random() * 0.55).toFixed(2)}s`;
      p.style.animationDuration = `${(1.8 + Math.random() * 1.1).toFixed(2)}s`;
      vfxLayer.appendChild(p);
      setTimeout(() => p.remove(), 3200);
    }
  }

  function spawnFloatingPoints(pts) {
    if (!vfxLayer || !pts || pts <= 0) return;
    const el = document.createElement('div');
    el.className = 'floating-pts';
    el.textContent = `+${pts} очк.!`;
    vfxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  function spawnFlyingEmote(emoji, fromName) {
    if (!vfxLayer) return;
    const el = document.createElement('div');
    el.className = 'flying-emote';
    el.innerHTML = `<span>${escapeHtml(emoji)}</span><small>${escapeHtml(fromName || '')}</small>`;
    vfxLayer.appendChild(el);
    playTone(540, 0.06, 'sine', 0.05);
    setTimeout(() => el.remove(), 2200);
  }

  function sendEmoteBurst(emoji) {
    const fromName = gameState?.me?.name || getPlayerName();
    spawnFlyingEmote(emoji, fromName);
    if (netMode === 'host') {
      for (const c of hostConns.values()) if (c.open) c.send({ type: 'emote_burst', emoji, fromName });
    } else if (netMode === 'guest' && guestConn && guestConn.open) {
      guestConn.send({ type: 'emote_burst', emoji, fromName });
    }
  }

  function getSeatAvatar(seatIdx) {
    if (gameState && seatIdx === gameState.mySeatIdx) return getAvatarSvg(selectedAvatarIdx);
    if (seatAvatarMap[seatIdx] !== undefined) return getAvatarSvg(seatAvatarMap[seatIdx]);
    // Ensure opponent doesn't accidentally look identical to player!
    const fallbackIdx = (selectedAvatarIdx + (seatIdx - gameState.mySeatIdx + gameState.seats.length) % gameState.seats.length) % CHARACTERS.length;
    return getAvatarSvg(fallbackIdx);
  }

  function syncDeckPickerUI() {
    document.querySelectorAll('.deck-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.deck === selectedDeckTheme);
    });
    if (selectedDeckLabel) {
      const name = DECK_THEMES[selectedDeckTheme]?.name || 'Классика';
      selectedDeckLabel.textContent = `${name} ▾`;
    }
  }
  syncDeckPickerUI();

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = `toast${isError ? ' toast-error' : ''}`;
    el.textContent = text;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  // --- Full-screen Meme Overlay ---
  function showMemeOverlay(memeType, captionText) {
    if (memeHideTimer) { clearTimeout(memeHideTimer); memeHideTimer = null; }
    memeImg.src = memeType === 'bura' ? './assets/memes/bura_meme.png' : './assets/memes/win_meme.png';
    memeCaption.textContent = captionText || (memeType === 'bura' ? '🔥 МММ БУРА!' : '😈 ПОБЕДА!');
    memeOverlay.classList.remove('hidden');
    playMemeSound();
    memeHideTimer = setTimeout(() => {
      memeOverlay.classList.add('hidden');
      memeHideTimer = null;
    }, 3800);
  }

  memeOverlay.addEventListener('click', () => {
    if (memeHideTimer) { clearTimeout(memeHideTimer); memeHideTimer = null; }
    memeOverlay.classList.add('hidden');
  });

  function showAziSplash(subtitle) {
    if (aziSplashTimer) { clearTimeout(aziSplashTimer); aziSplashTimer = null; }
    aziSplashSub.textContent = subtitle || 'Переигровка только для тех, у кого есть взятка! Остальные смотрят!';
    aziSplashOverlay.classList.remove('hidden');
    playMemeSound();
    aziSplashTimer = setTimeout(() => {
      aziSplashOverlay.classList.add('hidden');
      aziSplashTimer = null;
    }, 3400);
  }

  aziSplashOverlay.addEventListener('click', () => {
    if (aziSplashTimer) { clearTimeout(aziSplashTimer); aziSplashTimer = null; }
    aziSplashOverlay.classList.add('hidden');
  });

  function broadcastWinMeme() {
    if (winMemeSentForRound) return;
    winMemeSentForRound = true;
    btnSendWinMeme.disabled = true;
    btnSendWinMeme.textContent = '✓ Мем отправлен!';
    const fromName = gameState?.me?.name || getPlayerName();
    const caption = `😈 ${fromName} передаёт привет!`;
    showMemeOverlay('win', caption);

    if (netMode === 'host') {
      for (const c of hostConns.values()) {
        if (c.open) c.send({ type: 'meme_broadcast', meme: 'win', fromName });
      }
    } else if (netMode === 'guest' && guestConn && guestConn.open) {
      guestConn.send({ type: 'meme_broadcast', meme: 'win', fromName });
    }
  }

  function getPlayerName() {
    const name = playerNameInput.value.trim().slice(0, 20) || 'Игрок';
    localStorage.setItem('bura_player_name', name);
    return name;
  }

  function getSelectedOptions(overrideGameType = null) {
    const gType = overrideGameType || selectedGameType;
    const turnTimeoutSec = Number(turnTimeoutSelect.value) || 20;
    if (gType === 'azi') {
      return {
        gameType: 'azi',
        playerCount: Number(aziPlayersSelect.value) || 3,
        deckTheme: selectedDeckTheme,
        turnTimeoutSec,
      };
    }
    if (gType === 'durak') {
      return {
        gameType: 'durak',
        playerCount: Number(aziPlayersSelect.value) || 2,
        deckSize: Number(durakDeckSizeSelect?.value) || 36,
        durakMode: durakModeSelect?.value === 'perevodnoy' ? 'perevodnoy' : 'podkidnoy',
        deckTheme: selectedDeckTheme,
        turnTimeoutSec,
      };
    }
    return {
      gameType: 'bura',
      mode: gameModeSelect.value || '1v1',
      handSize: Number(handSizeSelect.value) || 4,
      targetWins: Number(targetWinsSelect.value) || 3,
      showScore: showScoreSelect.value === 'true',
      deckTheme: selectedDeckTheme,
      turnTimeoutSec,
    };
  }

  function showScreen(name) {
    lobbyScreen.classList.toggle('active', name === 'lobby');
    gameScreen.classList.toggle('active', name === 'game');
  }

  function switchLobbyTab(tab) {
    navPlay.classList.toggle('active', tab === 'play');
    navRooms?.classList.toggle('active', tab === 'rooms');
    navFriends.classList.toggle('active', tab === 'friends');
    navRatings.classList.toggle('active', tab === 'ratings');
    viewPlay.classList.toggle('active', tab === 'play');
    viewRooms?.classList.toggle('active', tab === 'rooms');
    viewFriends.classList.toggle('active', tab === 'friends');
    viewRatings.classList.toggle('active', tab === 'ratings');
    if (tab === 'rooms') refreshOpenRooms();
    if (tab === 'friends') { refreshFriendsView(); startDmPolling(); } else stopDmPolling();
    if (tab === 'ratings') refreshFullLeaderboard();
  }

  async function refreshOpenRooms() {
    if (!openRoomsList) return;
    try {
      const rooms = await BuraAuth.getOpenRooms();
      if (!rooms || rooms.length === 0) {
        openRoomsList.innerHTML = '<div class="empty-state">Открытых столов пока нет. Создайте свой во вкладке «🃏 Играть»!</div>';
        return;
      }
      openRoomsList.innerHTML = '';
      for (const r of rooms) {
        const row = document.createElement('div');
        row.className = 'lb-row';
        row.innerHTML = `
          <div>
            <div class="lb-name">${escapeHtml(r.host_name)} • <strong>${escapeHtml(r.mode_label)}</strong></div>
            <div class="lb-sub">Код: <strong>${escapeHtml(r.code)}</strong> • Игроков: ${r.current_players}/${r.max_players}</div>
          </div>
          <button class="btn btn-gold btn-sm" type="button">Войти</button>
        `;
        row.querySelector('button').addEventListener('click', () => joinFriendRoom(r.code));
        openRoomsList.appendChild(row);
      }
    } catch {
      openRoomsList.innerHTML = '<div class="empty-state">Не удалось загрузить столы</div>';
    }
  }

  // --- Turn Timer (10–40 sec) ---
  function stopTurnTimer() {
    if (turnTimerInterval) { clearInterval(turnTimerInterval); turnTimerInterval = null; }
    turnTimerBox.classList.add('hidden');
  }

  function resetTurnTimerIfNeeded() {
    if (!gameState) { stopTurnTimer(); return; }
    const isAzi = gameState.gameType === 'azi';
    const activePhase = isAzi
      ? (gameState.phase === 'bidding' || gameState.phase === 'play')
      : (gameState.phase === 'attack' || gameState.phase === 'defend');
    if (!activePhase) {
      lastTurnKey = '';
      stopTurnTimer();
      return;
    }

    const turnKey = `${gameState.roundNumber}_${gameState.phase}_${gameState.turnSeatIdx}_${gameState.table.lastPlaySeq}_${gameState.buraEventSeq || 0}`;
    if (turnKey !== lastTurnKey) {
      lastTurnKey = turnKey;
      const totalSec = gameState.options?.turnTimeoutSec || 20;
      turnDeadlineMs = Date.now() + totalSec * 1000;
      turnTimerBox.classList.remove('hidden');

      if (turnTimerInterval) clearInterval(turnTimerInterval);
      const tick = () => {
        if (!gameState) { stopTurnTimer(); return; }
        const remainMs = Math.max(0, turnDeadlineMs - Date.now());
        const secFloat = (remainMs / 1000).toFixed(2);
        const remainSec = remainMs / 1000;
        turnTimerText.textContent = `⏱ ${secFloat}`;
        turnTimerBox.className = `turn-timer-corner ${timerSide}${remainSec <= 4 ? ' danger' : remainSec <= 8 ? ' warn' : ''}`;

        if (remainMs <= 0) {
          stopTurnTimer();
          handleTurnTimeout();
        }
      };
      tick();
      turnTimerInterval = setInterval(tick, 50);
    }
  }

  function handleTurnTimeout() {
    if (!localGame || (netMode !== 'bot' && netMode !== 'host')) return;
    const seatIdx = localGame.turnSeatIdx;
    try {
      if (activeGameType === 'azi') {
        if (localGame.phase === 'bidding') {
          localGame.bid(seatIdx, localGame.currentHits > 3 ? 'fold' : 'call');
        } else if (localGame.phase === 'play') {
          const dec = chooseAziBotAction(localGame, seatIdx);
          if (dec?.cardId) {
            localGame.playCard(seatIdx, dec.cardId);
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          }
        }
      } else if (activeGameType === 'durak') {
        const dec = chooseDurakBotAction(localGame, seatIdx);
        if (dec) {
          if (dec.action === 'durak_attack') localGame.attackCard(seatIdx, dec.cardId);
          else if (dec.action === 'durak_transfer') localGame.transferCard(seatIdx, dec.cardId);
          else if (dec.action === 'durak_defend') localGame.defendCard(seatIdx, dec.cardId, dec.targetIdx);
          else if (dec.action === 'durak_bito') localGame.bito(seatIdx);
          else if (dec.action === 'durak_take') localGame.takeCards(seatIdx);
          if (localGame.phase === 'bout_end') scheduleTrickAdvance();
        }
      } else {
        const hand = localGame.players[seatIdx]?.hand || [];
        if (localGame.phase === 'attack' && hand.length > 0) {
          localGame.attack(seatIdx, [hand[0].id]);
        } else if (localGame.phase === 'defend') {
          const n = localGame.table.attackCount;
          const ids = hand.slice(0, n).map((c) => c.id);
          localGame.defend(seatIdx, ids, 'discard');
          if (localGame.phase === 'trick_result') scheduleTrickAdvance();
        }
      }
      showToast(`⏱ Время вышло — автоход за ${localGame.players[seatIdx].name}`);
      syncAuthoritativeState();
      maybeScheduleBotTurn();
    } catch (e) { console.error(e); }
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
      const badges = BuraAuth.getPlayerBadges ? BuraAuth.getPlayerBadges(p) : [];
      const badgesHtml = badges.length > 0
        ? `<span class="ach-badges">${badges.slice(0, 2).map((b) => `<span class="ach-pill" title="${escapeHtml(b.label)}">${b.icon}</span>`).join('')}</span>`
        : '';
      if (gameType === 'azi') {
        const w = p.azi_wins || 0;
        const l = p.azi_losses || 0;
        const g = p.azi_games || (w + l);
        const wr = g > 0 ? Math.round((w / g) * 100) : 0;
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}${badgesHtml}</div>
              <div class="lb-sub">Сыграно: <strong>${g}</strong> • Пораж.: ${l} • 🎯 Шанс победы: <strong>${wr}%</strong></div>
            </div>
          </div>
          <div class="lb-score">🔥 ${w} побед</div>
        `;
      } else if (gameType === 'durak') {
        const w = p.durak_wins || 0;
        const l = p.durak_losses || 0;
        const g = p.durak_games || (w + l);
        const wr = g > 0 ? Math.round((w / g) * 100) : 0;
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}${badgesHtml}</div>
              <div class="lb-sub">Сыграно: <strong>${g}</strong> • В дураках: ${l} • 🎯 Шанс победы: <strong>${wr}%</strong></div>
            </div>
          </div>
          <div class="lb-score">🤡 ${w} побед</div>
        `;
      } else {
        const w = p.wins || 0;
        const l = p.losses || 0;
        const g = p.games_played || (w + l);
        const wr = g > 0 ? Math.round((w / g) * 100) : 0;
        const primary = sortBy === 'wins' ? `🏆 ${w} побед` : sortBy === 'total_points' ? `⭐ ${p.total_points} очк.` : `⚡ ${p.rating} рейт.`;
        row.innerHTML = `
          <div class="lb-left">
            <span class="lb-rank ${rankClass}">${idx + 1}</span>
            <div>
              <div class="lb-name">${escapeHtml(p.username)}${badgesHtml}</div>
              <div class="lb-sub">Сыграно: <strong>${g}</strong> • ${w}W/${l}L • Очки: ${p.total_points} • 🎯 Шанс победы: <strong>${wr}%</strong></div>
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
        : miniRatingGame === 'durak'
        ? await BuraAuth.getDurakLeaderboard(10)
        : await BuraAuth.getBuraLeaderboard('rating', 10);
      renderLeaderboardItems(miniLeaderboardList, list, miniRatingGame, 'rating');
    } catch (err) { miniLeaderboardList.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`; }
  }

  async function refreshFullLeaderboard() {
    buraSortBar.classList.toggle('hidden', fullRatingGame !== 'bura');
    try {
      const list = fullRatingGame === 'azi'
        ? await BuraAuth.getAziLeaderboard(30)
        : fullRatingGame === 'durak'
        ? await BuraAuth.getDurakLeaderboard(30)
        : await BuraAuth.getBuraLeaderboard(buraRatingSort, 30);
      renderLeaderboardItems(fullLeaderboardList, list, fullRatingGame, buraRatingSort);
    } catch (err) { fullLeaderboardList.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`; }
  }

  // --- Friends & DM Chat ---
  async function refreshFriendsBadge() {
    if (!currentUser || !BuraAuth.isCloud) { friendsBadge.classList.add('hidden'); return; }
    try {
      const { incoming } = await BuraAuth.getFriendships();
      if (incoming.length > 0) { friendsBadge.textContent = String(incoming.length); friendsBadge.classList.remove('hidden'); }
      else friendsBadge.classList.add('hidden');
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
            <div><div class="lb-name">${escapeHtml(req.username)}</div><div class="lb-sub">Хочет добавить вас в друзья</div></div>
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
            <div><div class="lb-name">👤 ${escapeHtml(fr.username)}</div><div class="lb-sub">Бура: ${fr.wins || 0}W/${fr.losses || 0}L • Ази: ${fr.azi_wins || 0}W</div></div>
            <div class="friend-actions">
              <button class="btn btn-primary btn-xs" type="button">Чат</button>
              <button class="btn btn-ghost btn-xs btn-del-fr" type="button">✕</button>
            </div>
          `;
          row.addEventListener('click', (e) => { if (!e.target.closest('.btn-del-fr')) openDmWithFriend(fr); });
          row.querySelector('.btn-del-fr').addEventListener('click', async (e) => {
            e.stopPropagation();
            await BuraAuth.removeFriend(fr.friendshipId);
            if (activeFriend && activeFriend.id === fr.id) activeFriend = null;
            refreshFriendsView();
          });
          friendsListEl.appendChild(row);
        }
      }
    } catch (err) { showToast(err.message, true); }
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
          const gLabel = m.invite_game === 'azi' ? '🔥 Ази' : m.invite_game === 'durak' ? '🤡 Дурак' : '🃏 Бура';
          html += `<div class="dm-invite-card"><span>${gLabel} • Код: <strong>${escapeHtml(m.invite_code)}</strong></span><button class="btn btn-gold btn-xs btn-join-invite" type="button">Войти</button></div>`;
        }
        b.innerHTML = html;
        const jb = b.querySelector('.btn-join-invite');
        if (jb) jb.addEventListener('click', () => joinFriendRoom(m.invite_code));
        dmMessagesEl.appendChild(b);
      }
      dmMessagesEl.scrollTop = dmMessagesEl.scrollHeight;
    } catch {}
  }

  function startDmPolling() { stopDmPolling(); dmPollTimer = setInterval(() => { if (activeFriend) loadDmMessages(); refreshFriendsBadge(); }, 4000); }
  function stopDmPolling() { if (dmPollTimer) { clearInterval(dmPollTimer); dmPollTimer = null; } }

  async function inviteFriendToGame(gameType) {
    if (!activeFriend) return;
    const code = createFriendRoom(gameType);
    if (!code) return;
    const label = gameType === 'azi' ? 'Ази (27 карт)' : gameType === 'durak' ? 'Подкидной Дурак' : 'Буру';
    try {
      await BuraAuth.sendDirectMessage(activeFriend.id, `Погнали в ${label}! Заходи в комнату ${code}`, { inviteCode: code, inviteGame: gameType });
      showToast(`Приглашение отправлено другу ${activeFriend.username}!`);
    } catch (err) { showToast(err.message, true); }
  }

  // --- Network & Game Lifecycle ---
  function clearTimers() {
    if (trickTimer) { clearTimeout(trickTimer); trickTimer = null; }
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    stopTurnTimer();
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
    seatAvatarMap = {};
    myWaitingSeatIdx = 0;
    pendingPartnerReq = null;
    currentRoomCode = null;
    gameState = null;
    netMode = null;
    tableMotion.reset();
    lastPhase = null;
    lastDealSeq = 0;
    lastPlaySeq = 0;
    lastBuraEventSeq = 0;
    lastAziEventSeq = 0;
    lastAziRecordedRound = 0;
    lastTurnKey = '';
    selectedCardIds = [];
    dragAttackCards = [];
    dragBeatMap.clear();
    matchStatsRecorded = false;
    buraCountThisMatch = 0;
    winMemeSentForRound = false;
  }

  function leaveToLobby(toastMsg = null, isError = false) {
    if (netMode === 'host' && currentRoomCode) {
      BuraAuth.removeOpenRoom(currentRoomCode).catch(() => {});
    }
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
        if (c && c.open) c.send({ type: 'game_state', avatars: { ...seatAvatarMap, 0: selectedAvatarIdx }, roomCode: currentRoomCode, state: localGame.getStateForPlayer(seatIdx) });
      }
    }
  }

  function broadcastLobbyRoster() {
    myWaitingSeatIdx = 0;
    if (netMode === 'host' && localGame && localGame.phase === 'waiting') {
      const allConnected = lobbySeats.every((s) => s.connected);
      const is2v2 = activeGameType === 'bura' && localGame.options.mode === '2v2';
      if (is2v2 || localGame.playerCount > 2) {
        btnStartWithBots.classList.remove('hidden');
        btnStartWithBots.textContent = allConnected
          ? '▶ Начать игру!'
          : '▶ Начать сейчас (пустые места займут Боты)';
      }
    }
    renderWaitingRoster();
    for (const [seatIdx, c] of hostConns.entries()) {
      if (c && c.open) {
        c.send({
          type: 'waiting_roster',
          roster: lobbySeats,
          yourSeatIdx: seatIdx,
          pendingPartnerReq,
          roomCode: currentRoomCode,
        });
      }
    }
  }

  function swapWaitingSeats(seatA, seatB) {
    if (seatA === seatB || !localGame || localGame.phase !== 'waiting') return;
    const slotA = lobbySeats[seatA];
    const slotB = lobbySeats[seatB];
    if (!slotA || !slotB) return;

    // Swap player info in lobbySeats
    const tmpName = slotA.name; const tmpConn = slotA.connected; const tmpBot = slotA.isBot;
    slotA.name = slotB.name; slotA.connected = slotB.connected; slotA.isBot = slotB.isBot;
    slotB.name = tmpName; slotB.connected = tmpConn; slotB.isBot = tmpBot;

    // Swap hostConns entries & update mutable _seatMeta so incoming messages route to new seat!
    const connA = hostConns.get(seatA) || null;
    const connB = hostConns.get(seatB) || null;
    hostConns.delete(seatA);
    hostConns.delete(seatB);
    if (connA) { connA._seatMeta.seatIdx = seatB; hostConns.set(seatB, connA); }
    if (connB) { connB._seatMeta.seatIdx = seatA; hostConns.set(seatA, connB); }

    // Sync localGame players
    for (const s of lobbySeats) {
      localGame.setPlayer(s.seatIdx, {
        id: s.seatIdx === 0 ? 'host' : (s.connected ? `guest_${s.seatIdx}` : null),
        name: s.connected ? s.name : `Игрок ${s.seatIdx + 1}`,
        isBot: s.isBot,
      });
    }
  }

  function handlePartnerMessage(fromSeat, data) {
    if (!localGame || localGame.phase !== 'waiting') return;
    if (activeGameType !== 'bura' || localGame.options.mode !== '2v2') return;

    if (data.type === 'partner_request') {
      const toSeat = Number(data.toSeat);
      const fromSlot = lobbySeats[fromSeat];
      const toSlot = lobbySeats[toSeat];
      if (!fromSlot || !toSlot || !toSlot.connected || fromSeat === toSeat) return;
      if (fromSlot.teamIdx === toSlot.teamIdx) {
        if (fromSeat === 0) showToast('Вы уже в одной команде!');
        return;
      }
      pendingPartnerReq = { fromSeat, fromName: fromSlot.name, toSeat };
      if (toSeat === 0) showToast(`🤝 ${fromSlot.name} зовёт вас в напарники!`);
      broadcastLobbyRoster();
    } else if (data.type === 'partner_accept') {
      if (!pendingPartnerReq || pendingPartnerReq.toSeat !== fromSeat) return;
      const reqFrom = pendingPartnerReq.fromSeat;
      const reqTo = pendingPartnerReq.toSeat;
      const partnerSlotOfRequester = (reqFrom + 2) % 4;
      // Never move Host (seat 0) out of seat 0 — if reqTo is 0, move reqFrom to seat 2 instead!
      if (reqTo === 0) {
        swapWaitingSeats(reqFrom, 2);
      } else if (partnerSlotOfRequester === 0) {
        swapWaitingSeats(reqTo, 2);
      } else {
        swapWaitingSeats(reqTo, partnerSlotOfRequester);
      }
      const msg = `🤝 ${lobbySeats[reqFrom === 0 ? 0 : (reqTo === 0 ? 2 : reqFrom)].name} и ${lobbySeats[reqTo === 0 ? 0 : partnerSlotOfRequester].name} теперь в одной команде!`;
      pendingPartnerReq = null;
      showToast(msg);
      broadcastLobbyRoster();
    } else if (data.type === 'partner_decline') {
      if (pendingPartnerReq && (pendingPartnerReq.toSeat === fromSeat || pendingPartnerReq.fromSeat === fromSeat)) {
        pendingPartnerReq = null;
        broadcastLobbyRoster();
      }
    }
  }

  function scheduleTrickAdvance() {
    if (trickTimer) clearTimeout(trickTimer);
    trickTimer = setTimeout(() => {
      trickTimer = null;
      if (!localGame) return;
      if (activeGameType === 'durak') {
        if (localGame.phase !== 'bout_end') return;
        localGame.advanceAfterBout();
      } else {
        if (localGame.phase !== 'trick_result') return;
        localGame.advanceAfterTrick();
      }
      syncAuthoritativeState();
      maybeScheduleBotTurn();
    }, TRICK_PAUSE_MS);
  }

  function maybeScheduleBotTurn() {
    if (!localGame || (netMode !== 'bot' && netMode !== 'host')) return;
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }

    const g = localGame;
    const isPlayablePhase = activeGameType === 'azi'
      ? (g.phase === 'bidding' || g.phase === 'play')
      : (g.phase === 'attack' || g.phase === 'defend');
    if (!isPlayablePhase) return;

    let botSeatToAct = null;
    if (activeGameType !== 'azi' && activeGameType !== 'durak' && typeof g.canDeclareBura === 'function') {
      for (let offset = 0; offset < g.playerCount; offset++) {
        const idx = (g.turnSeatIdx + offset) % g.playerCount;
        if (g.players[idx]?.isBot && g.canDeclareBura(idx)) {
          botSeatToAct = idx;
          break;
        }
      }
    }

    if (botSeatToAct === null) {
      const activePlayer = g.players[g.turnSeatIdx];
      if (!activePlayer || !activePlayer.isBot) return;
      botSeatToAct = g.turnSeatIdx;
    }

    const scheduledSeat = botSeatToAct;
    botTimer = setTimeout(() => {
      botTimer = null;
      if (!localGame) return;
      const isBuraGame = activeGameType !== 'azi' && activeGameType !== 'durak';
      const canOutOfTurnBura = isBuraGame && typeof localGame.canDeclareBura === 'function' && localGame.canDeclareBura(scheduledSeat);
      const seatIdx = canOutOfTurnBura ? scheduledSeat : localGame.turnSeatIdx;
      if (!localGame.players[seatIdx]?.isBot) return;
      try {
        if (activeGameType === 'azi') {
          const dec = chooseAziBotAction(localGame, seatIdx);
          if (!dec) return;
          if (dec.action === 'bid') localGame.bid(seatIdx, dec.bidAction, dec.raiseTo ?? null);
          else if (dec.action === 'play_card') {
            localGame.playCard(seatIdx, dec.cardId);
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          }
        } else if (activeGameType === 'durak') {
          const dec = chooseDurakBotAction(localGame, seatIdx);
          if (!dec) return;
          if (dec.action === 'durak_attack') localGame.attackCard(seatIdx, dec.cardId);
          else if (dec.action === 'durak_transfer') localGame.transferCard(seatIdx, dec.cardId);
          else if (dec.action === 'durak_defend') localGame.defendCard(seatIdx, dec.cardId, dec.targetIdx);
          else if (dec.action === 'durak_bito') localGame.bito(seatIdx);
          else if (dec.action === 'durak_take') localGame.takeCards(seatIdx);
          if (localGame.phase === 'bout_end') scheduleTrickAdvance();
        } else {
          const dec = chooseBotAction(localGame, seatIdx);
          if (!dec) return;
          if (dec.action === 'declare_bura') localGame.declareBura(seatIdx);
          else if (dec.action === 'declare_win_60') localGame.declareWinOver60(seatIdx);
          else if (dec.action === 'attack') localGame.attack(seatIdx, dec.cardIds);
          else if (dec.action === 'defend') {
            localGame.defend(seatIdx, dec.cardIds, dec.mode);
            if (localGame.phase === 'trick_result') scheduleTrickAdvance();
          }
        }
        syncAuthoritativeState();
        maybeScheduleBotTurn();
      } catch (err) { console.error(err); }
    }, BOT_DELAY_MS);
  }

  function handleAuthoritativeAction(seatIdx, msg) {
    if (!localGame) return;
    try {
      if (activeGameType === 'azi') {
        switch (msg.type) {
          case 'azi_bid':
            localGame.bid(seatIdx, msg.bidAction, msg.raiseTo ?? null);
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
      } else if (activeGameType === 'durak') {
        switch (msg.type) {
          case 'durak_attack':
            localGame.attackCard(seatIdx, msg.cardId);
            syncAuthoritativeState();
            if (localGame.phase === 'bout_end') scheduleTrickAdvance();
            else maybeScheduleBotTurn();
            break;
          case 'durak_transfer':
            localGame.transferCard(seatIdx, msg.cardId);
            syncAuthoritativeState();
            maybeScheduleBotTurn();
            break;
          case 'durak_defend':
            localGame.defendCard(seatIdx, msg.cardId, msg.targetIdx ?? null);
            syncAuthoritativeState();
            if (localGame.phase === 'bout_end') scheduleTrickAdvance();
            else maybeScheduleBotTurn();
            break;
          case 'durak_bito':
            localGame.bito(seatIdx);
            syncAuthoritativeState();
            if (localGame.phase === 'bout_end') scheduleTrickAdvance();
            else maybeScheduleBotTurn();
            break;
          case 'durak_take':
            localGame.takeCards(seatIdx);
            syncAuthoritativeState();
            if (localGame.phase === 'bout_end') scheduleTrickAdvance();
            else maybeScheduleBotTurn();
            break;
          case 'next_round':
            if (localGame.phase !== 'round_over') return;
            localGame.nextRound();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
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
            maybeScheduleBotTurn();
            break;
          case 'declare_31':
            localGame.declareWinOver60(seatIdx);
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
      else { const c = hostConns.get(seatIdx); if (c && c.open) c.send({ type: 'error', message: errMsg }); }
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
    dragAttackCards = [];
    dragBeatMap.clear();
    if (netMode === 'bot' || netMode === 'host') handleAuthoritativeAction(0, msg);
    else if (netMode === 'guest') {
      if (guestConn && guestConn.open) {
        if (msg.type === 'declare_bura') buraCountThisMatch += 1;
        if (msg.type === 'rematch') { matchStatsRecorded = false; buraCountThisMatch = 0; }
        guestConn.send(msg);
      } else showToast('Соединение потеряно', true);
    }
  }

  function startBotGame() {
    cleanupNetwork();
    netMode = 'bot';
    const opts = getSelectedOptions();
    activeGameType = opts.gameType;
    currentRoomCode = 'БОТ';
    chatMessages.innerHTML = '';

    localGame = activeGameType === 'azi'
      ? new AziGame(opts)
      : activeGameType === 'durak'
      ? new DurakGame(opts)
      : new BuraGame(opts);
    localGame.setPlayer(0, { id: 'me', name: getPlayerName(), isBot: false });
    const botNames = ['Бот Азамат', 'Бот Мастер', 'Бот Тимур', 'Бот Арман', 'Бот Дамир'];
    for (let i = 1; i < localGame.playerCount; i++) {
      const label = activeGameType === 'bura' && opts.mode === '2v2' && i === 2 ? 'Напарник Бот' : botNames[(i - 1) % botNames.length];
      localGame.setPlayer(i, { id: `bot${i}`, name: label, isBot: true });
    }
    localGame.startMatch();
    if (currentRoomCode) BuraAuth.removeOpenRoom(currentRoomCode).catch(() => {});
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  function createFriendRoom(overrideGameType = null) {
    if (typeof window.Peer === 'undefined') { showToast('Не удалось загрузить PeerJS.', true); return null; }
    cleanupNetwork();
    stopDmPolling();
    netMode = 'host';
    const opts = getSelectedOptions(overrideGameType);
    activeGameType = opts.gameType;
    currentRoomCode = generateRoomCode();
    chatMessages.innerHTML = '';

    localGame = activeGameType === 'azi'
      ? new AziGame(opts)
      : activeGameType === 'durak'
      ? new DurakGame(opts)
      : new BuraGame(opts);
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
      ? `Комната АЗИ (${totalSeats} чел.) — ждём друзей`
      : activeGameType === 'durak'
      ? `Комната ДУРАК (${totalSeats} чел.) — ждём друзей`
      : (opts.mode === '2v2' ? 'Комната БУРА 2×2 — ждём друзей' : opts.mode === 'ffa4' ? 'Комната БУРА (4 сам за себя)' : 'Комната БУРА 1×1');
    waitingSubtitle.textContent = 'Отправьте код или ссылку друзьям:';
    btnStartWithBots.classList.toggle('hidden', totalSeats <= 2);

    gameState = localGame.getStateForPlayer(0);
    renderGame();
    renderWaitingRoster();

    peer = new window.Peer(ROOM_PREFIX + currentRoomCode, PEER_CONFIG);
    peer.on('open', () => {
      showToast(`Комната ${currentRoomCode} создана!`);
      BuraAuth.publishOpenRoom({
        code: currentRoomCode,
        hostName: getPlayerName(),
        gameType: activeGameType,
        modeLabel: waitingTitle.textContent.replace(' — ждём друзей', ''),
        deckTheme: selectedDeckTheme,
        currentPlayers: 1,
        maxPlayers: totalSeats,
      }).catch(() => {});
    });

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
      const seatMeta = { seatIdx: emptySeat.seatIdx };
      incoming._seatMeta = seatMeta;
      hostConns.set(seatMeta.seatIdx, incoming);
      emptySeat.connected = true;

      incoming.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        const curSeat = seatMeta.seatIdx;
        if (data.type === 'hello') {
          const gName = String(data.name || 'Друг').trim().slice(0, 20) || 'Друг';
          if (typeof data.avatarIdx === 'number') seatAvatarMap[curSeat] = data.avatarIdx;
          lobbySeats[curSeat].name = gName;
          localGame.setPlayer(curSeat, { id: `guest_${curSeat}`, name: gName, isBot: false });
          showToast(`${gName} зашёл за стол!`);
          broadcastLobbyRoster();
          const isBura2v2 = activeGameType === 'bura' && localGame.options.mode === '2v2';
          if (!isBura2v2 && lobbySeats.every((s) => s.connected)) {
            localGame.startMatch();
            syncAuthoritativeState();
            maybeScheduleBotTurn();
          }
        } else if (data.type === 'emote_burst') {
          spawnFlyingEmote(data.emoji, data.fromName);
          for (const [otherSeat, c] of hostConns.entries()) {
            if (otherSeat !== curSeat && c.open) c.send(data);
          }
        } else if (data.type === 'partner_request' || data.type === 'partner_accept' || data.type === 'partner_decline') {
          handlePartnerMessage(curSeat, data);
        } else if (data.type === 'meme_broadcast') {
          showMemeOverlay(data.meme, `😈 ${data.fromName} передаёт привет!`);
          for (const [otherSeat, c] of hostConns.entries()) {
            if (otherSeat !== curSeat && c.open) c.send(data);
          }
        } else if (data.type === 'chat') {
          const text = String(data.text || '').trim().slice(0, 120);
          if (!text) return;
          const fromName = localGame.players[curSeat].name;
          appendChatMessage(fromName, text, false);
          for (const c of hostConns.values()) if (c.open) c.send({ type: 'chat', fromName, text, senderSeat: curSeat });
        } else if (data.type === 'leave') handleGuestDisconnect(curSeat);
        else handleAuthoritativeAction(curSeat, data);
      });
      incoming.on('close', () => handleGuestDisconnect(seatMeta.seatIdx));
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
    } else if (localGame.playerCount > 2) {
      localGame.players[seatIdx].isBot = true;
      localGame.players[seatIdx].name += ' (Бот)';
      showToast('Игрок отключился — его заменил Бот');
      syncAuthoritativeState();
      maybeScheduleBotTurn();
    } else leaveToLobby('Соперник покинул стол', true);
  }

  function startHostRoomWithBots() {
    if (netMode !== 'host' || !localGame || localGame.phase !== 'waiting') return;
    const botNames = ['Бот Мастер', 'Бот Азамат', 'Бот Тимур', 'Бот Арман', 'Бот Дамир'];
    let b = 0;
    for (const slot of lobbySeats) {
      if (!slot.connected) {
        const bName = botNames[b++ % botNames.length];
        slot.connected = true; slot.isBot = true; slot.name = bName;
        localGame.setPlayer(slot.seatIdx, { id: `bot_${slot.seatIdx}`, name: bName, isBot: true });
      }
    }
    localGame.startMatch();
    if (currentRoomCode) BuraAuth.removeOpenRoom(currentRoomCode).catch(() => {});
    syncAuthoritativeState();
    maybeScheduleBotTurn();
  }

  function joinFriendRoom(rawCode) {
    if (typeof window.Peer === 'undefined') { showToast('Не удалось загрузить PeerJS.', true); return; }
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
      if (netMode === 'guest' && (!guestConn || !guestConn.open)) leaveToLobby(`Не удалось подключиться к ${code}`, true);
    }, 12000);

    peer.on('open', () => {
      guestConn = peer.connect(ROOM_PREFIX + code, { reliable: true });
      guestConn.on('open', () => { clearTimeout(connectTimeout); guestConn.send({ type: 'hello', name: getPlayerName(), avatarIdx: selectedAvatarIdx }); });
      guestConn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'waiting_roster') {
          lobbySeats = data.roster || [];
          if (typeof data.yourSeatIdx === 'number') myWaitingSeatIdx = data.yourSeatIdx;
          pendingPartnerReq = data.pendingPartnerReq || null;
          waitingTitle.textContent = lobbySeats.some((s) => s.teamIdx !== null)
            ? 'Комната 2×2 — выберите напарника!'
            : 'Вы в комнате — ждём остальных…';
          renderWaitingRoster();
        } else if (data.type === 'game_state') {
          seatAvatarMap = data.avatars || {};
          gameState = data.state;
          activeGameType = gameState.gameType || 'bura';
          renderGame();
        } else if (data.type === 'emote_burst') {
          spawnFlyingEmote(data.emoji, data.fromName);
        } else if (data.type === 'meme_broadcast') {
          showMemeOverlay(data.meme, `😈 ${data.fromName} передаёт привет!`);
        } else if (data.type === 'rematch_waiting') {
          rematchStatus.textContent = data.text || 'Ожидание реванша…';
          rematchStatus.classList.remove('hidden');
        } else if (data.type === 'chat') {
          appendChatMessage(data.fromName, data.text, gameState && data.senderSeat === gameState.mySeatIdx);
        } else if (data.type === 'error') showToast(data.message || 'Ошибка', true);
        else if (data.type === 'leave') leaveToLobby('Хост закрыл комнату', true);
      });
      guestConn.on('close', () => { clearTimeout(connectTimeout); if (netMode === 'guest') leaveToLobby('Соединение разорвано', true); });
    });

    peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      leaveToLobby(err.type === 'peer-unavailable' ? `Комната ${code} не найдена!` : `Ошибка: ${err.type || err.message}`, true);
    });
  }

  function sendPartnerMsg(payload) {
    if (netMode === 'host') handlePartnerMessage(0, payload);
    else if (netMode === 'guest' && guestConn && guestConn.open) guestConn.send(payload);
  }

  function renderWaitingRoster() {
    waitingPlayersList.innerHTML = '';
    const is2v2 = lobbySeats.length === 4 && lobbySeats.some((s) => s.teamIdx !== null);
    const mySlot = lobbySeats[myWaitingSeatIdx];

    // If someone sent ME a partner request, show accept/decline banner!
    if (is2v2 && pendingPartnerReq && pendingPartnerReq.toSeat === myWaitingSeatIdx) {
      const reqBanner = document.createElement('div');
      reqBanner.className = 'partner-req-banner';
      reqBanner.innerHTML = `
        <span>🤝 <strong>${escapeHtml(pendingPartnerReq.fromName)}</strong> зовёт тебя в напарники!</span>
        <div class="friend-actions">
          <button class="btn btn-success btn-xs btn-p-accept" type="button">✓ Принять</button>
          <button class="btn btn-danger btn-xs btn-p-decline" type="button">✕</button>
        </div>
      `;
      reqBanner.querySelector('.btn-p-accept').addEventListener('click', () => sendPartnerMsg({ type: 'partner_accept' }));
      reqBanner.querySelector('.btn-p-decline').addEventListener('click', () => sendPartnerMsg({ type: 'partner_decline' }));
      waitingPlayersList.appendChild(reqBanner);
    }

    for (const s of lobbySeats) {
      const row = document.createElement('div');
      row.className = 'waiting-player-row';
      const isMe = s.seatIdx === myWaitingSeatIdx;
      const teamLabel = s.teamIdx !== null && s.teamIdx !== undefined
        ? (s.teamIdx === 0 ? '<span class="team-badge team-a">Команда А</span>' : '<span class="team-badge team-b">Команда Б</span>')
        : '';

      const canRequestPartner =
        is2v2 &&
        mySlot &&
        !isMe &&
        s.connected &&
        !s.isBot &&
        s.teamIdx !== mySlot.teamIdx;

      const isPendingToThis =
        pendingPartnerReq &&
        pendingPartnerReq.fromSeat === myWaitingSeatIdx &&
        pendingPartnerReq.toSeat === s.seatIdx;

      row.innerHTML = `
        <span>${escapeHtml(s.name)}${isMe ? ' (вы)' : ''}</span>
        <span class="waiting-row-right">
          ${teamLabel}
          ${canRequestPartner ? `<button class="btn btn-gold btn-xs btn-ask-partner" type="button" ${isPendingToThis ? 'disabled' : ''}>${isPendingToThis ? 'Запрос…' : '🤝 В напарники'}</button>` : ''}
          ${s.connected ? '✅' : '⏳'}
        </span>
      `;
      const askBtn = row.querySelector('.btn-ask-partner');
      if (askBtn) {
        askBtn.addEventListener('click', () => sendPartnerMsg({ type: 'partner_request', toSeat: s.seatIdx }));
      }
      waitingPlayersList.appendChild(row);
    }
  }

  // --- Card Rendering + Real Drag-and-Drop ---
  const isRedSuit = (suit) => suit === 'hearts' || suit === 'diamonds';
  const currentDeckTheme = () => gameState?.options?.deckTheme || selectedDeckTheme || 'classic';


  // Keep one large suit on the small cards in the trick and use a full layout in hand.
  function classicFace(rank, suit) {
    const count = Number(rank);
    const marks = [];
    if (count >= 2 && count <= 10) {
      const rows = count >= 9 ? [16, 39, 61, 84] : count >= 6 ? [16, 50, 84] : [16, 84];
      for (const y of rows) {
        for (const x of count < 4 ? [30] : [15, 45]) marks.push([x, y]);
      }
      if ([3, 5, 9].includes(count)) marks.push([30, 50]);
      if ([7, 8, 10].includes(count)) marks.push([30, 32]);
      if ([8, 10].includes(count)) marks.push([30, 68]);
    }
    const face = marks.length
      ? marks.map(([x, y]) => `<text transform="translate(${x} ${y}) rotate(${y > 50 ? 180 : 0})" y="7">${suit}</text>`).join('')
      : `<path d="M30 5 58 50 30 95 2 50Z" fill="none" stroke="currentColor" opacity=".32"/>
         <text x="30" y="64" font-size="44">${suit}</text>
         ${rank === 'A' ? '' : '<path d="M17 25 14 12 24 18 30 7 36 18 46 12 43 25Z" fill="#cf9536"/>'}`;
    return `<svg class="classic-face" viewBox="0 0 60 100" aria-hidden="true">${face}</svg>`;
  }

  function createCardElement(card, { trumpSuit = null, selectable = false, selectedOrder = 0, showPoints = true, throwAnim = false, illegal = false, onClick = null, draggable = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.cardId = card.id;
    if (isRedSuit(card.suit)) el.classList.add('red');
    if (trumpSuit && card.suit === trumpSuit) el.classList.add('trump-card-glow');
    if (selectedOrder > 0) el.classList.add('selected');
    if (illegal) el.classList.add('azi-illegal');
    if (throwAnim) el.classList.add('card-throw-anim');

    const themeId = currentDeckTheme();
    if (themeId === 'cartoon') {
      renderCartoonCard(el, card, { selectedOrder, showPoints });
    } else {
      const usedSprite = applyCardSprite(el, themeId, card);
      const rankText = RANK_LABELS[card.rank] || card.rank;
      const suitSym = SUIT_SYMBOLS[card.suit] || '';

      el.innerHTML = `
        ${selectedOrder > 0 ? `<span class="card-order-badge">${selectedOrder}</span>` : ''}
        ${!usedSprite ? `
          <div class="card-corner"><span class="card-rank">${rankText}</span><span class="card-suit-sm">${suitSym}</span></div>
          <div class="card-center-suit">${suitSym}</div>
          ${classicFace(card.rank, suitSym)}
          <div class="card-corner bottom"><span class="card-rank">${rankText}</span><span class="card-suit-sm">${suitSym}</span></div>
        ` : ''}
        ${showPoints && card.points > 0 ? `<span class="card-pts-tag">+${card.points}</span>` : ''}
      `;
    }

    if (selectable && !illegal) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', (RANK_LABELS[card.rank] || card.rank) + ' ' + SUIT_SYMBOLS[card.suit]);
      el.setAttribute('aria-pressed', String(selectedOrder > 0));
      el.addEventListener('keydown', event => {
        if (!['Enter', ' '].includes(event.key) || event.repeat || !gameState?.isMyTurn) return;
        event.preventDefault();
        const index = [...myHandEl.children].indexOf(el);
        (onClick || handleBuraCardClick)(card);
        myHandEl.children[index]?.focus({ preventScroll: true });
      });
    }
    if (draggable && selectable && !illegal) {
      attachCardDrag(el, card, onClick);
    } else if (selectable && !illegal) {
      el.addEventListener('click', () => (onClick ? onClick(card) : handleBuraCardClick(card)));
    }
    return el;
  }

  function createCardBackElement({ throwAnim = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card-back';
    applyBackSprite(el, currentDeckTheme());
    if (throwAnim) el.classList.add('card-throw-anim');
    return el;
  }

  // Smooth Pointer Drag-and-Drop (works on Desktop Mouse & Mobile Touch!)
  function attachCardDrag(cardEl, card, clickCallback) {
    cardEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!gameState || !gameState.isMyTurn) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;
      let hoveredSlot = null;

      const clearHighlights = () => {
        centerDropZone.classList.remove('drop-table-active');
        discardDropZone.classList.remove('drop-hover');
        document.querySelectorAll('.table-card-slot').forEach((s) => {
          s.classList.remove('drop-target-valid', 'drop-target-invalid');
        });
      };

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) > 9) {
          dragging = true;
          cardEl.classList.add('dragging-source');
          ghost = cardEl.cloneNode(true);
          ghost.classList.remove('dragging-source', 'selected');
          ghost.classList.add('drag-ghost');
          ghost.style.width = `${cardEl.offsetWidth}px`;
          ghost.style.height = `${cardEl.offsetHeight}px`;
          document.body.appendChild(ghost);
          if (gameState.gameType === 'bura' && gameState.phase === 'defend') {
            discardDropZone.classList.remove('hidden');
          }
        }
        if (!dragging || !ghost) return;

        ghost.style.left = `${ev.clientX}px`;
        ghost.style.top = `${ev.clientY}px`;
        clearHighlights();
        hoveredSlot = null;

        const elUnder = document.elementFromPoint(ev.clientX, ev.clientY);
        if (!elUnder) return;

        const isAzi = gameState.gameType === 'azi';
        const isDurak = gameState.gameType === 'durak';
        if (isAzi || (isDurak && gameState.phase === 'attack') || (!isDurak && gameState.phase === 'attack')) {
          if (elUnder.closest('#center-drop-zone')) {
            centerDropZone.classList.add('drop-table-active');
          }
        } else if (isDurak && gameState.phase === 'defend') {
          const slot = elUnder.closest('.table-card-slot[data-durak-idx]');
          if (slot) {
            const targetIdx = Number(slot.dataset.durakIdx);
            const pair = gameState.table.pairs[targetIdx];
            if (pair && !pair.def) {
              const beats = canBeatDurak(card, pair.atk, gameState.trumpSuit);
              slot.classList.add(beats ? 'drop-target-valid' : 'drop-target-invalid');
              hoveredSlot = { slot, targetIdx, beats };
            }
          }
        } else if (gameState.phase === 'defend') {
          const disc = elUnder.closest('#discard-drop-zone');
          if (disc) {
            discardDropZone.classList.add('drop-hover');
            return;
          }
          const slot = elUnder.closest('.table-card-slot[data-target-idx]');
          if (slot) {
            const targetIdx = Number(slot.dataset.targetIdx);
            const targetCard = gameState.table.currentWinningCards[targetIdx];
            if (targetCard && !dragBeatMap.has(targetIdx)) {
              const beats = canBeatSingle(card, targetCard, gameState.trumpSuit);
              slot.classList.add(beats ? 'drop-target-valid' : 'drop-target-invalid');
              hoveredSlot = { slot, targetIdx, beats };
            }
          }
        }
      };

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        if (!dragging) {
          // It was a tap/click!
          if (clickCallback) clickCallback(card);
          else handleBuraCardClick(card);
          return;
        }

        cardEl.classList.remove('dragging-source');
        if (ghost) ghost.remove();
        clearHighlights();

        const elUnder = document.elementFromPoint(ev.clientX, ev.clientY);
        const isAzi = gameState.gameType === 'azi';
        const isDurak = gameState.gameType === 'durak';

        if (isAzi && gameState.phase === 'play') {
          if (elUnder && elUnder.closest('#center-drop-zone')) {
            dispatchMyAction({ type: 'azi_play', cardId: card.id });
          }
          return;
        }

        if (isDurak && gameState.phase === 'attack') {
          if (elUnder && elUnder.closest('#center-drop-zone')) {
            dispatchMyAction({ type: 'durak_attack', cardId: card.id });
          }
          return;
        }

        if (isDurak && gameState.phase === 'defend') {
          if (hoveredSlot && hoveredSlot.beats) {
            playSlamSound();
            dispatchMyAction({ type: 'durak_defend', cardId: card.id, targetIdx: hoveredSlot.targetIdx });
          } else if (elUnder && elUnder.closest('#center-drop-zone')) {
            // If dropped on empty table area with a transferable card in Переводной mode -> Transfer!
            const canTr = (gameState.me.transferableCardIds || []).includes(card.id);
            if (canTr) {
              playSlamSound();
              dispatchMyAction({ type: 'durak_transfer', cardId: card.id });
            } else {
              dispatchMyAction({ type: 'durak_defend', cardId: card.id });
            }
          }
          return;
        }

        if (!isAzi && gameState.phase === 'attack') {
          if (elUnder && elUnder.closest('#center-drop-zone')) {
            if (dragAttackCards.length > 0 && dragAttackCards[0].suit !== card.suit) {
              showToast('Можно бросать только карты одной масти! Нажмите «✓ Всё» или «↩ Вернуть».', true);
              return;
            }
            if (!dragAttackCards.some((c) => c.id === card.id)) {
              playThrowSound();
              dragAttackCards.push(card);
              selectedCardIds = [];
              renderGameTableCards(false);
              renderBuraHandAndActions();
            }
          }
          return;
        }

        if (!isAzi && gameState.phase === 'defend') {
          const needed = gameState.table.attackCount;
          if (elUnder && elUnder.closest('#discard-drop-zone')) {
            if (needed === 1) {
              dispatchMyAction({ type: 'defend', cardIds: [card.id], mode: 'discard' });
              selectedCardIds = [];
            } else {
              if (!selectedCardIds.includes(card.id)) selectedCardIds.push(card.id);
              if (selectedCardIds.length >= needed) {
                dispatchMyAction({ type: 'defend', cardIds: selectedCardIds.slice(0, needed), mode: 'discard' });
                selectedCardIds = [];
              } else {
                showToast(`Выберите ещё ${needed - selectedCardIds.length} карт(ы) для сброса`);
                renderBuraHandAndActions();
              }
            }
            return;
          }

          if (hoveredSlot && hoveredSlot.beats) {
            playSlamSound();
            dragBeatMap.set(hoveredSlot.targetIdx, card);
            if (dragBeatMap.size >= needed) {
              const orderedIds = [];
              for (let i = 0; i < needed; i++) orderedIds.push(dragBeatMap.get(i).id);
              dragBeatMap.clear();
              selectedCardIds = [];
              dispatchMyAction({ type: 'defend', cardIds: orderedIds, mode: 'beat' });
            } else {
              renderGameTableCards(false);
              renderBuraHandAndActions();
            }
          } else if (hoveredSlot && !hoveredSlot.beats) {
            showToast('Эта карта не бьёт карту соперника! Перетащи в «Скинуть втёмную» или возьми карту старше.', true);
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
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
      renderBuraHandAndActions();
    } else if (gameState.phase === 'defend') {
      const needed = gameState.table.attackCount;
      if (idx !== -1) selectedCardIds.splice(idx, 1);
      else {
        if (selectedCardIds.length >= needed) selectedCardIds.shift();
        selectedCardIds.push(card.id);
      }
      playTone(430, 0.04, 'sine', 0.04);
      renderBuraHandAndActions();
    }
  }

  // Applies realistic curved hand fan (веер) that automatically tightens overlap as card count grows!
  function applyHandFan() {
    const cards = [...myHandEl.querySelectorAll('.card')];
    const n = cards.length;
    if (n === 0) return;

    const cardW = cards[0].offsetWidth || (window.innerWidth <= 640 ? 62 : 86);
    const fanMargin = Math.min(84, n * 12);
    const availW = Math.max(200, (myHandEl.parentElement?.clientWidth || window.innerWidth) - fanMargin);
    const maxStep = cardW * 0.66;
    const fitStep = n > 1 ? (availW - cardW) / (n - 1) : cardW;
    const step = Math.max(14, Math.min(maxStep, fitStep));
    const overlapPx = n > 1 ? Math.round(step - cardW) : 0;

    const mid = (n - 1) / 2;
    const maxAngle = Math.min(18, Math.max(6, n * 2.2));
    const stepAngle = n > 1 ? (maxAngle * 2) / (n - 1) : 0;
    const curveFactor = n > 8 ? 0.55 : n > 5 ? 1.2 : 2.6;

    cards.forEach((el, i) => {
      const offset = i - mid;
      const angle = offset * stepAngle;
      const yLift = Math.min(18, Math.abs(offset) * Math.abs(offset) * curveFactor);
      el.style.marginLeft = i === 0 ? '0px' : `${overlapPx}px`;
      el.style.setProperty('--fan-angle', `${angle.toFixed(1)}deg`);
      el.style.setProperty('--fan-y', `${yLift.toFixed(1)}px`);
      el.style.setProperty('--fan-z', String(i + 1));
      el.style.setProperty('--fan-spread', '0px');

      const spreadAmt = n > 8 ? 18 : 13;
      const spreadAround = (focusIdx) => {
        cards.forEach((other, j) => {
          if (focusIdx === -1) {
            other.style.setProperty('--fan-spread', '0px');
            other.classList.remove('card-peek');
          } else if (j < focusIdx) {
            other.style.setProperty('--fan-spread', `${-spreadAmt}px`);
            other.classList.remove('card-peek');
          } else if (j > focusIdx) {
            other.style.setProperty('--fan-spread', `${spreadAmt + 4}px`);
            other.classList.remove('card-peek');
          } else {
            other.style.setProperty('--fan-spread', '0px');
            other.classList.add('card-peek');
          }
        });
      };

      el.addEventListener('pointerenter', () => spreadAround(i));
      el.addEventListener('pointerdown', () => spreadAround(i));
      el.addEventListener('pointerleave', () => spreadAround(-1));
    });
  }
  window.addEventListener('resize', () => { if (gameState) applyHandFan(); });

  function renderBuraHandAndActions() {
    const usedByDrag = new Set([
      ...dragBeatMap.values().map((c) => c.id),
      ...dragAttackCards.map((c) => c.id),
    ]);
    const hand = (gameState.me.hand || []).filter((c) => !usedByDrag.has(c.id));
    const handIdSet = new Set(hand.map((c) => c.id));
    selectedCardIds = selectedCardIds.filter((id) => handIdSet.has(id));

    myHandEl.innerHTML = '';
    const canSelect = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');
    hand.forEach((card, i) => {
      const selIdx = selectedCardIds.indexOf(card.id);
      myHandEl.appendChild(createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canSelect,
        draggable: canSelect,
        selectedOrder: selIdx !== -1 ? selIdx + 1 : 0,
      }));
    });

    const isAttack = gameState.phase === 'attack' && gameState.isMyTurn;
    const isDefend = gameState.phase === 'defend' && gameState.isMyTurn;
    const hasDraggedAttack = isAttack && dragAttackCards.length > 0;

    discardDropZone.classList.toggle('hidden', !isDefend);
    btnAttack.classList.toggle('hidden', !isAttack || hasDraggedAttack);
    btnDragDone.classList.toggle('hidden', !hasDraggedAttack);
    btnDragUndo.classList.toggle('hidden', !hasDraggedAttack);
    if (hasDraggedAttack) {
      btnDragDone.textContent = `✓ Всё (${dragAttackCards.length})`;
    }
    btnBeat.classList.toggle('hidden', !isDefend);
    btnDiscard.classList.toggle('hidden', !isDefend);
    btnDeclare31.classList.toggle('hidden', !gameState.me.canDeclareThirtyOne);
    btnDeclareBura.classList.toggle('hidden', !gameState.me.canDeclareBura);
    if (gameState.me.canDeclareBura) {
      btnDeclareBura.textContent = gameState.isMyTurn ? '🔥 БУРА!' : '🔥 БУРА! (вне очереди)';
    }
    btnDurakTransfer.classList.add('hidden');
    btnDurakBito.classList.add('hidden');
    btnDurakTake.classList.add('hidden');
    btnAziCall.classList.add('hidden');
    aziRaiseBox.classList.add('hidden');
    btnAziFold.classList.add('hidden');
    applyHandFan();

    const selectedCards = selectedCardIds.map((id) => hand.find((c) => c.id === id)).filter(Boolean);
    if (isAttack) {
      btnAttack.disabled = selectedCards.length < 1;
      btnAttack.textContent = selectedCards.length > 0 ? `Пойти (${selectedCards.length})` : 'Пойти';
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
        ? `Сбросить (${selectedCards.length}/${needed})`
        : partnerWinning ? `🤝 Дать очки напарнику (${needed})` : `Скинуть втёмную (${needed})`;
    }
  }

  function renderAziHandAndActions() {
    const hand = gameState.me.hand || [];
    const legalSet = new Set(gameState.me.legalCardIds || []);
    const canPlay = gameState.phase === 'play' && gameState.isMyTurn && !gameState.me.folded;

    discardDropZone.classList.add('hidden');
    myHandEl.innerHTML = '';
    hand.forEach((card, i) => {
      const isLegal = !canPlay || legalSet.has(card.id);
      myHandEl.appendChild(createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canPlay,
        draggable: canPlay && isLegal,
        illegal: canPlay && !isLegal,
        showPoints: false,
        onClick: (c) => dispatchMyAction({ type: 'azi_play', cardId: c.id }),
      }));
    });

    btnAttack.classList.add('hidden');
    btnDragDone.classList.add('hidden');
    btnDragUndo.classList.add('hidden');
    btnBeat.classList.add('hidden');
    btnDiscard.classList.add('hidden');
    btnDeclare31.classList.add('hidden');
    btnDeclareBura.classList.add('hidden');
    btnDurakTransfer.classList.add('hidden');
    btnDurakBito.classList.add('hidden');
    btnDurakTake.classList.add('hidden');

    const isBidding = gameState.phase === 'bidding' && gameState.isMyTurn && !gameState.me.spectating;
    btnAziCall.classList.toggle('hidden', !isBidding);
    aziRaiseBox.classList.toggle('hidden', !isBidding);
    btnAziFold.classList.toggle('hidden', !isBidding);
    if (isBidding) {
      const curHits = gameState.currentHits || 3;
      const myCommitted = gameState.me.committedHits || 3;
      const nextCall = curHits === 3 ? 5 : curHits;
      btnAziCall.textContent = curHits === 3 ? '✓ Играю (5 ударов)' : `✓ Уравнять (${nextCall} уд.)`;
      btnAziFold.textContent = `✕ Сбросить (${myCommitted} уд.)`;

      const minRaise = Math.min(200, Math.max(5, curHits + 1));
      aziRaiseInput.min = String(minRaise);
      if (Number(aziRaiseInput.value) < minRaise) {
        aziRaiseInput.value = String(Math.min(200, curHits < 10 ? 10 : curHits + 10));
      }
      btnAziRaise.disabled = curHits >= 200;
    }
    applyHandFan();
  }

  function renderDurakHandAndActions() {
    const hand = gameState.me.hand || [];
    const legalSet = new Set(gameState.me.legalCardIds || []);
    const canPlay = gameState.isMyTurn && (gameState.phase === 'attack' || gameState.phase === 'defend');

    discardDropZone.classList.add('hidden');
    myHandEl.innerHTML = '';
    hand.forEach((card, i) => {
      const isLegal = !canPlay || legalSet.has(card.id);
      myHandEl.appendChild(createCardElement(card, {
        trumpSuit: gameState.trumpSuit,
        selectable: canPlay,
        draggable: canPlay && isLegal,
        illegal: canPlay && !isLegal,
        showPoints: false,
        onClick: () => {}, // В Дураке карты только перетаскиваются — касание просто приоткрывает карту в руке!
      }));
    });

    btnAttack.classList.add('hidden');
    btnDragDone.classList.add('hidden');
    btnDragUndo.classList.add('hidden');
    btnBeat.classList.add('hidden');
    btnDiscard.classList.add('hidden');
    btnDeclare31.classList.add('hidden');
    btnDeclareBura.classList.add('hidden');
    btnAziCall.classList.add('hidden');
    aziRaiseBox.classList.add('hidden');
    btnAziFold.classList.add('hidden');
    applyHandFan();

    btnDurakTransfer.classList.toggle('hidden', !gameState.me.canTransfer);
    btnDurakBito.classList.toggle('hidden', !gameState.me.canBito);
    if (gameState.me.canBito) {
      btnDurakBito.textContent = gameState.defenderTaking ? '✓ Отдать (Бито)' : '✓ Бито';
    }
    btnDurakTake.classList.toggle('hidden', !gameState.me.canTake);
    applyHandFan();
  }

  function renderOpponentsRing(isAzi, isDurak, isBura2v2, isBuraFfa) {
    seatZoneTop.innerHTML = '';
    seatZoneLeft.innerHTML = '';
    seatZoneRight.innerHTML = '';

    const seats = gameState.seats;
    const n = seats.length;
    const opponents = [];
    for (let offset = 1; offset < n; offset++) {
      opponents.push(seats[(gameState.mySeatIdx + offset) % n]);
    }

    const buildSeatEl = (seat) => {
      const box = document.createElement('div');
      box.dataset.seat = seat.seatIdx;
      box.className = `opp-seat-card${seat.isTurn ? ' active-turn' : ''}${seat.folded || seat.out ? ' folded-seat' : ''}`;

      let badgeHtml = '';
      if (isBura2v2) {
        const isPartner = seat.teamIdx === gameState.myTeamIdx;
        badgeHtml = `<span class="team-badge ${isPartner ? 'team-a' : 'team-b'}">${isPartner ? 'Напарник' : 'Ком. Б'}</span>`;
      } else if (isDurak) {
        if (seat.out) badgeHtml = '<span class="team-badge team-a">✓ Вышел</span>';
        else if (seat.isAttacker) badgeHtml = '<span class="team-badge team-a">⚔ Ходит</span>';
        else if (seat.isDefender) badgeHtml = '<span class="team-badge team-b">🛡 Отбой</span>';
      } else if (isAzi) {
        if (seat.isDealer) badgeHtml += '<span class="team-badge team-a">🎩 Дилер</span>';
        if (seat.spectating) badgeHtml += '<span class="team-badge spectator-badge">👁 Смотрит</span>';
        else if (seat.folded) badgeHtml += `<span class="team-badge team-b">Сбросил (${seat.roundHitsPenalty} уд.)</span>`;
      }

      let statsHtml = '';
      if (isAzi) statsHtml = `Взяток: <strong>${seat.tricksWon}/2</strong> • 🏆${seat.wins} • 💥${seat.totalHitsTaken}`;
      else if (isDurak) statsHtml = `Карт: <strong>${seat.handCount}</strong> • 🏆${seat.wins}`;
      else if (isBuraFfa) {
        const tm = gameState.teams[seat.teamIdx];
        statsHtml = `🏆${tm.wins} • Взяток: ${tm.tricksCount}`;
      } else {
        const tm = gameState.teams[seat.teamIdx];
        statsHtml = `Взяток: <strong>${tm.tricksCount}</strong>${tm.score !== null ? ` • ${tm.score} очк.` : ''}`;
      }

      box.innerHTML = `
        <div class="opp-seat-header">
          <div class="char-avatar">${getSeatAvatar(seat.seatIdx)}</div>
          <div>
            <div class="player-name-row">
              <span>${escapeHtml(seat.name)}</span>
              ${badgeHtml}
              ${seat.isTurn && !(isDurak && seat.isAttacker) ? '<span class="turn-tag">Ходит</span>' : ''}
            </div>
            <div class="player-stats">${statsHtml}</div>
          </div>
        </div>
      `;

      const handWrap = document.createElement('div');
      handWrap.className = 'opp-seat-hand';
      const applyOppFan = (els) => {
        const len = els.length;
        if (len === 0) return;
        const mid = (len - 1) / 2;
        const maxDeg = Math.min(20, len * 4);
        const step = len > 1 ? (maxDeg * 2) / (len - 1) : 0;
        els.forEach((el, i) => {
          const off = i - mid;
          el.style.setProperty('--opp-angle', `${(off * step).toFixed(1)}deg`);
          el.style.setProperty('--opp-y', `${(Math.abs(off) * Math.abs(off) * 1.4).toFixed(1)}px`);
        });
      };

      const created = [];
      if (seat.hand) {
        seat.hand.slice(0, 7).forEach((c, i) => {
          const el = createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false });
          created.push(el);
          handWrap.appendChild(el);
        });
      } else {
        const showCount = Math.min(seat.handCount, 6);
        for (let i = 0; i < showCount; i++) {
          const el = createCardBackElement();
          created.push(el);
          handWrap.appendChild(el);
        }
      }
      applyOppFan(created);
      box.appendChild(handWrap);
      return box;
    };

    // Around-the-table placement: at most 1 player on top, others on left & right sides!
    const count = opponents.length;
    if (count === 1) {
      seatZoneTop.appendChild(buildSeatEl(opponents[0]));
    } else if (count === 2) {
      seatZoneLeft.appendChild(buildSeatEl(opponents[0]));
      seatZoneRight.appendChild(buildSeatEl(opponents[1]));
    } else if (count === 3) {
      seatZoneLeft.appendChild(buildSeatEl(opponents[0]));
      seatZoneTop.appendChild(buildSeatEl(opponents[1]));
      seatZoneRight.appendChild(buildSeatEl(opponents[2]));
    } else if (count === 4) {
      seatZoneLeft.appendChild(buildSeatEl(opponents[1]));
      seatZoneLeft.appendChild(buildSeatEl(opponents[0]));
      seatZoneTop.appendChild(buildSeatEl(opponents[2]));
      seatZoneRight.appendChild(buildSeatEl(opponents[3]));
    } else if (count >= 5) {
      seatZoneLeft.appendChild(buildSeatEl(opponents[1]));
      seatZoneLeft.appendChild(buildSeatEl(opponents[0]));
      seatZoneTop.appendChild(buildSeatEl(opponents[2]));
      seatZoneRight.appendChild(buildSeatEl(opponents[3]));
      seatZoneRight.appendChild(buildSeatEl(opponents[4]));
    }
  }

  function renderGameTableCards(animateThrow) {
    tableCardsEl.innerHTML = '';
    const isAzi = gameState.gameType === 'azi';
    const isDurak = gameState.gameType === 'durak';

    if (isDurak) {
      const isMyDefend = gameState.phase === 'defend' && gameState.isMyTurn;
      (gameState.table.pairs || []).forEach((pair, idx) => {
        const isNewest = animateThrow && idx === gameState.table.pairs.length - 1;
        const slot = document.createElement('div');
        slot.className = 'table-card-slot durak-pair-slot';
        if (isMyDefend && !pair.def) slot.dataset.durakIdx = String(idx);
        slot.appendChild(createCardElement(pair.atk, { trumpSuit: gameState.trumpSuit, showPoints: false, throwAnim: isNewest && !pair.def }));
        if (pair.def) {
          const defEl = createCardElement(pair.def, { trumpSuit: gameState.trumpSuit, showPoints: false });
          defEl.classList.add('stacked-beat-card');
          slot.appendChild(defEl);
        }
        tableCardsEl.appendChild(slot);
      });
      return;
    }

    if (isAzi) {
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
      return;
    }

    // Bura table plays
    const plays = gameState.table.plays || [];
    const isMyDefend = gameState.phase === 'defend' && gameState.isMyTurn;

    // Show cards manually dragged onto the table during Bura attack (before clicking "Всё")
    if (gameState.phase === 'attack' && gameState.isMyTurn && dragAttackCards.length > 0) {
      const group = document.createElement('div');
      group.className = 'play-group winning-play';
      group.innerHTML = '<div class="play-group-label">Ваш ход • тяните ещё этой масти или нажмите «Всё»</div>';
      const cw = document.createElement('div');
      cw.className = 'play-group-cards';
      dragAttackCards.forEach((c, i) => {
        cw.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, throwAnim: i === dragAttackCards.length - 1 }));
      });
      group.appendChild(cw);
      tableCardsEl.appendChild(group);
    }

    // Bura table plays: support BOTH "stack" (сверху на карту) and "side" (рядом)!
    if (beatStyle === 'stack' && plays.length >= 2) {
      const firstPlay = plays[0];
      const latestBeat = [...plays].reverse().find((p) => p.mode === 'beat' && p.pairing);
      const wrap = document.createElement('div');
      wrap.className = 'bura-stack-wrap';

      if (latestBeat && latestBeat.pairing) {
        latestBeat.pairing.forEach((pair, cardIdx) => {
          const slot = document.createElement('div');
          slot.className = 'table-card-slot bura-stack-pair';
          if (isMyDefend) slot.dataset.targetIdx = String(cardIdx);
          slot.appendChild(createCardElement(pair.atk, { trumpSuit: gameState.trumpSuit }));
          const defEl = createCardElement(pair.def, { trumpSuit: gameState.trumpSuit, throwAnim: animateThrow && latestBeat === plays.at(-1) });
          defEl.classList.add('stacked-beat-card');
          slot.appendChild(defEl);
          if (isMyDefend && dragBeatMap.has(cardIdx)) {
            const myStack = createCardElement(dragBeatMap.get(cardIdx), { trumpSuit: gameState.trumpSuit });
            myStack.classList.add('stacked-beat-card');
            slot.appendChild(myStack);
          }
          wrap.appendChild(slot);
        });
      } else if (firstPlay.cards) {
        const lastPlay = plays[plays.length - 1];
        firstPlay.cards.forEach((c, cardIdx) => {
          const slot = document.createElement('div');
          slot.className = 'table-card-slot bura-stack-pair';
          if (isMyDefend) slot.dataset.targetIdx = String(cardIdx);
          slot.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit }));
          if (lastPlay.mode === 'discard') {
            const topEl = lastPlay.cards
              ? createCardElement(lastPlay.cards[cardIdx], { trumpSuit: gameState.trumpSuit, throwAnim: animateThrow })
              : createCardBackElement({ throwAnim: animateThrow });
            topEl.classList.add('stacked-beat-card');
            slot.appendChild(topEl);
          }
          if (isMyDefend && dragBeatMap.has(cardIdx)) {
            const myStack = createCardElement(dragBeatMap.get(cardIdx), { trumpSuit: gameState.trumpSuit });
            myStack.classList.add('stacked-beat-card');
            slot.appendChild(myStack);
          }
          wrap.appendChild(slot);
        });
      }
      tableCardsEl.appendChild(wrap);
      return;
    }

    plays.forEach((play, idx) => {
      const isNewest = animateThrow && idx === plays.length - 1;
      const isWinning = play.seatIdx === gameState.table.currentWinningSeat;
      const group = document.createElement('div');
      group.className = `play-group${isWinning ? ' winning-play' : ''}`;
      const modeTag = play.mode === 'attack' ? 'Ход' : play.mode === 'beat' ? 'Побил ✓' : 'Скинул втёмную';
      group.innerHTML = `<div class="play-group-label">${escapeHtml(play.playerName)} • ${modeTag}</div>`;

      const cw = document.createElement('div');
      cw.className = 'play-group-cards';

      if (play.cards) {
        play.cards.forEach((c, cardIdx) => {
          const slot = document.createElement('div');
          slot.className = 'table-card-slot';
          if (isMyDefend && isWinning) {
            slot.dataset.targetIdx = String(cardIdx);
          }
          slot.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, throwAnim: isNewest }));

          // If player already dragged a card on top of this target card, show it stacked!
          if (isMyDefend && isWinning && dragBeatMap.has(cardIdx)) {
            const stacked = createCardElement(dragBeatMap.get(cardIdx), { trumpSuit: gameState.trumpSuit });
            stacked.classList.add('stacked-beat-card');
            slot.appendChild(stacked);
          }
          cw.appendChild(slot);
        });
      } else {
        for (let i = 0; i < play.count; i++) cw.appendChild(createCardBackElement({ throwAnim: isNewest }));
      }
      group.appendChild(cw);
      tableCardsEl.appendChild(group);
    });
  }

  function renderGame() {
    if (!gameState) return;
    showScreen('game');

    const isAzi = gameState.gameType === 'azi';
    const isDurak = gameState.gameType === 'durak';
    const isBura2v2 = !isAzi && !isDurak && gameState.options.mode === '2v2';
    const isBuraFfa = !isAzi && !isDurak && gameState.options.mode === 'ffa4';

    const animateDeal = gameState.dealSeq > lastDealSeq && gameState.phase !== 'waiting';
    if (animateDeal) { lastDealSeq = gameState.dealSeq; playDealSound(isAzi ? 3 : isDurak ? 5 : gameState.options.handSize); }
    const buraTriggered = !isAzi && !isDurak && gameState.buraEventSeq > lastBuraEventSeq;
    const animateThrow = gameState.table.lastPlaySeq > lastPlaySeq || buraTriggered;
    lastPlaySeq = gameState.table.lastPlaySeq;
    if (animateThrow) playThrowSound();

    // Trigger BURA MEME (IMG_3555.PNG) for EVERYONE when someone drops Bura!
    if (buraTriggered) {
      lastBuraEventSeq = gameState.buraEventSeq;
      selectedCardIds = [];
      dragAttackCards = [];
      dragBeatMap.clear();
      showMemeOverlay('bura', `🔥 ${gameState.buraEventBy || 'Игрок'} КИНУЛ БУРУ!`);
    }

    roomCodeDisplay.textContent = currentRoomCode || '-----';
    waitingCodeText.textContent = currentRoomCode || '-----';
    const deckName = DECK_THEMES[currentDeckTheme()]?.name || 'Классика';
    const modeLabel = isAzi
      ? `АЗИ • ${gameState.options.playerCount} чел.`
      : isDurak
      ? `ДУРАК (${gameState.options.durakMode === 'perevodnoy' ? 'Переводной' : 'Подкидной'}, ${gameState.options.deckSize || 36} карт)`
      : `БУРА ${isBura2v2 ? '2×2' : isBuraFfa ? '4 сам за себя' : '1×1'} • ${gameState.options.handSize} карт`;
    modePill.textContent = `${modeLabel} • ${deckName} • ⏱${gameState.options.turnTimeoutSec || 20}с`;

    waitingOverlay.classList.toggle('hidden', gameState.phase !== 'waiting');
    chatPanel.classList.toggle('hidden', netMode === 'bot');
    $('btn-copy-invite').classList.toggle('hidden', netMode === 'bot');
    buraScoreboard.classList.toggle('hidden', isAzi || isDurak || isBuraFfa);
    aziScoreboard.classList.toggle('hidden', !isAzi);

    deckBackEl.className = 'card-back deck-back';
    deckBackEl.style.backgroundImage = '';
    applyBackSprite(deckBackEl, currentDeckTheme());

    // Trigger HUGE AZI splash when nobody took 2 tricks!
    if (isAzi && gameState.aziEventSeq > lastAziEventSeq) {
      lastAziEventSeq = gameState.aziEventSeq;
      showAziSplash(gameState.lastRoundSummary?.message);
    }

    // Dealer banner in Azi
    dealerBanner.classList.toggle('hidden', !isAzi || gameState.phase === 'waiting');
    if (isAzi && gameState.dealerMessage) {
      dealerBanner.textContent = gameState.dealerMessage;
    }

    if (isAzi) {
      aziPotDisplay.textContent = gameState.currentHits;
      aziTargetDisplay.textContent = `• Раунд #${gameState.roundNumber}${gameState.isAziReplay ? ' (🔥 AZI)' : ''}`;
    } else if (!isDurak && !isBuraFfa) {
      const myTeam = gameState.teams[gameState.myTeamIdx];
      const oppTeam = gameState.teams[1 - gameState.myTeamIdx];
      scoreTeam0Name.textContent = myTeam.name;
      scoreTeam0Wins.textContent = myTeam.wins;
      scoreTeam1Wins.textContent = oppTeam.wins;
      scoreTeam1Name.textContent = oppTeam.name;
      scoreTarget.textContent = `(до ${gameState.options.targetWins})`;
    }

    renderOpponentsRing(isAzi, isDurak, isBura2v2, isBuraFfa);

    if (myAvatarEl) myAvatarEl.innerHTML = getSeatAvatar(gameState.mySeatIdx);
    if (feltTableEl) feltTableEl.classList.toggle('my-turn-glow', Boolean(gameState.isMyTurn));
    myNameEl.textContent = gameState.me.name;
    myTeamBadge.classList.toggle('hidden', !isBura2v2);
    myTurnTag.classList.toggle('hidden', !gameState.isMyTurn);
    if (isAzi) {
      const specTxt = gameState.me.spectating ? ' • 👁 Вы смотрите AZI' : '';
      myStatsLine.innerHTML = `Взяток: <strong>${gameState.me.tricksWon}/2</strong> • 🏆${gameState.me.wins} • 💥Получено: <strong>${gameState.me.totalHitsTaken} уд.</strong>${specTxt}`;
    } else if (isDurak) {
      const roleTxt = gameState.me.out ? '✓ Вы вышли!' : gameState.attackerIdx === gameState.mySeatIdx ? '⚔ Вы атакуете' : gameState.defenderIdx === gameState.mySeatIdx ? '🛡 Вы отбиваетесь' : 'Ожидание';
      myStatsLine.innerHTML = `${roleTxt} • Побед: <strong>${gameState.me.wins}</strong> • Отбой: <strong>${gameState.discardCount}</strong>`;
    } else {
      const myTeam = gameState.teams[gameState.myTeamIdx];
      myStatsLine.innerHTML = `Побед: <strong>${myTeam.wins}/${gameState.options.targetWins}</strong> • Взяток: <strong>${myTeam.tricksCount}</strong> • Очки: <strong>${gameState.me.score !== null ? gameState.me.score : 'скрыто'}</strong>`;
    }

    deckCountEl.textContent = isAzi ? '27' : gameState.deckCount;
    deckBackEl.classList.toggle('empty', !isAzi && gameState.deckCount === 0);
    trumpCardSlot.innerHTML = '';
    if (gameState.trumpCard) trumpCardSlot.appendChild(createCardElement(gameState.trumpCard, { showPoints: false }));
    if (gameState.trumpSuit) {
      trumpSuitBadge.textContent = SUIT_SYMBOLS[gameState.trumpSuit];
      trumpSuitBadge.className = `trump-suit-badge ${isRedSuit(gameState.trumpSuit) ? 'suit-red' : 'suit-black'}`;
    }

    const activePlayer = gameState.seats[gameState.turnSeatIdx];
    statusBanner.classList.toggle('my-turn', gameState.isMyTurn);
    if (isDurak) {
      if (gameState.phase === 'waiting') statusBanner.textContent = 'Ожидание игроков…';
      else if (gameState.phase === 'attack') {
        const isNeighbor = gameState.turnSeatIdx !== gameState.attackerIdx;
        const taking = Boolean(gameState.defenderTaking);
        const defName = gameState.seats[gameState.defenderIdx]?.name || 'Соперник';
        statusBanner.textContent = gameState.isMyTurn
          ? (gameState.table.pairs.length === 0
            ? 'Ваш ход: перетащите карту на стол'
            : taking
            ? `${defName} берёт карты! Подкиньте вдогонку или нажмите «✓ Отдать (Бито)»`
            : isNeighbor
            ? 'Вы сосед — подкиньте карту или подтвердите «✓ Бито»'
            : 'Подкиньте карту или нажмите «✓ Бито»')
          : taking
          ? `${defName} берёт — ${activePlayer.name} решает, подкинуть ли…`
          : isNeighbor
          ? `Ждём «Бито» от соседа: ${activePlayer.name}…`
          : `Ходит ${activePlayer.name}…`;
      } else if (gameState.phase === 'defend') statusBanner.textContent = gameState.isMyTurn ? (gameState.me.canTransfer ? 'Отбейтесь, переведите или возьмите' : 'Побейте карту или возьмите её') : `Отбивается ${activePlayer.name}…`;
      else if (gameState.phase === 'bout_end') statusBanner.textContent = gameState.table.outcomeText || 'Заход завершён';
      else statusBanner.textContent = 'Игра завершена';

      if (gameState.phase === 'bout_end') {
        trickOutcomeEl.textContent = gameState.table.outcomeText;
        trickOutcomeEl.className = `trick-outcome ${gameState.table.defenderTook ? 'lose' : 'win'}`;
      } else trickOutcomeEl.classList.add('hidden');
    } else if (isAzi) {
      if (gameState.phase === 'waiting') statusBanner.textContent = 'Ожидание игроков…';
      else if (gameState.me.spectating) statusBanner.textContent = '👁 Переигровка AZI — у вас 0 взяток, вы наблюдаете за раздачей!';
      else if (gameState.phase === 'bidding') statusBanner.textContent = gameState.isMyTurn ? `Торги (сейчас ${gameState.currentHits} уд.): Играю, Поднять (5–200) или Сбросить` : `Торги: думает ${activePlayer.name}…`;
      else if (gameState.phase === 'play') statusBanner.textContent = gameState.isMyTurn ? 'Нажмите на карту или перетащите её на стол' : `Ходит ${activePlayer.name}…`;
      else if (gameState.phase === 'trick_result') statusBanner.textContent = `Взятку забирает ${gameState.seats[gameState.table.trickWinnerSeat].name}!`;
      else statusBanner.textContent = 'Раунд завершён';

      if (gameState.phase === 'trick_result') {
        const iWon = gameState.table.trickWinnerSeat === gameState.mySeatIdx;
        trickOutcomeEl.textContent = iWon ? 'Вы забрали взятку!' : `Взятку забрал ${gameState.seats[gameState.table.trickWinnerSeat].name}`;
        trickOutcomeEl.className = `trick-outcome ${iWon ? 'win' : 'lose'}`;
      } else trickOutcomeEl.classList.add('hidden');
    } else {
      if (gameState.phase === 'waiting') statusBanner.textContent = 'Ожидание игроков…';
      else if (gameState.phase === 'attack') statusBanner.textContent = gameState.isMyTurn ? 'Выберите одну или несколько карт одной масти' : `Ходит ${activePlayer.name}…`;
      else if (gameState.phase === 'defend') statusBanner.textContent = gameState.isMyTurn ? `Накройте карты соперника или сбросьте свои втёмную` : `Отвечает ${activePlayer.name}…`;
      else if (gameState.phase === 'trick_result') statusBanner.textContent = `Взятку забирает ${gameState.seats[gameState.table.trickWinnerSeat].name}!`;
      else statusBanner.textContent = 'Партия завершена';

      if (gameState.phase === 'trick_result') {
        const myTeamWon = gameState.table.trickWinnerTeam === gameState.myTeamIdx;
        const ptsText = gameState.table.trickPoints !== null ? ` (+${gameState.table.trickPoints} очк.)` : '';
        trickOutcomeEl.textContent = myTeamWon ? `Вы забираете взятку${ptsText}` : `Взятку забрал ${gameState.seats[gameState.table.trickWinnerSeat].name}${ptsText}`;
        trickOutcomeEl.className = `trick-outcome ${myTeamWon ? 'win' : 'lose'}`;
      } else trickOutcomeEl.classList.add('hidden');
    }

    renderGameTableCards(animateThrow);
    resetTurnTimerIfNeeded();

    if (lastPhase !== gameState.phase) {
      if (gameState.phase === 'trick_result') {
        const wonTrick = isAzi ? gameState.table.trickWinnerSeat === gameState.mySeatIdx : gameState.table.trickWinnerTeam === gameState.myTeamIdx;
        if (wonTrick) {
          playWinSound();
          if (!isAzi && !isDurak && gameState.table.trickPoints > 0) {
            spawnFloatingPoints(gameState.table.trickPoints);
          }
        }
      }
      if (gameState.phase === 'round_over' || gameState.phase === 'match_over') {
        winMemeSentForRound = false;
        const sum = gameState.lastRoundSummary;
        const wonRound = isDurak
          ? sum?.durakSeatIdx !== gameState.mySeatIdx
          : isAzi
          ? sum?.winnerSeatIdx === gameState.mySeatIdx
          : sum?.winnerTeamIdx === gameState.myTeamIdx;
        if (wonRound) {
          playWinSound();
          spawnConfetti();
        }
        else if (sum && (isDurak ? sum.durakSeatIdx === gameState.mySeatIdx : isAzi ? sum.winnerSeatIdx !== null : sum.winnerTeamIdx !== null)) playLoseSound();

        if (isAzi && sum && !sum.isAziTie && gameState.roundNumber > lastAziRecordedRound && !gameState.me.spectating) {
          lastAziRecordedRound = gameState.roundNumber;
          BuraAuth.recordAziResult({ won: wonRound }).then(() => refreshUserAndLeaderboards()).catch(() => {});
        }
        if (isDurak && sum && gameState.roundNumber > lastAziRecordedRound) {
          lastAziRecordedRound = gameState.roundNumber;
          BuraAuth.recordDurakResult({ won: wonRound }).then(() => refreshUserAndLeaderboards()).catch(() => {});
        }
      }
      if (gameState.phase === 'match_over' && !matchStatsRecorded) {
        matchStatsRecorded = true;
        if (isAzi) {
          BuraAuth.recordAziResult({ won: gameState.matchWinnerSeatIdx === gameState.mySeatIdx }).then(() => refreshUserAndLeaderboards()).catch(() => {});
        } else {
          // Record ALL round wins from this match (e.g. if you won a match to 5 wins -> +5 wins in rating!)
          const myTeam = gameState.teams[gameState.myTeamIdx];
          const myWins = myTeam.wins || 0;
          const oppWins = Math.max(0, ...gameState.teams.filter((_, idx) => idx !== gameState.myTeamIdx).map((t) => t.wins || 0));
          const ptsEarned = myTeam.totalMatchPoints || 0;
          BuraAuth.recordBuraResult({
            winsAdd: myWins,
            lossesAdd: oppWins,
            pointsEarned: ptsEarned,
            buraCount: buraCountThisMatch,
          }).then(() => refreshUserAndLeaderboards()).catch(() => {});
        }
      }
      lastPhase = gameState.phase;
    }

    if (!gameState.isMyTurn) { selectedCardIds = []; dragAttackCards = []; dragBeatMap.clear(); }
    if (isAzi) renderAziHandAndActions();
    else if (isDurak) renderDurakHandAndActions();
    else renderBuraHandAndActions();
    tableMotion.update(gameState, animateDeal, animateThrow);
    renderSummaryModal();
  }

  function renderSummaryModal() {
    const show = gameState.phase === 'round_over' || gameState.phase === 'match_over';
    summaryModal.classList.toggle('hidden', !show);
    if (!show || !gameState.lastRoundSummary) return;

    const sum = gameState.lastRoundSummary;
    const isAzi = gameState.gameType === 'azi';
    const isDurak = gameState.gameType === 'durak';
    const isMatchOver = gameState.phase === 'match_over';

    summaryScores.innerHTML = '';
    summaryHands.innerHTML = '';
    let iWonThis = false;

    if (isDurak) {
      iWonThis = sum.durakSeatIdx !== gameState.mySeatIdx;
      summaryBadge.textContent = `Дурак • Партия #${sum.roundNumber}`;
      summaryTitle.textContent = sum.durakSeatIdx === gameState.mySeatIdx ? '🤡 Вы остались в Дураках!' : '🏆 Вы выиграли в Дурака!';
      summaryMessage.textContent = sum.message;
      for (const st of sum.standings || []) {
        const box = document.createElement('div');
        box.className = 'summary-score-box';
        box.innerHTML = `<span>${escapeHtml(st.name)}</span><strong>${st.isDurak ? '🤡 Дурак' : '🏆 Вышел'}</strong><small>Побед: ${st.wins}</small>`;
        summaryScores.appendChild(box);
      }
      btnNextRound.textContent = '▶ Новая партия';
    } else if (isAzi) {
      iWonThis = sum.winnerSeatIdx === gameState.mySeatIdx;
      summaryBadge.textContent = sum.isAziTie ? '🔥 AZI — ПЕРЕИГРОВКА!' : `Раунд #${sum.roundNumber} завершён`;
      summaryTitle.textContent = sum.isAziTie
        ? '🔥 AZI!'
        : iWonThis ? '🏆 Вы выиграли раунд!' : `Победил ${gameState.seats[sum.winnerSeatIdx]?.name || 'Соперник'}`;
      summaryMessage.textContent = sum.message;
      for (const st of sum.standings || []) {
        const box = document.createElement('div');
        box.className = 'summary-score-box';
        const hitLabel = sum.isAziTie
          ? (st.tricksWon >= 1 ? '🔥 Играет в AZI' : '👁 Смотрит AZI')
          : st.seatIdx === sum.winnerSeatIdx
          ? '🏆 Победил (0 ударов)'
          : st.spectating
          ? '👁 Наблюдал'
          : `💥 ${st.roundHitsPenalty} удар(ов)`;
        box.innerHTML = `<span>${escapeHtml(st.name)}</span><strong>${hitLabel}</strong><small>Побед: ${st.wins} • Всего ударов: ${st.totalHitsTaken}</small>`;
        summaryScores.appendChild(box);
      }
      btnNextRound.textContent = sum.isAziTie ? '🔥 Начать переигровку AZI' : '▶ Следующая раздача';
    } else {
      btnNextRound.textContent = 'Следующая партия';
      const myTeamIdx = gameState.myTeamIdx;
      iWonThis = isMatchOver ? gameState.matchWinnerTeamIdx === myTeamIdx : sum.winnerTeamIdx === myTeamIdx;
      summaryBadge.textContent = isMatchOver ? 'Матч завершён' : `Партия #${sum.roundNumber}`;
      summaryTitle.textContent = isMatchOver
        ? (iWonThis ? '🏆 Победа в матче!' : 'Матч проигран')
        : sum.winnerTeamIdx === null ? 'Ничья!' : iWonThis ? (sum.reason === 'bura' ? '🔥 БУРА! Победа!' : '🎉 Победа в партии!') : 'Поражение в партии';
      summaryMessage.textContent = sum.message;

      gameState.teams.forEach((tm, tIdx) => {
        const box = document.createElement('div');
        box.className = 'summary-score-box';
        box.innerHTML = `<span>${escapeHtml(tm.name)}</span><strong>${sum.scores[tIdx] ?? 0}</strong><small>очков • 🏆${tm.wins}</small>`;
        summaryScores.appendChild(box);
      });

      for (const h of sum.hands || []) {
        if (h.seatIdx === gameState.mySeatIdx || h.cards.length === 0) continue;
        const row = document.createElement('div');
        row.className = 'summary-hand-row';
        row.innerHTML = `<span>Карты у ${escapeHtml(h.name)}:</span>`;
        const box = document.createElement('div');
        box.className = 'summary-hand-cards';
        for (const c of h.cards) box.appendChild(createCardElement(c, { trumpSuit: gameState.trumpSuit, showPoints: false }));
        row.appendChild(box);
        summaryHands.appendChild(row);
      }
    }

    const hero = $('summary-hero');
    hero.innerHTML = getAvatarSvg(selectedAvatarIdx);
    const tie = isAzi ? sum.isAziTie : !isDurak && sum.winnerTeamIdx === null;
    if (tie) delete hero.dataset.mood;
    else hero.dataset.mood = iWonThis ? 'win' : 'loss';

    // Optional Victory Meme button (IMG_3554.PNG) — works in BOTH Bura and Azi when you win!
    btnSendWinMeme.classList.toggle('hidden', !iWonThis);
    btnSendWinMeme.disabled = winMemeSentForRound;
    btnSendWinMeme.textContent = winMemeSentForRound ? '✓ Мем отправлен!' : '😈 Отправить мем всем!';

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
  navRooms?.addEventListener('click', () => switchLobbyTab('rooms'));
  navFriends.addEventListener('click', () => switchLobbyTab('friends'));
  navRatings.addEventListener('click', () => switchLobbyTab('ratings'));
  $('btn-refresh-open-rooms')?.addEventListener('click', refreshOpenRooms);

  const setup = document.querySelector('.setup');
  const compactLobby = window.matchMedia('(max-width: 760px)');
  setup.open = !compactLobby.matches;
  compactLobby.addEventListener('change', event => { setup.open = !event.matches; });

  function updateSetupInfo() {
    const mode = selectedGameType === 'bura' ? $('game-mode') : $('azi-players');
    const option = selectedGameType === 'durak' ? $('durak-mode') : $('target-wins');
    $('setup-info').textContent = [mode, option, $('turn-timeout')]
      .map(select => select.selectedOptions[0].textContent).join(' · ');
  }
  setup.addEventListener('change', updateSetupInfo);
  updateSetupInfo();

  function selectGameTypeUI(gType) {
    selectedGameType = gType;
    updateSetupInfo();
    chooseGameBura.classList.toggle('active', gType === 'bura');
    chooseGameAzi.classList.toggle('active', gType === 'azi');
    chooseGameDurak.classList.toggle('active', gType === 'durak');
    for (const button of [chooseGameBura, chooseGameAzi, chooseGameDurak]) {
      button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    }
    buraSettingsBox.classList.toggle('hidden', gType !== 'bura');
    aziSettingsBox.classList.toggle('hidden', gType === 'bura');
    if (aziDeckInfoGroup) aziDeckInfoGroup.classList.toggle('hidden', gType !== 'azi');
    if (durakSettingsBox) durakSettingsBox.classList.toggle('hidden', gType !== 'durak');
    showScoreGroup.classList.toggle('hidden', gType !== 'bura');
  }
  chooseGameBura.addEventListener('click', () => selectGameTypeUI('bura'));
  chooseGameAzi.addEventListener('click', () => selectGameTypeUI('azi'));
  chooseGameDurak.addEventListener('click', () => selectGameTypeUI('durak'));

  $('btn-open-decks')?.addEventListener('click', () => decksModal?.classList.remove('hidden'));
  $('btn-close-decks')?.addEventListener('click', () => decksModal?.classList.add('hidden'));
  decksModal?.addEventListener('click', (e) => { if (e.target === decksModal) decksModal.classList.add('hidden'); });

  $('btn-scene').addEventListener('click', () => tablesModal.classList.remove('hidden'));
  $('btn-open-tables')?.addEventListener('click', () => tablesModal?.classList.remove('hidden'));
  $('btn-close-tables')?.addEventListener('click', () => tablesModal?.classList.add('hidden'));
  tablesModal?.addEventListener('click', (e) => { if (e.target === tablesModal) tablesModal.classList.add('hidden'); });
  document.querySelectorAll('.table-theme-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTableTheme = btn.dataset.tableTheme;
      localStorage.setItem('bura_table_theme', selectedTableTheme);
      syncTableThemeUI();
      tablesModal?.classList.add('hidden');
      showToast(`Тема стола: ${TABLE_THEME_NAMES[selectedTableTheme] || selectedTableTheme}`);
    });
  });

  $('btn-open-avatars')?.addEventListener('click', () => { renderAvatarPicker(); avatarsModal?.classList.remove('hidden'); });
  $('btn-close-avatars')?.addEventListener('click', () => avatarsModal?.classList.add('hidden'));
  avatarsModal?.addEventListener('click', (e) => { if (e.target === avatarsModal) avatarsModal.classList.add('hidden'); });

  document.querySelectorAll('.table-emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendEmoteBurst(btn.dataset.react));
  });

  document.querySelectorAll('.deck-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDeckTheme = btn.dataset.deck;
      localStorage.setItem('bura_deck_theme', selectedDeckTheme);
      syncDeckPickerUI();
      decksModal?.classList.add('hidden');
      showToast(`Выбрана колода: ${DECK_THEMES[selectedDeckTheme]?.name || selectedDeckTheme}`);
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
  btnSendWinMeme.addEventListener('click', broadcastWinMeme);

  btnAttack.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'attack', cardIds: [...selectedCardIds] }); selectedCardIds = []; } });
  btnDragDone.addEventListener('click', () => {
    if (dragAttackCards.length === 0) return;
    const ids = dragAttackCards.map((c) => c.id);
    dragAttackCards = [];
    selectedCardIds = [];
    dispatchMyAction({ type: 'attack', cardIds: ids });
  });
  btnDragUndo.addEventListener('click', () => {
    dragAttackCards = [];
    renderGameTableCards(false);
    renderBuraHandAndActions();
  });
  btnBeat.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'beat' }); selectedCardIds = []; } });
  btnDiscard.addEventListener('click', () => { if (selectedCardIds.length) { dispatchMyAction({ type: 'defend', cardIds: [...selectedCardIds], mode: 'discard' }); selectedCardIds = []; } });
  btnDeclare31.addEventListener('click', () => dispatchMyAction({ type: 'declare_31' }));
  btnDeclareBura.addEventListener('click', () => dispatchMyAction({ type: 'declare_bura' }));
  btnDurakTransfer.addEventListener('click', () => {
    const trIds = gameState?.me?.transferableCardIds || [];
    if (trIds.length > 0) dispatchMyAction({ type: 'durak_transfer', cardId: trIds[0] });
  });
  btnDurakBito.addEventListener('click', () => dispatchMyAction({ type: 'durak_bito' }));
  btnDurakTake.addEventListener('click', () => dispatchMyAction({ type: 'durak_take' }));
  btnAziCall.addEventListener('click', () => dispatchMyAction({ type: 'azi_bid', bidAction: 'call' }));
  btnAziRaise.addEventListener('click', () => {
    const val = Math.min(200, Math.max(5, Number(aziRaiseInput.value) || 10));
    dispatchMyAction({ type: 'azi_bid', bidAction: 'raise', raiseTo: val });
  });
  document.querySelectorAll('.azi-quick-raise').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.hits);
      const cur = gameState?.currentHits || 3;
      if (target <= cur) {
        showToast(`Ставка уже ${cur} ударов — выберите число больше!`, true);
        return;
      }
      aziRaiseInput.value = String(target);
      dispatchMyAction({ type: 'azi_bid', bidAction: 'raise', raiseTo: target });
    });
  });
  btnAziFold.addEventListener('click', () => dispatchMyAction({ type: 'azi_bid', bidAction: 'fold' }));
  btnNextRound.addEventListener('click', () => dispatchMyAction({ type: 'next_round' }));
  btnRematch.addEventListener('click', () => dispatchMyAction({ type: 'rematch' }));

  chatForm.addEventListener('submit', (e) => { e.preventDefault(); sendTableChat(chatInput.value); chatInput.value = ''; });
  document.querySelectorAll('.emote-btn').forEach((btn) => btn.addEventListener('click', () => sendTableChat(btn.dataset.emote)));

  $('btn-friend-search').addEventListener('click', async () => {
    try {
      const res = await BuraAuth.searchUsers(friendSearchInput.value);
      friendSearchResults.innerHTML = '';
      if (res.length === 0) { friendSearchResults.innerHTML = '<div class="empty-state" style="padding:12px;">Игроки не найдены</div>'; return; }
      for (const u of res) {
        const row = document.createElement('div');
        row.className = 'friend-row';
        row.innerHTML = `<div><div class="lb-name">${escapeHtml(u.username)}</div><div class="lb-sub">Бура: ${u.wins || 0}W • Ази: ${u.azi_wins || 0}W</div></div><button class="btn btn-gold btn-xs" type="button">+ Добавить</button>`;
        row.querySelector('button').addEventListener('click', async () => {
          try { await BuraAuth.sendFriendRequest(u.id); showToast(`Заявка отправлена ${u.username}!`); friendSearchResults.innerHTML = ''; friendSearchInput.value = ''; }
          catch (err) { showToast(err.message, true); }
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
    try { await BuraAuth.sendDirectMessage(activeFriend.id, txt); await loadDmMessages(); }
    catch (err) { showToast(err.message, true); }
  });

  $('btn-dm-invite-bura').addEventListener('click', () => inviteFriendToGame('bura'));
  $('btn-dm-invite-azi').addEventListener('click', () => inviteFriendToGame('azi'));
  $('btn-dm-invite-durak').addEventListener('click', () => inviteFriendToGame('durak'));

  const setMiniTab = (g) => {
    miniRatingGame = g;
    miniTabBura.classList.toggle('active', g === 'bura');
    miniTabAzi.classList.toggle('active', g === 'azi');
    miniTabDurak.classList.toggle('active', g === 'durak');
    refreshMiniLeaderboard();
  };
  miniTabBura.addEventListener('click', () => setMiniTab('bura'));
  miniTabAzi.addEventListener('click', () => setMiniTab('azi'));
  miniTabDurak.addEventListener('click', () => setMiniTab('durak'));

  const setFullTab = (g) => {
    fullRatingGame = g;
    ratingGameBura.classList.toggle('active', g === 'bura');
    ratingGameAzi.classList.toggle('active', g === 'azi');
    ratingGameDurak.classList.toggle('active', g === 'durak');
    refreshFullLeaderboard();
  };
  ratingGameBura.addEventListener('click', () => setFullTab('bura'));
  ratingGameAzi.addEventListener('click', () => setFullTab('azi'));
  ratingGameDurak.addEventListener('click', () => setFullTab('durak'));

  document.querySelectorAll('.sort-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      buraRatingSort = btn.dataset.sort;
      document.querySelectorAll('.sort-pill').forEach((b) => b.classList.toggle('active', b === btn));
      refreshFullLeaderboard();
    });
  });

  function setAuthTab(tab) {
    authMode = tab;
    const isReg = tab === 'register';
    tabAuthLogin.classList.toggle('active', !isReg);
    tabAuthRegister.classList.toggle('active', isReg);
    authModalTitle.textContent = isReg ? 'Создать аккаунт' : 'Войти в аккаунт';
    btnAuthSubmit.textContent = isReg ? 'Создать аккаунт' : 'Войти';
    authHint.textContent = BuraAuth.isCloud
      ? 'Почта не нужна — просто Никнейм и Пароль! Аккаунт сразу появится в общем рейтинге.'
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
        await BuraAuth.register({ username: authUsernameInput.value, password: authPasswordInput.value });
        showToast('Аккаунт создан и сохранён в базе!');
      } else {
        await BuraAuth.login({ username: authUsernameInput.value, password: authPasswordInput.value });
        showToast('Вы вошли в аккаунт!');
      }
      authModal.classList.add('hidden');
      authForm.reset();
      await refreshUserAndLeaderboards();
    } catch (err) { showToast(err?.message || 'Ошибка авторизации', true); }
    finally { btnAuthSubmit.disabled = false; }
  });

  btnLogout.addEventListener('click', async () => { await BuraAuth.logout(); activeFriend = null; showToast('Вы вышли из аккаунта'); await refreshUserAndLeaderboards(); });
  btnMusic?.addEventListener('click', () => {
    setClubMusic(!musicEnabled);
    showToast(musicEnabled ? '🎵 Фоновая музыка включена' : '🎵 Музыка выключена');
  });
  turnTimerBox?.addEventListener('click', () => {
    timerSide = timerSide === 'right' ? 'left' : 'right';
    localStorage.setItem('bura_timer_side', timerSide);
    turnTimerBox.classList.toggle('right', timerSide === 'right');
    turnTimerBox.classList.toggle('left', timerSide === 'left');
    showToast(timerSide === 'right' ? 'Таймер перенесён вправо' : 'Таймер перенесён влево');
  });

  btnSound.addEventListener('click', () => { soundEnabled = !soundEnabled; localStorage.setItem('bura_sound', String(soundEnabled)); btnSound.textContent = soundEnabled ? '🔊' : '🔇'; if (soundEnabled) playTone(520, 0.08); });

  if (beatStyleSelect) {
    beatStyleSelect.addEventListener('change', () => {
      beatStyle = beatStyleSelect.value === 'side' ? 'side' : 'stack';
      localStorage.setItem('bura_beat_style', beatStyle);
      syncBeatStyleUI();
    });
  }
  if (btnBeatStyle) {
    btnBeatStyle.addEventListener('click', () => {
      beatStyle = beatStyle === 'stack' ? 'side' : 'stack';
      localStorage.setItem('bura_beat_style', beatStyle);
      syncBeatStyleUI();
      if (gameState) renderGameTableCards(false);
      showToast(beatStyle === 'stack' ? 'Вид отбоя: Сверху на карту' : 'Вид отбоя: Рядом друг с другом');
    });
  }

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
