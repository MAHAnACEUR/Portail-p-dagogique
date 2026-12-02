// Configuration publique de Codevia.
// La clé « publishable » est faite pour être visible dans le navigateur : les
// règles RLS de Supabase protègent les données. Ne JAMAIS mettre ici la clé
// secrète (sb_secret_… / service_role) : elle ne sert que côté serveur (api/).
window.CODEVIA_CONFIG = {
  supabaseUrl: 'https://odrmkpnqsmcdbtbstchp.supabase.co',
  supabaseKey: 'sb_publishable_fzKJgUFaqqR_P4oiU_QaxA_Q5Rp_u5d'
};
