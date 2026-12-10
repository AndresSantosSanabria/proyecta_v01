package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Digits;
import java.math.BigDecimal;
import java.time.LocalDate;

public record EntregableDTO(
    String nombre,
    String descripcion,
    @NotNull @Min(1) @Max(100) @Digits(integer = 3, fraction = 2) BigDecimal ponderacion,
    LocalDate fechaInicio,
    LocalDate fechaLimite,
    String archivoPdf
) {}
