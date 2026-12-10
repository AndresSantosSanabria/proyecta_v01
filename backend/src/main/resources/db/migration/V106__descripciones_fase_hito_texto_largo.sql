-- Las descripciones de fases e hitos son texto libre, igual que las de entregables.
ALTER TABLE proyecta_db.fase
    ALTER COLUMN descripcion TYPE TEXT;

ALTER TABLE proyecta_db.hito
    ALTER COLUMN descripcion TYPE TEXT;
