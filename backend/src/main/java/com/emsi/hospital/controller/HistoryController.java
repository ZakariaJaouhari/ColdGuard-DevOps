package com.emsi.hospital.controller;

import com.emsi.hospital.dto.ReadingResponse;
import com.emsi.hospital.model.AppUser;
import com.emsi.hospital.model.Refrigerator;
import com.emsi.hospital.repository.AppUserRepository;
import com.emsi.hospital.service.TelemetryService;
import com.emsi.hospital.util.TokenUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

import static org.springframework.http.HttpStatus.FORBIDDEN;

@RestController
@RequestMapping("/api/history")
public class HistoryController {

    private final TelemetryService telemetryService;
    private final AppUserRepository userRepository;

    public HistoryController(TelemetryService telemetryService, AppUserRepository userRepository) {
        this.telemetryService = telemetryService;
        this.userRepository = userRepository;
    }

    @GetMapping
    public List<ReadingResponse> getHistory(
            @RequestParam(required = false) String deviceId,
            @RequestParam(required = false) String from,
            @RequestParam(defaultValue = "200") int limit,
            @RequestHeader(value = "Authorization", required = false) String auth
    ) {
        TokenUtils.Principal principal = TokenUtils.requireAuthenticated(auth);
        ensureHistoryAccess(principal, deviceId);
        if (from != null && !from.isBlank()) {
            return telemetryService.getHistoryFrom(deviceId, Instant.parse(from));
        }
        return telemetryService.getHistory(deviceId, limit);
    }

    private void ensureHistoryAccess(TokenUtils.Principal principal, String deviceId) {
        if (!"controleur".equals(principal.role())) return;
        if (deviceId == null || deviceId.isBlank()) {
            return;
        }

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
