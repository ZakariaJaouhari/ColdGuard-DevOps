package com.emsi.hospital.service;

import com.emsi.hospital.model.Alert;
import com.emsi.hospital.model.AppUser;
import com.emsi.hospital.repository.AlertRepository;
import com.emsi.hospital.repository.AppUserRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AlertServiceTest {
    private final AlertRepository alerts = mock(AlertRepository.class);
    private final AppUserRepository users = mock(AppUserRepository.class);
    private final SimpMessagingTemplate events = mock(SimpMessagingTemplate.class);
    private final AlertService service = new AlertService(alerts, users, events);

    @Test
    void interventionRecordsOperatorAndResolutionAndBroadcastsBothSteps() {
        var alert = new Alert();
        var operator = new AppUser();
        operator.setName("Opérateur");
        when(users.findById(3L)).thenReturn(Optional.of(operator));
        when(alerts.findById(9L)).thenReturn(Optional.of(alert));
        when(alerts.save(alert)).thenReturn(alert);
        var started = service.startIntervention(9L, 3L);
        assertEquals("IN_PROGRESS", started.status());
        assertEquals(operator.getName(), started.assignedToName());
        assertNotNull(started.assignedAt());
        assertFalse(started.resolved());
        var resolved = service.resolve(9L, 3L, "Sonde remplacée");
        assertTrue(resolved.resolved());
        assertNotNull(resolved.resolvedAt());
        assertEquals("RESOLVED", resolved.status());
        assertEquals("Sonde remplacée", resolved.resolutionNote());
        assertEquals(operator.getName(), resolved.resolvedByName());
        verify(events).convertAndSend("/topic/alerts", started);
        verify(events).convertAndSend("/topic/alerts", resolved);
    }

    @Test
    void emptyAssignmentNeverReturnsGlobalAlerts() {
        assertTrue(service.getAlertsForDevices(false, List.of()).isEmpty());
        verifyNoInteractions(alerts);
    }
}
