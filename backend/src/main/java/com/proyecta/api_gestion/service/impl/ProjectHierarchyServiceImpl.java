package com.proyecta.api_gestion.service.impl;

import com.proyecta.api_gestion.dto.project.*;
import com.proyecta.api_gestion.dto.proyecto.CambioFechaRequest;
import com.proyecta.api_gestion.dto.proyecto.CambioFechaResponse;
import com.proyecta.api_gestion.domain.exception.BadRequestException;
import com.proyecta.api_gestion.domain.exception.ForbiddenException;
import com.proyecta.api_gestion.domain.exception.ResourceNotFoundException;
import com.proyecta.api_gestion.domain.model.*;
import com.proyecta.api_gestion.domain.model.config.EstadoEntregableConfig;
import com.proyecta.api_gestion.domain.model.enums.EstadoEntregable;
import com.proyecta.api_gestion.application.port.out.persistence.*;
import com.proyecta.api_gestion.application.port.out.persistence.config.EstadoEntregableConfigRepositoryPort;
import com.proyecta.api_gestion.service.interfaces.IProgressCalculator;
import com.proyecta.api_gestion.service.interfaces.IStorageProvider;
import com.proyecta.api_gestion.service.interfaces.ProjectHierarchyService;
import com.proyecta.api_gestion.service.notification.NotificationContext;
import com.proyecta.api_gestion.service.notification.NotificationEventPublisherPort;
import com.proyecta.api_gestion.service.notification.NotificationEventType;
import com.proyecta.api_gestion.service.notification.NotificationOrchestratorService;
import com.proyecta.api_gestion.service.notification.ProjectNotificationRecipients;
import com.proyecta.api_gestion.service.security.dynamic.KeycloakIdentityExtractor;
import com.proyecta.api_gestion.service.support.ProjectHierarchyOrdering;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
public class ProjectHierarchyServiceImpl implements ProjectHierarchyService {

    private static final Logger log = LoggerFactory.getLogger(ProjectHierarchyServiceImpl.class);

    private final ProyectoRepositoryPort proyectoRepositoryPort;
    private final FaseRepositoryPort faseRepositoryPort;
    private final HitoRepositoryPort hitoRepositoryPort;
    private final EntregableRepositoryPort entregableRepositoryPort;
    private final SystemParameterRepositoryPort systemParameterRepositoryPort;
    private final IProgressCalculator avanceCalculatorService;
    private final EntregableCambioFechaRepositoryPort cambioFechaRepositoryPort;
    private final EntregableCambioDescripcionRepositoryPort cambioDescripcionRepositoryPort;
    private final IStorageProvider storageProvider;
    private final KeycloakIdentityExtractor identityExtractor;
    private final NotificationOrchestratorService notificationOrchestrator;
    private final NotificationEventPublisherPort notificationPublisher;
    private final EstadoEntregableConfigRepositoryPort estadoEntregableConfigRepositoryPort;

    private static final String DIAS_POR_VENCER_PARAM = "dias_por_vencer";
    private static final int DIAS_POR_VENCER_DEFAULT = 7;
    private static final long MAX_FILE_SIZE_BYTES = 45L * 1024L * 1024L;
    private static final String CAMBIOS_FECHA_SUBDIR = "cambios-fecha";
    private static final String FASE_NO_ENCONTRADA = "Fase no encontrada";
    private static final String HITO_NO_ENCONTRADO = "Hito no encontrado";
    private static final String ENTREGABLE_NO_ENCONTRADO = "Entregable no encontrado: ";

    public ProjectHierarchyServiceImpl(ProyectoRepositoryPort proyectoRepositoryPort,
                                        FaseRepositoryPort faseRepositoryPort,
                                        HitoRepositoryPort hitoRepositoryPort,
                                        EntregableRepositoryPort entregableRepositoryPort,
                                        SystemParameterRepositoryPort systemParameterRepositoryPort,
                                        IProgressCalculator avanceCalculatorService,
                                        EntregableCambioFechaRepositoryPort cambioFechaRepositoryPort,
                                        EntregableCambioDescripcionRepositoryPort cambioDescripcionRepositoryPort,
                                        IStorageProvider storageProvider,
                                        KeycloakIdentityExtractor identityExtractor,
                                        NotificationOrchestratorService notificationOrchestrator,
                                        NotificationEventPublisherPort notificationPublisher,
                                        EstadoEntregableConfigRepositoryPort estadoEntregableConfigRepositoryPort) {
        this.proyectoRepositoryPort = proyectoRepositoryPort;
        this.faseRepositoryPort = faseRepositoryPort;
        this.hitoRepositoryPort = hitoRepositoryPort;
        this.entregableRepositoryPort = entregableRepositoryPort;
        this.systemParameterRepositoryPort = systemParameterRepositoryPort;
        this.avanceCalculatorService = avanceCalculatorService;
        this.cambioFechaRepositoryPort = cambioFechaRepositoryPort;
        this.cambioDescripcionRepositoryPort = cambioDescripcionRepositoryPort;
        this.storageProvider = storageProvider;
        this.identityExtractor = identityExtractor;
        this.notificationOrchestrator = notificationOrchestrator;
        this.notificationPublisher = notificationPublisher;
        this.estadoEntregableConfigRepositoryPort = estadoEntregableConfigRepositoryPort;
    }

    private EstadoEntregableConfig estadoEntregableConfig(String codigo) {
        return estadoEntregableConfigRepositoryPort.findByCodigo(codigo)
                .orElseThrow(() -> new IllegalStateException("Estado de entregable no configurado: " + codigo));
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Fase agregarFase(String proyectoId, com.proyecta.api_gestion.dto.proyecto.FaseDTO dto, Authentication authentication) {
        Proyecto proyecto = proyectoRepositoryPort.findById(proyectoId)
                .orElseThrow(() -> new ResourceNotFoundException("Proyecto no encontrado"));
        if (proyecto.esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        String actorUsername = identityExtractor.resolveUsername(authentication);
        validarFaseConHitos(dto);
        validarPonderacionAlAgregarFase(proyectoId, dto.ponderacion());
        Fase fase = new Fase();
        int faseCount = faseRepositoryPort.findByProyectoId(proyectoId).size() + 1;
        fase.setNombre(String.format("F%02d", faseCount));
        fase.setDescripcion(dto.descripcion());
        fase.setPonderacion(dto.ponderacion());
        fase.setProyecto(proyecto);
        Fase guardada = faseRepositoryPort.save(fase);
        for (com.proyecta.api_gestion.dto.proyecto.HitoDTO hitoDto : dto.hitos()) {
            crearHitoConEntregables(guardada, hitoDto);
        }
        avanceCalculatorService.calcularYActualizarAvanceProyecto(proyectoId);
        notificarEstructura(proyecto, actorUsername, "FASE_CREADA", guardada.getNombre(), null, null);
        return guardada;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Fase editarFase(String proyectoId, Integer faseId, com.proyecta.api_gestion.dto.proyecto.FaseDTO dto, Authentication authentication) {
        Fase fase = faseRepositoryPort.findById(faseId)
                .orElseThrow(() -> new ResourceNotFoundException(FASE_NO_ENCONTRADA));
        String actorUsername = identityExtractor.resolveUsername(authentication);
        asegurarPerteneceAlProyecto(proyectoId, fase.getProyecto().getId());
        if (fase.getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        validarPonderacion(dto.ponderacion(), "La ponderacion de la fase debe estar entre 1 y 100 y tener maximo dos decimales.");
        validarPonderacionAlEditarFase(proyectoId, fase, dto.ponderacion());
        fase.setDescripcion(dto.descripcion());
        fase.setPonderacion(dto.ponderacion());
        Fase actualizada = faseRepositoryPort.save(fase);
        avanceCalculatorService.calcularYActualizarAvanceProyecto(proyectoId);
        notificarEstructura(fase.getProyecto(), actorUsername, "FASE_EDITADA", actualizada.getNombre(), null, null);
        return actualizada;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public void eliminarFase(String proyectoId, Integer faseId, Authentication authentication) {
        Fase fase = faseRepositoryPort.findById(faseId)
                .orElseThrow(() -> new ResourceNotFoundException(FASE_NO_ENCONTRADA));
        asegurarPerteneceAlProyecto(proyectoId, fase.getProyecto().getId());
        throw new BadRequestException("No se permite eliminar fases ya creadas. Solo se pueden modificar sus textos y ponderacion.");
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Hito agregarHito(String proyectoId, Integer faseId, com.proyecta.api_gestion.dto.proyecto.HitoDTO dto, Authentication authentication) {
        Fase fase = faseRepositoryPort.findById(faseId)
                .orElseThrow(() -> new ResourceNotFoundException(FASE_NO_ENCONTRADA));
        String actorUsername = identityExtractor.resolveUsername(authentication);
        asegurarPerteneceAlProyecto(proyectoId, fase.getProyecto().getId());
        if (fase.getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        validarHitoConEntregables(dto);
        validarPonderacionAlAgregarHito(faseId, dto.ponderacion());
        Hito guardado = crearHitoConEntregables(fase, dto);
        avanceCalculatorService.calcularYActualizarAvanceFase(faseId);
        notificarEstructura(fase.getProyecto(), actorUsername, "HITO_CREADO", fase.getNombre(), guardado.getNombre(), null);
        return guardado;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Hito editarHito(String proyectoId, Integer faseId, Integer hitoId, com.proyecta.api_gestion.dto.proyecto.HitoDTO dto, Authentication authentication) {
        Hito hito = hitoRepositoryPort.findById(hitoId)
                .orElseThrow(() -> new ResourceNotFoundException(HITO_NO_ENCONTRADO));
        String actorUsername = identityExtractor.resolveUsername(authentication);
        asegurarHitoPerteneceAFase(hito, faseId);
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeHito(hito));
        if (hito.getFase().getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        validarPonderacion(dto.ponderacion(), "La ponderacion del hito debe estar entre 1 y 100 y tener maximo dos decimales.");
        validarPonderacionAlEditarHito(faseId, hito, dto.ponderacion());
        hito.setDescripcion(dto.descripcion());
        hito.setPonderacion(dto.ponderacion());
        Hito actualizado = hitoRepositoryPort.save(hito);
        avanceCalculatorService.calcularYActualizarAvanceFase(hito.getFase().getId());
        notificarEstructura(hito.getFase().getProyecto(), actorUsername, "HITO_EDITADO", hito.getFase().getNombre(), actualizado.getNombre(), null);
        return actualizado;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public void eliminarHito(String proyectoId, Integer faseId, Integer hitoId, Authentication authentication) {
        Hito hito = hitoRepositoryPort.findById(hitoId)
                .orElseThrow(() -> new ResourceNotFoundException(HITO_NO_ENCONTRADO));
        asegurarHitoPerteneceAFase(hito, faseId);
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeHito(hito));
        throw new BadRequestException("No se permite eliminar hitos ya creados. Solo se pueden modificar sus textos y ponderacion.");
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Entregable agregarEntregable(String proyectoId, Integer faseId, Integer hitoId, com.proyecta.api_gestion.dto.proyecto.EntregableDTO dto, Authentication authentication) {
        Hito hito = hitoRepositoryPort.findById(hitoId)
                .orElseThrow(() -> new ResourceNotFoundException(HITO_NO_ENCONTRADO));
        String actorUsername = identityExtractor.resolveUsername(authentication);
        asegurarHitoPerteneceAFase(hito, faseId);
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeHito(hito));
        if (hito.getFase().getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        validarEntregableNuevo(dto);
        validarPonderacionAlAgregarEntregable(hitoId, dto.ponderacion());
        Entregable entregable = new Entregable();
        int eCount = entregableRepositoryPort.findByProyectoId(hito.getFase().getProyecto().getId()).size() + 1;
        entregable.setNombre(String.format("E%02d", eCount));
        entregable.setPonderacion(dto.ponderacion());
        entregable.setFechaInicio(dto.fechaInicio());
        entregable.setFechaLimite(dto.fechaLimite());
        entregable.setDescripcion(dto.descripcion());
        entregable.setArchivoPdf(dto.archivoPdf());
        entregable.setHito(hito);
        entregable.setEstadoConfig(estadoEntregableConfig("PENDIENTE"));
        Entregable guardado = entregableRepositoryPort.save(entregable);
        avanceCalculatorService.calcularYActualizarAvanceHito(hitoId);
        notificarEstructura(hito.getFase().getProyecto(), actorUsername, "ENTREGABLE_CREADO", hito.getFase().getNombre(), hito.getNombre(), guardado.getNombre());
        return guardado;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public Entregable editarEntregable(String proyectoId, Integer entregableId, com.proyecta.api_gestion.dto.proyecto.EntregableDTO dto, Authentication authentication) {
        Entregable entregable = entregableRepositoryPort.findById(entregableId)
                .orElseThrow(() -> new ResourceNotFoundException("Entregable no encontrado"));
        String actorUsername = identityExtractor.resolveUsername(authentication);
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeEntregable(entregable));
        if (entregable.getHito().getFase().getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }
        validarPonderacion(dto.ponderacion(), "La ponderacion del entregable debe estar entre 1 y 100 y tener maximo dos decimales.");
        if (dto.fechaInicio() != null && !dto.fechaInicio().equals(entregable.getFechaInicio())) {
            throw new BadRequestException("La fecha de inicio de un entregable existente no se puede editar.");
        }
        if (dto.fechaLimite() != null && !dto.fechaLimite().equals(entregable.getFechaLimite())) {
            throw new BadRequestException("La fecha limite de un entregable existente no se puede editar.");
        }
        validarPonderacionAlEditarEntregable(entregable, dto.ponderacion());
        entregable.setPonderacion(dto.ponderacion());
        Entregable actualizado = entregableRepositoryPort.save(entregable);
        avanceCalculatorService.calcularYActualizarAvanceHito(entregable.getHito().getId());
        notificarEstructura(entregable.getHito().getFase().getProyecto(), actorUsername, "ENTREGABLE_EDITADO", entregable.getHito().getFase().getNombre(), entregable.getHito().getNombre(), actualizado.getNombre());
        return actualizado;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public void eliminarEntregable(String proyectoId, Integer entregableId, Authentication authentication) {
        Entregable entregable = entregableRepositoryPort.findById(entregableId)
                .orElseThrow(() -> new ResourceNotFoundException("Entregable no encontrado"));
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeEntregable(entregable));
        throw new BadRequestException("No se permite eliminar entregables ya creados. Solo se pueden modificar sus textos y ponderacion.");
    }

    private void validarFaseConHitos(com.proyecta.api_gestion.dto.proyecto.FaseDTO dto) {
        validarPonderacion(dto.ponderacion(), "La ponderacion de la fase debe estar entre 1 y 100 y tener maximo dos decimales.");
        if (dto.hitos() == null || dto.hitos().isEmpty()) {
            throw new BadRequestException("Una fase debe crearse con al menos un hito.");
        }
        for (com.proyecta.api_gestion.dto.proyecto.HitoDTO hitoDto : dto.hitos()) {
            validarHitoConEntregables(hitoDto);
        }
        validarSumaHitosExacta(dto.hitos(), "Los hitos de una fase deben sumar exactamente 100%.");
    }

    private void validarHitoConEntregables(com.proyecta.api_gestion.dto.proyecto.HitoDTO dto) {
        validarPonderacion(dto.ponderacion(), "La ponderacion del hito debe estar entre 1 y 100 y tener maximo dos decimales.");
        if (dto.entregables() == null || dto.entregables().isEmpty()) {
            throw new BadRequestException("Un hito debe crearse con al menos un entregable.");
        }
        for (com.proyecta.api_gestion.dto.proyecto.EntregableDTO entregableDto : dto.entregables()) {
            validarEntregableNuevo(entregableDto);
        }
        validarSumaEntregablesExacta(dto.entregables(), "Los entregables de un hito deben sumar exactamente 100%.");
    }

    private void validarEntregableNuevo(com.proyecta.api_gestion.dto.proyecto.EntregableDTO dto) {
        validarPonderacion(dto.ponderacion(), "La ponderacion del entregable debe estar entre 1 y 100 y tener maximo dos decimales.");
        validarDescripcionEntregable(dto.descripcion());
        validarFechasNuevo(dto);
        validarArchivoRetroactivo(dto);
    }

    private void validarDescripcionEntregable(String descripcion) {
        if (descripcion == null || descripcion.isBlank()) {
            throw new BadRequestException("La descripcion del entregable es obligatoria.");
        }
        if (descripcion.length() > 10_000) {
            throw new BadRequestException("La descripcion del entregable no puede superar 10.000 caracteres.");
        }
    }

    private void validarArchivoRetroactivo(com.proyecta.api_gestion.dto.proyecto.EntregableDTO dto) {
        if (dto.archivoPdf() != null && dto.archivoPdf().length() > 300) {
            throw new BadRequestException("El nombre o ruta del archivo del entregable no puede superar 300 caracteres.");
        }
        java.time.LocalDate hoy = java.time.LocalDate.now(ZoneId.systemDefault());
        if (dto.fechaLimite() != null && dto.fechaLimite().isBefore(hoy)
                && (dto.archivoPdf() == null || dto.archivoPdf().isBlank())) {
            throw new BadRequestException(
                "Debes adjuntar un archivo de soporte porque la fecha limite del entregable es anterior a la fecha actual."
            );
        }
    }

    private void validarFechasNuevo(com.proyecta.api_gestion.dto.proyecto.EntregableDTO dto) {
        if (dto.fechaInicio() == null) {
            throw new BadRequestException("La fecha de inicio del entregable es obligatoria.");
        }
        if (dto.fechaLimite() == null) {
            throw new BadRequestException("La fecha limite del entregable es obligatoria.");
        }
        if (dto.fechaLimite().isBefore(dto.fechaInicio())) {
            throw new BadRequestException("La fecha limite del entregable debe ser mayor o igual a la fecha de inicio.");
        }
    }

    private void validarPonderacion(BigDecimal value, String message) {
        if (value == null || value.compareTo(BigDecimal.ONE) < 0
                || value.compareTo(BigDecimal.valueOf(100)) > 0
                || value.stripTrailingZeros().scale() > 2) {
            throw new BadRequestException(message);
        }
    }

    private void validarSumaHitosExacta(List<com.proyecta.api_gestion.dto.proyecto.HitoDTO> hitos, String message) {
        BigDecimal total = hitos.stream().map(com.proyecta.api_gestion.dto.proyecto.HitoDTO::ponderacion)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.compareTo(BigDecimal.valueOf(100)) != 0) {
            throw new BadRequestException(message);
        }
    }

    private void validarSumaEntregablesExacta(List<com.proyecta.api_gestion.dto.proyecto.EntregableDTO> entregables, String message) {
        BigDecimal total = entregables.stream().map(com.proyecta.api_gestion.dto.proyecto.EntregableDTO::ponderacion)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.compareTo(BigDecimal.valueOf(100)) != 0) {
            throw new BadRequestException(message);
        }
    }

    private void validarPonderacionAlAgregarFase(String proyectoId, BigDecimal ponderacion) {
        BigDecimal total = faseRepositoryPort.findByProyectoId(proyectoId).stream()
                .map(fase -> toDecimal(fase.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(ponderacion);
        validarNoSupera100(total, "La suma de fases del proyecto no puede superar 100%.");
    }

    private void validarPonderacionAlEditarFase(String proyectoId, Fase fase, BigDecimal nuevaPonderacion) {
        BigDecimal actual = toDecimal(fase.getPonderacion());
        if (nuevaPonderacion.compareTo(actual) <= 0) return;

        BigDecimal total = faseRepositoryPort.findByProyectoId(proyectoId).stream()
                .filter(item -> !item.getId().equals(fase.getId()))
                .map(item -> toDecimal(item.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(nuevaPonderacion);
        validarNoSupera100(total, "La suma de fases del proyecto no puede superar 100%.");
    }

    private void validarPonderacionAlAgregarHito(Integer faseId, BigDecimal ponderacion) {
        BigDecimal total = hitoRepositoryPort.findByFaseId(faseId).stream()
                .map(hito -> toDecimal(hito.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(ponderacion);
        validarNoSupera100(total, "La suma de hitos de una fase no puede superar 100%.");
    }

    private void validarPonderacionAlEditarHito(Integer faseId, Hito hito, BigDecimal nuevaPonderacion) {
        BigDecimal actual = toDecimal(hito.getPonderacion());
        if (nuevaPonderacion.compareTo(actual) <= 0) return;

        BigDecimal total = hitoRepositoryPort.findByFaseId(faseId).stream()
                .filter(item -> !item.getId().equals(hito.getId()))
                .map(item -> toDecimal(item.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(nuevaPonderacion);
        validarNoSupera100(total, "La suma de hitos de una fase no puede superar 100%.");
    }

    private void validarPonderacionAlAgregarEntregable(Integer hitoId, BigDecimal ponderacion) {
        BigDecimal total = entregableRepositoryPort.findByHitoId(hitoId).stream()
                .map(entregable -> toDecimal(entregable.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(ponderacion);
        validarNoSupera100(total, "La suma de entregables de un hito no puede superar 100%.");
    }

    private void validarPonderacionAlEditarEntregable(Entregable entregable, BigDecimal nuevaPonderacion) {
        BigDecimal actual = toDecimal(entregable.getPonderacion());
        if (nuevaPonderacion.compareTo(actual) <= 0) return;

        Integer hitoId = entregable.getHito().getId();
        BigDecimal total = entregableRepositoryPort.findByHitoId(hitoId).stream()
                .filter(item -> !item.getId().equals(entregable.getId()))
                .map(item -> toDecimal(item.getPonderacion()))
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(nuevaPonderacion);
        validarNoSupera100(total, "La suma de entregables de un hito no puede superar 100%.");
    }

    private void validarNoSupera100(BigDecimal total, String message) {
        if (total.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new BadRequestException(message);
        }
    }

    private BigDecimal toDecimal(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private Hito crearHitoConEntregables(Fase fase, com.proyecta.api_gestion.dto.proyecto.HitoDTO dto) {
        String proyectoId = fase.getProyecto().getId();

        Hito hito = new Hito();
        int hitoCount = hitoRepositoryPort.findByProyectoId(proyectoId).size() + 1;
        hito.setNombre(String.format("H%02d", hitoCount));
        hito.setDescripcion(dto.descripcion());
        hito.setPonderacion(dto.ponderacion());
        hito.setFase(fase);
        hito = hitoRepositoryPort.save(hito);

        for (com.proyecta.api_gestion.dto.proyecto.EntregableDTO entregableDto : dto.entregables()) {
            int eCount = entregableRepositoryPort.findByHitoId(hito.getId()).size() + 1;
            Entregable e = new Entregable();
            e.setNombre(String.format("E%02d", eCount));
            e.setPonderacion(entregableDto.ponderacion());
            e.setFechaInicio(entregableDto.fechaInicio());
            e.setFechaLimite(entregableDto.fechaLimite());
            e.setDescripcion(entregableDto.descripcion());
            e.setArchivoPdf(entregableDto.archivoPdf());
            e.setHito(hito);
            e.setEstadoConfig(estadoEntregableConfig("PENDIENTE"));
            entregableRepositoryPort.save(e);
            hito.getEntregables().add(e);
        }
        return hito;
    }

    private void asegurarPerteneceAlProyecto(String proyectoEsperadoId, String proyectoActualId) {
        if (proyectoEsperadoId == null || proyectoActualId == null || !proyectoActualId.equalsIgnoreCase(proyectoEsperadoId)) {
            throw new ForbiddenException("El elemento no pertenece al proyecto indicado.");
        }
    }

    private void asegurarHitoPerteneceAFase(Hito hito, Integer faseId) {
        if (hito.getFase() == null || hito.getFase().getId() == null || !hito.getFase().getId().equals(faseId)) {
            throw new ForbiddenException("El hito no pertenece a la fase indicada.");
        }
    }

    private String proyectoIdDeHito(Hito hito) {
        if (hito.getFase() == null || hito.getFase().getProyecto() == null) {
            throw new ForbiddenException("El hito no pertenece al proyecto indicado.");
        }
        return hito.getFase().getProyecto().getId();
    }

    private String proyectoIdDeEntregable(Entregable entregable) {
        if (entregable.getHito() == null || entregable.getHito().getFase() == null || entregable.getHito().getFase().getProyecto() == null) {
            throw new ForbiddenException("El entregable no pertenece al proyecto indicado.");
        }
        return entregable.getHito().getFase().getProyecto().getId();
    }

    @Override
    public ProjectHierarchyDTO getProjectHierarchy(String proyectoId) {
        Proyecto proyecto = proyectoRepositoryPort.findById(proyectoId)
                .orElseThrow(() -> new ResourceNotFoundException("Proyecto no encontrado: " + proyectoId));

        List<Fase> fases = faseRepositoryPort.findByProyectoId(proyectoId).stream()
                .sorted(ProjectHierarchyOrdering.FASES_BY_ORDEN)
                .toList();
        List<FaseHierarchyDTO> fasesDTO = new ArrayList<>();

        for (Fase fase : fases) {
            FaseHierarchyDTO faseDTO = buildFaseDTO(fase);
            fasesDTO.add(faseDTO);
        }

        return new ProjectHierarchyDTO(proyectoId, proyecto.getNombre(), fasesDTO);
    }

    private FaseHierarchyDTO buildFaseDTO(Fase fase) {
        List<Hito> hitos = hitoRepositoryPort.findByFaseId(fase.getId()).stream()
                .sorted(ProjectHierarchyOrdering.HITOS_BY_ORDEN)
                .toList();
        List<HitoHierarchyDTO> hitosDTO = new ArrayList<>();

        for (Hito hito : hitos) {
            HitoHierarchyDTO hitoDTO = buildHitoDTO(hito);
            hitosDTO.add(hitoDTO);
        }

        return new FaseHierarchyDTO(
                fase.getId(),
                null,
                fase.getNombre(),
                fase.getDescripcion(),
                fase.getPonderacion(),
                fase.getAvanceCalculado(),
                hitosDTO
        );
    }

    private HitoHierarchyDTO buildHitoDTO(Hito hito) {
        List<Entregable> entregables = entregableRepositoryPort.findByHitoId(hito.getId()).stream()
                .sorted(ProjectHierarchyOrdering.ENTREGABLES_BY_ORDEN)
                .toList();
        List<EntregableHierarchyDTO> entregablesDTO = new ArrayList<>();

        for (Entregable entregable : entregables) {
            EntregableHierarchyDTO entregableDTO = buildEntregableDTO(entregable);
            entregablesDTO.add(entregableDTO);
        }

        return new HitoHierarchyDTO(
                hito.getId(),
                null,
                hito.getNombre(),
                hito.getDescripcion(),
                hito.getPonderacion(),
                hito.getAvanceCalculado(),
                entregablesDTO
        );
    }

    private EntregableHierarchyDTO buildEntregableDTO(Entregable entregable) {
        LocalDate hoy = LocalDate.now(ZoneId.systemDefault());
        LocalDate fechaLimite = entregable.getFechaLimite();
        LocalDate fechaEntregaReal = entregable.getFechaEntregaEfectiva();

        String estado = calcularEstado(entregable, hoy, fechaLimite);
        Integer diasDiferencia = calcularDiasDiferencia(hoy, fechaLimite, fechaEntregaReal);

        EntregableHierarchyDTO dto = new EntregableHierarchyDTO(
                entregable.getId(),
                null, // numero field removed from model
                entregable.getNombre(),
                entregable.getPonderacion(),
                entregable.getConforme(),
                entregable.getFechaInicio(),
                fechaLimite,
                estado,
                diasDiferencia
        );
        dto.setObservacionRevision(entregable.getObservacionRevision());
        dto.setTieneHistorialCambiosFecha(cambioFechaRepositoryPort.existsByEntregableId(entregable.getId()));
        return dto;
    }

    private String calcularEstado(Entregable entregable, LocalDate hoy, LocalDate fechaLimite) {
        if (EstadoEntregable.COMPLETADO.equals(entregable.getEstado())) {
            return "Completado";
        }

        if (EstadoEntregable.EN_PROCESO.equals(entregable.getEstado())) {
            return "En revision";
        }

        if (EstadoEntregable.RECHAZADO.equals(entregable.getEstado())) {
            return "Rechazado";
        }

        if (Boolean.TRUE.equals(entregable.getConforme())) {
            return "Conforme";
        }

        if (fechaLimite == null) {
            return "Pendiente";
        }

        if (hoy.isAfter(fechaLimite)) {
            return "Atrasado";
        }

        int diasParaVencer = obtenerDiasPorVencer();
        long diasRestantes = ChronoUnit.DAYS.between(hoy, fechaLimite);

        if (diasRestantes <= diasParaVencer) {
            return "Por vencer";
        }

        return "Pendiente";
    }

    private Integer calcularDiasDiferencia(LocalDate hoy, LocalDate fechaLimite, LocalDate fechaEntregaReal) {
        if (fechaLimite == null) {
            return null;
        }

        if (fechaEntregaReal != null) {
            return (int) ChronoUnit.DAYS.between(fechaEntregaReal, fechaLimite);
        }

        return (int) ChronoUnit.DAYS.between(hoy, fechaLimite);
    }

    private int obtenerDiasPorVencer() {
        Optional<SystemParameter> paramOpt = systemParameterRepositoryPort.findByKey(DIAS_POR_VENCER_PARAM);
        if (paramOpt.isPresent()) {
            try {
                return Integer.parseInt(paramOpt.get().getValue());
            } catch (NumberFormatException _) {
                return DIAS_POR_VENCER_DEFAULT;
            }
        }
        return DIAS_POR_VENCER_DEFAULT;
    }

    @Override
    public List<EntregableHierarchyDTO> listarEntregablesProyecto(String proyectoId) {
        List<Entregable> entregables = entregableRepositoryPort.findByProyectoId(proyectoId);
        return entregables.stream()
                .sorted(ProjectHierarchyOrdering.ENTREGABLES_BY_ORDEN)
                .map(this::buildEntregableDTO)
                .toList();
    }

    // -----------------------------------------------------------------------
    // Cambio de fecha limite con justificacion y evidencia
    // -----------------------------------------------------------------------

    @Override
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public CambioFechaResponse cambiarFecha(String proyectoId, Integer entregableId,
                                              CambioFechaRequest request,
                                              MultipartFile evidencia,
                                              Authentication authentication) {

        Entregable entregable = entregableRepositoryPort.findById(entregableId)
                .orElseThrow(() -> new ResourceNotFoundException(ENTREGABLE_NO_ENCONTRADO + entregableId));
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeEntregable(entregable));
        if (entregable.getHito().getFase().getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }

        entregable.asegurarModificable();

        String justificacion = request.justificacion().trim();
        if (justificacion.isBlank()) {
            throw new BadRequestException("La justificacion es obligatoria para modificar la fecha limite.");
        }

        LocalDate fechaAnterior = entregable.getFechaLimite();
        LocalDate fechaNueva = request.nuevaFecha();
        if (fechaNueva == null) {
            throw new BadRequestException("La nueva fecha limite es obligatoria.");
        }
        if (fechaAnterior != null && fechaNueva.isEqual(fechaAnterior)) {
            throw new BadRequestException("La nueva fecha debe ser diferente a la fecha actual.");
        }
        if (entregable.getFechaInicio() != null && fechaNueva.isBefore(entregable.getFechaInicio())) {
            throw new BadRequestException("La nueva fecha limite no puede ser anterior a la fecha de inicio del entregable.");
        }

        // Validar PDF
        if (evidencia == null || evidencia.isEmpty()) {
            throw new BadRequestException("Debe adjuntar un archivo PDF como soporte.");
        }
        storageProvider.validateFile(evidencia, MAX_FILE_SIZE_BYTES, Set.of("application/pdf"));
        validarPdfMagicBytes(evidencia);

        // Almacenar PDF
        String fileName = "cambio-fecha_" + entregableId + "_" + System.currentTimeMillis();
        String storedName = storageProvider.storeFile(evidencia, CAMBIOS_FECHA_SUBDIR, fileName);

        // Actualizar fecha limite
        entregable.setFechaLimite(fechaNueva);
        entregableRepositoryPort.save(entregable);

        // Registrar auditoria
        String username = identityExtractor.resolveUsername(authentication);
        Set<String> roles = identityExtractor.resolveRealmAndClientRoles(authentication,
                List.of("proyecta", "proyecta-api", "account"));
        String rol = roles.isEmpty() ? "DESCONOCIDO" : String.join(", ", roles);

        EntregableCambioFecha auditoria = new EntregableCambioFecha();
        auditoria.setEntregable(entregable);
        auditoria.setFechaAnterior(fechaAnterior);
        auditoria.setFechaNueva(fechaNueva);
        auditoria.setJustificacion(justificacion);
        auditoria.setArchivoPdf(storedName);
        auditoria.setNombreOriginal(evidencia.getOriginalFilename());
        auditoria.setUsuario(username);
        auditoria.setUsuarioRol(rol);
        cambioFechaRepositoryPort.save(auditoria);

        // Recalcular avance
        avanceCalculatorService.calcularYActualizarAvanceHito(entregable.getHito().getId());

        // Notificar
        try {
            Proyecto proyecto = proyectoRepositoryPort.findById(proyectoId).orElse(null);
            List<String> recipients = ProjectNotificationRecipients.resolve(proyecto);
            notificationOrchestrator.dispatch(new NotificationContext(
                    NotificationEventType.ENTREGABLE_FECHA_CAMBIADA,
                    proyectoId,
                    username,
                    java.util.Map.of(
                            "entregableId", String.valueOf(entregableId),
                            "entregableNombre", entregable.getNombre(),
                            "fechaAnterior", String.valueOf(fechaAnterior),
                            "fechaNueva", String.valueOf(fechaNueva),
                            "justificacion", justificacion,
                            "projectName", proyecto != null ? proyecto.getNombre() : "",
                            "recipients", recipients
                    )));
        } catch (Exception e) {
            log.warn("No se pudo notificar el cambio de fecha: {}", e.getMessage());
        }

        return toCambioFechaResponse(auditoria);
    }

    @Override
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<CambioFechaResponse> obtenerHistorialFechas(Integer entregableId) {
        entregableRepositoryPort.findById(entregableId)
                .orElseThrow(() -> new ResourceNotFoundException(ENTREGABLE_NO_ENCONTRADO + entregableId));
        return cambioFechaRepositoryPort.findByEntregableIdOrderByCreadoEnDesc(entregableId).stream()
                .map(this::toCambioFechaResponse)
                .toList();
    }

    @Override
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public boolean tieneHistorialCambiosFecha(Integer entregableId) {
        return cambioFechaRepositoryPort.existsByEntregableId(entregableId);
    }

    // -----------------------------------------------------------------------
    // Metodos privados de soporte
    // -----------------------------------------------------------------------

    private CambioFechaResponse toCambioFechaResponse(EntregableCambioFecha entity) {
        return new CambioFechaResponse(
                entity.getId(),
                entity.getEntregable().getId(),
                entity.getFechaAnterior(),
                entity.getFechaNueva(),
                entity.getJustificacion(),
                entity.getArchivoPdf(),
                entity.getNombreOriginal(),
                entity.getUsuario(),
                entity.getUsuarioRol(),
                entity.getCreadoEn()
        );
    }

    private void validarPdfMagicBytes(MultipartFile file) {
        // CWE-404: un solo InputStream cerrado con try-with-resources. La version
        // anterior abria dos streams sin cerrarlos y llamaba reset() sin mark().
        try (java.io.InputStream in = file.getInputStream()) {
            byte[] header = in.readNBytes(4);
            if (header.length < 4 || header[0] != '%' || header[1] != 'P' || header[2] != 'D' || header[3] != 'F') {
                throw new BadRequestException("El archivo no es un PDF valido (cabecera %PDF no detectada).");
            }
        } catch (BadRequestException e) {
            throw e;
        } catch (IOException _) {
            throw new BadRequestException("No se pudo leer el archivo para validar su formato.");
        }
    }

    private void notificarEstructura(Proyecto proyecto, String actorUsername, String action, String phaseName, String hitoName, String entregableName) {
        if (proyecto == null || proyecto.getId() == null) {
            return;
        }

        List<String> recipients = ProjectNotificationRecipients.resolve(proyecto);

        if (recipients.isEmpty()) {
            return;
        }

        java.util.Map<String, Object> attributes = new java.util.HashMap<>();
        attributes.put("projectName", proyecto.getNombre());
        attributes.put("action", action);
        attributes.put("phaseName", phaseName);
        attributes.put("hitoName", hitoName);
        attributes.put("deliverableName", entregableName);
        attributes.put("recipients", recipients);

        notificationPublisher.publish(new NotificationContext(
                NotificationEventType.PROJECT_UPDATED,
                proyecto.getId(),
                actorUsername,
                attributes
        ));
    }

    @Override
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public com.proyecta.api_gestion.dto.proyecto.CambioDescripcionResponse cambiarDescripcion(
            String proyectoId, Integer entregableId,
            com.proyecta.api_gestion.dto.proyecto.CambioDescripcionRequest request,
            MultipartFile evidencia,
            Authentication authentication) {

        Entregable entregable = entregableRepositoryPort.findById(entregableId)
                .orElseThrow(() -> new ResourceNotFoundException(ENTREGABLE_NO_ENCONTRADO + entregableId));
        asegurarPerteneceAlProyecto(proyectoId, proyectoIdDeEntregable(entregable));
        if (entregable.getHito().getFase().getProyecto().esEstadoTerminal()) {
            throw new ForbiddenException("No se puede modificar la estructura de un proyecto cerrado.");
        }

        entregable.asegurarModificable();

        String justificacion = request.justificacion().trim();
        if (justificacion.isBlank()) {
            throw new BadRequestException("La justificacion es obligatoria para modificar la descripcion.");
        }

        String descripcionAnterior = entregable.getDescripcion();
        String descripcionNueva = request.nuevaDescripcion().trim();
        if (descripcionNueva.isBlank()) {
            throw new BadRequestException("La nueva descripcion no puede estar vacia.");
        }
        if (descripcionAnterior != null && descripcionNueva.equals(descripcionAnterior.trim())) {
            throw new BadRequestException("La nueva descripcion debe ser diferente a la descripcion actual.");
        }

        // Validar PDF
        if (evidencia == null || evidencia.isEmpty()) {
            throw new BadRequestException("Debe adjuntar un archivo PDF como soporte.");
        }
        storageProvider.validateFile(evidencia, MAX_FILE_SIZE_BYTES, Set.of("application/pdf"));
        validarPdfMagicBytes(evidencia);

        // Almacenar PDF
        String fileName = "cambio-descripcion_" + entregableId + "_" + System.currentTimeMillis();
        String storedName = storageProvider.storeFile(evidencia, "cambios-descripcion", fileName);

        // Actualizar descripcion del entregable
        entregable.setDescripcion(descripcionNueva);
        entregableRepositoryPort.save(entregable);

        // Registrar auditoria
        String username = identityExtractor.resolveUsername(authentication);
        Set<String> roles = identityExtractor.resolveRealmAndClientRoles(authentication,
                List.of("proyecta", "proyecta-api", "account"));
        String rol = roles.isEmpty() ? "DESCONOCIDO" : String.join(", ", roles);

        EntregableCambioDescripcion auditoria = new EntregableCambioDescripcion();
        auditoria.setEntregable(entregable);
        auditoria.setDescripcionAnterior(descripcionAnterior);
        auditoria.setDescripcionNueva(descripcionNueva);
        auditoria.setJustificacion(justificacion);
        auditoria.setArchivoPdf(storedName);
        auditoria.setNombreOriginal(evidencia.getOriginalFilename());
        auditoria.setUsuario(username);
        auditoria.setUsuarioRol(rol);
        cambioDescripcionRepositoryPort.save(auditoria);

        return new com.proyecta.api_gestion.dto.proyecto.CambioDescripcionResponse(
                auditoria.getId(),
                entregableId,
                descripcionAnterior,
                descripcionNueva,
                justificacion,
                storedName,
                evidencia.getOriginalFilename(),
                username,
                rol,
                auditoria.getCreadoEn()
        );
    }
}
