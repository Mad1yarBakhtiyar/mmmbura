// Unified Nickname+Password Auth, Bura/Azi/Durak Leaderboards, Friends, DMs, Open Rooms, and Badges
(function (global) {
  const SESSION_KEY = 'bura_nick_session_v2';
  const LOCAL_USERS_KEY = 'bura_local_users_v2';

  const cfg = global.BURA_SUPABASE_CONFIG || {};
  const hasSupabaseCfg = Boolean(cfg.url && cfg.anonKey && global.supabase?.createClient);
  const sb = hasSupabaseCfg ? global.supabase.createClient(cfg.url, cfg.anonKey) : null;

  function computeBuraRating(p) {
    const wins = Number(p.wins) || 0;
    const losses = Number(p.losses) || 0;
    const pts = Number(p.total_points) || 0;
    return Math.max(0, wins * 50 - losses * 20 + pts);
  }

  function getPlayerBadges(p) {
    if (!p) return [];
    const badges = [];
    const bw = Number(p.wins) || 0;
    const aw = Number(p.azi_wins) || 0;
    const dw = Number(p.durak_wins) || 0;
    const pts = Number(p.total_points) || 0;
    const buraCnt = Number(p.bura_count) || 0;
    if (bw + aw + dw >= 25) badges.push({ icon: '👑', label: 'Легенда' });
    if (bw >= 10 || buraCnt >= 3) badges.push({ icon: '🔥', label: 'Король Буры' });
    if (pts >= 300) badges.push({ icon: '⭐', label: 'Мастер очков' });
    if (aw >= 5) badges.push({ icon: '💥', label: 'Боец Ази' });
    if (dw >= 5) badges.push({ icon: '🤡', label: 'Гроза Дураков' });
    return badges;
  }

  function loadSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  }
  function saveSession(sess) {
    if (sess) localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    else localStorage.removeItem(SESSION_KEY);
  }
  function loadLocalUsers() {
    try { return JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '[]'); } catch { return []; }
  }
  function saveLocalUsers(users) {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  }

  async function hashPassword(password) {
    const str = `bura_club_salt_v2:${String(password)}`;
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  const BuraAuth = {
    isCloud: Boolean(sb),
    computeBuraRating,
    getPlayerBadges,

    async getCurrentUser() {
      const sess = loadSession();
      if (!sess || !sess.id) return null;

      if (sb) {
        const { data, error } = await sb.from('profiles').select('*').eq('id', sess.id).maybeSingle();
        if (error || !data) return null;
        return data;
      }
      const found = loadLocalUsers().find((u) => u.id === sess.id);
      if (!found) return null;
      const { passwordHash, ...safe } = found;
      return safe;
    },

    async register({ username, password }) {
      const cleanName = String(username || '').trim().slice(0, 20);
      if (cleanName.length < 2) throw new Error('Никнейм должен быть от 2 до 20 символов');
      if (!password || password.length < 4) throw new Error('Пароль должен быть от 4 символов');
      const pwHash = await hashPassword(password);

      if (sb) {
        const { data, error } = await sb.rpc('register_player', {
          p_username: cleanName,
          p_password_hash: pwHash,
        });
        if (error) throw new Error(error.message);
        saveSession({ id: data.id, username: data.username, passwordHash: pwHash });
        return data;
      }

      const users = loadLocalUsers();
      if (users.some((u) => u.username.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error('Этот никнейм уже занят');
      }
      const newUser = {
        id: 'local_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        username: cleanName,
        passwordHash: pwHash,
        wins: 0, losses: 0, games_played: 0, total_points: 0, bura_count: 0,
        azi_wins: 0, azi_losses: 0, azi_games: 0,
        durak_wins: 0, durak_losses: 0, durak_games: 0,
      };
      users.push(newUser);
      saveLocalUsers(users);
      saveSession({ id: newUser.id, username: newUser.username, passwordHash: pwHash });
      const { passwordHash, ...safe } = newUser;
      return safe;
    },

    async login({ username, password }) {
      const cleanName = String(username || '').trim();
      if (!cleanName || !password) throw new Error('Введите никнейм и пароль');
      const pwHash = await hashPassword(password);

      if (sb) {
        const { data, error } = await sb.rpc('login_player', {
          p_username: cleanName,
          p_password_hash: pwHash,
        });
        if (error) throw new Error(error.message);
        saveSession({ id: data.id, username: data.username, passwordHash: pwHash });
        return data;
      }

      const users = loadLocalUsers();
      const found = users.find((u) => u.username.toLowerCase() === cleanName.toLowerCase() && u.passwordHash === pwHash);
      if (!found) throw new Error('Неверный никнейм или пароль');
      saveSession({ id: found.id, username: found.username, passwordHash: pwHash });
      const { passwordHash, ...safe } = found;
      return safe;
    },

    async logout() {
      saveSession(null);
    },

    async _recordStats(game, winsAdd, lossesAdd, pointsAdd = 0, buraAdd = 0) {
      const sess = loadSession();
      if (!sess || !sess.id || !sess.passwordHash) return null;

      if (sb) {
        const { data, error } = await sb.rpc('record_player_stats', {
          p_profile_id: sess.id,
          p_password_hash: sess.passwordHash,
          p_game: game,
          p_wins_add: Math.max(0, Number(winsAdd) || 0),
          p_losses_add: Math.max(0, Number(lossesAdd) || 0),
          p_points_add: Math.max(0, Number(pointsAdd) || 0),
          p_bura_add: Math.max(0, Number(buraAdd) || 0),
        });
        if (error) { console.error('Stats RPC error:', error); return null; }
        return data;
      }

      const users = loadLocalUsers();
      const idx = users.findIndex((u) => u.id === sess.id);
      if (idx === -1) return null;
      const u = users[idx];
      if (game === 'bura') {
        u.wins = (u.wins || 0) + winsAdd;
        u.losses = (u.losses || 0) + lossesAdd;
        u.games_played = (u.games_played || 0) + Math.max(1, winsAdd + lossesAdd);
        u.total_points = (u.total_points || 0) + pointsAdd;
        u.bura_count = (u.bura_count || 0) + buraAdd;
      } else if (game === 'azi') {
        u.azi_wins = (u.azi_wins || 0) + winsAdd;
        u.azi_losses = (u.azi_losses || 0) + lossesAdd;
        u.azi_games = (u.azi_games || 0) + Math.max(1, winsAdd + lossesAdd);
      } else if (game === 'durak') {
        u.durak_wins = (u.durak_wins || 0) + winsAdd;
        u.durak_losses = (u.durak_losses || 0) + lossesAdd;
        u.durak_games = (u.durak_games || 0) + Math.max(1, winsAdd + lossesAdd);
      }
      saveLocalUsers(users);
      const { passwordHash, ...safe } = u;
      return safe;
    },

    async recordBuraResult({ winsAdd = 0, lossesAdd = 0, pointsEarned = 0, buraCount = 0 }) {
      return this._recordStats('bura', winsAdd, lossesAdd, pointsEarned, buraCount);
    },

    async recordAziResult({ won }) {
      return this._recordStats('azi', won ? 1 : 0, won ? 0 : 1, 0, 0);
    },

    async recordDurakResult({ won }) {
      return this._recordStats('durak', won ? 1 : 0, won ? 0 : 1, 0, 0);
    },

    async getBuraLeaderboard(sortBy = 'rating', limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, wins, losses, games_played, total_points, bura_count, azi_wins, durak_wins')
          .limit(100);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers().map(({ passwordHash, ...u }) => u);
      }
      list = list.map((p) => ({
        ...p,
        wins: p.wins || 0,
        losses: p.losses || 0,
        total_points: p.total_points || 0,
        rating: computeBuraRating(p),
      }));
      if (sortBy === 'wins') list.sort((a, b) => (b.wins - a.wins) || (a.losses - b.losses) || (b.total_points - a.total_points));
      else if (sortBy === 'total_points') list.sort((a, b) => (b.total_points - a.total_points) || (b.wins - a.wins));
      else list.sort((a, b) => (b.rating - a.rating) || (b.wins - a.wins));
      return list.slice(0, limit);
    },

    async getAziLeaderboard(limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, wins, total_points, bura_count, azi_wins, azi_losses, azi_games, durak_wins')
          .order('azi_wins', { ascending: false })
          .order('azi_losses', { ascending: true })
          .limit(limit);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers()
          .map(({ passwordHash, ...u }) => ({ ...u, azi_wins: u.azi_wins || 0, azi_losses: u.azi_losses || 0, azi_games: u.azi_games || 0 }))
          .sort((a, b) => (b.azi_wins - a.azi_wins) || (a.azi_losses - b.azi_losses));
      }
      return list.slice(0, limit);
    },

    async getDurakLeaderboard(limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, wins, total_points, bura_count, azi_wins, durak_wins, durak_losses, durak_games')
          .order('durak_wins', { ascending: false })
          .order('durak_losses', { ascending: true })
          .limit(limit);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers()
          .map(({ passwordHash, ...u }) => ({ ...u, durak_wins: u.durak_wins || 0, durak_losses: u.durak_losses || 0, durak_games: u.durak_games || 0 }))
          .sort((a, b) => (b.durak_wins - a.durak_wins) || (a.durak_losses - b.durak_losses));
      }
      return list.slice(0, limit);
    },

    // --- FRIENDS & DMs (via secure RPCs) ---
    async searchUsers(query) {
      const q = String(query || '').trim();
      if (!q || !sb) return [];
      const sess = loadSession();
      const { data, error } = await sb
        .from('profiles')
        .select('id, username, wins, losses, azi_wins, durak_wins')
        .ilike('username', `%${q}%`)
        .limit(12);
      if (error) throw new Error(error.message);
      return (data || []).filter((u) => !sess || u.id !== sess.id);
    },

    async getFriendships() {
      const sess = loadSession();
      if (!sess || !sb) return { accepted: [], incoming: [], outgoing: [] };
      const { data, error } = await sb.rpc('friend_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'list',
      });
      if (error) throw new Error(error.message);
      const rows = Array.isArray(data) ? data : [];
      return {
        accepted: rows.filter((r) => r.status === 'accepted'),
        incoming: rows.filter((r) => r.status === 'pending' && r.isIncoming),
        outgoing: rows.filter((r) => r.status === 'pending' && !r.isIncoming),
      };
    },

    async sendFriendRequest(targetUserId) {
      const sess = loadSession();
      if (!sess || !sb) throw new Error('Войдите в аккаунт');
      const { error } = await sb.rpc('friend_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'request',
        p_target_id: targetUserId,
      });
      if (error) throw new Error(error.message);
    },

    async acceptFriendRequest(friendshipId) {
      const sess = loadSession();
      if (!sess || !sb) return;
      const { error } = await sb.rpc('friend_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'accept',
        p_friendship_id: friendshipId,
      });
      if (error) throw new Error(error.message);
    },

    async removeFriend(friendshipId) {
      const sess = loadSession();
      if (!sess || !sb) return;
      const { error } = await sb.rpc('friend_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'remove',
        p_friendship_id: friendshipId,
      });
      if (error) throw new Error(error.message);
    },

    async getDirectMessages(friendId) {
      const sess = loadSession();
      if (!sess || !sb) return [];
      const { data, error } = await sb.rpc('dm_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'list',
        p_friend_id: friendId,
      });
      if (error) throw new Error(error.message);
      return Array.isArray(data) ? data : [];
    },

    async sendDirectMessage(friendId, content, { inviteCode = null, inviteGame = null } = {}) {
      const sess = loadSession();
      if (!sess || !sb) throw new Error('Войдите в аккаунт');
      const { error } = await sb.rpc('dm_action', {
        p_profile_id: sess.id,
        p_password_hash: sess.passwordHash,
        p_action: 'send',
        p_friend_id: friendId,
        p_content: content,
        p_invite_code: inviteCode,
        p_invite_game: inviteGame,
      });
      if (error) throw new Error(error.message);
    },

    // --- OPEN PUBLIC ROOMS (Supabase) ---
    async publishOpenRoom({ code, hostName, gameType, modeLabel, deckTheme, currentPlayers, maxPlayers }) {
      if (!sb || !code) return;
      await sb.from('open_rooms').upsert({
        code,
        host_name: hostName,
        game_type: gameType,
        mode_label: modeLabel,
        deck_theme: deckTheme || 'classic',
        current_players: currentPlayers || 1,
        max_players: maxPlayers || 2,
        updated_at: new Date().toISOString(),
      });
    },

    async removeOpenRoom(code) {
      if (!sb || !code || code === 'БОТ') return;
      await sb.from('open_rooms').delete().eq('code', code);
    },

    async getOpenRooms() {
      if (!sb) return [];
      const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { data, error } = await sb
        .from('open_rooms')
        .select('*')
        .gte('updated_at', cutoff)
        .order('updated_at', { ascending: false })
        .limit(20);
      if (error) return [];
      return data || [];
    },
  };

  global.BuraAuth = BuraAuth;
})(typeof window !== 'undefined' ? window : globalThis);
