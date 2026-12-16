ALTER TABLE proyecta_db.patrocinador
    ALTER COLUMN entidad TYPE character varying(300),
    ALTER COLUMN procedimiento TYPE character varying(300);

ALTER TABLE proyecta_db.proyecto
    ALTER COLUMN dependencia TYPE character varying(300);

ALTER TABLE proyecta_db.proyecto_equipo
    ALTER COLUMN miembro_dependencia TYPE character varying(300);
