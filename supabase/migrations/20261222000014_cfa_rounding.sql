-- Prix au compteur en franc CFA arrondis à 50 FCFA près (pièces en circulation),
-- comme l'estimation affichée dans l'app ; dollar au cent.
create or replace function money_round(p_amount numeric, p_cur text) returns numeric
language sql immutable as $$
  select case when p_cur in ('XAF', 'XOF') then round(p_amount / 50) * 50 else round(p_amount, 2) end
$$;
