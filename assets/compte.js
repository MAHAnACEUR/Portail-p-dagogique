// Codevia — page « Mon compte » : connexion, inscription, consentement,
// résultats, mot de passe et effacement des données.
(() => {
  'use strict';
  const { el, auth } = Codevia;
  const $ = s => document.querySelector(s);

  Codevia.setupTheme($('#theme'));

  const status = (text, kind = '') => {
    const s = $('#status');
    s.textContent = text || '';
    s.className = kind;
    s.hidden = !text;
  };

  // Exécute une action de formulaire en désactivant le bouton pendant l'attente.
  async function busy(form, fn) {
    const submit = form.querySelector('[type=submit]');
    if (submit) submit.disabled = true;
    try { await fn(); } catch (err) { status(Codevia.messageFor(err), 'error'); } finally { if (submit) submit.disabled = false; }
  }

  // ------------------------------------------------------------ visiteur
  function showTab(name) {
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
    document.querySelectorAll('[data-panel]').forEach(f => { f.hidden = f.dataset.panel !== name; });
  }
  document.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { status(''); showTab(b.dataset.tab); }; });

  $('#login-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      await auth.signIn(f.email.value.trim(), f.password.value);
      f.reset();
      status('');
      await showAccount();
    });
  };

  $('#signup-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      const { confirmationRequired } = await auth.signUp(f.email.value.trim(), f.password.value, f.display_name.value.trim());
      f.reset();
      if (confirmationRequired) {
        status('Compte créé. Ouvrez l’e-mail de confirmation que nous venons d’envoyer, puis cliquez sur le lien pour activer votre compte.', 'notice');
        showTab('login');
      } else {
        await showAccount();
      }
    });
  };

  $('#forgot-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      await auth.recover(f.email.value.trim());
      f.reset();
      status('Si un compte existe pour cette adresse, un e-mail avec un lien de réinitialisation vient d’être envoyé.', 'notice');
    });
  };

  $('#reset-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      await auth.updatePassword(f.password.value);
      f.reset();
      $('#reset-view').hidden = true;
      await showAccount();
      status('Votre mot de passe a été modifié.', 'notice');
    });
  };

  // ------------------------------------------------------------ connecté
  let profile = null;

  async function showAccount() {
    $('#auth-view').hidden = true;
    status('Chargement de votre compte…');
    const rows = await Codevia.rest('profiles?select=display_name,consent_at,role&id=eq.' + auth.user.id);
    profile = rows[0] || { display_name: null, consent_at: null };
    const name = profile.display_name || '';
    $('#hello').textContent = name ? 'Bonjour ' + name : 'Bonjour';
    $('#email').textContent = auth.user.email + (profile.role && profile.role !== 'apprenant' ? ' · ' + profile.role : '');
    $('#profile-form').display_name.value = name;
    $('#consent').checked = Boolean(profile.consent_at);
    $('#account-view').hidden = false;
    status('');
    if (!profile.consent_at) {
      status('Vos résultats de tests ne sont pas encore enregistrés. Vous pouvez l’autoriser dans la rubrique « Confidentialité ».', 'notice');
    }
    await renderResults();
  }

  async function renderResults() {
    const box = $('#results');
    box.replaceChildren(el('p', 'muted', 'Chargement…'));
    let rows;
    try {
      rows = await Codevia.rest('attempts?select=score,total,submitted_at,assessments(title,course_id)&order=submitted_at.desc&limit=100');
    } catch (err) {
      box.replaceChildren(el('p', 'error', Codevia.messageFor(err)));
      return;
    }
    if (!rows.length) {
      box.replaceChildren(el('p', 'muted', 'Aucun résultat enregistré pour le moment. Passez un test de positionnement depuis la fiche d’une formation.'));
      return;
    }
    const table = el('table', 'results-table');
    const head = el('tr');
    ['Date', 'Test', 'Score', ''].forEach(h => head.append(el('th', '', h)));
    table.append(el('thead'), el('tbody'));
    table.tHead.append(head);
    for (const r of rows) {
      const tr = el('tr');
      const a = r.assessments || {};
      const percent = Math.round(r.score / r.total * 100);
      const link = el('a', '', 'Refaire le test');
      link.href = 'formation.html?cours=' + encodeURIComponent(a.course_id || '');
      const cell = el('td');
      cell.append(link);
      tr.append(
        el('td', '', new Date(r.submitted_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })),
        el('td', '', (a.title || 'Test').replace(/^Positionnement — /, '')),
        el('td', '', r.score + '/' + r.total + ' (' + percent + ' %)'),
        cell);
      table.tBodies[0].append(tr);
    }
    box.replaceChildren(table);
  }

  $('#profile-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      const name = f.display_name.value.trim() || null;
      await Codevia.rest('profiles?id=eq.' + auth.user.id, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { display_name: name }
      });
      $('#hello').textContent = name ? 'Bonjour ' + name : 'Bonjour';
      status('Profil enregistré.', 'notice');
    });
  };

  $('#consent').onchange = async e => {
    const box = e.target;
    box.disabled = true;
    try {
      await Codevia.rest('profiles?id=eq.' + auth.user.id, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: { consent_at: box.checked ? new Date().toISOString() : null }
      });
      status(box.checked ? 'Vos prochains résultats seront enregistrés dans votre compte.'
        : 'Vos prochains résultats ne seront plus enregistrés.', 'notice');
    } catch (err) {
      box.checked = !box.checked;
      status(Codevia.messageFor(err), 'error');
    } finally {
      box.disabled = false;
    }
  };

  $('#password-form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(f, async () => {
      await auth.updatePassword(f.password.value);
      f.reset();
      status('Votre mot de passe a été modifié.', 'notice');
    });
  };

  $('#signout').onclick = async () => {
    await auth.signOut();
    location.reload();
  };

  $('#erase').onclick = async () => {
    if (!confirm('Effacer définitivement tous vos résultats et favoris ? Cette action est irréversible.')) return;
    try {
      await Codevia.rpc('delete_my_data');
      $('#consent').checked = false;
      await renderResults();
      status('Vos résultats et favoris ont été effacés.', 'notice');
    } catch (err) {
      status(Codevia.messageFor(err), 'error');
    }
  };

  $('#delete-account').onclick = async () => {
    if (!confirm('Supprimer définitivement votre compte, vos résultats et vos favoris ? Cette action est irréversible.')) return;
    try {
      const token = await auth.accessToken();
      const res = await fetch('/api/delete-account', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
      if (res.status === 404 || res.status === 405) {
        status('La suppression du compte n’est pas disponible sur cette version du site. Utilisez « Effacer mes données », ou écrivez à l’administratrice.', 'error');
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Erreur ' + res.status);
      await auth.signOut();
      $('#account-view').hidden = true;
      $('#auth-view').hidden = false;
      status('Votre compte a été supprimé.', 'notice');
    } catch (err) {
      status(Codevia.messageFor(err), 'error');
    }
  };

  // ------------------------------------------------------------ démarrage
  Codevia.ready.then(async () => {
    if (!Codevia.enabled) {
      status('Les comptes ne sont pas disponibles sur cette version du site.', 'error');
      return;
    }
    const redirect = auth.lastRedirect;
    if (redirect && redirect.type === 'error') {
      status('Le lien utilisé n’est plus valide (' + redirect.error + '). Demandez-en un nouveau.', 'error');
    }
    if (redirect && redirect.type === 'recovery' && auth.signedIn) {
      status('');
      $('#reset-view').hidden = false;
      return;
    }
    if (auth.signedIn) {
      try {
        await showAccount();
        if (redirect && redirect.type === 'signup') status('Adresse e-mail confirmée, bienvenue sur Bitopée !', 'notice');
      } catch (err) {
        if (err.status === 401) { await auth.signOut(); }
        $('#account-view').hidden = true;
        $('#auth-view').hidden = false;
        status(Codevia.messageFor(err), 'error');
      }
    } else {
      if (!redirect || redirect.type !== 'error') status('');
      $('#auth-view').hidden = false;
    }
  });
})();
