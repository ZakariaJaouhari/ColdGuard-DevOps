package com.emsi.hospital.config;

import java.util.HashSet;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class EnvironmentConfigTest {
    private MockEnvironment load(String profile) {
        var env = new MockEnvironment().withProperty("MYSQL_HOST", "db.example.org");
        if (!profile.isBlank()) env.setProperty("spring.profiles.active", profile);
        try (var context = new GenericApplicationContext()) {
            context.setEnvironment(env);
            new ConfigDataApplicationContextInitializer().initialize(context);
        }
        return env;
    }

    @Test
    void defaultAndLegacyProfilesUseDevelopmentOnly() {
        for (String profile : new String[]{"", "mysql"}) {
            var env = load(profile);
            EnvironmentConfig.validate(env);
            assertEquals("dev", env.getProperty("app.stage"));
        }
    }

    @Test
    void profilesKeepSeparateDatabasesAndSubscriptions() {
        var databases = new HashSet<String>();
        var topics = new HashSet<String>();
        var clients = new HashSet<String>();
        for (String stage : new String[]{"dev", "recette", "prod"}) {
            var env = load(stage);
            EnvironmentConfig.validate(env);
            String url = env.getRequiredProperty("spring.datasource.url");
            assertTrue(databases.add(url.split("[?]")[0]));
            assertTrue(topics.add(env.getRequiredProperty("mqtt.topic")));
            assertTrue(clients.add(env.getRequiredProperty("mqtt.client-id")));
            assertEquals("hospital/" + stage + "/fridges/+/telemetry", env.getProperty("mqtt.topic"));
            assertEquals("dev".equals(stage) ? "update" : "validate", env.getProperty("spring.jpa.hibernate.ddl-auto"));
        }
    }

    @Test
    void rejectsCrossEnvironmentOverrides() {
        assertThrows(IllegalStateException.class, () -> EnvironmentConfig.validate(
                load("prod").withProperty("MYSQL_DATABASE", "hospital_fridge_db")));
        assertThrows(IllegalStateException.class, () -> EnvironmentConfig.validate(
                load("recette").withProperty("mqtt.topic", "hospital/prod/fridges/+/telemetry")));
        assertThrows(IllegalStateException.class, () -> EnvironmentConfig.validate(load("dev,prod")));
    }

    @Test
    void originsAreExplicit() {
        assertArrayEquals(new String[]{"https://app.example.org", "http://localhost:5173"},
                EnvironmentConfig.origins("https://app.example.org, http://localhost:5173"));
        assertThrows(IllegalArgumentException.class, () -> EnvironmentConfig.origins("*"));
        assertThrows(IllegalArgumentException.class, () -> EnvironmentConfig.origins("https://app.example.org/path"));
    }
}
