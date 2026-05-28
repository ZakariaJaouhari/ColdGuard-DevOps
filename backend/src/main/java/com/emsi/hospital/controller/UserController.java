package com.emsi.hospital.controller;

import com.emsi.hospital.dto.AssignFridgesRequest;
import com.emsi.hospital.dto.CreateUserRequest;
import com.emsi.hospital.dto.UserResponse;
import com.emsi.hospital.service.AuthService;
import com.emsi.hospital.util.TokenUtils;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final AuthService authService;

    public UserController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping
    public List<UserResponse> getUsers(@RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return authService.getUsers();
    }

    @PostMapping
    public UserResponse createUser(
            @Valid @RequestBody CreateUserRequest request,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return authService.createUser(request);
    }

    @PutMapping("/{id}/fridges")
    public UserResponse updateFridges(
            @PathVariable Long id,
            @RequestBody AssignFridgesRequest request,
            @RequestHeader(value = "Authorization", required = false) String auth) {
        TokenUtils.requireRole(auth, "admin");
        return authService.updateAssignedFridges(id, request.fridgeIds());
    }
}
