package com.proyecta.api_gestion.service.interfaces;

import com.proyecta.api_gestion.dto.report.*;
import com.proyecta.api_gestion.application.readmodel.ProyectoReporteResumenDTO;
import org.springframework.security.core.Authentication;

import java.util.List;
import java.util.Optional;

public interface ReporteService {
    List<ReporteConfigDTO> obtenerConfiguracionReportes();
    Optional<ReporteVistaPreviaDTO> obtenerVistaPrevia(String proyectoId);
    List<ProyectoReporteResumenDTO> obtenerTodosLosProyectos(String peti);
    List<ProyectoReporteResumenDTO> obtenerProyectosConRetrasos(String peti);
    Optional<FuragReporteDTO> obtenerFurag(String proyectoId);
    List<RiesgoVerificacionReporteDTO> obtenerVerificacionRiesgos();
    List<PlanComunicacionesProyectoDTO> obtenerPortafolioPlanComunicaciones();

    // Reportes Binarios
    byte[] generarReporteProyectoPdf(String id, String detailMode);
    byte[] generarReportePortafolioPdf(String detailMode, String peti);
    byte[] generarReporteProyectosConRetrasosPdf(String detailMode, String peti);
    byte[] generarReportePlanComunicacionesPdf(String detailMode);
    byte[] generarReporteFuragPdf(String proyectoId, String detailMode);
    byte[] generarReporteRiesgosPdf(String detailMode);
    byte[] generarReportePortafolioExcel();
    byte[] generarReportePortafolioExcel(Authentication authentication, String query, String dependency, String status, String peti);
    byte[] generarReporteActualProyectoExcel(String proyectoId);
}
