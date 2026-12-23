-- Virements automatiques des gains des chauffeurs : chaque lundi 5 h UTC (hebdomadaire)
-- et chaque 1er du mois 5 h UTC (mensuel). Les virements « à la course » partent tout seuls.
create extension if not exists pg_cron;
select cron.schedule('ride-virements-hebdo', '0 5 * * 1', $$select public.run_driver_payouts('weekly')$$);
select cron.schedule('ride-virements-mensuels', '0 5 1 * *', $$select public.run_driver_payouts('monthly')$$);
