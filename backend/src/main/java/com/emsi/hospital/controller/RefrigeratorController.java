package com.emsi.hospital.controller;

import com.emsi.hospital.dto.ReadingResponse;
import com.emsi.hospital.dto.RefrigeratorResponse;
import com.emsi.hospital.dto.TelemetryMessage;
import com.emsi.hospital.dto.UpdateFridgeLocationRequest;
import com.emsi.hospital.dto.UpdateFridgeRequest;
import com.emsi.hospital.model.AppUser;
import com.emsi.hospital.model.Refrigerator;
import com.emsi.hospital.repository.AppUserRepository;
import com.emsi.hospital.service.TelemetryService;
import com.emsi.hospital.util.TokenUtils;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.springframework.http.HttpStatus.FORBIDDEN;

@RestController
@RequestMapping("/api")
public class RefrigeratorController {

    private final TelemetryService telemetryService;
    private final AppUserRepository userRepository;

    public RefrigeratorController(TelemetryService telemetryService, AppUserRepository userRepository) {
        this.telemetryService = telemetryService;
        this.userRepository = userRepository;
    }

    @GetMapping("/fridges")
    public List<RefrigeratorResponse> getRefrigerators(
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireAuthenticated(auth);
        List<String> assigned = getTechnicianFridgeIds(auth);
        if (assigned != null) return telemetryService.getRefrigeratorsForDeviceIds(assigned);
        return telemetryService.getRefrigerators();
    }

    @GetMapping("/fridges/{deviceId}")
    public RefrigeratorResponse getRefrigerator(
            @PathVariable String deviceId,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        ensureCanAccessDevice(auth, deviceId);
        return telemetryService.getRefrigerator(deviceId);
    }

    @GetMapping("/fridges/{deviceId}/readings")
    public List<ReadingResponse> getReadings(
            @PathVariable String deviceId,
            @RequestParam(defaultValue = "80") int limit,
            @RequestHeader(value = "Authorization", required = false) String auth
    ) {
        ensureCanAccessDevice(auth, deviceId);
        return telemetryService.getReadings(deviceId, limit);
    }

    @GetMapping("/readings/latest")
    public List<ReadingResponse> getLatestReadings(
            @RequestParam(defaultValue = "50") int limit,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return telemetryService.getLatestReadings(limit);
    }

    @PutMapping("/fridges/{deviceId}")
    public RefrigeratorResponse updateFridge(
            @PathVariable String deviceId,
            @RequestBody UpdateFridgeRequest req,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return telemetryService.updateFridge(deviceId, req);
    }

    @PatchMapping("/fridges/{deviceId}/location")
    public RefrigeratorResponse updateLocation(
            @PathVariable String deviceId,
            @RequestBody UpdateFridgeLocationRequest req,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return telemetryService.updateLocation(deviceId, req);
    }

    @PostMapping("/readings/simulate")
    public ReadingResponse simulateReading(
            @Valid @RequestBody TelemetryMessage message,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return telemetryService.ingest(message, "manual-rest-simulation");
    }

    private List<String> getTechnicianFridgeIds(String auth) {
        Long userId = TokenUtils.extractUserId(auth);
        if (userId == null) return null;
        AppUser user = userRepository.findById(userId).orElse(null);
        if (user == null || !"technician".equals(user.getRole())) return null;
        List<String> assigned = user.getAssignedFridges().stream().map(Refrigerator::getDeviceId).toList();
        return assigned.isEmpty() ? null : assigned;
    }

    private void ensureCanAccessDevice(String auth, String deviceId) {
        TokenUtils.Principal principal = TokenUtils.requireAuthenticated(auth);
        if (!"technician".equals(principal.role())) return;

        AppUser user = userRepository.findById(principal.userId()).orElse(null);
        if (user != null && user.getAssignedFridges().isEmpty()) {
            return;
        }
        boolean assigned = user != null && user.getAssignedFridges().stream()
                .map(Refrigerator::getDeviceId)
                .anyMatch(deviceId::equals);
        if (!assigned) {
            throw new ResponseStatusException(FORBIDDEN, "Refrigerateur non assigne");
        }
    }
}
