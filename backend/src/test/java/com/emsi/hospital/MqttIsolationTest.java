package com.emsi.hospital;

import com.emsi.hospital.service.MqttSubscriber;
import com.emsi.hospital.service.TelemetryService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.mockito.Mockito.*;

class MqttIsolationTest {
    private final TelemetryService telemetry = mock(TelemetryService.class);
    private final MqttSubscriber subscriber = new MqttSubscriber(telemetry, new ObjectMapper(), "tcp://localhost:1883",
                "test", "", "", "hospital/recette/fridges/+/telemetry", 10, 30);

    @ParameterizedTest
    @ValueSource(strings = {
            "{", "null", "{}",
            "{\"deviceId\":\"FRIDGE-001\",\"temperature\":4.2}",
            "{\"deviceId\":\"FRIDGE-001\",\"humidity\":55}",
            "{\"deviceId\":\"FRIDGE-001\",\"humidity\":55,\"temperature\":\"invalid\"}"
    })
    void ignoresMalformedOrIncompleteReadings(String payload) {
        subscriber.messageArrived("hospital/recette/fridges/FRIDGE-001/telemetry",
                new MqttMessage(payload.getBytes(StandardCharsets.UTF_8)));
        verifyNoInteractions(telemetry);
    }

    @Test
    void onlyAcceptsTheConfiguredStageAndDevice() {
        var message = new MqttMessage("""
                {"deviceId":"FRIDGE-001","temperature":4.2,"humidity":55,"doorOpen":true}
                """.getBytes(StandardCharsets.UTF_8));
        subscriber.messageArrived("hospital/prod/fridges/FRIDGE-001/telemetry", message);
        subscriber.messageArrived("hospital/recette/fridges/FRIDGE-002/telemetry", message);
        verifyNoInteractions(telemetry);
        String validTopic = "hospital/recette/fridges/FRIDGE-001/telemetry";
        subscriber.messageArrived(validTopic, message);
        verify(telemetry).ingest(argThat(m -> m.getTemperature() == 4.2
                && m.getHumidity() == 55 && m.getDoorOpen()), eq(validTopic));
    }
}
