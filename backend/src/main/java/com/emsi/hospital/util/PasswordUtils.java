package com.emsi.hospital.util;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.SecureRandom;
import java.security.spec.KeySpec;
import java.util.Base64;

public class PasswordUtils {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int ITERATIONS = 120_000;
    private static final int KEY_LENGTH = 256;
    private static final String PREFIX = "pbkdf2";

    private PasswordUtils() {}

    public static String hash(String password) {
        try {
            byte[] salt = new byte[16];
            RANDOM.nextBytes(salt);
            byte[] hash = pbkdf2(password, salt);
            return String.join("$",
                    PREFIX,
                    String.valueOf(ITERATIONS),
                    Base64.getEncoder().encodeToString(salt),
                    Base64.getEncoder().encodeToString(hash)
            );
        } catch (Exception e) {
            throw new IllegalStateException("Impossible de securiser le mot de passe", e);
        }
    }

    public static boolean matches(String rawPassword, String storedPassword) {
        if (storedPassword == null) return false;
        if (!storedPassword.startsWith(PREFIX + "$")) {
            return storedPassword.equals(rawPassword);
        }
        try {
            String[] parts = storedPassword.split("\\$");
            if (parts.length != 4) return false;
            byte[] salt = Base64.getDecoder().decode(parts[2]);
            byte[] expected = Base64.getDecoder().decode(parts[3]);
            byte[] actual = pbkdf2(rawPassword, salt, Integer.parseInt(parts[1]));
            return constantTimeEquals(expected, actual);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean needsUpgrade(String storedPassword) {
        return storedPassword == null || !storedPassword.startsWith(PREFIX + "$");
    }

    private static byte[] pbkdf2(String password, byte[] salt) throws Exception {
        return pbkdf2(password, salt, ITERATIONS);
    }

    private static byte[] pbkdf2(String password, byte[] salt, int iterations) throws Exception {
        KeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, KEY_LENGTH);
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    }

    private static boolean constantTimeEquals(byte[] expected, byte[] actual) {
        if (expected.length != actual.length) return false;
        int result = 0;
        for (int i = 0; i < expected.length; i++) {
            result |= expected[i] ^ actual[i];
        }
        return result == 0;
    }
}
