-- Las descripciones de entregables son texto libre y pueden superar 300 caracteres.
-- Se conserva su contenido existente al ampliar la columna.
ALTER TABLE proyecta_db.entregable
    ALTER COLUMN descripcion TYPE TEXT;
