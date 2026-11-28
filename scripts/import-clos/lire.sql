-- LECTURE SEULE : ne rien écrire. Uniquement des `select`, une requête par table.
-- Chaque requête rend une seule cellule : le tableau JSON de la table.
-- Enregistrer chaque résultat dans un fichier du même nom que la table,
-- par exemple clos_cours.json, dans un dossier hors du dépôt.

select coalesce(json_agg(t), '[]'::json) from public.clos_cours t;
select coalesce(json_agg(t), '[]'::json) from public.clos_clients t;
select coalesce(json_agg(t), '[]'::json) from public.clos_client_fiches t;
select coalesce(json_agg(t), '[]'::json) from public.clos_prestations t;
select coalesce(json_agg(t), '[]'::json) from public.clos_chevaux t;
select coalesce(json_agg(t), '[]'::json) from public.clos_client_chevaux t;
select coalesce(json_agg(t), '[]'::json) from public.clos_client_prix t;
select coalesce(json_agg(t), '[]'::json) from public.clos_pensions t;
select coalesce(json_agg(t), '[]'::json) from public.clos_mouvements t;
select coalesce(json_agg(t), '[]'::json) from public.clos_soins t;
select coalesce(json_agg(t), '[]'::json) from public.clos_task_lists t;
select coalesce(json_agg(t), '[]'::json) from public.clos_tasks t;
select coalesce(json_agg(t), '[]'::json) from public.clos_ecurie t;
select coalesce(json_agg(t), '[]'::json) from public.clos_objectifs t;
select coalesce(json_agg(t), '[]'::json) from public.clos_demandes t;
