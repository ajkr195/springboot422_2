package com.example.usermanagement.service;

import com.example.usermanagement.dto.*;
import com.example.usermanagement.entity.AppUser;
import com.example.usermanagement.entity.Role;
import com.example.usermanagement.repository.AppUserRepository;
import com.example.usermanagement.repository.RoleRepository;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AppUserService {

    private final AppUserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    @Transactional
    public UserResponse registerUser(UserRegistrationRequest req) {
        if (userRepository.existsByEmail(req.getEmail())) {
            throw new IllegalArgumentException("Email is already registered");
        }

        Set<Role> assignedRoles = resolveRoles(req.getRoles());

        AppUser user = AppUser.builder()
                .firstName(req.getFirstName().trim())
                .lastName(req.getLastName().trim())
                .email(req.getEmail().trim().toLowerCase())
                .password(passwordEncoder.encode(req.getPassword()))
                .age(req.getAge())
                .enabled(false) // Disabled by default until Admin enables
                .roles(assignedRoles)
                .build();

        return toResponse(userRepository.save(user));
    }

    @Transactional
    public UserResponse updateUser(Long id, UserUpdateRequest req, boolean isAdmin) {
        AppUser user = userRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (userRepository.existsByEmailAndIdNot(req.getEmail().trim().toLowerCase(), id)) {
            throw new IllegalArgumentException("Email is already in use by another user");
        }

        user.setFirstName(req.getFirstName().trim());
        user.setLastName(req.getLastName().trim());
        user.setEmail(req.getEmail().trim().toLowerCase());
        user.setAge(req.getAge());

        if (isAdmin && req.getRoles() != null && !req.getRoles().isEmpty()) {
            user.setRoles(resolveRoles(req.getRoles()));
        }

        return toResponse(userRepository.save(user));
    }

    @Transactional
    public UserResponse toggleUserStatus(Long id, boolean enabled) {
        AppUser user = userRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        user.setEnabled(enabled);
        return toResponse(userRepository.save(user));
    }

    @Transactional(readOnly = true)
    public UserResponse getUserById(Long id) {
        AppUser user = userRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        return toResponse(user);
    }

    @Transactional(readOnly = true)
    public PageResponse<UserResponse> searchUsers(
            String search,
            String roleFilter,
            Boolean enabledFilter,
            int page,
            int size,
            String sortBy,
            String sortDir) {

        Sort sort = sortDir.equalsIgnoreCase("desc")
                ? Sort.by(sortBy).descending()
                : Sort.by(sortBy).ascending();
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.max(1, size), sort);

        Specification<AppUser> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("firstName")), pattern),
                        cb.like(cb.lower(root.get("lastName")), pattern),
                        cb.like(cb.lower(root.get("email")), pattern)
                ));
            }

            if (enabledFilter != null) {
                predicates.add(cb.equal(root.get("enabled"), enabledFilter));
            }

            if (roleFilter != null && !roleFilter.isBlank()) {
                query.distinct(true);
                Join<AppUser, Role> rolesJoin = root.join("roles");
                predicates.add(cb.equal(rolesJoin.get("name"), roleFilter));
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<AppUser> userPage = userRepository.findAll(spec, pageable);

        return PageResponse.<UserResponse>builder()
                .content(userPage.getContent().stream().map(this::toResponse).toList())
                .currentPage(userPage.getNumber())
                .totalPages(userPage.getTotalPages())
                .totalElements(userPage.getTotalElements())
                .pageSize(userPage.getSize())
                .first(userPage.isFirst())
                .last(userPage.isLast())
                .build();
    }

    @Transactional(readOnly = true)
    public UserStatsResponse getStats() {
        long enabled = userRepository.countByEnabled(true);
        long disabled = userRepository.countByEnabled(false);
        return new UserStatsResponse(enabled, disabled);
    }

    private Set<Role> resolveRoles(Set<String> roleNames) {
        if (roleNames == null || roleNames.isEmpty()) {
            Role defaultRole = roleRepository.findByNameIgnoreCase("ROLE_USER")
                    .orElseThrow(() -> new IllegalStateException("ROLE_USER missing"));
            return Set.of(defaultRole);
        }
        return roleNames.stream()
                .map(name -> roleRepository.findByNameIgnoreCase(name)
                        .orElseThrow(() -> new IllegalArgumentException("Invalid role: " + name)))
                .collect(Collectors.toSet());
    }

    private UserResponse toResponse(AppUser user) {
        return UserResponse.builder()
                .id(user.getId())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .email(user.getEmail())
                .age(user.getAge())
                .enabled(user.isEnabled())
                .roles(user.getRoles().stream().map(Role::getName).collect(Collectors.toSet()))
                .build();
    }

    @Transactional
    public void deleteUser(Long id) {
        if (!userRepository.existsById(id)) {
            throw new IllegalArgumentException("User not found");
        }
        userRepository.deleteById(id);
    }
}