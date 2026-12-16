package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Email;

public record EquipoTrabajoDTO(
@Size(max = 120, message = "El nombre del integrante no puede superar los 120 caracteres") String nombre,
@Size(max = 100, message = "El cargo del integrante no puede superar los 100 caracteres") String cargo,
@Size(max = 100, message = "El rol del integrante no puede superar los 100 caracteres") String rol,
    @Size(max = 300, message = "La dependencia o entidad no puede superar los 300 caracteres") String dependencia,
@Size(max = 30, message = "El teléfono no puede superar los 30 caracteres") String telefono,
@Email(message = "El correo electrónico no es válido")
@Size(max = 150, message = "El correo electrónico no puede superar los 150 caracteres") String correo
) {}
