package com.proyecta.api_gestion.domain.exception;

import java.util.Map;


/**
 * Excepción para errores de validación de datos de entrada (HTTP 400).
 * Se lanza cuando los parámetros o datos enviados por el cliente son inválidos.
 */
public class BadRequestException extends RuntimeException {
    private final Map<String, String> fieldErrors;

    public BadRequestException(String message) {
        this(message, Map.of());
    }

    public BadRequestException(String message, Map<String, String> fieldErrors) {
        super(message);
        this.fieldErrors = fieldErrors == null ? Map.of() : Map.copyOf(fieldErrors);
    }

    public BadRequestException(String message, Throwable cause) {
        super(message, cause);
        this.fieldErrors = Map.of();
    }

    public Map<String, String> getFieldErrors() {
        return fieldErrors;
    }
}
