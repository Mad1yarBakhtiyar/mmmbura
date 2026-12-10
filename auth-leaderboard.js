// Unified Auth & Leaderboard service: Supabase (cloud) with automatic localStorage fallback
(function (global) {
  const LOCAL_USERS_KEY = 'bura_local_users_v1';
  const LOCAL_SESSION_KEY = 'bura_local_session_v1';

  const cfg = global.BURA_SUPABASE_CONFIG || {};
  const hasSupabaseCfg = Boolean(cfg.url && cfg.anonKey && global.supabase?.createClient);
  const sb = hasSupabaseCfg ? global.supabase.createClient(cfg.url, cfg.anonKey) : null;

  function loadLocalUsers() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '[]');
    } catch {
      return [];
    }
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

    async getCurrentUser() {
      if (sb) {
        const { data: sessionData } = await sb.auth.getSession();
        const user = sessionData?.session?.user;
        if (!user) return null;
        const { data: profile } = await sb
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        return profile
          ? { ...profile, email: user.email }
          : {
              id: user.id,
              username: user.user_metadata?.username || user.email?.split('@')[0] || 'Игрок',
              email: user.email,
              wins: 0,
              games_played: 0,
              total_points: 0,
              bura_count: 0,
            };
      }

      const id = localStorage.getItem(LOCAL_SESSION_KEY);
      if (!id) return null;
      const users = loadLocalUsers();
      const found = users.find((u) => u.id === id);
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
        const user = data.user;
        if (user) {
          await sb.from('profiles').upsert({
            id: user.id,
            username: cleanName,
            wins: 0,
            games_played: 0,
            total_points: 0,
            bura_count: 0,
          });
        }
        return this.getCurrentUser();
      }

      const users = loadLocalUsers();
      if (users.some((u) => u.email === cleanEmail)) {
        throw new Error('Пользователь с таким email уже существует');
      }
      if (users.some((u) => u.username.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error('Этот никнейм уже занят');
      }
      const newUser = {
        id: 'local_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        username: cleanName,
        email: cleanEmail,
        passwordHash: await simpleHash(password),
        wins: 0,
        games_played: 0,
        total_points: 0,
        bura_count: 0,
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
        const { error } = await sb.auth.signInWithPassword({
          email: loginId,
          password,
        });
        if (error) throw new Error(error.message);
        return this.getCurrentUser();
      }

      const users = loadLocalUsers();
      const hash = await simpleHash(password);
      const found = users.find(
        (u) =>
          (u.email === loginId || u.username.toLowerCase() === loginId) &&
          u.passwordHash === hash
      );
      if (!found) throw new Error('Неверный логин или пароль');
      localStorage.setItem(LOCAL_SESSION_KEY, found.id);
      const { passwordHash, ...safe } = found;
      return safe;
    },

    async logout() {
      if (sb) {
        await sb.auth.signOut();
      } else {
        localStorage.removeItem(LOCAL_SESSION_KEY);
      }
    },

    async recordMatchResult({ won, pointsEarned = 0, buraCount = 0 }) {
      const current = await this.getCurrentUser();
      if (!current) return null;

      const updatedStats = {
        wins: (current.wins || 0) + (won ? 1 : 0),
        games_played: (current.games_played || 0) + 1,
        total_points: (current.total_points || 0) + Math.max(0, Number(pointsEarned) || 0),
        bura_count: (current.bura_count || 0) + Math.max(0, Number(buraCount) || 0),
      };

      if (sb) {
        const { error } = await sb
          .from('profiles')
          .upsert({
            id: current.id,
            username: current.username,
            ...updatedStats,
            updated_at: new Date().toISOString(),
          });
        if (error) console.error('Supabase stats update failed:', error);
        return { ...current, ...updatedStats };
      }

      const users = loadLocalUsers();
      const idx = users.findIndex((u) => u.id === current.id);
      if (idx !== -1) {
        users[idx] = { ...users[idx], ...updatedStats };
        saveLocalUsers(users);
        const { passwordHash, ...safe } = users[idx];
        return safe;
      }
      return null;
    },

    async getLeaderboard(sortBy = 'wins', limit = 25) {
      const orderCol = sortBy === 'total_points' ? 'total_points' : 'wins';
      const secondaryCol = orderCol === 'wins' ? 'total_points' : 'wins';

      if (sb) {
        const { data, error } = await sb
          .from('profiles')
          .select('username, wins, games_played, total_points, bura_count')
          .order(orderCol, { ascending: false })
          .order(secondaryCol, { ascending: false })
          .limit(limit);
        if (error) throw new Error(error.message);
        return data || [];
      }

      const users = loadLocalUsers().map(({ passwordHash, email, ...u }) => u);
      users.sort((a, b) => (b[orderCol] - a[orderCol]) || (b[secondaryCol] - a[secondaryCol]));
      return users.slice(0, limit);
    },
  };

  global.BuraAuth = BuraAuth;
})(typeof window !== 'undefined' ? window : globalThis);
