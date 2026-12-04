// Bitopée — bibliothèque commune des pages : accès à Supabase (API REST et
// authentification) sans dépendance externe, et quelques utilitaires d'interface.
// Expose window.Codevia. Nécessite assets/config.js chargé avant ce fichier.
(() => {
  'use strict';

  const cfg = window.CODEVIA_CONFIG || {};
  const enabled = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
  const SESSION_KEY = 'codevia-session';
  const TIMEOUT_MS = 10000;

  // ---------------------------------------------------------------- stockage
  const storage = {
    read(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    write(key, value) {
      try {
        if (value === null || value === undefined) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
      } catch { /* stockage indisponible (navigation privée…) */ }
    }
  };

  class ApiError extends Error {
    constructor(message, status, code) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  // ---------------------------------------------------------------- session
  let session = storage.read(SESSION_KEY, null);
  if (!session || typeof session.access_token !== 'string') session = null;
  const listeners = new Set();
  let refreshing = null;

  function setSession(data) {
    if (data && data.access_token) {
      const now = Math.floor(Date.now() / 1000);
      session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Number(data.expires_at) || now + (Number(data.expires_in) || 3600),
        user: data.user || (session && session.user) || null
      };
    } else {
      session = null;
    }
    storage.write(SESSION_KEY, session);
    listeners.forEach(fn => { try { fn(session && session.user); } catch { /* ignoré */ } });
  }

  async function accessToken() {
    if (!session) return null;
    if (session.expires_at * 1000 - 60000 > Date.now()) return session.access_token;
    if (!refreshing) {
      refreshing = request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: session.refresh_token }, auth: false
      }).then(({ data }) => setSession(data))
        .catch(err => { if (err.status >= 400 && err.status < 500) setSession(null); else throw err; })
        .finally(() => { refreshing = null; });
    }
    await refreshing;
    return session && session.access_token;
  }

  // ---------------------------------------------------------------- requêtes
  async function request(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
    if (!enabled) throw new ApiError('Supabase n’est pas configuré.', 0, 'disabled');
    const h = { apikey: cfg.supabaseKey, ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (auth) {
      const token = await accessToken();
      if (token) h.Authorization = 'Bearer ' + token;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(cfg.supabaseUrl + path, {
        method, headers: h, signal: controller.signal,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new ApiError('Service momentanément indisponible.', 0, 'network');
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) {
      const d = data && typeof data === 'object' ? data : {};
      throw new ApiError(d.msg || d.message || d.error_description || d.error || 'Erreur ' + res.status,
        res.status, d.error_code || d.code || d.error);
    }
    return { data, res };
  }

  // API REST (PostgREST). path : "courses?select=*" ; renvoie les données.
  async function rest(path, options = {}) {
    const { data } = await request('/rest/v1/' + path, options);
    return data;
  }

  async function rpc(name, args = {}) {
    const { data } = await request('/rest/v1/rpc/' + name, { method: 'POST', body: args });
    return data;
  }

  // ---------------------------------------------------------------- authentification
  const here = () => location.origin + location.pathname;

  const auth = {
    get user() { return session && session.user; },
    get signedIn() { return Boolean(session); },
    lastRedirect: null,

    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // Renvoie { confirmationRequired } : true si un e-mail de confirmation a été envoyé.
    async signUp(email, password, displayName, redirectTo = here()) {
      const { data } = await request('/auth/v1/signup?redirect_to=' + encodeURIComponent(redirectTo), {
        method: 'POST', auth: false,
        body: { email, password, data: displayName ? { display_name: displayName } : {} }
      });
      if (data && data.access_token) { setSession(data); return { confirmationRequired: false }; }
      return { confirmationRequired: true };
    },

    async signIn(email, password) {
      const { data } = await request('/auth/v1/token?grant_type=password', {
        method: 'POST', auth: false, body: { email, password }
      });
      setSession(data);
      return data.user;
    },

    async signOut() {
      try { await request('/auth/v1/logout', { method: 'POST' }); } catch { /* session déjà expirée */ }
      setSession(null);
    },

    async recover(email, redirectTo = here()) {
      await request('/auth/v1/recover?redirect_to=' + encodeURIComponent(redirectTo), {
        method: 'POST', auth: false, body: { email }
      });
    },

    async updatePassword(password) {
      const { data } = await request('/auth/v1/user', { method: 'PUT', body: { password } });
      if (session) setSession({ ...session, user: data });
    },

    // Utilisé par la suppression de compte (fonction serveur Vercel).
    accessToken
  };

  // Retour depuis un lien reçu par e-mail : #access_token=…&type=signup|recovery
  // ou #error=…&error_description=…
  async function handleRedirect() {
    const hash = location.hash.slice(1);
    if (!hash || !/(^|&)(access_token|error)=/.test(hash)) return;
    const p = new URLSearchParams(hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (p.get('error')) {
      auth.lastRedirect = { type: 'error', error: p.get('error_description') || p.get('error') };
      return;
    }
    const tokens = {
      access_token: p.get('access_token'),
      refresh_token: p.get('refresh_token'),
      expires_in: p.get('expires_in'),
      expires_at: p.get('expires_at')
    };
    try {
      const { data: user } = await request('/auth/v1/user', {
        auth: false, headers: { Authorization: 'Bearer ' + tokens.access_token }
      });
      setSession({ ...tokens, user });
      auth.lastRedirect = { type: p.get('type') || 'signin' };
    } catch (err) {
      auth.lastRedirect = { type: 'error', error: messageFor(err) };
    }
  }

  // ---------------------------------------------------------------- messages
  const MESSAGES = {
    invalid_credentials: 'E-mail ou mot de passe incorrect.',
    invalid_grant: 'E-mail ou mot de passe incorrect.',
    email_not_confirmed: 'Votre adresse e-mail n’est pas encore confirmée : cliquez sur le lien reçu par e-mail.',
    user_already_exists: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.',
    weak_password: 'Mot de passe trop faible : 8 caractères minimum, avec lettres et chiffres.',
    over_email_send_rate_limit: 'Trop d’e-mails envoyés récemment. Réessayez dans une heure.',
    over_request_rate_limit: 'Trop de tentatives. Patientez quelques minutes.',
    email_address_invalid: 'Adresse e-mail invalide.',
    validation_failed: 'Informations invalides. Vérifiez l’adresse e-mail et le mot de passe.',
    same_password: 'Le nouveau mot de passe doit être différent de l’ancien.',
    signup_disabled: 'Les inscriptions sont fermées pour le moment.',
    network: 'Service momentanément indisponible. Réessayez dans un instant.',
    disabled: 'Les comptes ne sont pas disponibles sur cette version du site.'
  };

  function messageFor(err) {
    if (err && MESSAGES[err.code]) return MESSAGES[err.code];
    if (err && err.status === 401) return 'Votre session a expiré. Reconnectez-vous.';
    return (err && err.message) || 'Une erreur est survenue.';
  }

  // ---------------------------------------------------------------- catalogue
  const STATUS_LABELS = {
    disponible: 'Disponible',
    en_preparation: 'En préparation',
    a_developper: 'À développer',
    version_independante: 'Version indépendante à préparer'
  };

  // Catalogue depuis Supabase ; repli sur courses.json si le service ne répond
  // pas (projet en pause, réseau…), pour que le site reste consultable.
  async function loadCourses() {
    if (enabled) {
      try {
        const rows = await rest('courses?select=id,title,category,icon,description,meta,topics,url,status&order=position');
        if (Array.isArray(rows) && rows.length) {
          return {
            source: 'supabase',
            courses: rows.map(r => ({ ...r, topics: r.topics || [], status: STATUS_LABELS[r.status] || r.status }))
          };
        }
      } catch (err) {
        console.warn('Catalogue Supabase indisponible, repli sur courses.json :', err.message);
      }
    }
    const res = await fetch('courses.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('catalogue');
    return { source: 'local', courses: await res.json() };
  }

  // ---------------------------------------------------------------- interface
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  // Bouton de thème (préférence partagée avec les cours via la clé « ccna-theme »).
  function setupTheme(button) {
    let dark = storage.read('ccna-theme', false) === true;
    const apply = () => {
      document.documentElement.classList.toggle('dark', dark);
      if (!button) return;
      button.setAttribute('aria-label', dark ? 'Activer le mode clair' : 'Activer le mode sombre');
      button.textContent = dark ? '☀ Clair' : '◐ Sombre';
    };
    apply();
    if (button) button.onclick = () => { dark = !dark; storage.write('ccna-theme', dark); apply(); };
  }

  // Lien « Se connecter » / « Mon compte » dans l'en-tête.
  function mountAccountLink(link) {
    if (!link) return;
    if (!enabled) { link.hidden = true; return; }
    const update = user => {
      const name = user && ((user.user_metadata && user.user_metadata.display_name) || user.email);
      link.textContent = user ? 'Mon compte' : 'Se connecter';
      link.title = name ? 'Connecté : ' + name : '';
    };
    update(auth.user);
    auth.onChange(update);
  }

  const ready = handleRedirect();

  window.Codevia = {
    enabled, ready, rest, rpc, auth, ApiError, messageFor,
    loadCourses, storage, el, setupTheme, mountAccountLink
  };
})();
