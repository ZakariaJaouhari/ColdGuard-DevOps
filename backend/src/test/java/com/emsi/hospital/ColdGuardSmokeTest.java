package com.emsi.hospital;

import com.emsi.hospital.model.AppUser;
import com.emsi.hospital.repository.AppUserRepository;
import com.emsi.hospital.util.PasswordUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import java.util.Map;
import java.util.UUID;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:coldguard;MODE=MySQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
    "spring.jpa.hibernate.ddl-auto=create-drop", "mqtt.enabled=false"
})
@org.springframework.test.context.ActiveProfiles("dev")
@AutoConfigureMockMvc
class ColdGuardSmokeTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AppUserRepository users;

    @Test
    void preflightChecksTheOrigin() throws Exception {
        mvc.perform(options("/api/fridges").header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
        mvc.perform(options("/api/fridges").header("Origin", "https://unlisted.example.org")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isForbidden());
    }

    @Test
    void anonymousAccessIsRejected() throws Exception {
        mvc.perform(get("/api/fridges")).andExpect(status().isUnauthorized());
    }

    @Test
    void loginAndReadSeededFridgesAndHistory() throws Exception {
        String password = UUID.randomUUID().toString();
        AppUser user = new AppUser();
        user.setName("Test");
        user.setEmail("smoke@example.org");
        user.setRole("admin");
        user.setPassword(PasswordUtils.hash(password));
        users.save(user);
        String body = json.writeValueAsString(Map.of("email", user.getEmail(), "password", password));
        String response = mvc.perform(post("/api/auth/login").contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String auth = "Bearer " + json.readTree(response).get("token").asText();
        mvc.perform(get("/api/fridges").header("Authorization", auth))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(5));
        mvc.perform(get("/api/fridges/FRIDGE-001/readings").header("Authorization", auth))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].temperature").value(4.2));
    }
}
