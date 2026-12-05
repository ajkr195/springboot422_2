const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const THEME_STORAGE_KEY = 'theme';

const state = {
    currentUser: null,
    isAdmin: false,
    isEditor: false,
    page: 0,
    size: 5,
    sortBy: 'id',
    sortDir: 'asc',
    search: '',
    role: '',
    enabled: '',
    pendingDisableUserId: null,
    pendingDeleteUserId: null,
    pieChart: null
};

document.addEventListener('DOMContentLoaded', async () => {
    applyTheme(getPreferredTheme());
    await loadCurrentUser();
    initPieChart();
    syncChartTheme(document.documentElement.getAttribute('data-theme') || 'light');
    bindEvents();
    await Promise.all([loadUsers(), refreshChartStats()]);
});

function getPreferredTheme() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
        return saved;
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
}

function applyTheme(theme) {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    localStorage.setItem(THEME_STORAGE_KEY, normalized);

    const toggleBtn = document.getElementById('themeToggleBtn');
    if (toggleBtn) {
        toggleBtn.textContent = normalized === 'dark' ? '☀️' : '🌙';
    }

    syncChartTheme(normalized);
}

function syncChartTheme(theme) {
    if (!state.pieChart) return;
    const isDark = theme === 'dark';
    state.pieChart.data.datasets[0].borderColor = isDark ? '#1e293b' : '#ffffff';
    state.pieChart.options.plugins.legend.labels = {
        color: isDark ? '#f1f5f9' : '#1e293b'
    };
    state.pieChart.update();
}

async function loadCurrentUser() {
    const res = await fetch('/api/auth/me');
    if (!res.ok) {
        window.location.href = '/login.html';
        return;
    }
    const data = await res.json();
    const roleAuthorities = (data.roles || []).filter(r => r.startsWith('ROLE_'));
    state.currentUser = { ...data, roles: roleAuthorities };
    state.isAdmin = roleAuthorities.includes('ROLE_ADMIN');
    state.isEditor = roleAuthorities.includes('ROLE_EDITOR');

    const roleLabels = roleAuthorities.map(r => r.replace('ROLE_', '')).join(', ');
    document.getElementById('currentUserInfo').textContent = `${data.email} (${roleLabels})`;

    if (state.isAdmin) {
        document.getElementById('regRolesGroup').style.display = 'block';
        document.getElementById('editRolesGroup').style.display = 'block';
    }
}

function initPieChart() {
    const ctx = document.getElementById('statusPieChart').getContext('2d');
    state.pieChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: ['Enabled Users', 'Disabled Users'],
            datasets: [{
                data: [0, 0],
                backgroundColor: ['#16a34a', '#dc2626'],
                borderColor: '#ffffff',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom' }
            }
        }
    });
}

async function refreshChartStats() {
    const res = await fetch('/api/users/stats');
    if (!res.ok) return;
    const stats = await res.json();

    state.pieChart.data.datasets[0].data = [stats.enabledCount, stats.disabledCount];
    state.pieChart.update();

    document.getElementById('chartStatsSummary').textContent =
        `Enabled: ${stats.enabledCount} | Disabled: ${stats.disabledCount} | Total: ${stats.enabledCount + stats.disabledCount}`;
}

async function loadUsers() {
    const params = new URLSearchParams({
        page: state.page,
        size: state.size,
        sortBy: state.sortBy,
        sortDir: state.sortDir
    });
    if (state.search) params.append('search', state.search);
    if (state.role) params.append('role', state.role);
    if (state.enabled !== '') params.append('enabled', state.enabled);

    const res = await fetch(`/api/users?${params.toString()}`);
    if (!res.ok) return;
    const pageData = await res.json();

    renderTable(pageData.content);
    renderPagination(pageData);
}

function renderTable(users) {
    const tbody = document.getElementById('usersTableBody');
    tbody.innerHTML = '';

    if (users.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color: var(--muted);">No users found.</td></tr>`;
        return;
    }

    users.forEach(user => {
        const rolesHtml = user.roles
            .filter(r => r.startsWith('ROLE_'))
            .map(r => `<span class="badge badge-role">${r.replace('ROLE_', '')}</span>`)
            .join('');

        const statusBadge = user.enabled
            ? `<span class="badge badge-enabled">Enabled</span>`
            : `<span class="badge badge-disabled">Disabled</span>`;

        let actionButtons = `<button type="button" class="btn btn-sm" onclick="openViewModal(${user.id})">View</button>`;

        if (state.isAdmin || state.isEditor) {
            actionButtons += `<button type="button" class="btn btn-primary btn-sm" onclick="openEditModal(${user.id})">Edit</button>`;
        }

        if (state.isAdmin) {
            if (user.enabled) {
                actionButtons += `<button type="button" class="btn btn-warning btn-sm" onclick="promptDisableUser(${user.id}, '${escapeHtml(user.email)}')">Disable</button>`;
            } else {
                actionButtons += `<button type="button" class="btn btn-success btn-sm" onclick="toggleUserStatus(${user.id}, true)">Enable</button>`;
            }
            actionButtons += `<button type="button" class="btn btn-danger btn-sm" onclick="promptDeleteUser(${user.id}, '${escapeHtml(user.email)}')">Delete</button>`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${user.id}</td>
            <td>${escapeHtml(user.firstName)}</td>
            <td>${escapeHtml(user.lastName)}</td>
            <td>${escapeHtml(user.email)}</td>
            <td>${user.age}</td>
            <td>${rolesHtml}</td>
            <td>${statusBadge}</td>
            <td class="actions-cell">${actionButtons}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderPagination(pageData) {
    const { currentPage, totalPages, totalElements, pageSize, first, last } = pageData;
    const summary = document.getElementById('paginationSummary');
    const container = document.getElementById('paginationControls');
    container.innerHTML = '';

    const startItem = totalElements === 0 ? 0 : currentPage * pageSize + 1;
    const endItem = Math.min((currentPage + 1) * pageSize, totalElements);
    summary.textContent = `Showing ${startItem}-${endItem} of ${totalElements} users`;

    if (totalPages === 0) return;

    container.appendChild(createPageBtn('First', 0, first));
    container.appendChild(createPageBtn('Prev', currentPage - 1, first));

    // Page 1 button is ALWAYS visible
    container.appendChild(createPageBtn('1', 0, false, currentPage === 0));

    const windowRadius = 1;
    let startWindow = Math.max(1, currentPage - windowRadius);
    let endWindow = Math.min(totalPages - 1, currentPage + windowRadius);

    if (startWindow > 1) {
        container.appendChild(createEllipsis());
    }

    for (let i = startWindow; i <= endWindow; i++) {
        container.appendChild(createPageBtn(String(i + 1), i, false, currentPage === i));
    }

    if (endWindow < totalPages - 1) {
        container.appendChild(createEllipsis());
    }

    container.appendChild(createPageBtn('Next', currentPage + 1, last));
    container.appendChild(createPageBtn('Last', totalPages - 1, last));
}

function createPageBtn(label, targetPage, disabled, isActive = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'page-btn' + (isActive ? ' active' : '');
    btn.textContent = label;
    btn.disabled = disabled;
    if (!disabled && !isActive) {
        btn.addEventListener('click', () => {
            state.page = targetPage;
            loadUsers();
        });
    }
    return btn;
}

function createEllipsis() {
    const span = document.createElement('span');
    span.className = 'ellipsis';
    span.textContent = '...';
    return span;
}

function bindEvents() {
    document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    let searchTimeout;
    document.getElementById('searchInput').addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            state.search = e.target.value;
            state.page = 0;
            loadUsers();
        }, 300);
    });

    document.getElementById('roleFilter').addEventListener('change', (e) => {
        state.role = e.target.value;
        state.page = 0;
        loadUsers();
    });

    document.getElementById('statusFilter').addEventListener('change', (e) => {
        state.enabled = e.target.value;
        state.page = 0;
        loadUsers();
    });

    document.getElementById('pageSizeSelect').addEventListener('change', (e) => {
        state.size = parseInt(e.target.value, 10);
        state.page = 0;
        loadUsers();
    });

    document.getElementById('resetFiltersBtn')?.addEventListener('click', async () => {
        state.search = '';
        state.role = '';
        state.enabled = '';
        state.size = 5;
        state.sortBy = 'id';
        state.sortDir = 'asc';
        state.page = 0;

        document.getElementById('searchInput').value = '';
        document.getElementById('roleFilter').value = '';
        document.getElementById('statusFilter').value = '';
        document.getElementById('pageSizeSelect').value = '5';

        updateSortIndicators();
        await loadUsers();
    });

    document.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            if (state.sortBy === field) {
                state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.sortBy = field;
                state.sortDir = 'asc';
            }
            updateSortIndicators();
            loadUsers();
        });
    });

    document.getElementById('openRegisterBtn').addEventListener('click', () => {
        const form = document.getElementById('registerForm');
        form.reset();
        clearValidationErrors(form);
        hideAlert('regAlert');
        openModal('registerModal');
    });

    document.querySelectorAll('#registerForm input, #editForm input').forEach(input => {
        input.addEventListener('input', () => {
            input.classList.remove('input-error');
            const form = input.closest('form');
            const errSpan = form?.querySelector(`[data-error="${input.name}"]`);
            if (errSpan) errSpan.textContent = '';
        });
    });

    document.getElementById('registerForm').addEventListener('submit', handleRegisterSubmit);
    document.getElementById('editForm').addEventListener('submit', handleEditSubmit);

    document.getElementById('confirmDisableBtn').addEventListener('click', async () => {
        if (state.pendingDisableUserId !== null) {
            await toggleUserStatus(state.pendingDisableUserId, false);
            state.pendingDisableUserId = null;
            closeModal('confirmDisableModal');
        }
    });

    document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
        if (state.pendingDeleteUserId !== null) {
            await deleteUser(state.pendingDeleteUserId);
            state.pendingDeleteUserId = null;
            closeModal('confirmDeleteModal');
        }
    });

    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    document.getElementById('logoutBtn').addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        window.location.href = '/login.html';
    });
}

function updateSortIndicators() {
    document.querySelectorAll('th.sortable').forEach(th => {
        const baseLabel = th.textContent.replace(/ [▲▼]$/, '');
        if (th.dataset.sort === state.sortBy) {
            th.textContent = `${baseLabel} ${state.sortDir === 'asc' ? '▲' : '▼'}`;
        } else {
            th.textContent = baseLabel;
        }
    });
}

function validateUserForm(form, { requirePassword = false } = {}) {
    const errors = {};
    const firstName = form.firstName.value.trim();
    const lastName = form.lastName.value.trim();
    const email = form.email.value.trim();
    const ageRaw = form.age.value.trim();
    const age = ageRaw === '' ? NaN : Number(ageRaw);

    if (!firstName) {
        errors.firstName = 'First name is required';
    } else if (firstName.length < 2 || firstName.length > 50) {
        errors.firstName = 'First name must be between 2 and 50 characters';
    }

    if (!lastName) {
        errors.lastName = 'Last name is required';
    } else if (lastName.length < 2 || lastName.length > 50) {
        errors.lastName = 'Last name must be between 2 and 50 characters';
    }

    if (!email) {
        errors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(email)) {
        errors.email = 'Please provide a valid email address';
    }

    if (requirePassword) {
        const password = form.password ? form.password.value : '';
        if (!password) {
            errors.password = 'Password is required';
        } else if (password.length < 6 || password.length > 100) {
            errors.password = 'Password must be at least 6 characters';
        }
    }

    if (ageRaw === '' || Number.isNaN(age) || !Number.isInteger(age)) {
        errors.age = 'Age is required';
    } else if (age < 18) {
        errors.age = 'User must be at least 18 years old';
    } else if (age > 120) {
        errors.age = 'Age cannot exceed 120';
    }

    return errors;
}

async function handleRegisterSubmit(e) {
    e.preventDefault();
    const form = e.target;
    clearValidationErrors(form);
    hideAlert('regAlert');

    const clientErrors = validateUserForm(form, { requirePassword: true });
    if (Object.keys(clientErrors).length > 0) {
        showAlert('regAlert', 'Please fix the highlighted fields.', 'danger');
        displayFieldErrors(form, clientErrors);
        return;
    }

    const selectedRoles = Array.from(form.querySelectorAll('input[name="roles"]:checked'))
        .map(cb => cb.value);

    const payload = {
        firstName: form.firstName.value.trim(),
        lastName: form.lastName.value.trim(),
        email: form.email.value.trim(),
        password: form.password.value,
        age: parseInt(form.age.value, 10),
        roles: state.isAdmin ? selectedRoles : ['ROLE_USER']
    };

    const res = await fetch('/api/users/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (res.ok) {
        closeModal('registerModal');
        await Promise.all([loadUsers(), refreshChartStats()]);
    } else {
        showAlert('regAlert', data.message || 'Validation failed', 'danger');
        displayFieldErrors(form, data.errors);
    }
}

async function openEditModal(id) {
    const res = await fetch(`/api/users/${id}`);
    if (!res.ok) return;
    const user = await res.json();

    const form = document.getElementById('editForm');
    clearValidationErrors(form);
    hideAlert('editAlert');

    form.id.value = user.id;
    form.firstName.value = user.firstName;
    form.lastName.value = user.lastName;
    form.email.value = user.email;
    form.age.value = user.age;

    form.querySelectorAll('input[name="roles"]').forEach(cb => {
        cb.checked = user.roles.includes(cb.value);
    });

    openModal('editModal');
}

async function handleEditSubmit(e) {
    e.preventDefault();
    const form = e.target;
    clearValidationErrors(form);
    hideAlert('editAlert');

    const clientErrors = validateUserForm(form, { requirePassword: false });
    if (Object.keys(clientErrors).length > 0) {
        showAlert('editAlert', 'Please fix the highlighted fields.', 'danger');
        displayFieldErrors(form, clientErrors);
        return;
    }

    const id = form.id.value;
    const selectedRoles = Array.from(form.querySelectorAll('input[name="roles"]:checked'))
        .map(cb => cb.value);

    const payload = {
        firstName: form.firstName.value.trim(),
        lastName: form.lastName.value.trim(),
        email: form.email.value.trim(),
        age: parseInt(form.age.value, 10),
        roles: state.isAdmin ? selectedRoles : null
    };

    const res = await fetch(`/api/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (res.ok) {
        closeModal('editModal');
        await loadUsers();
    } else {
        showAlert('editAlert', data.message || 'Update failed', 'danger');
        displayFieldErrors(form, data.errors);
    }
}

async function openViewModal(id) {
    const res = await fetch(`/api/users/${id}`);
    if (!res.ok) return;
    const user = await res.json();

    const body = document.getElementById('viewModalBody');
    body.innerHTML = `
        <div class="detail-row"><strong>ID:</strong><span>${user.id}</span></div>
        <div class="detail-row"><strong>First Name:</strong><span>${escapeHtml(user.firstName)}</span></div>
        <div class="detail-row"><strong>Last Name:</strong><span>${escapeHtml(user.lastName)}</span></div>
        <div class="detail-row"><strong>Email:</strong><span>${escapeHtml(user.email)}</span></div>
        <div class="detail-row"><strong>Age:</strong><span>${user.age}</span></div>
        <div class="detail-row"><strong>Roles:</strong><span>${user.roles.map(r => r.replace('ROLE_', '')).join(', ')}</span></div>
        <div class="detail-row"><strong>Status:</strong><span>${user.enabled ? 'Enabled' : 'Disabled'}</span></div>
    `;
    openModal('viewModal');
}

function promptDisableUser(id, email) {
    state.pendingDisableUserId = id;
    document.getElementById('confirmDisableMessage').textContent =
        `Are you sure you want to disable ${email}? They will no longer be able to log in until re-enabled.`;
    openModal('confirmDisableModal');
}

async function toggleUserStatus(id, enabled) {
    const res = await fetch(`/api/users/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
    });

    if (res.ok) {
        await Promise.all([loadUsers(), refreshChartStats()]);
    }
}

function promptDeleteUser(id, email) {
    state.pendingDeleteUserId = id;
    document.getElementById('confirmDeleteMessage').textContent =
        `Are you sure you want to permanently delete ${email}? This action cannot be undone.`;
    openModal('confirmDeleteModal');
}

async function deleteUser(id) {
    const res = await fetch(`/api/users/${id}`, {
        method: 'DELETE'
    });

    if (res.ok) {
        await Promise.all([loadUsers(), refreshChartStats()]);
    }
}

function openModal(id) {
    document.getElementById(id).classList.add('open');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('open');
}

function clearValidationErrors(form) {
    form.querySelectorAll('.error-text').forEach(el => {
        el.textContent = '';
    });
    form.querySelectorAll('.input-error').forEach(el => {
        el.classList.remove('input-error');
    });
}

function displayFieldErrors(form, errors) {
    if (!errors) return;
    Object.entries(errors).forEach(([field, msg]) => {
        const span = form.querySelector(`[data-error="${field}"]`);
        if (span) span.textContent = msg;
        const input = form.querySelector(`[name="${field}"]`);
        if (input) input.classList.add('input-error');
    });
}

function showAlert(id, message, type) {
    const el = document.getElementById(id);
    el.textContent = message;
    el.className = `alert alert-${type} show`;
}

function hideAlert(id) {
    const el = document.getElementById(id);
    el.className = 'alert';
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}