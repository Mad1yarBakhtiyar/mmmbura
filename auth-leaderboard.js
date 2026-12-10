// Unified Auth, Bura + Azi Leaderboards, Friends, and Direct Chat (Supabase + local fallback)
(function (global) {
  const LOCAL_USERS_KEY = 'bura_local_users_v1';
  const LOCAL_SESSION_KEY = 'bura_local_session_v1';

  const cfg = global.BURA_SUPABASE_CONFIG || {};
  const hasSupabaseCfg = Boolean(cfg.url && cfg.anonKey && global.supabase?.createClient);
  const sb = hasSupabaseCfg ? global.supabase.createClient(cfg.url, cfg.anonKey) : null;

  function computeBuraRating(p) {
    const wins = Number(p.wins) || 0;
    const losses = Number(p.losses) || 0;
    const pts = Number(p.total_points) || 0;
    return Math.max(0, wins * 50 - losses * 20 + pts);
  }

  function loadLocalUsers() {
    try { return JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '[]'); } catch { return []; }
  }
  function saveLocalUsers(users) {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  }
  async function simpleHash(str) {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  const BuraAuth = {
    isCloud: Boolean(sb),
    computeBuraRating,

    async getCurrentUser() {
      if (sb) {
        const { data: sessionData } = await sb.auth.getSession();
        const user = sessionData?.session?.user;
        if (!user) return null;
        const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
        return profile
          ? { ...profile, email: user.email }
          : {
              id: user.id,
              username: user.user_metadata?.username || user.email?.split('@')[0] || 'Игрок',
              email: user.email,
              wins: 0, losses: 0, games_played: 0, total_points: 0, bura_count: 0,
              azi_wins: 0, azi_losses: 0, azi_games: 0,
            };
      }
      const id = localStorage.getItem(LOCAL_SESSION_KEY);
      if (!id) return null;
      const found = loadLocalUsers().find((u) => u.id === id);
      if (!found) return null;
      const { passwordHash, ...safe } = found;
      return safe;
    },

    async register({ username, email, password }) {
      const cleanName = String(username || '').trim().slice(0, 20);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (cleanName.length < 2) throw new Error('Никнейм должен быть от 2 символов');
      if (!cleanEmail.includes('@')) throw new Error('Введите корректный email');
      if (!password || password.length < 6) throw new Error('Пароль должен быть от 6 символов');

      if (sb) {
        const { data, error } = await sb.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { username: cleanName } },
        });
        if (error) throw new Error(error.message);
        if (data.user) {
          await sb.from('profiles').upsert({
            id: data.user.id,
            username: cleanName,
            wins: 0, losses: 0, games_played: 0, total_points: 0, bura_count: 0,
            azi_wins: 0, azi_losses: 0, azi_games: 0,
          });
        }
        return this.getCurrentUser();
      }

      const users = loadLocalUsers();
      if (users.some((u) => u.email === cleanEmail)) throw new Error('Этот email уже занят');
      if (users.some((u) => u.username.toLowerCase() === cleanName.toLowerCase())) throw new Error('Этот никнейм уже занят');
      const newUser = {
        id: 'local_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        username: cleanName, email: cleanEmail, passwordHash: await simpleHash(password),
        wins: 0, losses: 0, games_played: 0, total_points: 0, bura_count: 0,
        azi_wins: 0, azi_losses: 0, azi_games: 0,
      };
      users.push(newUser);
      saveLocalUsers(users);
      localStorage.setItem(LOCAL_SESSION_KEY, newUser.id);
      const { passwordHash, ...safe } = newUser;
      return safe;
    },

    async login({ emailOrUsername, password }) {
      const loginId = String(emailOrUsername || '').trim().toLowerCase();
      if (!loginId || !password) throw new Error('Введите email/ник и пароль');

      if (sb) {
        const { error } = await sb.auth.signInWithPassword({ email: loginId, password });
        if (error) throw new Error(error.message);
        return this.getCurrentUser();
      }

      const users = loadLocalUsers();
      const hash = await simpleHash(password);
      const found = users.find((u) => (u.email === loginId || u.username.toLowerCase() === loginId) && u.passwordHash === hash);
      if (!found) throw new Error('Неверный логин или пароль');
      localStorage.setItem(LOCAL_SESSION_KEY, found.id);
      const { passwordHash, ...safe } = found;
      return safe;
    },

    async logout() {
      if (sb) await sb.auth.signOut();
      else localStorage.removeItem(LOCAL_SESSION_KEY);
    },

    async recordBuraResult({ won, pointsEarned = 0, buraCount = 0 }) {
      const current = await this.getCurrentUser();
      if (!current) return null;
      const stats = {
        wins: (current.wins || 0) + (won ? 1 : 0),
        losses: (current.losses || 0) + (won ? 0 : 1),
        games_played: (current.games_played || 0) + 1,
        total_points: (current.total_points || 0) + Math.max(0, Number(pointsEarned) || 0),
        bura_count: (current.bura_count || 0) + Math.max(0, Number(buraCount) || 0),
      };
      return this._saveProfileStats(current, stats);
    },

    async recordAziResult({ won }) {
      const current = await this.getCurrentUser();
      if (!current) return null;
      const stats = {
        azi_wins: (current.azi_wins || 0) + (won ? 1 : 0),
        azi_losses: (current.azi_losses || 0) + (won ? 0 : 1),
        azi_games: (current.azi_games || 0) + 1,
      };
      return this._saveProfileStats(current, stats);
    },

    async recordDurakResult({ won }) {
      const current = await this.getCurrentUser();
      if (!current) return null;
      const stats = {
        durak_wins: (current.durak_wins || 0) + (won ? 1 : 0),
        durak_losses: (current.durak_losses || 0) + (won ? 0 : 1),
        durak_games: (current.durak_games || 0) + 1,
      };
      return this._saveProfileStats(current, stats);
    },

    async _saveProfileStats(current, patch) {
      if (sb) {
        const { error } = await sb.from('profiles').upsert({
          id: current.id,
          username: current.username,
          ...patch,
          updated_at: new Date().toISOString(),
        });
        if (error) console.error('Supabase stats update failed:', error);
        return { ...current, ...patch };
      }
      const users = loadLocalUsers();
      const idx = users.findIndex((u) => u.id === current.id);
      if (idx !== -1) {
        users[idx] = { ...users[idx], ...patch };
        saveLocalUsers(users);
        const { passwordHash, ...safe } = users[idx];
        return safe;
      }
      return null;
    },

    async getBuraLeaderboard(sortBy = 'rating', limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, wins, losses, games_played, total_points, bura_count')
          .limit(100);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers().map(({ passwordHash, email, ...u }) => u);
      }
      list = list.map((p) => ({
        ...p,
        wins: p.wins || 0,
        losses: p.losses || 0,
        total_points: p.total_points || 0,
        rating: computeBuraRating(p),
      }));
      if (sortBy === 'wins') {
        list.sort((a, b) => (b.wins - a.wins) || (a.losses - b.losses) || (b.total_points - a.total_points));
      } else if (sortBy === 'total_points') {
        list.sort((a, b) => (b.total_points - a.total_points) || (b.wins - a.wins));
      } else {
        list.sort((a, b) => (b.rating - a.rating) || (b.wins - a.wins));
      }
      return list.slice(0, limit);
    },

    async getAziLeaderboard(limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, azi_wins, azi_losses, azi_games')
          .order('azi_wins', { ascending: false })
          .order('azi_losses', { ascending: true })
          .limit(limit);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers()
          .map(({ passwordHash, email, ...u }) => ({
            ...u,
            azi_wins: u.azi_wins || 0,
            azi_losses: u.azi_losses || 0,
            azi_games: u.azi_games || 0,
          }))
          .sort((a, b) => (b.azi_wins - a.azi_wins) || (a.azi_losses - b.azi_losses));
      }
      return list.slice(0, limit);
    },

    async getDurakLeaderboard(limit = 25) {
      let list = [];
      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, username, durak_wins, durak_losses, durak_games')
          .order('durak_wins', { ascending: false })
          .order('durak_losses', { ascending: true })
          .limit(limit);
        if (error) throw new Error(error.message);
        list = data || [];
      } else {
        list = loadLocalUsers()
          .map(({ passwordHash, email, ...u }) => ({
            ...u,
            durak_wins: u.durak_wins || 0,
            durak_losses: u.durak_losses || 0,
            durak_games: u.durak_games || 0,
          }))
          .sort((a, b) => (b.durak_wins - a.durak_wins) || (a.durak_losses - b.durak_losses));
      }
      return list.slice(0, limit);
    },
    async searchUsers(query) {
      const q = String(query || '').trim();
      if (!q) return [];
      const me = await this.getCurrentUser();
      if (!sb) throw new Error('Поиск друзей работает через Supabase (войдите в аккаунт)');
      const { data, error } = await sb
        .from('profiles')
        .select('id, username, wins, losses, azi_wins')
        .ilike('username', `%${q}%`)
        .limit(12);
      if (error) throw new Error(error.message);
      return (data || []).filter((u) => !me || u.id !== me.id);
    },

    async getFriendships() {
      const me = await this.getCurrentUser();
      if (!me || !sb) return { accepted: [], incoming: [], outgoing: [] };

      const { data: rows, error } = await sb
        .from('friendships')
        .select('id, requester_id, addressee_id, status, created_at')
        .or(`requester_id.eq.${me.id},addressee_id.eq.${me.id}`);
      if (error) throw new Error(error.message);
      if (!rows || rows.length === 0) return { accepted: [], incoming: [], outgoing: [] };

      const otherIds = [...new Set(rows.map((r) => (r.requester_id === me.id ? r.addressee_id : r.requester_id)))];
      const { data: profiles } = await sb
        .from('profiles')
        .select('id, username, wins, losses, total_points, azi_wins')
        .in('id', otherIds);
      const profMap = new Map((profiles || []).map((p) => [p.id, p]));

      const accepted = [];
      const incoming = [];
      const outgoing = [];

      for (const r of rows) {
        const otherId = r.requester_id === me.id ? r.addressee_id : r.requester_id;
        const prof = profMap.get(otherId) || { id: otherId, username: 'Игрок', wins: 0, losses: 0, azi_wins: 0 };
        const entry = { friendshipId: r.id, ...prof };
        if (r.status === 'accepted') accepted.push(entry);
        else if (r.addressee_id === me.id) incoming.push(entry);
        else outgoing.push(entry);
      }
      return { accepted, incoming, outgoing };
    },

    async sendFriendRequest(targetUserId) {
      const me = await this.getCurrentUser();
      if (!me || !sb) throw new Error('Войдите в аккаунт, чтобы добавлять друзей');
      const { error } = await sb.from('friendships').insert({
        requester_id: me.id,
        addressee_id: targetUserId,
        status: 'pending',
      });
      if (error) {
        if (error.code === '23505') throw new Error('Заявка уже отправлена');
        throw new Error(error.message);
      }
    },

    async acceptFriendRequest(friendshipId) {
      if (!sb) return;
      const { error } = await sb.from('friendships').update({ status: 'accepted' }).eq('id', friendshipId);
      if (error) throw new Error(error.message);
    },

    async removeFriend(friendshipId) {
      if (!sb) return;
      const { error } = await sb.from('friendships').delete().eq('id', friendshipId);
      if (error) throw new Error(error.message);
    },

    async getDirectMessages(friendId, limit = 60) {
      const me = await this.getCurrentUser();
      if (!me || !sb) return [];
      const { data, error } = await sb
        .from('direct_messages')
        .select('*')
        .or(`and(sender_id.eq.${me.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${me.id})`)
        .order('created_at', { ascending: true })
        .limit(limit);
      if (error) throw new Error(error.message);
      return data || [];
    },

    async sendDirectMessage(friendId, content, { inviteCode = null, inviteGame = null } = {}) {
      const me = await this.getCurrentUser();
      if (!me || !sb) throw new Error('Войдите в аккаунт для отправки сообщений');
      const clean = String(content || '').trim().slice(0, 500);
      if (!clean) return;
      const { error } = await sb.from('direct_messages').insert({
        sender_id: me.id,
        receiver_id: friendId,
        content: clean,
        invite_code: inviteCode,
        invite_game: inviteGame,
      });
      if (error) throw new Error(error.message);
    },
  };

  global.BuraAuth = BuraAuth;
})(typeof window !== 'undefined' ? window : globalThis);
