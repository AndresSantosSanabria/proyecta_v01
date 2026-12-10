package com.proyecta.api_gestion.service.impl;

import com.proyecta.api_gestion.application.port.out.persistence.ProyectoRepositoryPort;
import com.proyecta.api_gestion.domain.exception.BadRequestException;
import com.proyecta.api_gestion.domain.exception.ResourceNotFoundException;
import com.proyecta.api_gestion.service.interfaces.IStorageProvider;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class CompletitudBorradorEvidenceStorageService {

    private static final long MAX_SIZE_BYTES = 40L * 1024L * 1024L;
    private static final Pattern PROJECT_ID = Pattern.compile("[A-Za-z0-9_-]{1,100}");
    private static final Pattern FILE_KEY = Pattern.compile("\\d{1,6}-\\d{1,6}-\\d{1,6}");

    private final IStorageProvider storageProvider;
    private final ProyectoRepositoryPort proyectoRepositoryPort;

    public CompletitudBorradorEvidenceStorageService(
            IStorageProvider storageProvider,
            ProyectoRepositoryPort proyectoRepositoryPort) {
        this.storageProvider = storageProvider;
        this.proyectoRepositoryPort = proyectoRepositoryPort;
    }

    public void guardar(String proyectoId, String fileKey, MultipartFile evidencia) {
        final String proyectoNormalizado = normalizarProyectoId(proyectoId);
        validarFileKey(fileKey);
        proyectoRepositoryPort.findById(proyectoNormalizado)
                .orElseThrow(() -> new ResourceNotFoundException("Proyecto no encontrado: " + proyectoNormalizado));

        storageProvider.validateFile(evidencia, MAX_SIZE_BYTES, Set.of("application/pdf"));
        validarPdfReal(evidencia);
        try {
            storageProvider.storeBytes(evidencia.getBytes(), directorio(proyectoNormalizado), nombreAlmacenado(fileKey) + ".pdf");
        } catch (IOException ex) {
            throw new BadRequestException("No fue posible almacenar el archivo PDF cargado.");
        }
    }

    public Resource obtener(String proyectoId, String fileKey) {
        final String proyectoNormalizado = normalizarProyectoId(proyectoId);
        validarFileKey(fileKey);
        proyectoRepositoryPort.findById(proyectoNormalizado)
                .orElseThrow(() -> new ResourceNotFoundException("Proyecto no encontrado: " + proyectoNormalizado));
        return storageProvider.loadFileAsResource(directorio(proyectoNormalizado), nombreAlmacenado(fileKey) + ".pdf");
    }

    public void eliminar(String proyectoId, String fileKey) {
        proyectoId = normalizarProyectoId(proyectoId);
        validarFileKey(fileKey);
        storageProvider.deleteFile(directorio(proyectoId), nombreAlmacenado(fileKey) + ".pdf");
    }

    private String directorio(String proyectoId) {
        return "completitud-borrador/" + proyectoId;
    }

    private String nombreAlmacenado(String fileKey) {
        return "evidencia_" + fileKey;
    }

    private String normalizarProyectoId(String proyectoId) {
        String normalized = proyectoId == null ? null : proyectoId.trim().toUpperCase(Locale.ROOT);
        if (normalized == null || !PROJECT_ID.matcher(normalized).matches()) {
            throw new BadRequestException("Identificador de proyecto invalido.");
        }
        return normalized;
    }

    private void validarFileKey(String fileKey) {
        if (fileKey == null || !FILE_KEY.matcher(fileKey).matches()) {
            throw new BadRequestException("Identificador de evidencia de borrador invalido.");
        }
    }

    private void validarPdfReal(MultipartFile evidencia) {
        try (var input = evidencia.getInputStream()) {
            byte[] header = input.readNBytes(5);
            if (!new String(header, StandardCharsets.US_ASCII).startsWith("%PDF-")) {
                throw new BadRequestException("El archivo cargado no es un PDF valido.");
            }
        } catch (IOException ex) {
            throw new BadRequestException("No fue posible validar el archivo PDF cargado.");
        }
    }
}
