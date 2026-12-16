package com.proyecta.api_gestion.dto.proyecto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(example = """
    {"nombre":"Carlos Ramírez","cargo":"Director de TIC","procesoSigc":"PR-TIC-01","procedimientoSigc":"P-TIC-07"}
    """)
public record PatrocinadorDTO(
    @NotBlank @Size(max = 120, message = "El nombre del patrocinador no puede superar los 120 caracteres") String nombre,
    @NotBlank @Size(max = 100, message = "El cargo del patrocinador no puede superar los 100 caracteres") String cargo,
    @Size(max = 100, message = "El proceso SIGC no puede superar los 100 caracteres") String procesoSigc,
    @Size(max = 300, message = "El procedimiento SIGC no puede superar los 300 caracteres")
    String procedimientoSigc
) {}
