package com.proyecta.api_gestion.dto.proyecto;

public record EvidenciaCompletitudBorradorDTO(
        String fileKey,
        String nombreOriginal,
        long tamanoBytes
) {}
