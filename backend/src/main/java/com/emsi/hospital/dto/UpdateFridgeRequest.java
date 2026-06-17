package com.emsi.hospital.dto;

public record UpdateFridgeRequest(
        String label,
        String location,
        Double minTemperature,
        Double maxTemperature,
        Double latitude,
        Double longitude,
        String hospitalPhone,
        String controleurPhone
) {
}
