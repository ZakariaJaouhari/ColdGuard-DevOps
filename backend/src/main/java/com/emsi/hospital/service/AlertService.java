package com.emsi.hospital.service;

import com.emsi.hospital.dto.AlertResponse;
import com.emsi.hospital.model.Alert;
import com.emsi.hospital.model.AlertStatus;
import com.emsi.hospital.repository.AlertRepository;
import com.emsi.hospital.repository.AppUserRepository;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class AlertService {

    private final AlertRepository alertRepository;
    private final AppUserRepository userRepository;
    private final SimpMessagingTemplate messagingTemplate;

    public AlertService(AlertRepository alertRepository, AppUserRepository userRepository, SimpMessagingTemplate messagingTemplate) {
        this.alertRepository = alertRepository;
        this.userRepository = userRepository;
        this.messagingTemplate = messagingTemplate;
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAlerts(Boolean resolved) {
        List<Alert> alerts = resolved == null
                ? alertRepository.findAllByOrderByCreatedAtDesc()
                : alertRepository.findByResolvedOrderByCreatedAtDesc(resolved);
        return alerts.stream().map(HospitalMapping::toAlertResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAlertsForDevices(Boolean resolved, List<String> deviceIds) {
        if (deviceIds == null || deviceIds.isEmpty()) return List.of();
        List<Alert> alerts = resolved == null
                ? alertRepository.findByDeviceIdInOrderByCreatedAtDesc(deviceIds)
                : alertRepository.findByDeviceIdInAndResolvedOrderByCreatedAtDesc(deviceIds, resolved);
        return alerts.stream().map(HospitalMapping::toAlertResponse).toList();
    }

    @Transactional
    public AlertResponse startIntervention(Long id, Long userId) {
        Alert alert = alertRepository.findById(id).orElseThrow();
        alert.setStatus(AlertStatus.IN_PROGRESS);
        alert.setAssignedAt(Instant.now());
        if (userId != null) {
            userRepository.findById(userId).ifPresent(alert::setAssignedTo);
        }
        AlertResponse response = HospitalMapping.toAlertResponse(alertRepository.save(alert));
        messagingTemplate.convertAndSend("/topic/alerts", response);
        return response;
    }

    @Transactional
    public AlertResponse resolve(Long id, Long userId, String note) {
        Alert alert = alertRepository.findById(id).orElseThrow();
        if (userId != null) {
            userRepository.findById(userId).ifPresent(alert::setResolvedBy);
        }
        alert.setStatus(AlertStatus.RESOLVED);
        alert.setResolved(true);
        alert.setResolvedAt(Instant.now());
        alert.setResolutionNote(note);
        AlertResponse response = HospitalMapping.toAlertResponse(alertRepository.save(alert));
        messagingTemplate.convertAndSend("/topic/alerts", response);
        return response;
    }
}
