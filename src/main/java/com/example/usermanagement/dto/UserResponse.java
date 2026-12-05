package com.example.usermanagement.dto;

import lombok.Builder;
import lombok.Data;
import java.util.Set;

@Data
@Builder
public class UserResponse {
    private Long id;
    private String firstName;
    private String lastName;
    private String email;
    private Integer age;
    private boolean enabled;
    private Set<String> roles;
}