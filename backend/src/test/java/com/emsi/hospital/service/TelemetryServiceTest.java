package com.emsi.hospital.service;

import com.emsi.hospital.dto.TelemetryMessage;
import com.emsi.hospital.model.*;
import com.emsi.hospital.repository.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class TelemetryServiceTest {
    private final RefrigeratorRepository fridges = mock(RefrigeratorRepository.class);
    private final SensorReadingRepository readings = mock(SensorReadingRepository.class);
    private final AlertRepository alerts = mock(AlertRepository.class);
    private final SimpMessagingTemplate events = mock(SimpMessagingTemplate.class);
    private final TelemetryService service = new TelemetryService(fridges, readings, alerts, events);

    @ParameterizedTest
    @CsvSource({"-0.1,CRITICAL", "0,WARNING", "2,OK", "8,OK", "10,WARNING", "10.1,CRITICAL"})
    void classifiesTemperatureAndPublishesReading(double temperature, String status) {
        var fridge = new Refrigerator();
        fridge.setDeviceId("A");
        fridge.setMinTemperature(2);
        fridge.setMaxTemperature(8);
        when(fridges.findByDeviceId("A")).thenReturn(Optional.of(fridge));
        when(fridges.save(any())).thenReturn(fridge);
        when(readings.save(any())).thenAnswer(call -> call.getArgument(0));
        when(alerts.save(any())).thenAnswer(call -> call.getArgument(0));

        var message = new TelemetryMessage();
        message.setDeviceId("A");
        message.setHumidity(55.0);
        message.setTemperature(temperature);
        message.setTimestamp("2026-01-01T12:00:00Z");
        var saved = service.ingest(message, "test");
        assertEquals(status, fridge.getStatus());
        assertEquals(Instant.parse(message.getTimestamp()), saved.recordedAt());
        verify(events).convertAndSend("/topic/readings", saved);
        if ("OK".equals(status)) {
            verify(alerts, never()).save(any());
        } else {
            verify(alerts).save(argThat(alert -> "TEMPERATURE".equals(alert.getType())
                    && status.equals(alert.getSeverity()) && !alert.isResolved()));
        }
    }

    @Test
    void historyIsChronologicalAndLimitedToFiveHundred() {
        var first = new SensorReading();
        first.setTemperature(3.0);
        var last = new SensorReading();
        last.setTemperature(5.0);
        when(readings.findByDeviceIdOrderByRecordedAtDesc(eq("A"), any()))
                .thenReturn(new ArrayList<>(List.of(last, first)));
        var result = service.getReadings("A", 750);
        assertEquals(3.0, result.get(0).temperature());
        assertEquals(5.0, result.get(1).temperature());
        verify(readings).findByDeviceIdOrderByRecordedAtDesc(eq("A"), argThat(p -> p.getPageSize() == 500));
    }
}
