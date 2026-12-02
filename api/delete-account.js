// Fonction serveur Vercel : suppression du compte de l'utilisateur connecté.
// Utilise la clé secrète Supabase, qui ne doit JAMAIS être envoyée au navigateur.
//
// Variables d'environnement à définir dans Vercel (Settings → Environment Variables) :
//   SUPABASE_URL         ex. https://xxxx.supabase.co
//   SUPABASE_SECRET_KEY  clé « secret » (sb_secret_…) ou ancienne clé service_role
//
// La suppression de l'utilisateur dans auth.users entraîne, par cascade, celle de
// son profil, de ses résultats et de ses favoris.

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

// Les nouvelles clés secrètes (sb_secret_…) s'envoient uniquement dans l'en-tête
// apikey ; les anciennes clés service_role (JWT) aussi en Authorization.
const adminHeaders = key =>
  key.startsWith('sb_secret_') ? { apikey: key } : { apikey: key, Authorization: 'Bearer ' + key };

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Méthode non autorisée' });
  }

  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || '';
  if (!url || !key) return json(res, 500, { error: 'Service non configuré' });

  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (!match) return json(res, 401, { error: 'Connexion requise' });

  try {
    // 1. Identifier l'utilisateur à partir de SON jeton (et non d'un identifiant envoyé
    //    par le navigateur) : on ne peut supprimer que son propre compte.
    const who = await fetch(url + '/auth/v1/user', {
      headers: { apikey: key, Authorization: 'Bearer ' + match[1] }
    });
    if (!who.ok) return json(res, 401, { error: 'Session invalide ou expirée. Reconnectez-vous.' });
    const user = await who.json();
    if (!user || !user.id) return json(res, 401, { error: 'Session invalide' });

    // 2. Supprimer l'utilisateur avec l'API d'administration.
    const del = await fetch(url + '/auth/v1/admin/users/' + encodeURIComponent(user.id), {
      method: 'DELETE',
      headers: adminHeaders(key)
    });
    if (!del.ok) {
      console.error('Suppression refusée par Supabase', del.status, await del.text());
      return json(res, 502, { error: 'La suppression a échoué. Réessayez plus tard.' });
    }
    return json(res, 200, { deleted: true });
  } catch (err) {
    console.error('Erreur suppression de compte', err);
    return json(res, 502, { error: 'Service momentanément indisponible.' });
  }
};
