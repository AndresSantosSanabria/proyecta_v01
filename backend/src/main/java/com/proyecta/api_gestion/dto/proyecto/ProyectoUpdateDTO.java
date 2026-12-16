package com.proyecta.api_gestion.dto.proyecto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record ProyectoUpdateDTO(
    @Size(max = 300, message = "El nombre del proyecto no puede superar los 300 caracteres") String nombre,
    @Size(max = 300, message = "La dependencia o entidad no puede superar los 300 caracteres") String dependencia,
    String director,
    String correoDirector,
    String objetivoGeneral,
    List<String> objetivosEspecificos,
    String alcanceDetallado,
    BigDecimal presupuestoEstimado,
    LocalDate fechaInicio,
    @Valid PatrocinadorDTO patrocinador,
    List<@Valid EquipoTrabajoDTO> equipoTrabajo,
    List<@Valid StakeholderDTO> stakeholders,
    List<@Valid FaseDTO> fases,
    Boolean peti,
    String vigenciaPeti,
    String estrategiaPeti,
    Boolean tienePlanComunicaciones,
    FuragDTO furag
) {}
