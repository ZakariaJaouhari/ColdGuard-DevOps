package com.emsi.hospital.util;

import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.springframework.http.HttpStatus.FORBIDDEN;
import static org.springframework.http.HttpStatus.UNAUTHORIZED;

public class TokenUtils {

    private static final Pattern SUB_PATTERN = Pattern.compile("\"sub\"\\s*:\\s*\"(\\d+)\"");
    private static final Pattern ROLE_PATTERN = Pattern.compile("\"role\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern EXP_PATTERN = Pattern.compile("\"exp\"\\s*:\\s*(\\d+)");
    private static final Base64.Encoder URL_ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder URL_DECODER = Base64.getUrlDecoder();

    private TokenUtils() {}

    public record Principal(Long userId, String role) {}

    public static String createToken(Long userId, String email, String role, long expiresAtMillis) {
        String payload = """
                {"sub":"%d","email":"%s","role":"%s","exp":%d}
                """.formatted(userId, escape(email), escape(role), expiresAtMillis).trim();
        String encodedPayload = URL_ENCODER.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return encodedPayload + "." + sign(encodedPayload);
    }

    public static Long extractUserId(String authHeader) {
        Principal principal = extractPrincipal(authHeader);
        return principal == null ? null : principal.userId();
    }

    public static Principal extractPrincipal(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) return null;
        try {
            String token = authHeader.substring(7).trim();
            String[] parts = token.split("\\.");
            if (parts.length != 2 || !constantTimeEquals(sign(parts[0]), parts[1])) return null;

            String json = new String(URL_DECODER.decode(parts[0]), StandardCharsets.UTF_8).trim();
            Matcher sub = SUB_PATTERN.matcher(json);
            Matcher role = ROLE_PATTERN.matcher(json);
            Matcher exp = EXP_PATTERN.matcher(json);
            if (!sub.find() || !role.find() || !exp.find()) return null;
            if (Long.parseLong(exp.group(1)) < System.currentTimeMillis()) return null;
            return new Principal(Long.parseLong(sub.group(1)), role.group(1));
        } catch (Exception e) {
            return null;
        }
    }

    public static Principal requireAuthenticated(String authHeader) {
        Principal principal = extractPrincipal(authHeader);
        if (principal == null) {
            throw new ResponseStatusException(UNAUTHORIZED, "Authentification requise");
        }
        return principal;
    }

    public static Principal requireRole(String authHeader, String role) {
        Principal principal = requireAuthenticated(authHeader);
        if (!role.equals(principal.role())) {
            throw new ResponseStatusException(FORBIDDEN, "Acces refuse");
        }
        return principal;
    }

    private static String sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return URL_ENCODER.encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Impossible de signer le token", e);
        }
    }

    private static String secret() {
        return System.getenv().getOrDefault("APP_AUTH_TOKEN_SECRET", "dev-only-change-this-secret");
    }

    private static String escape(String value) {
        return value == null ? "" : value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private static boolean constantTimeEquals(String expected, String actual) {
        byte[] left = expected.getBytes(StandardCharsets.UTF_8);
        byte[] right = actual.getBytes(StandardCharsets.UTF_8);
        if (left.length != right.length) return false;
        int result = 0;
        for (int i = 0; i < left.length; i++) {
            result |= left[i] ^ right[i];
        }
        return result == 0;
    }
}
