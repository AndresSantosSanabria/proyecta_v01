package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.constraints.Size;

public record StakeholderDTO(
@Size(max = 150, message = "El rol del stakeholder no puede superar los 150 caracteres") String rol,
    String descripcion,
    String interes,
    String impacto
) {}
