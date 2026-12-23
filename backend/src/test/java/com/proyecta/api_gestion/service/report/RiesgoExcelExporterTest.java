package com.proyecta.api_gestion.service.report;

import com.proyecta.api_gestion.config.PublicUrlProperties;
import com.proyecta.api_gestion.domain.model.Riesgo;
import com.proyecta.api_gestion.domain.model.RiesgoTratamiento;
import com.proyecta.api_gestion.domain.model.RiesgoTratamientoAdjunto;
import com.proyecta.api_gestion.service.PublicEvidenceUrlSigner;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class RiesgoExcelExporterTest {
    @Test
    void exportaComentarioFechaYEvidenciaDelTratamientoMasRecienteEnSusColumnas() throws Exception {
        PublicUrlProperties properties = new PublicUrlProperties();
        properties.setBase("https://example.test");
        PublicEvidenceUrlSigner signer = mock(PublicEvidenceUrlSigner.class);
        when(signer.appendSignature(anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        RiesgoExcelExporter exporter = new RiesgoExcelExporter(properties, signer);

        RiesgoTratamiento anterior = new RiesgoTratamiento();
        anterior.setIteracion(1);
        anterior.setComentario("Comentario anterior");
        anterior.setFechaMitigacion(LocalDate.of(2026, 1, 1));
        RiesgoTratamiento reciente = new RiesgoTratamiento();
        reciente.setId(22L);
        reciente.setIteracion(2);
        reciente.setComentario("Accion de mitigacion reciente");
        reciente.setFechaMitigacion(LocalDate.of(2026, 12, 15));
        RiesgoTratamientoAdjunto adjunto = new RiesgoTratamientoAdjunto();
        adjunto.setId(33L);
        reciente.setAdjuntos(List.of(adjunto));
        Riesgo riesgo = new Riesgo();
        riesgo.setId(7);
        riesgo.setDescripcion("Riesgo de prueba");
        riesgo.setTratamientos(List.of(anterior, reciente));

        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(
                exporter.buildProjectRiskMatrix("P-1", List.of(riesgo))))) {
            Row row = workbook.getSheetAt(0).getRow(6);
            assertEquals("Accion de mitigacion reciente", row.getCell(8).getStringCellValue());
            assertEquals(LocalDate.of(2026, 12, 15), row.getCell(9).getLocalDateTimeCellValue().toLocalDate());
            assertEquals("Entregable - 01", row.getCell(10).getStringCellValue());
            assertTrue(row.getCell(10).getHyperlink().getAddress().contains("/tratamientos/22/adjuntos/33"));
            assertEquals(org.apache.poi.ss.usermodel.CellType.BLANK, row.getCell(11).getCellType());
        }
    }
    @Test
    void conservaDatosAnterioresCuandoNoHayTratamientos() throws Exception {
        Riesgo riesgo = new Riesgo();
        riesgo.setDescripcion("Riesgo previo");
        riesgo.setAccionesMitigacion("Accion previa");
        riesgo.setFechaAccion(LocalDate.of(2025, 5, 9));
        RiesgoExcelExporter exporter = new RiesgoExcelExporter(new PublicUrlProperties(), mock(PublicEvidenceUrlSigner.class));
        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(exporter.buildProjectRiskMatrix("P-1", List.of(riesgo))))) {
            Row row = workbook.getSheetAt(0).getRow(6);
            assertEquals("Accion previa", row.getCell(8).getStringCellValue());
            assertEquals(LocalDate.of(2025, 5, 9), row.getCell(9).getLocalDateTimeCellValue().toLocalDate());
            assertEquals("Sin evidencia", row.getCell(10).getStringCellValue());
        }
    }
}
