-- Le chauffeur voit les équipements embarqués (TPE, valideur) du véhicule qui lui est affecté,
-- pour que l'app chauffeur puisse encaisser via le TPE Corail Pay du véhicule.
create policy devices_driver on devices for select using (
  type in ('tpe', 'validator')
  and vehicle_id in (select a.vehicle_id from assignments a where a.driver_id = auth.uid())
);
