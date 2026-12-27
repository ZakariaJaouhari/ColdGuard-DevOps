package com.emsi.hospital.bootstrap;

import com.emsi.hospital.dto.TelemetryMessage;
import com.emsi.hospital.model.AppUser;
import com.emsi.hospital.util.PasswordUtils;
import com.emsi.hospital.model.Refrigerator;
import com.emsi.hospital.repository.AppUserRepository;
import com.emsi.hospital.repository.RefrigeratorRepository;
import com.emsi.hospital.service.TelemetryService;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import org.springframework.context.annotation.Profile;

import java.util.ArrayList;
import java.util.List;

@Component
@Profile("dev")
public class DataSeeder implements CommandLineRunner {

    private final RefrigeratorRepository refrigeratorRepository;
    private final AppUserRepository userRepository;
    private final TelemetryService telemetryService;

    public DataSeeder(
            RefrigeratorRepository refrigeratorRepository,
            AppUserRepository userRepository,
            TelemetryService telemetryService
    ) {
        this.refrigeratorRepository = refrigeratorRepository;
        this.userRepository = userRepository;
        this.telemetryService = telemetryService;
    }

    @Override
    public void run(String... args) {
        seedUser("admin@hospital.com", "admin123", "Admin EMSI", "admin");
        seedUser("controleur@hospital.com", "tech123", "Contrôleur Bloc A", "controleur");

        List<TelemetryMessage> seedReadings = List.of(
                message("FRIDGE-001", 4.2, 57.0, 96),
                message("FRIDGE-002", 7.4, 60.0, 88),
                message("FRIDGE-003", 9.1, 64.5, 77),
                message("FRIDGE-004", 3.6, 53.0, 91),
                message("FRIDGE-005", 5.8, 58.0, 84)
        );
        seedReadings.stream()
                .filter(message -> refrigeratorRepository.findByDeviceId(message.getDeviceId()).isEmpty())
                .forEach(message -> telemetryService.ingest(message, "seed"));

        assignDefaultControleurFridges();
    }

    private TelemetryMessage message(String deviceId, double temperature, double humidity, int battery) {
        TelemetryMessage message = new TelemetryMessage();
        message.setDeviceId(deviceId);
        message.setTemperature(temperature);
        message.setHumidity(humidity);
        message.setBattery(battery);
        return message;
    }

    private void seedUser(String email, String password, String name, String role) {
        if (userRepository.existsByEmailIgnoreCase(email)) {
            return;
        }

        AppUser user = new AppUser();
        user.setEmail(email);
        user.setPassword(PasswordUtils.hash(password));
        user.setName(name);
        user.setRole(role);
        userRepository.save(user);
    }

    private void assignDefaultControleurFridges() {
        AppUser controleur = userRepository.findByEmailIgnoreCase("controleur@hospital.com").orElse(null);
        if (controleur == null || !controleur.getAssignedFridges().isEmpty()) {
            return;
        }

        List<Refrigerator> fridges = refrigeratorRepository.findAll();
        if (!fridges.isEmpty()) {
            controleur.setAssignedFridges(new ArrayList<>(fridges));
            userRepository.save(controleur);
        }
    }
}
