package com.proyecta.api_gestion.service.config;

import com.proyecta.api_gestion.dto.config.CatalogOptionDTO;
import com.proyecta.api_gestion.dto.config.FuragPreguntaDTO;
import com.proyecta.api_gestion.dto.config.PetiCatalogDTO;
import com.proyecta.api_gestion.domain.exception.BadRequestException;
import com.proyecta.api_gestion.domain.model.config.EstrategiaPetiConfig;
import com.proyecta.api_gestion.domain.model.config.ListaParametricaConfig;
import com.proyecta.api_gestion.application.port.out.persistence.config.EstrategiaPetiConfigRepositoryPort;
import com.proyecta.api_gestion.application.port.out.persistence.config.ListaParametricaConfigRepositoryPort;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

@Service
public class PetiCatalogService {

    private static final List<String> DEFAULT_VIGENCIAS = List.of("2020-2024", "2024-2027", "2027-2030");
    private static final String DEFAULT_ESTRATEGIAS =
            "TECNOLOGIAS_INFORMACION:Tecnologias de la Informacion|" +
            "TRANSFORMACION_DIGITAL:Transformacion Digital|" +
            "CIUDADES_TERRITORIOS_INTELIGENTES:Ciudades y Territorios Inteligentes|" +
            "GOBIERNO_DIGITAL:Gobierno Digital";
    private static final List<FuragPreguntaDTO> DEFAULT_FURAG_PREGUNTAS = List.of(
            new FuragPreguntaDTO("infraestructuraDatos", "¿El proyecto incluye uso de infraestructura de datos (datos abiertos, big data, analytics)?"),
            new FuragPreguntaDTO("interoperabilidad", "¿El proyecto requiere interoperabilidad con otros sistemas de la entidad o del Estado?"),
            new FuragPreguntaDTO("digitalizacionAutomatizacion", "¿El proyecto contempla digitalización o automatización de procesos?"),
            new FuragPreguntaDTO("contratacionPublica", "¿El proyecto está relacionado con contratación pública electrónica?"),
            new FuragPreguntaDTO("serviciosNube", "¿El proyecto utilizará servicios en la nube (IaaS, PaaS, SaaS)?"),
            new FuragPreguntaDTO("sandbox", "¿El proyecto requiere un entorno Sandbox regulatorio para pruebas?"),
            new FuragPreguntaDTO("tecnologiasEmergentes", "¿El proyecto hace uso de tecnologías emergentes (IA, Blockchain, IoT)?")
    );

    private final SystemParameterService systemParameterService;
    private final EstrategiaPetiConfigRepositoryPort estrategiaRepositoryPort;
    private final ListaParametricaConfigRepositoryPort listaParametricaRepositoryPort;

    /** Proxy transaccional de esta misma bean; null en tests unitarios sin contexto Spring. */
    private final PetiCatalogService self;

    private PetiCatalogService selfProxy() {
        return self != null ? self : this;
    }

    public PetiCatalogService(SystemParameterService systemParameterService,
                              EstrategiaPetiConfigRepositoryPort estrategiaRepositoryPort,
                              ListaParametricaConfigRepositoryPort listaParametricaRepositoryPort,
                              @Lazy PetiCatalogService self) {
        this.systemParameterService = systemParameterService;
        this.estrategiaRepositoryPort = estrategiaRepositoryPort;
        this.listaParametricaRepositoryPort = listaParametricaRepositoryPort;
        this.self = self;
    }

    @Transactional(readOnly = true)
    public PetiCatalogDTO getCatalog() {
        return new PetiCatalogDTO(selfProxy().getVigencias(), selfProxy().getEstrategias(), selfProxy().getFuragPreguntas());
    }

    @Transactional(readOnly = true)
    public List<FuragPreguntaDTO> getFuragPreguntas() {
        List<ListaParametricaConfig> items = listaParametricaRepositoryPort.findByListaClaveAndActivoTrueOrderByOrdenAsc("FURAG_PREGUNTAS");
        if (!items.isEmpty()) {
            return items.stream()
                    .map(item -> {
                        String codigo = item.getItemCodigo();
                        if (codigo != null && codigo.toUpperCase(Locale.ROOT).startsWith("FURAG_")) {
                            codigo = codigo.substring(6);
                        }
                        return new FuragPreguntaDTO(toCamelCase(codigo), item.getItemNombre());
                    })
                    .toList();
        }
        return DEFAULT_FURAG_PREGUNTAS;
    }

    @Transactional(readOnly = true)
    public List<String> getVigencias() {
        List<ListaParametricaConfig> items = listaParametricaRepositoryPort.findByListaClaveAndActivoTrueOrderByOrdenAsc("VIGENCIA_PETI");
        if (!items.isEmpty()) {
            return items.stream().map(ListaParametricaConfig::getItemCodigo).toList();
        }
        return systemParameterService.getCsv(SystemParameterKeys.PETI_VIGENCIAS, DEFAULT_VIGENCIAS);
    }

    /**
     * Vigencia del plan PETI (rango configurado en estrategia_peti_config, p. ej. 2024-2027).
     * Es la referencia que usan los reportes; no se inventa un rango a partir del anio en curso.
     */
    @Transactional(readOnly = true)
    public String getVigenciaPlan() {
        List<EstrategiaPetiConfig> estrategias = estrategiaRepositoryPort.findByActivoTrueOrderByOrdenAsc();
        String desde = estrategias.stream()
                .map(EstrategiaPetiConfig::getVigenciaDesde)
                .filter(value -> value != null && !value.isBlank())
                .min(String::compareTo)
                .orElse(null);
        String hasta = estrategias.stream()
                .map(EstrategiaPetiConfig::getVigenciaHasta)
                .filter(value -> value != null && !value.isBlank())
                .max(String::compareTo)
                .orElse(null);
        if (desde != null && hasta != null) {
            return desde + "-" + hasta;
        }
        if (hasta != null) {
            return hasta;
        }
        int year = LocalDate.now(ZoneId.systemDefault()).getYear();
        return String.valueOf(year);
    }

    @Transactional(readOnly = true)
    public List<CatalogOptionDTO> getEstrategias() {
        List<ListaParametricaConfig> items = listaParametricaRepositoryPort.findByListaClaveAndActivoTrueOrderByOrdenAsc("ESTRATEGIA_PETI");
        if (!items.isEmpty()) {
            return items.stream()
                    .map(item -> new CatalogOptionDTO(item.getItemCodigo(), item.getItemNombre()))
                    .toList();
        }

        String configured = systemParameterService.getString(SystemParameterKeys.PETI_ESTRATEGIAS, DEFAULT_ESTRATEGIAS);
        List<CatalogOptionDTO> fromParameter = parseStrategies(configured);
        if (!fromParameter.isEmpty()) {
            return fromParameter;
        }

        List<CatalogOptionDTO> fromTable = estrategiaRepositoryPort.findByActivoTrueOrderByOrdenAsc().stream()
                .map(item -> new CatalogOptionDTO(item.getCodigo(), item.getNombre()))
                .toList();

        return fromTable.isEmpty() ? parseStrategies(DEFAULT_ESTRATEGIAS) : fromTable;
    }

    @Transactional
    public EstrategiaPetiConfig resolveEstrategiaConfig(String value) {        String code = normalizeCode(value);
        if (code == null) {
            return null;
        }

        CatalogOptionDTO configuredOption = findConfiguredStrategy(code);
        if (configuredOption == null) {
            throw new BadRequestException("La estrategia PETI no esta configurada: " + code);
        }

        EstrategiaPetiConfig existing = estrategiaRepositoryPort.findByCodigo(code).orElse(null);
        if (existing != null) {
            boolean changed = false;
            if (!configuredOption.label().equals(existing.getNombre())) {
                existing.setNombre(configuredOption.label());
                changed = true;
            }
            if (!Boolean.TRUE.equals(existing.getActivo())) {
                existing.setActivo(true);
                changed = true;
            }
            return changed ? estrategiaRepositoryPort.save(existing) : existing;
        }

        EstrategiaPetiConfig created = new EstrategiaPetiConfig();
        created.setCodigo(code);
        created.setNombre(configuredOption.label());
        created.setDescripcion("Estrategia PETI configurada desde parametros del sistema");
        created.setOrden((int) estrategiaRepositoryPort.count() + 1);
        created.setActivo(true);
        return estrategiaRepositoryPort.save(created);
    }

    private CatalogOptionDTO findConfiguredStrategy(String code) {
        return selfProxy().getEstrategias().stream()
                .filter(option -> code.equals(normalizeCode(option.value())))
                .findFirst()
                .orElse(null);
    }

    private List<CatalogOptionDTO> parseStrategies(String value) {
        if (value == null || value.isBlank()) {
            return List.of();
        }

        return Arrays.stream(value.split("[|,\\r\\n]+"))
                .map(String::trim)
                .filter(item -> !item.isBlank())
                .map(this::parseStrategy)
                .filter(option -> option.value() != null && !option.value().isBlank())
                .distinct()
                .toList();
    }

    private CatalogOptionDTO parseStrategy(String raw) {
        String[] parts = raw.split("[:=]", 2);
        String label = trimToNull(parts.length > 1 ? parts[1] : raw);
        String code = normalizeCode(parts.length > 1 ? parts[0] : label);
        return new CatalogOptionDTO(code, label != null ? label : code);
    }

    public String normalizeCode(String value) {
        String trimmed = trimToNull(value);
        if (trimmed == null) {
            return null;
        }

        String withoutAccents = Normalizer.normalize(trimmed, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        String code = withoutAccents.toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_+", "");
        while (code.endsWith("_")) {
            code = code.substring(0, code.length() - 1);
        }
        return code.isBlank() ? null : code;
    }

    private String toCamelCase(String snakeCase) {
        if (snakeCase == null) return null;
        String[] parts = snakeCase.split("_");
        StringBuilder result = new StringBuilder(parts[0].toLowerCase(Locale.ROOT));
        for (int i = 1; i < parts.length; i++) {
            if (!parts[i].isEmpty()) {
                result.append(parts[i].substring(0, 1).toUpperCase(Locale.ROOT));
                result.append(parts[i].substring(1).toLowerCase(Locale.ROOT));
            }
        }
        return result.toString();
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isBlank() ? null : trimmed;
    }
}
