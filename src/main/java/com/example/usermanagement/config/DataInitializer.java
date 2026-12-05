package com.example.usermanagement.config;

import com.example.usermanagement.entity.AppUser;
import com.example.usermanagement.entity.Role;
import com.example.usermanagement.repository.AppUserRepository;
import com.example.usermanagement.repository.RoleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final RoleRepository roleRepository;
    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Override
    public void run(String... args) {
        Role adminRole = createRoleIfMissing("ROLE_ADMIN");
        Role editorRole = createRoleIfMissing("ROLE_EDITOR");
        Role userRole = createRoleIfMissing("ROLE_USER");

        if (userRepository.count() == 0) {
            userRepository.save(AppUser.builder()
                    .firstName("AdminFname")
                    .lastName("AdminLname")
                    .email("admin@domain.com")
                    .password(passwordEncoder.encode("admin123"))
                    .age(34)
                    .enabled(true)
                    .roles(Set.of(adminRole,editorRole,userRole))
                    .build());

            userRepository.save(AppUser.builder()
                    .firstName("EditorFname")
                    .lastName("EditorLname")
                    .email("editor@domain.com")
                    .password(passwordEncoder.encode("editor123"))
                    .age(29)
                    .enabled(true)
                    .roles(Set.of(editorRole,userRole))
                    .build());

            userRepository.save(AppUser.builder()
                    .firstName("UserFname")
                    .lastName("UserLname")
                    .email("user@domain.com")
                    .password(passwordEncoder.encode("user123"))
                    .age(25)
                    .enabled(true)
                    .roles(Set.of(userRole))
                    .build());

            // Seed additional users to demonstrate pagination, sorting, and live pie chart stats
            for (int i = 1; i <= 97; i++) {
                userRepository.save(AppUser.builder()
                        .firstName("First" + i)
                        .lastName("Last" + i)
                        .email("firstlast" + i + "@domain.com")
                        .password(passwordEncoder.encode("pass123"))
                        .age(20 + (i % 30))
                        .enabled(i % 2 == 0)
                        .roles(Set.of(userRole))
                        .build());
            }
        }
    }

    private Role createRoleIfMissing(String name) {
        return roleRepository.findByNameIgnoreCase(name)
                .orElseGet(() -> roleRepository.save(Role.builder().name(name).build()));
    }
}