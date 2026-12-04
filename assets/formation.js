// Bitopée — fiche formation et test de positionnement.
// Le test est corrigé par Supabase (submit_assessment) : les bonnes réponses ne
// sont jamais envoyées au navigateur avant la soumission. Si le service ne
// répond pas, repli sur la banque locale assessments.json.
(() => {
  'use strict';
  const { el, storage, auth } = Codevia;
  const $ = s => document.querySelector(s);

  Codevia.setupTheme($('#theme'));
  Codevia.mountAccountLink($('#account-link'));

  const id = new URLSearchParams(location.search).get('cours');
  const localKey = 'portal-assessment:' + id;

  let course;
  let catalog = [];
  const prerequisites = {'complexite':['algorithmique'],'langage-c':['algorithmique'],'poo':['algorithmique'],'java':['poo'],'python-poo':['poo'],'cpp':['algorithmique'],'programmation-fonctionnelle':['algorithmique'],'css':['html'],'javascript':['html'],'nodejs':['javascript'],'php':['html'],'sql':['conception-bdd'],'plsql':['sql'],'services-infra':['reseaux'],'windows-ad':['reseaux'],'git-docker':['linux'],'bash':['linux']};
  const topicAliases = {'IPv4 / IPv6':['IPv4','IPv6']};
  function renderSkillMap(results = []) {
    const map = $('#skill-map');
    map.replaceChildren();
    let observed = 0;
    for (const [i, topic] of course.topics.entries()) {
      const names = topicAliases[topic] || [topic];
      const matches = results.filter(r => names.includes(r.topic));
      const covered = names.every(n => matches.some(r => r.topic === n));
      const state = !matches.length ? 'unknown' : matches.some(r => !r.correct) ? 'review' : covered ? 'observed' : 'partial';
      if (state === 'observed') observed++;
      const card = el('article','skill-block'); card.dataset.state = state;
      card.append(el('span','skill-number',String(i+1).padStart(2,'0')),el('h3','',topic),el('span','skill-state',({unknown:'Non évalué',review:'À revoir',observed:'Acquis observé',partial:'Partiellement évalué'})[state]));
      map.append(card);
    }
    $('#skill-summary').textContent = observed+' / '+course.topics.length+' blocs avec acquis observés sur ce test. Les blocs non évalués ne sont pas des échecs.';
  }
  function renderPrerequisites() {
    const box = $('#prerequisites'); box.replaceChildren();
    const required = (prerequisites[id] || []).map(k => catalog.find(c=>c.id===k)).filter(Boolean);
    box.append(el('h3','','Prérequis conseillés'));
    if (!required.length) box.append(el('p','muted','Aucun parcours préalable imposé.'));
    else for(const c of required) box.append(anchor(c.title,'formation.html?cours='+encodeURIComponent(c.id)));
    box.append(el('p','muted','Ces recommandations ne bloquent pas l’accès à la formation.'));
  }
  let test = null;      // { mode: 'server'|'local', assessmentId, questions: [...] }
  let answers = [];
  let step = 0;
  let profile = null;   // { consent_at } si connecté

  const validUrl = s => typeof s === 'string' && s.startsWith('https://');
  const anchor = (label, url, cls = 'secondary-action') => { const a = el('a', cls, label); a.href = url; return a; };
  const button = (label, fn, cls = 'action') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };

  function coursePedagogy() {
    const topics = course.topics || [];
    const subject = topics.slice(0,3).join(', ') || course.title;
    return (window.BITOPEE_PEDAGOGIE || {})[id] || [
      'Expliquer les notions : '+subject, 'Choisir une démarche adaptée à ces notions',
      'Construire une solution mobilisant '+subject, 'Comparer une proposition IA à votre solution',
      'Tester et justifier les résultats', 'Résoudre un nouveau problème sans assistance'
    ];
  }
  function renderApproach(results = null) {
    const steps = coursePedagogy();
    $('#approach-title').textContent = 'La démarche Bitopée — '+course.title;
    const weak = results ? [...new Set(results.filter(r=>!r.correct).map(r=>r.topic))] : [];
    $('#approach-intro').textContent = results ? (weak.length ? 'Après votre test, commencez par revoir : '+weak.join(', ')+'. Puis progressez à votre rythme.' : 'Vos réponses constituent des acquis observés sur cet échantillon. Confirmez-les par la pratique.') : 'Un parcours en six étapes adapté à cette formation. Construisez votre propre solution avant de mobiliser l’IA.';
    const box=$('#approach-steps'); box.replaceChildren();
    ['Comprendre','Raisonner','Construire','Collaborer avec l’IA','Vérifier et maîtriser','Devenir autonome'].forEach((label,i)=>{
      const card=el('article');
      card.append(el('span','method-icon',['▤','◇','⌘','✧','✓','↗'][i]),el('p','eyebrow','ÉTAPE '+String(i+1).padStart(2,'0')),el('h3','',label),el('p','',steps[i]+'.'));
      box.append(card);
    });
  }
  // ------------------------------------------------------------ chargement du test
  async function loadTest() {
    if (Codevia.enabled) {
      try {
        const a = await Codevia.rpc('get_assessment', { p_course_id: id });
        if (!a || !a.questions || !a.questions.length) return null;
        return {
          mode: 'server',
          assessmentId: a.id,
          questions: a.questions.map(q => ({ id: q.id, topic: q.topic, question: q.prompt, options: q.options }))
        };
      } catch (err) {
        console.warn('Test Supabase indisponible, repli sur la banque locale :', err.message);
      }
    }
    const banks = await fetch('assessments.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
    const bank = banks[id] || [];
    return bank.length ? { mode: 'local', questions: bank } : null;
  }

  async function loadProfile() {
    if (!auth.signedIn) return null;
    try {
      const rows = await Codevia.rest('profiles?select=consent_at&id=eq.' + auth.user.id);
      return rows[0] || null;
    } catch { return null; }
  }

  function privacyNote() {
    const note = $('#privacy-note');
    note.replaceChildren();
    if (!test || test.mode === 'local') {
      note.textContent = 'Bilan calculé dans ce navigateur, sans IA ni compte. Le résultat reste sur cet appareil.';
    } else if (!auth.signedIn) {
      note.append('Correction automatique, sans IA. Sans compte, votre résultat reste sur cet appareil. ',
        anchor('Se connecter pour le conserver', 'compte.html', ''));
    } else if (profile && profile.consent_at) {
      note.append('Correction automatique, sans IA. Votre résultat sera enregistré dans ',
        anchor('votre compte', 'compte.html', ''), '.');
    } else {
      note.append('Correction automatique, sans IA. Vous n’avez pas autorisé l’enregistrement de vos résultats : ',
        anchor('modifier dans Mon compte', 'compte.html', ''), '.');
    }
  }

  // ------------------------------------------------------------ déroulé du test
  function showTest() {
    const panel = $('#test');
    panel.hidden = false;
    panel.focus();
    panel.scrollIntoView({ block: 'start' });
    renderQuestion();
  }

  function renderQuestion() {
    const box = $('#quiz');
    const qs = test.questions;
    const q = qs[step];
    box.replaceChildren(
      el('p', 'eyebrow', course.title + ' · QUESTION ' + (step + 1) + ' / ' + qs.length),
      el('h2', '', q.question),
      el('p', 'muted', q.topic));

    const progress = el('progress', 'quiz-progress');
    progress.max = qs.length;
    progress.value = answers.filter(x => x !== undefined).length;
    box.append(progress);

    const next = button(step === qs.length - 1 ? 'Afficher mon bilan' : 'Suivant', () => {
      if (answers[step] === undefined) return;
      if (step === qs.length - 1) finish();
      else { step++; renderQuestion(); }
    });
    next.disabled = answers[step] === undefined;

    const options = el('div');
    q.options.forEach((label, i) => {
      const line = el('label', 'quiz-option');
      const input = el('input');
      input.type = 'radio';
      input.name = 'answer';
      input.value = i;
      input.checked = answers[step] === i;
      input.onchange = () => {
        answers[step] = i;
        next.disabled = false;
        progress.value = answers.filter(x => x !== undefined).length;
      };
      line.append(input, el('span', '', label));
      options.append(line);
    });
    box.append(options);
    if (step > 0) box.append(button('← Précédent', () => { step--; renderQuestion(); }, 'secondary-action'));
    box.append(next);
  }

  async function finish() {
    const qs = test.questions;
    if (answers.filter(x => x !== undefined).length !== qs.length) return;
    const box = $('#quiz');
    box.replaceChildren(el('p', 'muted', 'Correction en cours…'));

    let bilan;
    if (test.mode === 'server') {
      try {
        const payload = {};
        qs.forEach((q, i) => { payload[q.id] = answers[i]; });
        const r = await Codevia.rpc('submit_assessment', { p_assessment_id: test.assessmentId, p_answers: payload });
        bilan = {
          stored: r.stored,
          results: r.results.map(x => ({
            topic: x.topic, question: x.prompt, correct: x.is_correct,
            expected: x.options[x.correct_index], explanation: x.explanation, link: x.link
          }))
        };
      } catch (err) {
        box.replaceChildren(
          el('p', '', 'La correction n’a pas pu être effectuée : ' + Codevia.messageFor(err)),
          button('Réessayer', finish),
          button('Revenir aux questions', () => { step = 0; renderQuestion(); }, 'secondary-action'));
        return;
      }
    } else {
      bilan = {
        stored: false,
        results: qs.map((q, i) => ({
          topic: q.topic, question: q.question, correct: answers[i] === q.correct,
          expected: q.options[q.correct], explanation: q.explanation, link: q.link
        }))
      };
    }

    // Copie locale uniquement si le résultat n'est pas conservé dans le compte.
    storage.write(localKey, bilan.stored ? null : { version: 2, date: new Date().toISOString(), results: bilan.results });
    renderResult(bilan);
    previous();
  }

  // ------------------------------------------------------------ feuille de route
  const ccnaModules = [
    ['Les réseaux aujourd’hui',[]],['Configuration initiale des commutateurs et terminaux',[]],
    ['Protocoles et modèles',[]],['Couche physique',['Couche physique']],
    ['Systèmes de numération',[]],['Couche liaison de données',[]],
    ['Commutation Ethernet',['Ethernet']],['Couche réseau',['Routage']],
    ['Résolution d’adresses',['IPv6']],['Configuration initiale d’un routeur',['Cisco IOS']],
    ['Adressage IPv4',['IPv4']],['Adressage IPv6',[]],['ICMP',[]],
    ['Couche transport',['Transport']],['Couche application',['Protocoles']],
    ['Fondamentaux de la sécurité réseau',[]],['Construction d’un petit réseau',[]]
  ];
  function revisionPlan(results) {
    const modules = id === 'ccna1' ? ccnaModules.map(([title,topics],i)=>({title,topics,number:i+1,link:'m'+String(i+1).padStart(2,'0')+'.html'})) :
      course.topics.map((title,i)=>({title,topics:topicAliases[title]||[title],number:i+1,link:''}));
    const used = new Set(modules.flatMap(m=>m.topics));
    for(const topic of new Set(results.map(r=>r.topic))) if(!used.has(topic)) modules.push({title:topic,topics:[topic],number:null,link:''});
    return modules.map(m=>{
      const found=results.filter(r=>m.topics.includes(r.topic));
      const correct=found.filter(r=>r.correct===true).length;
      const complete=m.topics.every(t=>found.some(r=>r.topic===t));
      const status=!found.length?'unknown':correct===0?'priority':correct<found.length||!complete?'consolidate':'scan';
      return {...m,status,correct,total:found.length};
    });
  }
  function renderRevisionPlan(results) {
    const plan=revisionPlan(results);
    const section=el('section','revision-plan');
    section.append(el('p','eyebrow','VOTRE FEUILLE DE ROUTE'),el('h3','','Quels modules travailler en priorité ?'),
      el('p','muted','Classement selon vos réponses, dans l’ordre pédagogique du cours. Une bonne réponse suggère un acquis ponctuel : une lecture rapide et un exercice de vérification restent conseillés.'));
    const groups=[
      ['priority','01 · À étudier ou réviser en priorité','Reprenez les concepts, les exemples et les exercices corrigés.'],
      ['consolidate','02 · À consolider','Revoyez les points fragiles et entraînez-vous sur les notions partiellement évaluées.'],
      ['unknown','03 · À découvrir ou à évaluer','Le test ne permet pas de conclure sur ces modules. Étudiez-les normalement ou vérifiez vos acquis.'],
      ['scan','04 · À parcourir rapidement','Les réponses sont correctes sur les notions testées. Relisez la synthèse et validez par un exercice.']
    ];
    for(const [status,title,description] of groups){
      const items=plan.filter(m=>m.status===status);
      const group=el('div','revision-group');group.dataset.state=status;
      group.append(el('h4','',title+' ('+items.length+')'),el('p','muted',description));
      if(!items.length)group.append(el('p','muted','Aucun module dans cette catégorie.'));
      for(const m of items){
        const row=el('div','revision-module');
        const label=(id==='ccna1'&&m.number?'M'+String(m.number).padStart(2,'0')+' — ':'')+m.title;
        const detail=el('div');detail.append(el('strong','',label),el('p','muted',m.total?m.correct+' / '+m.total+' réponse(s) correcte(s) · échantillon limité':'Non évalué par ce test'));
        row.append(detail);
        if(m.link&&validUrl(course.url))row.append(anchor(status==='scan'?'Parcourir →':'Étudier →',new URL(m.link,course.url).href));
        else if(validUrl(course.url))row.append(anchor('Voir le cours →',course.url));
        else row.append(el('span','muted','Ressource à publier'));
        group.append(row);
      }
      section.append(group);
    }
    return section;
  }
  // ------------------------------------------------------------ bilan
  function renderResult({ results, stored }) {
    renderSkillMap(results);
    renderApproach(results);
    const box = $('#quiz');
    const count = results.filter(x => x.correct).length;
    const percent = Math.round(count / results.length * 100);
    const level = percent < 40 ? 'Bases à construire' : percent < 75 ? 'Acquis à consolider' : 'Bases solides sur cet échantillon';

    box.replaceChildren(
      el('p', 'eyebrow', 'BILAN INDICATIF · SANS IA'),
      el('h2', '', 'Votre positionnement — '+course.title),
      el('div', 'result-score', percent + ' %'),
      el('p', '', count + ' / ' + results.length + ' réponses correctes · ' + level),
      el('p', 'muted', 'Ce test court ne certifie pas un niveau. Chaque notion n’est évaluée que par un nombre limité de questions.'));

    if (stored) box.append(el('p', 'notice', '✓ Résultat enregistré dans votre compte.'));

    const grid = el('div', 'result-grid');
    for (const [title, ok] of [['Acquis observés', true], ['Notions à revoir', false]]) {
      const part = el('div');
      part.append(el('h3', '', title));
      const list = el('ul', 'topic-list');
      results.filter(x => x.correct === ok).forEach(x => list.append(el('li', '', x.topic)));
      if (!list.children.length) list.append(el('li', '', 'Aucun sur cet échantillon.'));
      part.append(list);
      grid.append(part);
    }
    box.append(renderRevisionPlan(results), grid, el('h3', '', 'Parcours recommandé pour '+course.title),el('p','muted','Objectif pratique conseillé : '+coursePedagogy()[2]+'.'),anchor('Voir ma démarche personnalisée','#approach-title'));

    const weak = results.filter(x => !x.correct);
    if (!weak.length) box.append(el('p', '', 'Poursuivez avec des exercices pratiques et des problèmes plus complexes.'));
    for (const x of weak) {
      const p = el('p');
      p.append(el('strong', '', x.topic + ' : '), document.createTextNode(x.explanation));
      if (validUrl(course.url) && x.link) p.append(' ', anchor('Revoir le module', new URL(x.link, course.url).href));
      box.append(p);
    }

    const review = el('details');
    review.append(el('summary', '', 'Voir les corrections'));
    results.forEach(x => review.append(el('p', '', x.question + ' — Réponse attendue : ' + x.expected + '. ' + x.explanation)));
    box.append(review,
      button('Recommencer', () => { answers = []; step = 0; renderQuestion(); }, 'secondary-action'));
    if (!stored && storage.read(localKey, null)) {
      box.append(button('Effacer mon résultat local', () => {
        storage.write(localKey, null);
        renderSkillMap(); renderApproach();
        answers = []; step = 0;
        $('#test').hidden = true;
        previous();
      }, 'secondary-action'));
    }
    if (validUrl(course.url)) box.append(anchor('Accéder au cours', course.url, 'action'));
  }

  // Dernier résultat : celui du compte si connecté, sinon la copie locale.
  async function previous() {
    const p = $('#previous');
    p.replaceChildren();
    if (test.mode === 'server' && auth.signedIn) {
      try {
        const rows = await Codevia.rest('attempts?select=score,total,submitted_at&assessment_id=eq.' +
          test.assessmentId + '&order=submitted_at.desc&limit=1');
        if (rows.length) {
          const r = rows[0];
          p.append(el('p', 'muted', 'Dernier résultat enregistré : ' + r.score + '/' + r.total + ' le ' +
            new Date(r.submitted_at).toLocaleDateString('fr-FR')), anchor('Voir mes résultats', 'compte.html'));
          return;
        }
      } catch { /* on tente la copie locale */ }
    }
    const old = storage.read(localKey, null);
    if (old && old.version === 2 && Array.isArray(old.results) && old.results.length) {
      renderSkillMap(old.results);
      renderApproach(old.results);
      const score = old.results.filter(x => x.correct).length;
      p.append(el('p', 'muted', 'Dernier résultat sur cet appareil : ' + score + '/' + old.results.length),
        button('Revoir mon bilan', () => {
          $('#test').hidden = false;
          renderResult({ results: old.results, stored: false });
          $('#test').scrollIntoView();
        }, 'secondary-action'));
    }
  }

  // ------------------------------------------------------------ page
  Codevia.ready
    .then(() => Promise.all([Codevia.loadCourses(), loadTest(), loadProfile()]))
    .then(([{ courses }, t, prof]) => {
      catalog = courses;
      course = courses.find(c => c.id === id);
      if (!course) { $('#load-status').textContent = 'Formation introuvable. Revenez au catalogue.'; return; }
      test = t;
      profile = prof;

      document.title = course.title + ' — Bitopée';
      for (const field of ['title', 'category', 'description', 'meta']) $('#' + field).textContent = course[field] || '';
      course.topics.forEach(topic => $('#topics').append(el('li', '', topic)));
      $('#progression').dataset.world = course.category;
      renderPrerequisites();
      renderSkillMap();
      renderApproach();
      $('#method-title').textContent='Quatre espaces pour progresser — '+course.title;
      if (validUrl(course.url)) $('#course-access').append(anchor('Accéder directement au cours →', course.url, 'action'));
      else $('#course-access').append(el('p', 'muted', course.status + ' — contenu non publié.'));

      const n = test ? test.questions.length : 0;
      $('#test-info').textContent = n
        ? n + ' questions · environ ' + Math.ceil(n * 0.75) + ' minutes'
        : 'Test spécifique à cette formation en préparation.';
      $('#start').disabled = !n;
      $('#start').onclick = () => { answers = []; step = 0; showTest(); };
      privacyNote();
      if (n) previous();

      for (const [title, desc, icon, cls, hash] of [
        ['Cours théorique', coursePedagogy()[0]+'. '+coursePedagogy()[1]+'.', '▤', 'theory', 'theorie'],
        ['Travaux pratiques', coursePedagogy()[2]+'.', '⌘', 'practice', 'pratique'],
        ['Entraînement', coursePedagogy()[4]+'.', '✎', 'training', 'entrainement'],
        ['Challenge Kahoot!', 'Vérifier les acquis : '+coursePedagogy()[0].toLowerCase()+'.', 'K!', 'kahoot', 'kahoot']
      ]) {
        const card = el('article');
        card.append(el('span', 'method-icon ' + cls, icon), el('h3', '', title), el('p', '', desc));
        if (validUrl(course.url)) {
          card.append(anchor(id === 'ccna1' ? 'Explorer →' : 'Accéder aux ressources →', id === 'ccna1' ? new URL('parcours.html#' + hash, course.url).href : course.url));
        } else {
          card.append(el('p', 'muted', 'À préparer'));
        }
        $('#spaces').append(card);
      }
      $('#load-status').hidden = true;
      $('#detail').hidden = false;
    })
    .catch(() => { $('#load-status').textContent = 'Impossible de charger la formation. Actualisez la page.'; });
})();
