-- El codigo del proyecto es su identificador unico; se permiten nombres
-- repetidos dentro de una misma dependencia.
ALTER TABLE proyecta_db.proyecto
    DROP CONSTRAINT IF EXISTS uq_proyecto_nombre_dependencia;
