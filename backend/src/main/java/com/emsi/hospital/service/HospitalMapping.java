package com.emsi.hospital.service;

import com.emsi.hospital.dto.AlertResponse;
import com.emsi.hospital.dto.ReadingResponse;
import com.emsi.hospital.dto.RefrigeratorResponse;
import com.emsi.hospital.model.Alert;
import com.emsi.hospital.model.Refrigerator;
import com.emsi.hospital.model.SensorReading;

final class HospitalMapping {

    private HospitalMapping() {
    }

    static RefrigeratorResponse toRefrigeratorResponse(Refrigerator refrigerator) {
        return new RefrigeratorResponse(
                refrigerator.getId(),
                refrigerator.getDeviceId(),
                refrigerator.getLabel(),
                refrigerator.getLocation(),
                refrigerator.getMinTemperature(),
                refrigerator.getMaxTemperature(),
                refrigerator.getLastTemperature(),
                refrigerator.getLastHumidity(),
                refrigerator.getBattery(),
                refrigerator.getLastSeenAt(),
                refrigerator.getStatus(),
                refrigerator.getLatitude(),
                refrigerator.getLongitude(),
                refrigerator.getHospitalPhone(),
                refrigerator.getControleurPhone()
        );
    }

    static ReadingResponse toReadingResponse(SensorReading reading) {
        return new ReadingResponse(
                reading.getId(),
                reading.getDeviceId(),
                reading.getTemperature(),
                reading.getHumidity(),
                reading.getBattery(),
                reading.isDoorOpen(),
                reading.getRecordedAt()
        );
    }

    static AlertResponse toAlertResponse(Alert alert) {
        var assignedTo = alert.getAssignedTo();
        var resolvedBy = alert.getResolvedBy();
        return new AlertResponse(
                alert.getId(),
                alert.getDeviceId(),
                alert.getType(),
                alert.getSeverity(),
                alert.getMessage(),
                alert.getCreatedAt(),
                alert.isResolved(),
                alert.getStatus() != null ? alert.getStatus().name() : "ACTIVE",
                assignedTo != null ? assignedTo.getId() : null,
                assignedTo != null ? assignedTo.getName() : null,
                alert.getAssignedAt(),
                resolvedBy != null ? resolvedBy.getId() : null,
                resolvedBy != null ? resolvedBy.getName() : null,
                alert.getResolvedAt(),
                alert.getResolutionNote()
        );
    }
}
