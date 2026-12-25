package com.emsi.hospital.config;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration
public class EnvironmentConfig {
    // Check resolved overrides before Hibernate or the subscriber can touch data.
    @Bean
    static BeanFactoryPostProcessor validateEnvironment(Environment env) {
        return factory -> validate(env);
    }

    static void validate(Environment env) {
        var stages = List.of("dev", "recette", "prod").stream()
                .filter(stage -> env.matchesProfiles(stage)).toList();
        if (stages.size() != 1 || !stages.get(0).equals(env.getProperty("app.stage"))) {
            throw new IllegalStateException("Activer un seul environnement : dev, recette ou prod");
        }
        String stage = stages.get(0);
        String url = env.getRequiredProperty("spring.datasource.url");
        if (!(stage.equals("dev") && url.startsWith("jdbc:h2:mem:"))) {
            if (!url.startsWith("jdbc:mysql://")) {
                throw new IllegalStateException("URL MySQL attendue");
            }
            String path = URI.create(url.substring(5)).getPath();
            boolean legacyDev = stage.equals("dev") && "/hospital_fridge_db".equals(path);
            if (!legacyDev && (path == null || !path.matches("/[a-zA-Z0-9_]+_" + stage))) {
                throw new IllegalStateException("Base incompatible avec le profil " + stage);
            }
        }
        String topic = env.getRequiredProperty("mqtt.topic");
        if (!topic.matches("[a-zA-Z0-9_-]+/" + stage + "/fridges/\\+/telemetry")) {
            throw new IllegalStateException("Topic MQTT incompatible avec le profil " + stage);
        }
    }

    static String[] origins(String value) {
        return Arrays.stream(value.split(",", -1)).map(String::trim).distinct().map(origin -> {
            URI uri = URI.create(origin);
            if (uri.getHost() == null || !List.of("http", "https").contains(uri.getScheme())
                    || uri.getUserInfo() != null || !uri.getPath().isEmpty()
                    || uri.getQuery() != null || uri.getFragment() != null) {
                throw new IllegalArgumentException("Origine CORS invalide");
            }
            return origin;
        }).toArray(String[]::new);
    }
}
