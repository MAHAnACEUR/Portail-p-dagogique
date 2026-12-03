// Codevia — page d'accueil : catalogue, filtres, recherche et favoris.
// Les favoris sont enregistrés dans le compte quand l'utilisateur est connecté,
// sinon dans ce navigateur.
(() => {
  'use strict';
  const { el, storage, auth } = Codevia;
  const $ = s => document.querySelector(s);
  const LOCAL_FAVORITES = 'portal-favorites';

  Codevia.setupTheme($('#theme'));
  Codevia.mountAccountLink($('#account-link'));

  const paths = {
    code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
    chart: '<path d="M3 3v18h18M6 17l5-6 4 3 6-9"/>',
    web: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M2 8h20m-14 3-3 3 3 3m8-6 3 3-3 3"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0"/>',
    network: '<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4H5v4m7-4h7v4"/>',
    terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 8 4 4-4 4m7 0h5"/>',
    router: '<rect x="2" y="9" width="20" height="11" rx="2"/><path d="M5 9V3m14 6V3M6 15h.01m4 0h.01m4 0h4"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
    server: '<rect x="3" y="2" width="18" height="9" rx="2"/><rect x="3" y="13" width="18" height="9" rx="2"/><path d="M7 6.5h.01m0 11h.01m4-11h6m-6 11h6"/>',
    git: '<circle cx="6" cy="4" r="2"/><circle cx="6" cy="20" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 6v12m12-10c0 6-12 3-12 10"/>'
  };

  let courses = [];
  let category = 'Tous';
  let favorites = storage.read(LOCAL_FAVORITES, []);
  if (!Array.isArray(favorites)) favorites = [];
  let remoteFavorites = false; // true : favoris lus et écrits dans le compte

  const normalize = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // ------------------------------------------------------------ favoris
  async function loadRemoteFavorites() {
    if (!auth.signedIn) { remoteFavorites = false; return; }
    try {
      // Premier passage connecté : on transfère les favoris de ce navigateur dans le compte.
      const local = storage.read(LOCAL_FAVORITES, []);
      if (Array.isArray(local) && local.length) {
        await Codevia.rest('favorites?on_conflict=user_id,course_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: local.filter(id => courses.some(c => c.id === id))
            .map(course_id => ({ user_id: auth.user.id, course_id }))
        });
        storage.write(LOCAL_FAVORITES, null);
      }
      const rows = await Codevia.rest('favorites?select=course_id');
      favorites = rows.map(r => r.course_id);
      remoteFavorites = true;
    } catch (err) {
      console.warn('Favoris du compte indisponibles :', err.message);
      remoteFavorites = false;
    }
  }

  async function toggleFavorite(id) {
    const adding = !favorites.includes(id);
    favorites = adding ? [...favorites, id] : favorites.filter(x => x !== id);
    render();
    if (!remoteFavorites) { storage.write(LOCAL_FAVORITES, favorites); return; }
    try {
      if (adding) {
        await Codevia.rest('favorites?on_conflict=user_id,course_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: { user_id: auth.user.id, course_id: id }
        });
      } else {
        await Codevia.rest('favorites?course_id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      }
    } catch (err) {
      // Annule le changement affiché si l'enregistrement a échoué.
      favorites = adding ? favorites.filter(x => x !== id) : [...favorites, id];
      render();
      $('#results').textContent = 'Favori non enregistré : ' + Codevia.messageFor(err);
    }
  }

  // ------------------------------------------------------------ affichage
  function render() {
    const q = normalize($('#search').value.trim());
    const list = courses.filter(c =>
      (category === 'Tous' || (category === 'Favoris' && favorites.includes(c.id)) || c.category === category) &&
      normalize([c.title, c.category, c.description, ...c.topics].join(' ')).includes(q));

    $('#courses').replaceChildren();
    $('#results').textContent = list.length + ' parcours affiché' + (list.length !== 1 ? 's' : '');
    $('#saved-count').textContent = favorites.filter(id => courses.some(c => c.id === id)).length;

    for (const c of list) {
      const card = el('article', 'course-card');
      card.dataset.world = c.category;
      const top = el('div', 'card-top');
      const icon = el('span', 'course-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        (paths[c.icon] || paths.monitor) + '</svg>';

      const isFav = favorites.includes(c.id);
      const fav = el('button', 'favorite', isFav ? '★' : '☆');
      fav.type = 'button';
      fav.setAttribute('aria-label', 'Favori : ' + c.title);
      fav.setAttribute('aria-pressed', String(isFav));
      fav.onclick = () => toggleFavorite(c.id);
      top.append(icon, el('span', 'category', c.category), fav);

      const tags = el('div', 'topics');
      c.topics.forEach(t => tags.append(el('span', '', t)));

      const bottom = el('div', 'card-bottom');
      bottom.append(el('span', 'card-meta', c.meta || ''));
      const link = el('a', 'course-link', 'Découvrir la formation');
      link.href = 'formation.html?cours=' + encodeURIComponent(c.id);
      link.append(el('span', '', '→'));
      bottom.append(el('span', 'card-meta', c.status), link);

      card.append(top, el('h3', '', c.title), el('p', '', c.description), tags, bottom);
      $('#courses').append(card);
    }
    if (!list.length) $('#courses').append(el('p', 'muted', 'Aucun cours ne correspond à votre recherche.'));
  }

  function filters() {
    const box = $('#filters');
    box.replaceChildren();
    for (const name of ['Tous', ...new Set(courses.map(c => c.category)), 'Favoris']) {
      const b = el('button', '', name);
      b.dataset.world = name;
      b.type = 'button';
      b.setAttribute('aria-pressed', String(category === name));
      b.onclick = () => { category = name; filters(); render(); };
      box.append(b);
    }
  }

  $('#search').addEventListener('input', render);

  Codevia.ready
    .then(() => Codevia.loadCourses())
    .then(async ({ courses: data }) => {
      courses = data;
      $('#course-count').textContent = courses.length;
      $('#domain-count').textContent = new Set(courses.map(c => c.category)).size;
      filters();
      render();
      await loadRemoteFavorites();
      render();
    })
    .catch(() => { $('#results').textContent = 'Le catalogue n’a pas pu être chargé. Actualisez la page.'; });
})();
