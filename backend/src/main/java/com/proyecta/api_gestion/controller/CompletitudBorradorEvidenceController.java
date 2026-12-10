package com.proyecta.api_gestion.controller;

import com.proyecta.api_gestion.dto.common.ApiResponse;
import com.proyecta.api_gestion.dto.proyecto.EvidenciaCompletitudBorradorDTO;
import com.proyecta.api_gestion.service.impl.CompletitudBorradorEvidenceStorageService;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/proyectos/{id}/completitud-borrador/evidencias")
@PreAuthorize("@localUserAuthorization.hasBaseAccess(authentication)")
public class CompletitudBorradorEvidenceController {

    private final CompletitudBorradorEvidenceStorageService evidenceStorageService;

    public CompletitudBorradorEvidenceController(
            CompletitudBorradorEvidenceStorageService evidenceStorageService) {
        this.evidenceStorageService = evidenceStorageService;
    }

    @PostMapping(value = "/{fileKey}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@proyectoSecurity.canCompleteInitialRegistration(#id, authentication)")
    public ResponseEntity<ApiResponse<EvidenciaCompletitudBorradorDTO>> guardar(
            @PathVariable String id,
            @PathVariable String fileKey,
            @RequestPart("evidencia") MultipartFile evidencia) {
        evidenceStorageService.guardar(id, fileKey, evidencia);
        return ResponseEntity.ok(ApiResponse.success(
                new EvidenciaCompletitudBorradorDTO(fileKey, evidencia.getOriginalFilename(), evidencia.getSize()),
                "Evidencia del borrador guardada"));
    }

    @GetMapping(value = "/{fileKey}", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("@proyectoSecurity.canCompleteInitialRegistration(#id, authentication) or @proyectoSecurity.canAccessOperational('EVIDENCIA:CARGAR', #id, authentication)")
    public ResponseEntity<Resource> obtener(@PathVariable String id, @PathVariable String fileKey) {
        Resource resource = evidenceStorageService.obtener(id, fileKey);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"soporte-retroactivo.pdf\"")
                .contentType(MediaType.APPLICATION_PDF)
                .body(resource);
    }

    @DeleteMapping("/{fileKey}")
    @PreAuthorize("@proyectoSecurity.canCompleteInitialRegistration(#id, authentication) or @proyectoSecurity.canAccessOperational('EVIDENCIA:CARGAR', #id, authentication)")
    public ResponseEntity<Void> eliminar(@PathVariable String id, @PathVariable String fileKey) {
        evidenceStorageService.eliminar(id, fileKey);
        return ResponseEntity.noContent().build();
    }
}
