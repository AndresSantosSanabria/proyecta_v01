package com.proyecta.api_gestion.dto.risk;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

public record RiesgoTratamientoRequest(
        @NotBlank(message = "El comentario del tratamiento es obligatorio.")
        String comentario,
        @NotNull(message = "La fecha de mitigacion es obligatoria.") LocalDate fechaMitigacion
) {}
