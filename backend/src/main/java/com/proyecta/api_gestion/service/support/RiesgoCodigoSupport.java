package com.proyecta.api_gestion.service.support;

import com.proyecta.api_gestion.domain.model.Riesgo;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Numeracion de codigos de riesgo: cada proyecto es independiente, por lo que el
 * codigo se calcula sobre los riesgos del proyecto (R01, R02, ...) y nunca sobre
 * el identificador global de la tabla.
 */
public final class RiesgoCodigoSupport {

    private static final Pattern PREFIJO_NUMERICO = Pattern.compile("^R(\\d+)$");

    private RiesgoCodigoSupport() {
    }

    public static String codigoPorProyecto(List<Riesgo> riesgosDelProyecto) {
        int consecutivo = 1;
        if (riesgosDelProyecto != null) {
            for (Riesgo riesgo : riesgosDelProyecto) {
                consecutivo = Math.max(consecutivo, ultimoNumero(riesgo.getCodigo()) + 1);
            }
        }
        return "R" + String.format("%02d", consecutivo);
    }

    public static String codigoConsecutivo(int numero) {
        return "R" + String.format("%02d", numero);
    }

    private static int ultimoNumero(String codigo) {
        if (codigo == null) {
            return 0;
        }
        Matcher matcher = PREFIJO_NUMERICO.matcher(codigo.trim().toUpperCase());
        if (!matcher.matches()) {
            return 0;
        }
        try {
            return Integer.parseInt(matcher.group(1));
        } catch (NumberFormatException ex) {
            return 0;
        }
    }
}
