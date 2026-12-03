package com.proyecta.api_gestion.service.report;

import com.proyecta.api_gestion.config.PublicUrlProperties;
import com.proyecta.api_gestion.domain.model.Entregable;
import com.proyecta.api_gestion.domain.model.Fase;
import com.proyecta.api_gestion.domain.model.Hito;
import com.proyecta.api_gestion.domain.model.Proyecto;
import com.proyecta.api_gestion.domain.model.Patrocinador;
import com.proyecta.api_gestion.domain.model.beneficioimpacto.ProyectoBeneficioImpacto;
import com.proyecta.api_gestion.application.port.out.persistence.ProyectoBeneficioImpactoRepositoryPort;
import com.proyecta.api_gestion.application.port.out.persistence.ProyectoRepositoryPort;
import com.proyecta.api_gestion.service.PublicEvidenceAccessService;
import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.*;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

@Service
public class SeguimientoExcelGenerator {

    private static final int TABLE_HEADER_ROW = 14;
    private static final int TABLE_SUBHEADER_ROW = 15;
    private static final int DATA_START_ROW = 16;
    private static final int FIRST_DATA_ROW_EXCEL = DATA_START_ROW + 1;

    private static final String SUBHDR_EJECUTADO = "EJECUTADO";
    private static final String SUBHDR_ATRASO = "ATRASO";
    private static final String SUBHDR_PROG_HOY = "PROG HOY";

    private final ProyectoRepositoryPort proyectoRepositoryPort;
    private final ProyectoBeneficioImpactoRepositoryPort beneficioImpactoRepositoryPort;
    private final PublicEvidenceAccessService evidenceAccessService;
    private final PublicUrlProperties publicUrlProperties;

    public SeguimientoExcelGenerator(ProyectoRepositoryPort proyectoRepositoryPort,
                                     ProyectoBeneficioImpactoRepositoryPort beneficioImpactoRepositoryPort,
                                     PublicEvidenceAccessService evidenceAccessService,
                                     PublicUrlProperties publicUrlProperties) {
        this.proyectoRepositoryPort = proyectoRepositoryPort;
        this.beneficioImpactoRepositoryPort = beneficioImpactoRepositoryPort;
        this.evidenceAccessService = evidenceAccessService;
        this.publicUrlProperties = publicUrlProperties;
    }

    public byte[] generate(String projectId, String username) throws IOException {
        Proyecto proyecto = proyectoRepositoryPort.findById(projectId)
                .orElseThrow(() -> new IllegalArgumentException("Proyecto no encontrado: " + projectId));

        try (XSSFWorkbook workbook = new XSSFWorkbook()) {
            buildCronogramaSheet(workbook, proyecto, username);
            workbook.setForceFormulaRecalculation(true); // Forces Excel to evaluate formulas when opening

            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
            workbook.write(outputStream);
            return outputStream.toByteArray();
        }
    }

    private void buildCronogramaSheet(XSSFWorkbook workbook, Proyecto proyecto, String username) {
        XSSFSheet sheet = workbook.createSheet("AVANCE");

        SheetStyles styles = createSheetStyles(workbook);

        writeTitleRow(sheet, proyecto, styles.headerStyle());
        writeProjectInfo(sheet, workbook, proyecto, styles);
        writeSubHeaderRows(sheet, styles);

        GruposReporte grupos = writeDataRows(sheet, workbook, proyecto, username, styles);
        int rowIndex = grupos.primeraFilaLibre();

        int finalRow = Math.max(rowIndex, FIRST_DATA_ROW_EXCEL); // 1-based index of the last data row

        updateRangeFormulas(sheet, grupos);

        // Merge Pyto columns vertically across all rows
        if (rowIndex - DATA_START_ROW > 1) {
            sheet.addMergedRegion(new CellRangeAddress(DATA_START_ROW, rowIndex - 1, 16, 16)); // Ejecutado Pyto
            sheet.addMergedRegion(new CellRangeAddress(DATA_START_ROW, rowIndex - 1, 22, 22)); // Prog Pyto
        }

        writeSummaryAndIndicators(sheet, workbook, rowIndex, finalRow, styles);

        // Hide columns 0 and 13
        sheet.setColumnHidden(0, true);
        sheet.setColumnHidden(13, true);

        // Set explicit column widths (in units of 1/256th of a character width)
        sheet.setColumnWidth(1,  4500);  // B: FASES
        sheet.setColumnWidth(2,  2500);  // C: POND
        sheet.setColumnWidth(3,  4500);  // D: HITOS
        sheet.setColumnWidth(4,  2800);  // E: Ponderado
        sheet.setColumnWidth(5,  3000);  // F: ENTREGABLES
        sheet.setColumnWidth(6,  2800);  // G: Ponderado
        sheet.setColumnWidth(7,  10000); // H: DESCRIPCION (wide for description)
        sheet.setColumnWidth(8,  3800);  // I: FECHA LIM
        sheet.setColumnWidth(9,  4000);  // J: FECHA ENTREGA
        sheet.setColumnWidth(10, 3000);  // K: ATRASO
        sheet.setColumnWidth(11, 2200);  // L: OK
        sheet.setColumnWidth(12, 5000);  // M: RUTA EVIDENCIAS
        sheet.setColumnWidth(14, 3500);  // O: EJ HITO
        sheet.setColumnWidth(15, 3500);  // P: EJ FASE
        sheet.setColumnWidth(16, 3500);  // Q: EJ PYTO
        sheet.setColumnWidth(17, 3800);  // R: HOY
        sheet.setColumnWidth(18, 3000);  // S: ATRASO PROG
        sheet.setColumnWidth(19, 2800);  // T: VALIDA
        sheet.setColumnWidth(20, 4000);  // U: HITO PROG
        sheet.setColumnWidth(21, 4000);  // V: FASE PROG
        sheet.setColumnWidth(22, 4000);  // W: PYTO PROG
        sheet.setColumnWidth(23, 3500);  // X: EyE Incluye?
        sheet.setColumnWidth(24, 4500);  // Y: Eficacia Calcula
        sheet.setColumnWidth(25, 4500);  // Z: Eficiencia Calcula

        // Set default row height
        sheet.setDefaultRowHeightInPoints(30);
    }

    private SheetStyles createSheetStyles(XSSFWorkbook workbook) {
        // Palette styles
        XSSFCellStyle headerStyle = createHeaderStyle(workbook, new XSSFColor(new java.awt.Color(31, 78, 121), new DefaultIndexedColorMap())); // Dark Blue (#1F4E79)
        XSSFCellStyle subHeaderStyle = createHeaderStyle(workbook, new XSSFColor(new java.awt.Color(47, 117, 181), new DefaultIndexedColorMap())); // Lighter Blue (#2F75B8)
        XSSFCellStyle greenHeaderStyle = createHeaderStyle(workbook, new XSSFColor(new java.awt.Color(55, 86, 35), new DefaultIndexedColorMap())); // Dark Green (#375623)

        XSSFCellStyle phase1Style = createPhaseStyle(workbook, new XSSFColor(new java.awt.Color(255, 242, 204), new DefaultIndexedColorMap())); // Light Yellow
        XSSFCellStyle phase2Style = createPhaseStyle(workbook, new XSSFColor(new java.awt.Color(189, 215, 238), new DefaultIndexedColorMap())); // Light Blue

        XSSFCellStyle[] hitoStyles = new XSSFCellStyle[]{
                createHitoStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap())), // Yellow
                createHitoStyle(workbook, new XSSFColor(new java.awt.Color(155, 194, 230), new DefaultIndexedColorMap())), // Blue
                createHitoStyle(workbook, new XSSFColor(new java.awt.Color(224, 191, 229), new DefaultIndexedColorMap())), // Purple
                createHitoStyle(workbook, new XSSFColor(new java.awt.Color(169, 208, 142), new DefaultIndexedColorMap()))  // Green
        };

        XSSFCellStyle executedHitoStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), "0.0%"); // Yellow
        XSSFCellStyle executedFaseStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), "0.0%"); // Yellow
        XSSFCellStyle executedPytoStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(169, 208, 142), new DefaultIndexedColorMap()), "0.0%"); // Green

        XSSFCellStyle progHitoStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), "0.0%"); // Yellow
        XSSFCellStyle progFaseStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), "0.0%"); // Yellow
        XSSFCellStyle progPytoStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(169, 208, 142), new DefaultIndexedColorMap()), "0.0%"); // Green

        XSSFCellStyle eyeStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), null); // Yellow
        XSSFCellStyle eficaciaCalcStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(169, 208, 142), new DefaultIndexedColorMap()), null); // Green
        XSSFCellStyle eficienciaCalcStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(189, 215, 238), new DefaultIndexedColorMap()), null); // Light Blue

        // Ponderacion percent styles (same background colors as phase/hito but with percent format)
        XSSFCellStyle phase1PercentStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 242, 204), new DefaultIndexedColorMap()), "0%"); // Light Yellow
        XSSFCellStyle phase2PercentStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(189, 215, 238), new DefaultIndexedColorMap()), "0%"); // Light Blue
        XSSFCellStyle[] hitoPercentStyles = new XSSFCellStyle[]{
                createColoredStyle(workbook, new XSSFColor(new java.awt.Color(255, 217, 102), new DefaultIndexedColorMap()), "0%"), // Yellow
                createColoredStyle(workbook, new XSSFColor(new java.awt.Color(155, 194, 230), new DefaultIndexedColorMap()), "0%"), // Blue
                createColoredStyle(workbook, new XSSFColor(new java.awt.Color(224, 191, 229), new DefaultIndexedColorMap()), "0%"), // Purple
                createColoredStyle(workbook, new XSSFColor(new java.awt.Color(169, 208, 142), new DefaultIndexedColorMap()), "0%")  // Green
        };

        XSSFCellStyle greenSummaryStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(55, 86, 35), new DefaultIndexedColorMap()), "0.0%");
        greenSummaryStyle.setWrapText(true);
        XSSFFont fontWhite = workbook.createFont();
        fontWhite.setBold(true);
        fontWhite.setColor(IndexedColors.WHITE.getIndex());
        greenSummaryStyle.setFont(fontWhite);

        XSSFDataFormat df = workbook.createDataFormat();

        XSSFCellStyle dateStyle = workbook.createCellStyle();
        dateStyle.setDataFormat(df.getFormat("d-mmm-yy"));
        setBorder(dateStyle);
        dateStyle.setAlignment(HorizontalAlignment.CENTER);

        XSSFCellStyle percentStyle = workbook.createCellStyle();
        percentStyle.setDataFormat(df.getFormat("0.0%"));
        setBorder(percentStyle);
        percentStyle.setAlignment(HorizontalAlignment.CENTER);

        XSSFCellStyle percentTwoDecStyle = workbook.createCellStyle();
        percentTwoDecStyle.setDataFormat(df.getFormat("0.00%"));
        setBorder(percentTwoDecStyle);
        percentTwoDecStyle.setAlignment(HorizontalAlignment.CENTER);

        XSSFCellStyle defaultStyle = workbook.createCellStyle();
        setBorder(defaultStyle);
        defaultStyle.setAlignment(HorizontalAlignment.CENTER);

        XSSFCellStyle textStyle = workbook.createCellStyle();
        setBorder(textStyle);
        textStyle.setAlignment(HorizontalAlignment.LEFT);
        textStyle.setVerticalAlignment(VerticalAlignment.TOP);
        textStyle.setWrapText(true);

        for (XSSFCellStyle style : new XSSFCellStyle[]{headerStyle, subHeaderStyle, greenHeaderStyle,
                phase1Style, phase2Style, executedHitoStyle, executedFaseStyle, executedPytoStyle,
                progHitoStyle, progFaseStyle, progPytoStyle, eyeStyle, eficaciaCalcStyle,
                eficienciaCalcStyle, phase1PercentStyle, phase2PercentStyle, dateStyle,
                percentStyle, percentTwoDecStyle, defaultStyle}) {
            style.setVerticalAlignment(VerticalAlignment.CENTER);
        }
        for (XSSFCellStyle style : hitoStyles) style.setVerticalAlignment(VerticalAlignment.CENTER);
        for (XSSFCellStyle style : hitoPercentStyles) style.setVerticalAlignment(VerticalAlignment.CENTER);

        return new SheetStyles(
                headerStyle, subHeaderStyle, greenHeaderStyle,
                phase1Style, phase2Style, phase1PercentStyle, phase2PercentStyle,
                hitoStyles, hitoPercentStyles,
                executedHitoStyle, executedFaseStyle, executedPytoStyle,
                progHitoStyle, progFaseStyle, progPytoStyle,
                eyeStyle, eficaciaCalcStyle, eficienciaCalcStyle,
                greenSummaryStyle, dateStyle, percentStyle, defaultStyle, textStyle);
    }

    private void writeTitleRow(XSSFSheet sheet, Proyecto proyecto, XSSFCellStyle headerStyle) {
        // Header Rows (0 to 3)
        // Row 0: Title
        Row titleRow = sheet.createRow(0);
        Cell titleCell = titleRow.createCell(1);
        titleCell.setCellValue(proyecto.getId() + " - " + (proyecto.getNombre() != null ? proyecto.getNombre() : ""));
        titleCell.setCellStyle(headerStyle);
        titleRow.setHeightInPoints(34f);
        sheet.addMergedRegion(new CellRangeAddress(0, 0, 1, 25));

        sheet.createRow(1); // Spacing row
    }

    private void writeProjectInfo(XSSFSheet sheet, XSSFWorkbook workbook, Proyecto proyecto, SheetStyles styles) {
        XSSFCellStyle sectionStyle = styles.headerStyle();
        XSSFCellStyle labelStyle = workbook.createCellStyle();
        labelStyle.setFillForegroundColor(new XSSFColor(new java.awt.Color(221, 235, 247), new DefaultIndexedColorMap()));
        labelStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        labelStyle.setFont(boldFont(workbook));
        labelStyle.setAlignment(HorizontalAlignment.LEFT);
        labelStyle.setVerticalAlignment(VerticalAlignment.CENTER);
        setBorder(labelStyle);

        XSSFCellStyle valueStyle = workbook.createCellStyle();
        valueStyle.cloneStyleFrom(styles.textStyle());
        valueStyle.setVerticalAlignment(VerticalAlignment.CENTER);

        Row section = sheet.createRow(2);
        section.setHeightInPoints(24f);
        for (int column = 1; column <= 25; column++) {
            Cell cell = section.createCell(column);
            cell.setCellStyle(sectionStyle);
        }
        section.getCell(1).setCellValue("DATOS DEL PROYECTO");
        sheet.addMergedRegion(new CellRangeAddress(2, 2, 1, 25));

        Patrocinador patrocinador = proyecto.getPatrocinador();
        String meta = beneficioImpactoRepositoryPort.findByProyectoId(proyecto.getId())
                .map(ProyectoBeneficioImpacto::getMetasContribuidas)
                .map(this::displayValue)
                .orElse("No registrada en el sistema");
        String patrocinadorNombre = patrocinador == null ? "No registrado" : displayValue(patrocinador.getNombre());
        String patrocinadorCorreo = "No disponible en la ficha del patrocinador";
        String director = displayValue(proyecto.getDirector());

        String[][] fields = {
                {"CÓDIGO DEL PROYECTO", displayValue(proyecto.getId())},
                {"NOMBRE DEL PROYECTO", displayValue(proyecto.getNombre())},
                {"META", meta},
                {"PATROCINADOR DEL PROYECTO", patrocinadorNombre},
                {"PATROCINADOR DEL PROYECTO EMAIL", patrocinadorCorreo},
                {"DEPENDENCIA", displayValue(proyecto.getDependencia())},
                {"DIRECTOR DE PROYECTO", director},
                {"DIRECTOR DE PROYECTO EMAIL", displayValue(proyecto.getCorreoDirector())},
                {"OBJETIVO GENERAL", displayValue(proyecto.getObjetivoGeneral())},
                {"ALCANCE DETALLADO", displayValue(proyecto.getAlcanceDetallado())}
        };

        for (int index = 0; index < fields.length; index++) {
            int rowIndex = 3 + index;
            Row row = sheet.createRow(rowIndex);
            row.setHeightInPoints(estimatedTextHeight(fields[index][1], index >= 8 ? 42f : 24f));
            for (int column = 1; column <= 25; column++) {
                Cell cell = row.createCell(column);
                cell.setCellStyle(column <= 6 ? labelStyle : valueStyle);
            }
            row.getCell(1).setCellValue(fields[index][0]);
            row.getCell(7).setCellValue(fields[index][1]);
            sheet.addMergedRegion(new CellRangeAddress(rowIndex, rowIndex, 1, 6));
            sheet.addMergedRegion(new CellRangeAddress(rowIndex, rowIndex, 7, 25));
        }
        sheet.createRow(13).setHeightInPoints(8f);
    }

    private XSSFFont boldFont(XSSFWorkbook workbook) {
        XSSFFont font = workbook.createFont();
        font.setBold(true);
        font.setColor(IndexedColors.DARK_BLUE.getIndex());
        return font;
    }

    private String displayValue(String value) {
        return value == null || value.isBlank() ? "No registrado" : value.trim();
    }

    private float estimatedTextHeight(String value, float minimum) {
        int lineCount = Math.max(1, (value == null ? 0 : value.length() + 54) / 55);
        return Math.max(minimum, Math.min(150f, lineCount * 15f + 8f));
    }

    private void writeSubHeaderRows(XSSFSheet sheet, SheetStyles styles) {
        XSSFCellStyle headerStyle = styles.headerStyle();
        XSSFCellStyle subHeaderStyle = styles.subHeaderStyle();
        XSSFCellStyle greenHeaderStyle = styles.greenHeaderStyle();

        Row row2 = sheet.createRow(TABLE_HEADER_ROW); // Subheader 1
        Row row3 = sheet.createRow(TABLE_SUBHEADER_ROW); // Subheader 2
        row2.setHeightInPoints(28f);
        row3.setHeightInPoints(32f);

        String[] subHeader1 = new String[26];
        subHeader1[1] = "FASE"; subHeader1[2] = "FASE";
        subHeader1[3] = "HITO"; subHeader1[4] = "HITO";
        for (int i = 5; i <= 10; i++) subHeader1[i] = "Entregable";
        subHeader1[11] = "ENTREGA"; subHeader1[12] = "Entregable"; subHeader1[13] = "COMENTARIOS";
        subHeader1[14] = SUBHDR_EJECUTADO; subHeader1[15] = SUBHDR_EJECUTADO; subHeader1[16] = SUBHDR_EJECUTADO;
        subHeader1[17] = SUBHDR_ATRASO; subHeader1[18] = SUBHDR_ATRASO; subHeader1[19] = SUBHDR_ATRASO;
        subHeader1[20] = SUBHDR_PROG_HOY; subHeader1[21] = SUBHDR_PROG_HOY; subHeader1[22] = SUBHDR_PROG_HOY;
        subHeader1[23] = "EyE"; subHeader1[24] = "Eficacia"; subHeader1[25] = "Eficiencia";

        String[] subHeader2 = new String[26];
        subHeader2[1] = "FASES"; subHeader2[2] = "Pond";
        subHeader2[3] = "HITOS"; subHeader2[4] = "Ponderado";
        subHeader2[5] = "ENTREGABLES"; subHeader2[6] = "Ponderado"; subHeader2[7] = "DESCRIPCION";
        subHeader2[8] = "FECHA LIM"; subHeader2[9] = "FECHA ENTREGA"; subHeader2[10] = SUBHDR_ATRASO;
        subHeader2[11] = "OK"; subHeader2[12] = "RUTA EVIDENCIAS"; subHeader2[13] = "EVIDENCIAS";
        subHeader2[14] = "HITO"; subHeader2[15] = "FASE"; subHeader2[16] = "PYTO";
        subHeader2[17] = "HOY"; subHeader2[18] = "PROG"; subHeader2[19] = "VALIDA";
        subHeader2[20] = "HITO PROG"; subHeader2[21] = "FASE PROG"; subHeader2[22] = "PYTO PROG";
        subHeader2[23] = "Incluye?"; subHeader2[24] = "Calcula"; subHeader2[25] = "Calcula";

        for (int i = 1; i <= 25; i++) {
            Cell c1 = row2.createCell(i);
            c1.setCellValue(subHeaderLabel(subHeader1, i));
            c1.setCellStyle(i == 25 ? greenHeaderStyle : headerStyle);

            Cell c2 = row3.createCell(i);
            c2.setCellValue(subHeaderLabel(subHeader2, i));
            c2.setCellStyle(i == 25 ? greenHeaderStyle : subHeaderStyle);
        }

        // Merging for row 2 (Subheader 1)
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 1, 2)); // FASE
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 3, 4)); // HITO
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 5, 10)); // Entregable
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 14, 16)); // EJECUTADO
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 17, 19)); // ATRASO
        sheet.addMergedRegion(new CellRangeAddress(TABLE_HEADER_ROW, TABLE_HEADER_ROW, 20, 22)); // PROG HOY
    }

    private String subHeaderLabel(String[] labels, int index) {
        return labels[index] != null ? labels[index] : "";
    }

    /**
     * Estructura de agrupaciones del reporte: filas (0-based) donde arranca cada fase y cada hito,
     * mas las filas que componen cada hito. Se usa para escribir las formulas de agregacion
     * (O/P/Q/U/V/W) unicamente en la primera fila de cada grupo, igual que el Excel de referencia.
     */
    private record GruposReporte(int primeraFilaLibre,
                                 List<Integer> primerasFilasFase,
                                 List<Integer> primerasFilasHito,
                                 List<List<Integer>> filasPorHito,
                                 List<List<Integer>> hitosPorFase) {}

    private GruposReporte writeDataRows(XSSFSheet sheet, XSSFWorkbook workbook, Proyecto proyecto, String username, SheetStyles styles) {
        int rowIndex = DATA_START_ROW;
        int phaseCount = 0;

        List<Integer> primerasFilasFase = new ArrayList<>();
        List<Integer> primerasFilasHito = new ArrayList<>();
        List<List<Integer>> filasPorHito = new ArrayList<>();
        List<List<Integer>> hitosPorFase = new ArrayList<>();

        List<Fase> fases = proyecto.getFases() == null ? List.of() : proyecto.getFases();
        for (Fase fase : fases) {
            if (fase == null) continue;
            int phaseStartRow = rowIndex;
            List<Integer> hitosDeEstaFase = new ArrayList<>();

            List<Hito> hitos = fase.getHitos() == null ? List.of() : fase.getHitos();
            int hitoIndex = 0;

            for (Hito hito : hitos) {
                if (hito == null) continue;
                int hitoStartRow = rowIndex;
                List<Integer> filasDelHito = new ArrayList<>();

                List<Entregable> entregables = hito.getEntregables() == null ? List.of() : hito.getEntregables();
                for (int e = 0; e < entregables.size(); e++) {
                    Entregable entregable = entregables.get(e);
                    if (entregable == null) continue;
                    writeEntregableRow(sheet, workbook, fase, hito, entregable, e, rowIndex, phaseCount, hitoIndex, username, styles);
                    filasDelHito.add(rowIndex);
                    rowIndex++;
                }

                // Conserva hitos vacíos en el Excel y les calcula avance cero.
                if (filasDelHito.isEmpty()) {
                    writeHierarchyRow(sheet, fase, hito, rowIndex, phaseCount, hitoIndex, styles);
                    filasDelHito.add(rowIndex);
                    rowIndex++;
                }
                primerasFilasHito.add(hitoStartRow);
                hitosDeEstaFase.add(primerasFilasHito.size() - 1);
                filasPorHito.add(filasDelHito);
                mergeHitoRows(sheet, hitoStartRow, rowIndex - 1);
                hitoIndex++;
            }

            if (hitosDeEstaFase.isEmpty()) {
                writeHierarchyRow(sheet, fase, null, rowIndex, phaseCount, 0, styles);
                rowIndex++;
            }
            primerasFilasFase.add(phaseStartRow);
            hitosPorFase.add(hitosDeEstaFase);
            mergeFaseRows(sheet, phaseStartRow, rowIndex - 1);
            phaseCount++;
        }

        if (rowIndex == DATA_START_ROW) {
            writeEmptyHierarchyRow(sheet, rowIndex, styles);
            rowIndex++;
        }
        return new GruposReporte(rowIndex, primerasFilasFase, primerasFilasHito, filasPorHito, hitosPorFase);
    }

    private void writeHierarchyRow(XSSFSheet sheet, Fase fase, Hito hito, int rowIndex,
                                   int phaseCount, int hitoIndex, SheetStyles styles) {
        Row row = sheet.createRow(rowIndex);
        row.setHeightInPoints(30f);
        XSSFCellStyle phaseStyle = phaseCount % 2 == 0 ? styles.phase1Style() : styles.phase2Style();
        XSSFCellStyle phasePercentStyle = phaseCount % 2 == 0 ? styles.phase1PercentStyle() : styles.phase2PercentStyle();
        XSSFCellStyle hitoStyle = styles.hitoStyles()[hitoIndex % styles.hitoStyles().length];
        XSSFCellStyle hitoPercentStyle = styles.hitoPercentStyles()[hitoIndex % styles.hitoPercentStyles().length];
        for (int column = 1; column <= 25; column++) {
            Cell cell = row.createCell(column);
            cell.setCellStyle(styles.defaultStyle());
        }
        Cell phase = row.getCell(1);
        phase.setCellValue(displayValue(fase.getNombre()));
        phase.setCellStyle(phaseStyle);
        Cell phaseWeight = row.getCell(2);
        if (fase.getPonderacion() != null) phaseWeight.setCellValue(fase.getPonderacion().doubleValue() / 100.0);
        phaseWeight.setCellStyle(phasePercentStyle);
        if (hito != null) {
            Cell milestone = row.getCell(3);
            milestone.setCellValue(displayValue(hito.getNombre()));
            milestone.setCellStyle(hitoStyle);
            Cell milestoneWeight = row.getCell(4);
            if (hito.getPonderacion() != null) milestoneWeight.setCellValue(hito.getPonderacion().doubleValue() / 100.0);
            milestoneWeight.setCellStyle(hitoPercentStyle);
        }
        int excelRow = rowIndex + 1;
        row.getCell(14).setCellStyle(styles.executedHitoStyle());
        row.getCell(15).setCellStyle(styles.executedFaseStyle());
        row.getCell(16).setCellStyle(styles.executedPytoStyle());
        row.getCell(17).setCellFormula("TODAY()");
        row.getCell(17).setCellStyle(styles.dateStyle());
        row.getCell(18).setCellFormula("IF(ISNUMBER(I" + excelRow + "),I" + excelRow + "-R" + excelRow + ",\"\")");
        row.getCell(19).setCellFormula("IF(ISNUMBER(S" + excelRow + "),IF(S" + excelRow + "<0,1,0),0)");
        row.getCell(20).setCellStyle(styles.progHitoStyle());
        row.getCell(21).setCellStyle(styles.progFaseStyle());
        row.getCell(22).setCellStyle(styles.progPytoStyle());
        row.getCell(23).setCellFormula("IF(AND(ISNUMBER(I" + excelRow + "),I" + excelRow + "<=R" + excelRow + "),\"Si\",\"No\")");
        row.getCell(24).setCellFormula("IF(AND(ISNUMBER(I" + excelRow + "),I" + excelRow + "<=R" + excelRow + ",ISNUMBER(J" + excelRow + "),L" + excelRow + "=1),\"Si\",\"\")");
        row.getCell(25).setCellFormula("IF(AND(ISNUMBER(I" + excelRow + "),ISNUMBER(J" + excelRow + "),L" + excelRow + "=1,J" + excelRow + "<=I" + excelRow + "),\"Si\",\"\")");
    }

    private void writeEmptyHierarchyRow(XSSFSheet sheet, int rowIndex, SheetStyles styles) {
        Row row = sheet.createRow(rowIndex);
        row.setHeightInPoints(30f);
        for (int column = 1; column <= 25; column++) {
            Cell cell = row.createCell(column);
            cell.setCellStyle(styles.defaultStyle());
        }
        row.getCell(1).setCellValue("No hay fases registradas");
        row.getCell(17).setCellFormula("TODAY()");
        row.getCell(17).setCellStyle(styles.dateStyle());
    }

    private void mergeHitoRows(XSSFSheet sheet, int startRow, int endRow) {
        if (endRow > startRow) {
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 3, 3));
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 4, 4));
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 14, 14)); // Ejecutado Hito
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 20, 20)); // Prog Hito
        }
    }

    private void mergeFaseRows(XSSFSheet sheet, int startRow, int endRow) {
        if (endRow > startRow) {
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 1, 1));
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 2, 2));
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 15, 15)); // Ejecutado Fase
            sheet.addMergedRegion(new CellRangeAddress(startRow, endRow, 21, 21)); // Prog Fase
        }
    }

    @SuppressWarnings("java:S107")
    private void writeEntregableRow(XSSFSheet sheet, XSSFWorkbook workbook, Fase fase, Hito hito,
                                     Entregable entregable, int e, int rowIndex, int phaseCount, int hitoIndex,
                                     String username, SheetStyles styles) {
        XSSFCellStyle currentPhaseStyle = (phaseCount % 2 == 0) ? styles.phase1Style() : styles.phase2Style();
        XSSFCellStyle currentHitoStyle = styles.hitoStyles()[hitoIndex % styles.hitoStyles().length];

        Row row = sheet.createRow(rowIndex);
        int r = rowIndex + 1; // 1-based index for formulas

        // 1 (B): Fase Nombre
        Cell c1 = row.createCell(1);
        c1.setCellValue(fase.getNombre());
        c1.setCellStyle(currentPhaseStyle);

        // 2 (C): Fase Ponderacion - use percent style matching phase background
        Cell c2 = row.createCell(2);
        c2.setCellValue(fase.getPonderacion().doubleValue() / 100.0);
        c2.setCellStyle(phaseCount % 2 == 0 ? styles.phase1PercentStyle() : styles.phase2PercentStyle());

        // 3 (D): Hito Nombre
        Cell c3 = row.createCell(3);
        c3.setCellValue(hito.getNombre());
        c3.setCellStyle(currentHitoStyle);

        // 4 (E): Hito Ponderacion - use percent style matching hito background
        Cell c4 = row.createCell(4);
        c4.setCellValue(hito.getPonderacion().doubleValue() / 100.0);
        c4.setCellStyle(styles.hitoPercentStyles()[hitoIndex % styles.hitoPercentStyles().length]);

        // 5 (F): Entregable Codigo
        Cell c5 = row.createCell(5);
        c5.setCellValue("E" + String.format("%02d", e + 1));
        c5.setCellStyle(styles.defaultStyle());

        // 6 (G): Entregable Ponderacion
        Cell c6 = row.createCell(6);
        c6.setCellValue(entregable.getPonderacion().doubleValue() / 100.0);
        c6.setCellStyle(styles.percentStyle());

        // 7 (H): Entregable Descripcion (la tabla mayor muestra la descripcion, no el nombre)
        Cell c7 = row.createCell(7);
        String descripcion = entregable.getDescripcion();
        String descripcionReporte = descripcion == null || descripcion.isBlank() ? "Descripción no registrada" : descripcion.trim();
        c7.setCellValue(descripcionReporte);
        c7.setCellStyle(styles.textStyle());
        row.setHeightInPoints(estimatedTextHeight(descripcionReporte, 30f));

        // 8 (I): Fecha Limite
        Cell c8 = row.createCell(8);
        setDateCell(c8, entregable.getFechaLimite(), styles);

        // 9 (J): Fecha Entrega
        Cell c9 = row.createCell(9);
        setDateCell(c9, entregable.getFechaEntregaEfectiva(), styles);

        // 10 (K): ATRASO
        Cell c10 = row.createCell(10);
        c10.setCellFormula("IF(I"+r+"=\"\",\"\",IF(J"+r+"=\"\",MIN(0,I"+r+"-R"+r+"),I"+r+"-J"+r+"))");
        c10.setCellStyle(styles.defaultStyle());

        // 11 (L): OK
        Cell c11 = row.createCell(11);
        c11.setCellFormula("IF(ISNUMBER(J"+r+"),1,0)");
        c11.setCellStyle(styles.defaultStyle());

        // 12 (M): RUTA EVIDENCIAS
        Cell c12 = row.createCell(12);
        if (entregable.getArchivoPdf() != null) {
            String token = evidenceAccessService.getOrCreateToken(entregable, username);
            String base = publicUrlProperties.getBase() != null ? publicUrlProperties.getBase() : "";
            String publicUrl = base + "/api/v1/public/evidencia/" + token;

            c12.setCellValue("Ver evidencia");
            CreationHelper createHelper = workbook.getCreationHelper();
            Hyperlink link = createHelper.createHyperlink(HyperlinkType.URL);
            link.setAddress(publicUrl);
            c12.setHyperlink(link);

            XSSFCellStyle linkStyle = workbook.createCellStyle();
            XSSFFont linkFont = workbook.createFont();
            linkFont.setUnderline(FontUnderline.SINGLE);
            linkFont.setColor(IndexedColors.BLUE.getIndex());
            linkStyle.setFont(linkFont);
            linkStyle.setShrinkToFit(true);
            linkStyle.setWrapText(false);
            setBorder(linkStyle);
            c12.setCellStyle(linkStyle);
        } else {
            c12.setCellStyle(styles.defaultStyle());
        }

        // 13 (N): Empty/Hidden
        Cell c13 = row.createCell(13);
        c13.setCellStyle(styles.defaultStyle());

        // 14 (O): EJECUTADO HITO
        Cell c14 = row.createCell(14);
        c14.setCellStyle(styles.executedHitoStyle());

        // 15 (P): EJECUTADO FASE
        Cell c15 = row.createCell(15);
        c15.setCellStyle(styles.executedFaseStyle());

        // 16 (Q): EJECUTADO PYTO
        Cell c16 = row.createCell(16);
        c16.setCellStyle(styles.executedPytoStyle());

        // 17 (R): HOY (TODAY en ingles; POI exige nombres de funcion en ingles)
        Cell c17 = row.createCell(17);
        c17.setCellFormula("TODAY()");
        c17.setCellStyle(styles.dateStyle());

        // 18 (S): ATRASO PROG
        Cell c18 = row.createCell(18);
        c18.setCellFormula("IF(ISNUMBER(I"+r+"),I"+r+"-R"+r+",\"\")");
        c18.setCellStyle(styles.defaultStyle());

        // 19 (T): VALIDA (1 = vencido; el dia de la fecha limite sigue en plazo)
        Cell c19 = row.createCell(19);
        c19.setCellFormula("IF(ISNUMBER(S"+r+"),IF(S"+r+"<0,1,0),0)");
        c19.setCellStyle(styles.defaultStyle());

        // 20 (U): PROG HITO
        Cell c20 = row.createCell(20);
        c20.setCellStyle(styles.progHitoStyle());

        // 21 (V): PROG FASE
        Cell c21 = row.createCell(21);
        c21.setCellStyle(styles.progFaseStyle());

        // 22 (W): PROG PYTO
        Cell c22 = row.createCell(22);
        c22.setCellStyle(styles.progPytoStyle());

        // 23 (X): EyE Incluye?
        Cell c23 = row.createCell(23);
        c23.setCellFormula("IF(AND(ISNUMBER(I"+r+"),I"+r+"<=R"+r+"),\"Si\",\"No\")");
        c23.setCellStyle(styles.eyeStyle());

        // 24 (Y): Eficacia Calcula
        Cell c24 = row.createCell(24);
        c24.setCellFormula("IF(AND(ISNUMBER(I"+r+"),I"+r+"<=R"+r+",ISNUMBER(J"+r+"),L"+r+"=1),\"Si\",\"\")");
        c24.setCellStyle(styles.eficaciaCalcStyle());

        // 25 (Z): Eficiencia Calcula
        Cell c25 = row.createCell(25);
        c25.setCellFormula("IF(AND(ISNUMBER(I"+r+"),ISNUMBER(J"+r+"),L"+r+"=1,J"+r+"<=I"+r+"),\"Si\",\"\")");
        c25.setCellStyle(styles.eficienciaCalcStyle());
    }

    private void setDateCell(Cell cell, java.time.LocalDate value, SheetStyles styles) {
        if (value != null) {
            cell.setCellValue(java.sql.Date.valueOf(value));
            cell.setCellStyle(styles.dateStyle());
        } else {
            cell.setCellStyle(styles.defaultStyle());
        }
    }

    private void updateRangeFormulas(XSSFSheet sheet, GruposReporte grupos) {
        // O (ejecutado hito) y U (prog hito): solo en la primera fila de cada hito.
        for (int i = 0; i < grupos.primerasFilasHito().size(); i++) {
            Row row = sheet.getRow(grupos.primerasFilasHito().get(i));
            List<Integer> filas = grupos.filasPorHito().get(i);
            setCellFormula(row, 14, sumaProducto(filas, "G", "L")); // = (G*L) + ... del hito
            setCellFormula(row, 20, sumaProducto(filas, "G", "T")); // = (G*T) + ... del hito
        }

        // P (ejecutado fase) y V (prog fase): solo en la primera fila de cada fase,
        // ponderando cada hito con su ponderacion.
        for (int f = 0; f < grupos.primerasFilasFase().size(); f++) {
            Row row = sheet.getRow(grupos.primerasFilasFase().get(f));
            List<Integer> filasHitos = new ArrayList<>();
            for (int indiceHito : grupos.hitosPorFase().get(f)) {
                filasHitos.add(grupos.primerasFilasHito().get(indiceHito));
            }
            setCellFormula(row, 15, sumaProducto(filasHitos, "O", "E")); // = (O*E) + ... de la fase
            setCellFormula(row, 21, sumaProducto(filasHitos, "U", "E")); // = (U*E) + ... de la fase
        }

        // Q (ejecutado pyto) y W (prog pyto): solo en la primera fila de la tabla,
        // ponderando cada fase con su ponderacion.
        if (!grupos.primerasFilasFase().isEmpty()) {
            Row row = sheet.getRow(DATA_START_ROW);
            setCellFormula(row, 16, sumaProducto(grupos.primerasFilasFase(), "P", "C")); // = (P*C) + ... del proyecto
            setCellFormula(row, 22, sumaProducto(grupos.primerasFilasFase(), "V", "C")); // = (V*C) + ... del proyecto
        }
    }

    /** Construye "(COL1_fila*COL2_fila)+(COL1_fila*COL2_fila)..." sobre las filas indicadas. */
    private String sumaProducto(List<Integer> filas, String columnaA, String columnaB) {
        StringBuilder formula = new StringBuilder();
        for (int fila : filas) {
            if (formula.length() > 0) formula.append('+');
            formula.append('(').append(columnaA).append(fila + 1)
                    .append('*').append(columnaB).append(fila + 1).append(')');
        }
        return formula.length() > 0 ? formula.toString() : "0";
    }

    private void setCellFormula(Row row, int columnIndex, String formula) {
        if (row == null) return;
        Cell cell = row.getCell(columnIndex);
        if (cell != null) cell.setCellFormula(formula);
    }

    private void writeSummaryAndIndicators(XSSFSheet sheet, XSSFWorkbook workbook, int rowIndex, int finalRow, SheetStyles styles) {
        XSSFCellStyle greenSummaryStyle = styles.greenSummaryStyle();
        XSSFCellStyle greenHeaderStyle = styles.greenHeaderStyle();
        XSSFCellStyle textStyle = styles.textStyle();
        XSSFCellStyle dateStyle = styles.dateStyle();
        XSSFCellStyle defaultStyle = styles.defaultStyle();

        // Summary row right under table (Row finalRow + 1)
        Row summaryRow = sheet.createRow(rowIndex);
        Cell summaryY = summaryRow.createCell(24); // Col Y (24)
        summaryY.setCellFormula("COUNTIFS($Y$" + FIRST_DATA_ROW_EXCEL + ":$Y$" + finalRow + ",\"Si\",$X$" + FIRST_DATA_ROW_EXCEL + ":$X$" + finalRow + ",\"Si\")/COUNTIF($X$" + FIRST_DATA_ROW_EXCEL + ":$X$" + finalRow + ",\"Si\")");
        summaryY.setCellStyle(greenSummaryStyle);

        Cell summaryZ = summaryRow.createCell(25); // Col Z (25)
        summaryZ.setCellFormula("COUNTIFS($Z$" + FIRST_DATA_ROW_EXCEL + ":$Z$" + finalRow + ",\"Si\",$Y$" + FIRST_DATA_ROW_EXCEL + ":$Y$" + finalRow + ",\"Si\")/COUNTIF($Y$" + FIRST_DATA_ROW_EXCEL + ":$Y$" + finalRow + ",\"Si\")");
        summaryZ.setCellStyle(greenSummaryStyle);

        // INDICADORES AL CORTE summary box (Rows finalRow + 3 to finalRow + 9)
        int indStartRow = rowIndex + 2; // 0-indexed row for "INDICADORES AL CORTE"

        Row rIndHeader = sheet.createRow(indStartRow);
        for (int c = 23; c <= 25; c++) {
            Cell cell = rIndHeader.createCell(c);
            cell.setCellStyle(greenHeaderStyle);
        }
        Cell indHeaderCell = rIndHeader.getCell(23);
        indHeaderCell.setCellValue("INDICADORES AL CORTE");
        sheet.addMergedRegion(new CellRangeAddress(indStartRow, indStartRow, 23, 25));

        XSSFCellStyle lightGreenStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(226, 239, 218), new DefaultIndexedColorMap()), null);
        XSSFCellStyle lightGreenPercentStyle = createColoredStyle(workbook, new XSSFColor(new java.awt.Color(226, 239, 218), new DefaultIndexedColorMap()), "0.00%");
        XSSFFont fontBold = workbook.createFont();
        fontBold.setBold(true);
        lightGreenPercentStyle.setFont(fontBold);

        int corteRow1Based = FIRST_DATA_ROW_EXCEL; // Reference to the first data row date

        // Row 1: Fecha de corte
        Row r1 = sheet.createRow(indStartRow + 1);
        Cell r1x = r1.createCell(23); r1x.setCellValue("Fecha de corte"); r1x.setCellStyle(textStyle);
        Cell r1y = r1.createCell(24); r1y.setCellFormula("R" + corteRow1Based); r1y.setCellStyle(dateStyle);
        Cell r1z = r1.createCell(25); r1z.setCellValue("Base del cálculo"); r1z.setCellStyle(textStyle);

        int fechaCorteRow1Based = indStartRow + 2; // 1-based index of "Fecha de corte" row

        // Row 2: Programados al corte
        Row r2 = sheet.createRow(indStartRow + 2);
        Cell r2x = r2.createCell(23); r2x.setCellValue("Programados al corte"); r2x.setCellStyle(textStyle);
        Cell r2y = r2.createCell(24); r2y.setCellFormula("COUNTIFS(I" + FIRST_DATA_ROW_EXCEL + ":I" + finalRow + ",\"<=\"&Y" + fechaCorteRow1Based + ",I" + FIRST_DATA_ROW_EXCEL + ":I" + finalRow + ",\"<>\")"); r2y.setCellStyle(defaultStyle);
        Cell r2z = r2.createCell(25); r2z.setCellValue("Entregables con fecha límite menor o igual a la fecha de corte"); r2z.setCellStyle(textStyle);

        // Row 3: Entregados al corte
        Row r3 = sheet.createRow(indStartRow + 3);
        Cell r3x = r3.createCell(23); r3x.setCellValue("Entregados al corte"); r3x.setCellStyle(textStyle);
        Cell r3y = r3.createCell(24); r3y.setCellFormula("COUNTIFS(J" + FIRST_DATA_ROW_EXCEL + ":J" + finalRow + ",\"<=\"&Y" + fechaCorteRow1Based + ",J" + FIRST_DATA_ROW_EXCEL + ":J" + finalRow + ",\"<>\",L" + FIRST_DATA_ROW_EXCEL + ":L" + finalRow + ",1)"); r3y.setCellStyle(defaultStyle);
        Cell r3z = r3.createCell(25); r3z.setCellValue("Programados al corte con OK = 1"); r3z.setCellStyle(textStyle);

        int progCorteRow1Based = indStartRow + 3;
        int entCorteRow1Based = indStartRow + 4;

        // Row 4: Entregados a tiempo
        Row r4 = sheet.createRow(indStartRow + 4);
        Cell r4x = r4.createCell(23); r4x.setCellValue("Entregados a tiempo"); r4x.setCellStyle(textStyle);
        Cell r4y = r4.createCell(24); r4y.setCellFormula("SUMPRODUCT(--(J" + FIRST_DATA_ROW_EXCEL + ":J" + finalRow + "<=Y" + fechaCorteRow1Based + "),--(I" + FIRST_DATA_ROW_EXCEL + ":I" + finalRow + "<>\"\"),--(L" + FIRST_DATA_ROW_EXCEL + ":L" + finalRow + "=1),--(J" + FIRST_DATA_ROW_EXCEL + ":J" + finalRow + "<>\"\"),--(J" + FIRST_DATA_ROW_EXCEL + ":J" + finalRow + "<=I" + FIRST_DATA_ROW_EXCEL + ":I" + finalRow + "))"); r4y.setCellStyle(defaultStyle);
        Cell r4z = r4.createCell(25); r4z.setCellValue("Entregados al corte con fecha de entrega menor o igual a la fecha límite"); r4z.setCellStyle(textStyle);

        int entTiempoRow1Based = indStartRow + 5;

        // Row 5: Eficacia
        Row r5 = sheet.createRow(indStartRow + 5);
        Cell r5x = r5.createCell(23); r5x.setCellValue("Eficacia"); r5x.setCellStyle(lightGreenStyle);
        Cell r5y = r5.createCell(24); r5y.setCellFormula("MIN(1,IFERROR(Y" + entCorteRow1Based + "/Y" + progCorteRow1Based + ",0))"); r5y.setCellStyle(lightGreenPercentStyle);
        Cell r5z = r5.createCell(25); r5z.setCellValue("Entregados al corte / Programados al corte"); r5z.setCellStyle(lightGreenStyle);

        // Row 6: Eficiencia (entregados a tiempo sobre entregados al corte, igual que el Excel de referencia)
        Row r6 = sheet.createRow(indStartRow + 6);
        Cell r6x = r6.createCell(23); r6x.setCellValue("Eficiencia"); r6x.setCellStyle(lightGreenStyle);
        Cell r6y = r6.createCell(24); r6y.setCellFormula("IFERROR(Y" + entTiempoRow1Based + "/Y" + entCorteRow1Based + ",0)"); r6y.setCellStyle(lightGreenPercentStyle);
        Cell r6z = r6.createCell(25); r6z.setCellValue("Entregados a tiempo / Entregados al corte"); r6z.setCellStyle(lightGreenStyle);
    }

    private XSSFCellStyle createHeaderStyle(XSSFWorkbook workbook, XSSFColor color) {
        XSSFCellStyle style = workbook.createCellStyle();
        style.setFillForegroundColor(color);
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        XSSFFont font = workbook.createFont();
        font.setBold(true);
        font.setColor(IndexedColors.WHITE.getIndex());
        style.setFont(font);
        style.setAlignment(HorizontalAlignment.CENTER);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        setBorder(style);
        return style;
    }

    private XSSFCellStyle createPhaseStyle(XSSFWorkbook workbook, XSSFColor color) {
        XSSFCellStyle style = workbook.createCellStyle();
        style.setFillForegroundColor(color);
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setAlignment(HorizontalAlignment.CENTER);
        setBorder(style);
        return style;
    }

    private XSSFCellStyle createHitoStyle(XSSFWorkbook workbook, XSSFColor color) {
        return createPhaseStyle(workbook, color);
    }

    private XSSFCellStyle createColoredStyle(XSSFWorkbook workbook, XSSFColor color, String dataFormat) {
        XSSFCellStyle style = workbook.createCellStyle();
        style.setFillForegroundColor(color);
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setAlignment(HorizontalAlignment.CENTER);
        if (dataFormat != null) {
            XSSFDataFormat df = workbook.createDataFormat();
            style.setDataFormat(df.getFormat(dataFormat));
        }
        setBorder(style);
        return style;
    }

    private void setBorder(XSSFCellStyle style) {
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
    }

    @SuppressWarnings("java:S6218")
    private record SheetStyles(
            XSSFCellStyle headerStyle,
            XSSFCellStyle subHeaderStyle,
            XSSFCellStyle greenHeaderStyle,
            XSSFCellStyle phase1Style,
            XSSFCellStyle phase2Style,
            XSSFCellStyle phase1PercentStyle,
            XSSFCellStyle phase2PercentStyle,
            XSSFCellStyle[] hitoStyles,
            XSSFCellStyle[] hitoPercentStyles,
            XSSFCellStyle executedHitoStyle,
            XSSFCellStyle executedFaseStyle,
            XSSFCellStyle executedPytoStyle,
            XSSFCellStyle progHitoStyle,
            XSSFCellStyle progFaseStyle,
            XSSFCellStyle progPytoStyle,
            XSSFCellStyle eyeStyle,
            XSSFCellStyle eficaciaCalcStyle,
            XSSFCellStyle eficienciaCalcStyle,
            XSSFCellStyle greenSummaryStyle,
            XSSFCellStyle dateStyle,
            XSSFCellStyle percentStyle,
            XSSFCellStyle defaultStyle,
            XSSFCellStyle textStyle
    ) {}
}

