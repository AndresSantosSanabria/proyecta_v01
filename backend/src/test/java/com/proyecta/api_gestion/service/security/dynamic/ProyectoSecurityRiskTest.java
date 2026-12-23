package com.proyecta.api_gestion.service.security.dynamic;

import com.proyecta.api_gestion.application.port.out.persistence.ProyectoRepositoryPort;
import com.proyecta.api_gestion.application.port.out.persistence.security.SeguridadUsuarioProyectoRepositoryPort;
import com.proyecta.api_gestion.application.port.out.persistence.security.SeguridadUsuarioRepositoryPort;
import com.proyecta.api_gestion.domain.exception.ForbiddenException;
import com.proyecta.api_gestion.domain.model.Proyecto;
import com.proyecta.api_gestion.service.security.LocalUserAuthorizationService;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProyectoSecurityRiskTest {
    @Test
    void permiteDirectorAsignadoYDeniegaGestorYDirectorSinAcceso() {
        KeycloakIdentityExtractor identidad = mock(KeycloakIdentityExtractor.class);
        SecurityCatalogCacheService cache = mock(SecurityCatalogCacheService.class);
        LocalUserAuthorizationService local = mock(LocalUserAuthorizationService.class);
        PermisoUsuarioService permisos = mock(PermisoUsuarioService.class);
        SeguridadUsuarioRepositoryPort usuarios = mock(SeguridadUsuarioRepositoryPort.class);
        SeguridadUsuarioProyectoRepositoryPort asignaciones = mock(SeguridadUsuarioProyectoRepositoryPort.class);
        ProyectoRepositoryPort proyectos = mock(ProyectoRepositoryPort.class);
        ProyectoSecurity seguridad = new ProyectoSecurity(identidad, cache, local, permisos, usuarios, asignaciones, proyectos);
        var director = new UsernamePasswordAuthenticationToken("director", "", List.of(new SimpleGrantedAuthority("ROLE_DIRECTOR_PROYECTO")));
        var gestor = new UsernamePasswordAuthenticationToken("gestor", "", List.of(new SimpleGrantedAuthority("ROLE_GESTOR_PROYECTOS")));
        when(identidad.resolveUsername(director)).thenReturn("director");
        when(identidad.resolveUsername(gestor)).thenReturn("gestor");
        when(usuarios.findByUsernameIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(cache.isAssignedToProject("director", "P1")).thenReturn(true);
        when(proyectos.findById("P1")).thenReturn(Optional.of(new Proyecto()));
        when(permisos.getEffectivePermissions("director")).thenReturn(Set.of());
        assertTrue(seguridad.canCreateRisk("P1", director));
        assertThrows(ForbiddenException.class, () -> seguridad.canCreateRisk("P1", gestor));
        assertThrows(ForbiddenException.class, () -> seguridad.canCreateRisk("P2", director));
    }
}
