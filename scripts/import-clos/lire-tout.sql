-- LECTURE SEULE : ne rien écrire. Une seule requête `select`, qui rend les 15 tables dans une seule cellule
-- (un objet JSON : nom de la table vers son tableau). Lancer, puis Download, JSON.

select json_build_object(
  'clos_cours', (select coalesce(json_agg(t), '[]'::json) from public.clos_cours t),
  'clos_clients', (select coalesce(json_agg(t), '[]'::json) from public.clos_clients t),
  'clos_client_fiches', (select coalesce(json_agg(t), '[]'::json) from public.clos_client_fiches t),
  'clos_prestations', (select coalesce(json_agg(t), '[]'::json) from public.clos_prestations t),
  'clos_chevaux', (select coalesce(json_agg(t), '[]'::json) from public.clos_chevaux t),
  'clos_client_chevaux', (select coalesce(json_agg(t), '[]'::json) from public.clos_client_chevaux t),
  'clos_client_prix', (select coalesce(json_agg(t), '[]'::json) from public.clos_client_prix t),
  'clos_pensions', (select coalesce(json_agg(t), '[]'::json) from public.clos_pensions t),
  'clos_mouvements', (select coalesce(json_agg(t), '[]'::json) from public.clos_mouvements t),
  'clos_soins', (select coalesce(json_agg(t), '[]'::json) from public.clos_soins t),
  'clos_task_lists', (select coalesce(json_agg(t), '[]'::json) from public.clos_task_lists t),
  'clos_tasks', (select coalesce(json_agg(t), '[]'::json) from public.clos_tasks t),
  'clos_ecurie', (select coalesce(json_agg(t), '[]'::json) from public.clos_ecurie t),
  'clos_objectifs', (select coalesce(json_agg(t), '[]'::json) from public.clos_objectifs t),
  'clos_demandes', (select coalesce(json_agg(t), '[]'::json) from public.clos_demandes t)
) as clos;
