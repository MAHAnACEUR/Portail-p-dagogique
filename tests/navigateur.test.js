// Tests navigateur (Chrome sans interface) avec une API Supabase simulée.
// Usage : node tests/navigateur.test.js .   (nécessite puppeteer et Chrome)
const path = require('path');
const fs = require('fs');
const http = require('http');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer');

const ROOT = path.resolve(process.argv[2]);
const SB = 'https://odrmkpnqsmcdbtbstchp.supabase.co';
const PORT = 8123;
const BASE = `http://localhost:${PORT}/`;

// ------------------------------------------------------------- serveur statique
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, BASE).pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    if (p === ROOT + '/') { res.writeHead(200, { 'Content-Type': types['.html'] }); return res.end(fs.readFileSync(ROOT + '/index.html')); }
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});

// ------------------------------------------------------------- Supabase simulé
const coursesJson = JSON.parse(fs.readFileSync(ROOT + '/courses.json'));
const banks = JSON.parse(fs.readFileSync(ROOT + '/assessments.json'));
const CODES = { 'Disponible': 'disponible', 'En préparation': 'en_preparation', 'À développer': 'a_developper', 'Version indépendante à préparer': 'version_independante' };
const state = {
  down: false, log: [], favorites: [], consent: null, attempts: [],
  user: { id: 'u1', email: 'maha@test.fr', user_metadata: { display_name: 'Maha' } }
};
const qid = (c, i) => `${c}-q${i}`;

function supabase(method, url, body) {
  const u = new URL(url);
  const p = u.pathname;
  state.log.push(method + ' ' + p + u.search + (body ? ' ' + body : ''));
  if (state.down) return null; // simule une panne réseau
  const json = (status, data, headers = {}) => ({ status, data, headers });
  const auth = state.headers && state.headers.authorization === 'Bearer tok';

  if (p === '/rest/v1/courses') {
    return json(200, coursesJson.map((c, i) => ({ ...c, status: CODES[c.status], position: i })));
  }
  if (p === '/rest/v1/rpc/get_assessment') {
    const id = JSON.parse(body).p_course_id;
    const bank = banks[id];
    if (!bank) return json(200, null);
    return json(200, { id: 'a-' + id, course_id: id, title: 'Positionnement', questions: bank.map((q, i) => ({ id: qid(id, i), topic: q.topic, prompt: q.question, options: q.options })) });
  }
  if (p === '/rest/v1/rpc/submit_assessment') {
    const { p_assessment_id, p_answers } = JSON.parse(body);
    const id = p_assessment_id.slice(2);
    const results = banks[id].map((q, i) => ({ question_id: qid(id, i), topic: q.topic, prompt: q.question, options: q.options, chosen: p_answers[qid(id, i)], correct_index: q.correct, is_correct: p_answers[qid(id, i)] === q.correct, explanation: q.explanation, link: q.link }));
    const score = results.filter(r => r.is_correct).length;
    const stored = auth && !!state.consent;
    if (stored) state.attempts.unshift({ score, total: results.length, submitted_at: new Date().toISOString(), assessment_id: p_assessment_id, assessments: { title: 'Positionnement — CCNA 1', course_id: id } });
    return json(200, { assessment_id: p_assessment_id, stored, score, total: results.length, results });
  }
  if (p === '/auth/v1/token') {
    const b = JSON.parse(body);
    if (b.password === 'mauvais') return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    return json(200, { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: state.user });
  }
  if (p === '/auth/v1/signup') return json(200, { id: 'u2', email: JSON.parse(body).email });
  if (p === '/auth/v1/logout') return json(204, null);
  if (p === '/auth/v1/user') return json(200, state.user);
  if (!auth) return json(401, { message: 'JWT required' });
  if (p === '/rest/v1/favorites') {
    if (method === 'GET') return json(200, state.favorites.map(course_id => ({ course_id })));
    if (method === 'POST') { const b = JSON.parse(body); (Array.isArray(b) ? b : [b]).forEach(r => { if (!state.favorites.includes(r.course_id)) state.favorites.push(r.course_id); }); return json(201, null); }
    if (method === 'DELETE') { const c = u.searchParams.get('course_id').slice(3); state.favorites = state.favorites.filter(x => x !== c); return json(204, null); }
  }
  if (p === '/rest/v1/profiles') {
    if (method === 'GET') return json(200, [{ display_name: 'Maha', consent_at: state.consent, role: 'admin' }]);
    if (method === 'PATCH') { const b = JSON.parse(body); if ('consent_at' in b) state.consent = b.consent_at; return json(204, null); }
  }
  if (p === '/rest/v1/attempts') return json(200, state.attempts);
  if (p === '/rest/v1/rpc/delete_my_data') { state.attempts = []; state.favorites = []; state.consent = null; return json(204, null); }
  return json(404, { message: 'route simulée inconnue ' + p });
}

// ------------------------------------------------------------- outils de test
let failures = 0;
const check = (cond, label) => { console.log((cond ? '  ok — ' : '  ÉCHEC — ') + label); if (!cond) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (!req.url().startsWith(SB)) return req.continue();
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    state.headers = req.headers();
    const r = supabase(req.method(), req.url(), req.postData());
    if (!r) return req.abort('failed');
    req.respond({ status: r.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: r.data === null ? '' : JSON.stringify(r.data) });
  });
  const go = async url => { await page.goto(BASE + url, { waitUntil: 'networkidle0' }); await sleep(200); };
  const text = sel => page.$eval(sel, e => e.textContent).catch(() => null);

  console.log('1. Accueil, visiteur');
  await go('index.html');
  check(await page.$$eval('.course-card', n => n.length) === 27, '27 formations affichées depuis Supabase');
  check(state.log.some(l => l.startsWith('GET /rest/v1/courses')), 'catalogue demandé à Supabase');
  check((await text('#account-link')) === 'Se connecter', 'lien « Se connecter » dans l’en-tête');
  check(/Disponible/.test(await text('.course-card')), 'statut affiché en clair (« Disponible »)');
  await page.click('.course-card .favorite');
  check((await text('#saved-count')) === '1', 'favori ajouté (compteur à 1)');
  check(JSON.parse(await page.evaluate(() => localStorage.getItem('portal-favorites'))).length === 1, 'favori gardé dans le navigateur');
  await page.type('#search', 'sql');
  check((await page.$$eval('.course-card', n => n.length)) >= 1 && (await page.$$eval('.course-card', n => n.length)) < 27, 'recherche filtrée');

  console.log('2. Supabase en panne : repli sur courses.json');
  state.down = true;
  await go('index.html');
  check(await page.$$eval('.course-card', n => n.length) === 27, '27 formations affichées depuis courses.json');
  await go('formation.html?cours=ccna1');
  check(!(await page.$eval('#start', b => b.disabled)), 'test disponible avec la banque locale');
  check(/sans IA ni compte/.test(await text('#privacy-note')), 'mention « correction dans le navigateur »');
  state.down = false;

  console.log('3. Test de positionnement, visiteur');
  await go('formation.html?cours=ccna1');
  check((await text('#title')).startsWith('CCNA 1'), 'fiche CCNA 1 chargée');
  check(/Sans compte/.test(await text('#privacy-note')), 'mention « sans compte, reste sur cet appareil »');
  await page.click('#start');
  const n = banks.ccna1.length;
  for (let i = 0; i < n; i++) {
    const correct = i < 5 ? banks.ccna1[i].correct : (banks.ccna1[i].correct + 1) % banks.ccna1[i].options.length;
    const inputs = await page.$$('#quiz input[type=radio]');
    await inputs[correct].click();
    const buttons = await page.$$('#quiz button.action');
    await buttons[buttons.length - 1].click();
    await sleep(60);
  }
  await sleep(400);
  const sub = state.log.find(l => l.startsWith('POST /rest/v1/rpc/submit_assessment'));
  check(!!sub, 'réponses envoyées à submit_assessment');
  check(!/correct/.test(state.log.find(l => l.includes('get_assessment')) || ''), 'aucune bonne réponse demandée avant la soumission');
  check((await text('.result-score')) === Math.round(5 / n * 100) + ' %', 'score affiché : ' + (await text('.result-score')));
  check((await page.$$eval('#quiz details p', n => n.length)) === n, 'corrections affichées pour chaque question');
  check(!(await page.$('#quiz .notice')), 'pas de mention « enregistré » pour un visiteur');
  await go('formation.html?cours=ccna1');
  check(/sur cet appareil : 5\//.test(await text('#previous')), 'dernier résultat retrouvé sur l’appareil');

  console.log('4. Formation sans test');
  await go('formation.html?cours=linux');
  check(await page.$eval('#start', b => b.disabled), 'bouton désactivé');
  check(/en préparation/.test(await text('#test-info')), 'message « test en préparation »');

  console.log('5. Mon compte : connexion');
  await go('compte.html');
  check(!(await page.$eval('#auth-view', e => e.hidden)), 'formulaire de connexion affiché');
  await page.type('#login-form [name=email]', 'maha@test.fr');
  await page.type('#login-form [name=password]', 'mauvais');
  await page.click('#login-form [type=submit]');
  await sleep(300);
  check(/incorrect/.test(await text('#status')), 'mauvais mot de passe : message en français');
  await page.$eval('#login-form [name=password]', e => { e.value = ''; });
  await page.type('#login-form [name=password]', 'correct-horse');
  await page.click('#login-form [type=submit]');
  await sleep(500);
  check(!(await page.$eval('#account-view', e => e.hidden)), 'espace compte affiché après connexion');
  check((await text('#hello')) === 'Bonjour Maha', 'salutation avec le prénom');
  check(/pas encore enregistrés/.test(await text('#status')), 'invitation à donner son accord');
  check(/Aucun résultat/.test(await text('#results')), 'aucun résultat pour le moment');
  await page.click('#consent');
  await sleep(300);
  check(state.consent !== null, 'consentement enregistré (PATCH profiles)');

  console.log('6. Favoris synchronisés avec le compte');
  await go('index.html');
  check((await text('#account-link')) === 'Mon compte', 'lien « Mon compte » une fois connecté');
  check(state.favorites.length === 1, 'favori du navigateur transféré dans le compte');
  check(await page.evaluate(() => localStorage.getItem('portal-favorites')) === null, 'copie locale supprimée après transfert');
  const favs = await page.$$('.course-card .favorite');
  await favs[2].click();
  await sleep(300);
  check(state.favorites.length === 2, 'nouveau favori enregistré dans le compte');
  await (await page.$$('.course-card .favorite'))[2].click();
  await sleep(300);
  check(state.favorites.length === 1, 'favori retiré du compte');

  console.log('7. Test connecté avec consentement');
  await go('formation.html?cours=ccna1');
  check(/sera enregistré/.test(await text('#privacy-note')), 'mention « sera enregistré dans votre compte »');
  await page.click('#start');
  for (let i = 0; i < n; i++) {
    const inputs = await page.$$('#quiz input[type=radio]');
    await inputs[banks.ccna1[i].correct].click();
    const buttons = await page.$$('#quiz button.action');
    await buttons[buttons.length - 1].click();
    await sleep(60);
  }
  await sleep(400);
  check((await text('.result-score')) === '100 %', 'score 100 %');
  check(/enregistré dans votre compte/.test(await text('#quiz .notice') || ''), 'mention « résultat enregistré »');
  check(await page.evaluate(() => localStorage.getItem('portal-assessment:ccna1')) === null, 'pas de copie locale quand le résultat est dans le compte');
  await go('formation.html?cours=ccna1');
  check(/Dernier résultat enregistré : 8\/8/.test(await text('#previous')), 'dernier résultat lu depuis le compte');

  console.log('8. Mon compte : résultats et effacement');
  await go('compte.html');
  check((await page.$$eval('.results-table tbody tr', r => r.length)) === 1, 'résultat listé dans le tableau');
  check(/CCNA 1/.test(await text('.results-table')), 'nom du test affiché');
  await page.click('#erase');
  await sleep(400);
  check(state.attempts.length === 0 && state.favorites.length === 0, 'données effacées (delete_my_data)');
  check(!(await page.$eval('#consent', c => c.checked)), 'case de consentement décochée');
  await page.click('#delete-account');
  await sleep(400);
  check(/pas disponible sur cette version/.test(await text('#status')), 'suppression de compte : message clair hors Vercel');
  await page.click('#signout');
  await sleep(600);
  check(!(await page.$eval('#auth-view', e => e.hidden)), 'déconnexion : retour au formulaire');

  console.log('9. Retour d’un lien de confirmation');
  await go('index.html');
  await go('compte.html#access_token=tok&refresh_token=ref&expires_in=3600&type=signup');
  check(/confirmée/.test(await text('#status')), 'message « adresse confirmée »');
  check(!(await page.url()).includes('access_token'), 'jeton retiré de l’adresse');

  console.log('10. Mobile');
  await page.setViewport({ width: 375, height: 800 });
  await go('compte.html');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  check(!overflow, 'pas de débordement horizontal');
  await page.screenshot({ path: '/tmp/codevia-compte-mobile.png', fullPage: true });
  await page.setViewport({ width: 1280, height: 900 });
  await go('compte.html');
  await page.screenshot({ path: '/tmp/codevia-compte-desktop.png', fullPage: true });
  await go('formation.html?cours=ccna1');
  await page.screenshot({ path: '/tmp/codevia-formation-desktop.png' });

  console.log('Erreurs JavaScript :', errors.filter(e => !/Failed to load resource|ERR_FAILED/.test(e)));
  check(errors.filter(e => !/Failed to load resource|ERR_FAILED/.test(e)).length === 0, 'aucune erreur JavaScript');
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} ÉCHEC(S)` : '\nTOUS LES TESTS NAVIGATEUR SONT PASSÉS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
