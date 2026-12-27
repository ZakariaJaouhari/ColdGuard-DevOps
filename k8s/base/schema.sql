CREATE TABLE app_users (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, email VARCHAR(255) UNIQUE NOT NULL,
 password VARCHAR(255) NOT NULL, name VARCHAR(255) NOT NULL, role VARCHAR(255) NOT NULL
);
CREATE TABLE refrigerators (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, device_id VARCHAR(255) UNIQUE NOT NULL,
 label VARCHAR(255) NOT NULL, location VARCHAR(255) NOT NULL,
 min_temperature DOUBLE NOT NULL, max_temperature DOUBLE NOT NULL,
 last_temperature DOUBLE, last_humidity DOUBLE, battery INT, last_seen_at DATETIME(6),
 status VARCHAR(255), latitude DOUBLE, longitude DOUBLE, hospital_phone VARCHAR(255),
 controleur_phone VARCHAR(255)
);
CREATE TABLE user_fridges (
 user_id BIGINT NOT NULL, refrigerator_id BIGINT NOT NULL,
 FOREIGN KEY (user_id) REFERENCES app_users(id),
 FOREIGN KEY (refrigerator_id) REFERENCES refrigerators(id)
);
CREATE TABLE alerts (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, device_id VARCHAR(255), type VARCHAR(255),
 severity VARCHAR(255), message VARCHAR(255), created_at DATETIME(6), resolved BIT NOT NULL,
 status ENUM('ACTIVE','IN_PROGRESS','RESOLVED'), assigned_to_id BIGINT,
 assigned_at DATETIME(6), resolved_by_id BIGINT, resolved_at DATETIME(6),
 resolution_note VARCHAR(1000),
 FOREIGN KEY (assigned_to_id) REFERENCES app_users(id),
 FOREIGN KEY (resolved_by_id) REFERENCES app_users(id)
);
CREATE TABLE sensor_readings (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, device_id VARCHAR(255), temperature DOUBLE NOT NULL,
 humidity DOUBLE NOT NULL, battery INT NOT NULL, door_open BIT NOT NULL,
 recorded_at DATETIME(6), source_topic VARCHAR(255),
 INDEX idx_readings_device_recorded (device_id, recorded_at)
);
