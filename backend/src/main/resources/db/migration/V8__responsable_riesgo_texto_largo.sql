-- Allow long responsible-party descriptions for risks.
ALTER TABLE proyecta_db.riesgos
    ALTER COLUMN entidad_responsable TYPE text;
