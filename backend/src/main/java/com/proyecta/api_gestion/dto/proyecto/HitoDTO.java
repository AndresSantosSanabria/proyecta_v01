package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Digits;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.List;

public record HitoDTO(
    String nombre,
    String descripcion,
    @NotNull @Min(1) @Max(100) @Digits(integer = 3, fraction = 2) BigDecimal ponderacion,
    List<@Valid EntregableDTO> entregables
) {}
