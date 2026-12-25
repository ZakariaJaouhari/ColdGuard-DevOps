package com.emsi.hospital;

import com.emsi.hospital.service.MqttSubscriber;
import com.emsi.hospital.service.TelemetryService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.*;

class MqttIsolationTest {
    @Test
    void onlyAcceptsTheConfiguredStageAndDevice() {
        var telemetry = mock(TelemetryService.class);
        var subscriber = new MqttSubscriber(telemetry, new ObjectMapper(), "tcp://localhost:1883",
                "test", "", "", "hospital/recette/fridges/+/telemetry", 10, 30);
        var message = new MqttMessage("""
                {"deviceId":"FRIDGE-001","temperature":4.2}
                """.getBytes(StandardCharsets.UTF_8));
        subscriber.messageArrived("hospital/prod/fridges/FRIDGE-001/telemetry", message);
        subscriber.messageArrived("hospital/recette/fridges/FRIDGE-002/telemetry", message);
        verifyNoInteractions(telemetry);
        String validTopic = "hospital/recette/fridges/FRIDGE-001/telemetry";
        subscriber.messageArrived(validTopic, message);
        verify(telemetry).ingest(any(), eq(validTopic));
    }
}
