package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record EntregableDTO(
@Size(max = 150, message = "El nombre del entregable no puede superar los 150 caracteres") String nombre,
@Size(max = 400, message = "La descripción del entregable no puede superar los 400 caracteres") String descripcion,
    @NotNull @Min(1) @Max(100) @Digits(integer = 3, fraction = 2) BigDecimal ponderacion,
    LocalDate fechaInicio,
    LocalDate fechaLimite,
    String archivoPdf
) {}
