-- Renumera los codigos de riesgo por proyecto: cada proyecto es independiente,
-- por lo que el codigo va desde R01 dentro de cada proyecto y no desde el
-- identificador global de la tabla (que originaba codigos R09, R10, ...).
-- La restriccion original era global y no permitia repetir R01 en otro proyecto.
ALTER TABLE proyecta_db.riesgos
    DROP CONSTRAINT IF EXISTS uq_riesgos_codigo;

UPDATE riesgos r
SET codigo = 'R' || LPAD(
        (
            SELECT COUNT(*)
            FROM riesgos r2
            WHERE r2.proyecto_id = r.proyecto_id
              AND r2.riesgo_id <= r.riesgo_id
        )::text,
        2,
        '0'
    )
WHERE r.codigo ~ '^R[0-9]+$';

ALTER TABLE proyecta_db.riesgos
    ADD CONSTRAINT uq_riesgos_codigo UNIQUE (proyecto_id, codigo);
