package com.proyecta.api_gestion.service.report;

import com.proyecta.api_gestion.application.port.out.persistence.ProyectoRepositoryPort;
import com.proyecta.api_gestion.application.port.out.persistence.ProyectoBeneficioImpactoRepositoryPort;
import com.proyecta.api_gestion.config.PublicUrlProperties;
import com.proyecta.api_gestion.domain.model.Entregable;
import com.proyecta.api_gestion.domain.model.Fase;
import com.proyecta.api_gestion.domain.model.Hito;
import com.proyecta.api_gestion.domain.model.Proyecto;
import com.proyecta.api_gestion.service.PublicEvidenceAccessService;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Verifica que el reporte de "Seguimiento Excel" escriba formulas validas para Excel
 * (nombres de funcion en ingles, separados por coma) y que los indicadores de avance y
 * programa se calculen sobre los grupos reales (hito/fase/proyecto), igual que el Excel
 * de referencia.
 */
class SeguimientoExcelGeneratorTest {

    private static final String PROYECTO_ID = "P03";

    private SeguimientoExcelGenerator generator;

    @BeforeEach
    void setUp() {
        ProyectoRepositoryPort proyectos = mock(ProyectoRepositoryPort.class);
        when(proyectos.findById(PROYECTO_ID)).thenReturn(Optional.of(proyecto()));

        PublicEvidenceAccessService evidencia = mock(PublicEvidenceAccessService.class);
        PublicUrlProperties urlProperties = mock(PublicUrlProperties.class);
        when(urlProperties.getBase()).thenReturn("http://localhost:8082");

        ProyectoBeneficioImpactoRepositoryPort beneficios = mock(ProyectoBeneficioImpactoRepositoryPort.class);
        when(beneficios.findByProyectoId(PROYECTO_ID)).thenReturn(Optional.empty());
        generator = new SeguimientoExcelGenerator(proyectos, beneficios, evidencia, urlProperties);
    }

    @Test
    void escribeFormulasEnInglesSinPuntoYComa() throws Exception {
        try (Workbook workbook = abrir()) {
            int formulas = 0;
            for (Row row : workbook.getSheetAt(0)) {
                for (Cell cell : row) {
                    if (cell.getCellType() != CellType.FORMULA) continue;
                    formulas++;
                    String formula = cell.getCellFormula();
                    assertTrue(!formula.contains(";"),
                            "separador ';' no valido en " + cell.getAddress() + ": " + formula);
                    assertTrue(!formula.matches("(?s).*(SI\\.ERROR|PROMEDIO|CONTAR\\.SI|SUMAPRODUCTO|HOY\\().*"),
                            "funcion en español en " + cell.getAddress() + ": " + formula);
                }
            }
            assertTrue(formulas > 40, "se esperaban formulas en toda la hoja");
        }
    }

    @Test
    void calculaAvanceYGraficaSobreLosGruposReales() throws Exception {
        try (Workbook workbook = abrir()) {
            Sheet avance = workbook.getSheetAt(0);

            // Ejecutado hito (O) y programa hito (U): solo en la primera fila de cada hito.
            assertEquals("(G17*L17)+(G18*L18)", formula(avance, 16, 14));
            assertEquals("(G17*T17)+(G18*T18)", formula(avance, 16, 20));
            assertEquals("(G19*L19)+(G20*L20)+(G21*L21)", formula(avance, 18, 14));
            assertEquals("(G19*T19)+(G20*T20)+(G21*T21)", formula(avance, 18, 20));
            assertNull(formulaOrNull(avance, 17, 14), "la segunda fila del hito no debe repetir O");
            assertNull(formulaOrNull(avance, 19, 20), "las filas siguientes al inicio no deben repetir U");

            // Ejecutado fase (P) y programa fase (V): ponderados por la ponderacion del hito.
            assertEquals("(O17*E17)", formula(avance, 16, 15));
            assertEquals("(U17*E17)", formula(avance, 16, 21));
            assertEquals("(O19*E19)", formula(avance, 18, 15));
            assertEquals("(U19*E19)", formula(avance, 18, 21));
            assertNull(formulaOrNull(avance, 17, 15), "P solo se escribe en la primera fila de la fase");
            assertNull(formulaOrNull(avance, 20, 21), "V solo se escribe en la primera fila de la fase");

            // Ejecutado pyto (Q) y programa pyto (W): ponderados por la ponderacion de la fase.
            assertEquals("(P17*C17)+(P19*C19)", formula(avance, 16, 16));
            assertEquals("(V17*C17)+(V19*C19)", formula(avance, 16, 22));
            assertNull(formulaOrNull(avance, 18, 16), "Q solo se escribe en la primera fila de la tabla");
            assertNull(formulaOrNull(avance, 20, 22), "W solo se escribe en la primera fila de la tabla");

            // Las columnas de agrupacion quedan combinadas para que el valor se muestre una sola vez.
            assertTrue(contieneMerges(avance, "O17:O18"), "falta la combinacion de O para el hito 1");
            assertTrue(contieneMerges(avance, "O19:O21"), "falta la combinacion de O para el hito 2");
            assertTrue(contieneMerges(avance, "Q17:Q21"), "falta la combinacion de Q para el proyecto");
            assertTrue(contieneMerges(avance, "B17:B18"), "falta la combinacion de la fase 1");
            assertTrue(contieneMerges(avance, "B19:B21"), "falta la combinacion de la fase 2");
        }
    }

    @Test
    void usaLosMismosIndicadoresQueElExcelDeReferencia() throws Exception {
        try (Workbook workbook = abrir()) {
            Sheet avance = workbook.getSheetAt(0);

            // Resumen bajo la tabla (fila 22) y bloque de indicadores desde la fila 24.
            assertTrue(formula(avance, 21, 24).startsWith("COUNTIFS($Y$17:$Y$21"));
            assertEquals("INDICADORES AL CORTE", texto(avance, 23, 23));
            assertEquals("Fecha de corte", texto(avance, 24, 23));
            assertEquals("COUNTIFS(I17:I21,\"<=\"&Y25,I17:I21,\"<>\")", formula(avance, 25, 24));
            assertEquals("COUNTIFS(J17:J21,\"<=\"&Y25,J17:J21,\"<>\",L17:L21,1)", formula(avance, 26, 24));
            assertTrue(formula(avance, 27, 24).startsWith("SUMPRODUCT(--(J17:J21<=Y25)"));

            // Eficacia = entregados al corte / programados al corte.
            assertEquals("MIN(1,IFERROR(Y27/Y26,0))", formula(avance, 28, 24));

            // Eficiencia = entregados a tiempo / entregados al corte (sin tope MIN(1,...)).
            assertEquals("IFERROR(Y27/Y26,0)", formula(avance, 29, 24));
            assertEquals("Entregados a tiempo / Entregados al corte", texto(avance, 29, 25));
        }
    }

    @Test
    void escribeLaDescripcionDelEntregableEnLaColumnaMayor() throws Exception {
        // La observacion del reporte pide la descripcion (no el nombre) en la tabla mayor.
        try (Workbook workbook = abrir()) {
            Sheet avance = workbook.getSheetAt(0);
            assertEquals("DESCRIPCION", texto(avance, 15, 7));
            assertEquals("Descripcion E01", texto(avance, 16, 7));
            assertEquals(PROYECTO_ID, texto(avance, 3, 7));
            assertEquals("FORTALECIMIENTO DEL PROCESO DE GESTION DOCUMENTAL", texto(avance, 4, 7));
        }
    }

    private Workbook abrir() throws Exception {
        return new XSSFWorkbook(new ByteArrayInputStream(generator.generate(PROYECTO_ID, "gestor")));
    }

    private String formula(Sheet sheet, int rowIndex, int columnIndex) {
        Cell cell = sheet.getRow(rowIndex).getCell(columnIndex);
        assertNotNull(cell, "falta la celda " + rowIndex + "/" + columnIndex);
        assertEquals(CellType.FORMULA, cell.getCellType(),
                "se esperaba formula en la celda " + cell.getAddress());
        return cell.getCellFormula();
    }

    private String formulaOrNull(Sheet sheet, int rowIndex, int columnIndex) {
        Row row = sheet.getRow(rowIndex);
        if (row == null) return null;
        Cell cell = row.getCell(columnIndex);
        if (cell == null || cell.getCellType() != CellType.FORMULA) return null;
        return cell.getCellFormula();
    }

    private String texto(Sheet sheet, int rowIndex, int columnIndex) {
        Row row = sheet.getRow(rowIndex);
        if (row == null || row.getCell(columnIndex) == null) return null;
        return row.getCell(columnIndex).getStringCellValue();
    }

    private boolean contieneMerges(Sheet sheet, String rango) {
        return sheet.getMergedRegions().stream().anyMatch(r -> rango.equals(r.formatAsString()));
    }

    private Proyecto proyecto() {
        Proyecto proyecto = new Proyecto();
        proyecto.setId(PROYECTO_ID);
        proyecto.setNombre("FORTALECIMIENTO DEL PROCESO DE GESTION DOCUMENTAL");
        proyecto.setFases(List.of(
                fase(1, "FASE 1", 50, List.of(hito(1, "HITO 1", 100, List.of(
                        entregable(1, "E01", LocalDate.of(2026, 1, 15), LocalDate.of(2026, 1, 10)),
                        entregable(2, "E02", LocalDate.of(2026, 2, 20), null))))),
                fase(2, "FASE 2", 50, List.of(hito(2, "HITO 2", 100, List.of(
                        entregable(3, "E03", LocalDate.of(2026, 3, 10), LocalDate.of(2026, 3, 12)),
                        entregable(4, "E04", LocalDate.of(2026, 4, 5), LocalDate.of(2026, 4, 1)),
                        entregable(5, "E05", LocalDate.of(2026, 5, 30), null)))))
        ));
        return proyecto;
    }

    private Fase fase(int id, String nombre, int ponderacion, List<Hito> hitos) {
        Fase fase = new Fase();
        fase.setId(id);
        fase.setNombre(nombre);
        fase.setPonderacion(BigDecimal.valueOf(ponderacion));
        fase.setHitos(new ArrayList<>(hitos));
        return fase;
    }

    private Hito hito(int id, String nombre, int ponderacion, List<Entregable> entregables) {
        Hito hito = new Hito();
        hito.setId(id);
        hito.setNombre(nombre);
        hito.setPonderacion(BigDecimal.valueOf(ponderacion));
        hito.setEntregables(new ArrayList<>(entregables));
        return hito;
    }

    private Entregable entregable(int id, String nombre, LocalDate fechaLimite, LocalDate fechaEntrega) {
        Entregable entregable = new Entregable();
        entregable.setId(id);
        entregable.setNombre(nombre);
        entregable.setDescripcion("Descripcion " + nombre);
        entregable.setPonderacion(BigDecimal.valueOf(100));
        entregable.setFechaLimite(fechaLimite);
        entregable.setFechaEntregaReal(fechaEntrega);
        return entregable;
    }
}
