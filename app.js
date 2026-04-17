document.addEventListener('DOMContentLoaded', () => {
  const API_BASE_URL = 'https://localhost:7091';
  const ARTICULOS_CATALOGO_ENDPOINT = '/api/articulos/catalogo';


  const STORAGE_KEYS = {
    token: 'campusloan_token',
    tenantId: 'campusloan_tenantId',
    username: 'campusloan_username',
    role: 'campusloan_role',
    userId: 'campusloan_userId'
  };

  const currentPage = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();

  const isLoginPage = currentPage === 'login.html';
  const isDashboardPage = currentPage === 'dashboard.html';
  const isEquiposPage = currentPage === 'equipos.html';
  const isCalendarPage = currentPage === 'calendario.html';
  const isNotificationsPage = currentPage === 'notificaciones.html';
  
  let notificationsCache = [];
  let calendarWeekOffset = 0;
  let equiposFiltersLoaded = false;
  let selectedLoanItem = null;
  let loanRequestModalInstance = null;
  let equiposItemsCache = [];

  function getToken() {
    return localStorage.getItem(STORAGE_KEYS.token);
  }

  function isAuthenticated() {
    return !!getToken();
  }

  function clearSession() {
    Object.values(STORAGE_KEYS).forEach(key => localStorage.removeItem(key));
  }

  function logout() {
    clearSession();
    window.location.href = 'login.html';
  }

  function requireAuth() {
    if (!isAuthenticated()) {
      window.location.href = 'login.html';
    }
  }

  function parseJwt(token) {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map(char => `%${(`00${char.charCodeAt(0).toString(16)}`).slice(-2)}`)
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  }

  function saveSession(token) {
    const payload = parseJwt(token);
    localStorage.setItem(STORAGE_KEYS.token, token);

    if (!payload) return;

    if (payload.tenantId) localStorage.setItem(STORAGE_KEYS.tenantId, payload.tenantId);
    if (payload.username) localStorage.setItem(STORAGE_KEYS.username, payload.username);
    if (payload.role) localStorage.setItem(STORAGE_KEYS.role, payload.role);
    if (payload.sub) localStorage.setItem(STORAGE_KEYS.userId, payload.sub);
  }

  async function login(email, password) {
    const response = await fetch(`${API_BASE_URL}/Login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: email,
        password
      })
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const message =
        typeof data === 'string'
          ? data
          : data?.message || 'Credenciales inválidas';
      throw new Error(message);
    }

    if (!data?.token) {
      throw new Error('La API no devolvió un token válido.');
    }

    return data.token;
  }

  async function apiFetch(path, options = {}) {
    const token = getToken();

    const headers = {
      ...(options.headers || {})
    };

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers
    });

    if (response.status === 401) {
      clearSession();
      window.location.href = 'login.html';
      throw new Error('Sesión expirada');
    }

    return response;
  }

  async function safeJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function formatDate(dateValue) {
    if (!dateValue) return '-';
    const date = new Date(dateValue);
    return date.toLocaleDateString('es-DO');
  }

  function formatTime(dateValue) {
    if (!dateValue) return '-';
    const date = new Date(dateValue);
    return date.toLocaleTimeString('es-DO', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDateTime(dateValue) {
    if (!dateValue) return '-';
    const date = new Date(dateValue);
    return date.toLocaleString('es-DO', {
      dateStyle: 'short',
      timeStyle: 'short'
    });
  }

  function timeAgo(dateValue) {
    if (!dateValue) return '';
    const now = new Date();
    const then = new Date(dateValue);
    const diffMs = now - then;

    const minutes = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMs / 3600000);
    const days = Math.floor(diffMs / 86400000);

    if (minutes < 1) return 'Hace un momento';
    if (minutes < 60) return `Hace ${minutes} min`;
    if (hours < 24) return `Hace ${hours} hora${hours === 1 ? '' : 's'}`;
    return `Hace ${days} día${days === 1 ? '' : 's'}`;
  }

  function showFeedback(containerId, message, type = 'info') {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.className = `alert alert-${type}`;
    container.textContent = message;
    container.classList.remove('d-none');
  }

  function hideFeedback(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.classList.add('d-none');
    container.textContent = '';
  }

  function renderSidebarUser(username, role) {
    const usernameEl = document.getElementById('sidebarUsername');
    const roleEl = document.getElementById('sidebarUserRole');

    if (usernameEl) {
      usernameEl.textContent = username || localStorage.getItem(STORAGE_KEYS.username) || 'Usuario';
    }

    if (roleEl) {
      roleEl.textContent = role || localStorage.getItem(STORAGE_KEYS.role) || 'Rol';
    }
  }

  function renderSidebarUserFromStorage() {
    renderSidebarUser(
      localStorage.getItem(STORAGE_KEYS.username),
      localStorage.getItem(STORAGE_KEYS.role)
    );
  }

  function renderNotificationBadge(unreadCount) {
    const badge = document.getElementById('notificationBadge');
    if (!badge) return;

    if (unreadCount > 0) {
      badge.textContent = unreadCount;
      badge.classList.remove('d-none');
    } else {
      badge.textContent = '0';
      badge.classList.add('d-none');
    }
  }

  function getNotificationIcon(type) {
    switch ((type || '').toLowerCase()) {
      case 'loanreturned':
        return { wrapper: 'bg-success-subtle text-success', icon: 'bi-check-circle-fill' };
      case 'loancreated':
        return { wrapper: 'bg-primary-subtle text-primary', icon: 'bi-check-circle-fill' };
      case 'duesoon':
        return { wrapper: 'bg-warning-subtle text-warning', icon: 'bi-clock-history' };
      case 'overdue':
        return { wrapper: 'bg-danger-subtle text-danger', icon: 'bi-exclamation-triangle-fill' };
      default:
        return { wrapper: 'bg-primary-subtle text-primary', icon: 'bi-info-circle-fill' };
    }
  }

  function renderDropdownNotifications(notifications) {
    const list = document.getElementById('dashboardNotificationList');
    if (!list) return;

    if (!notifications || notifications.length === 0) {
      list.innerHTML = `<div class="px-3 py-3 text-muted small">No hay notificaciones recientes.</div>`;
      return;
    }

    list.innerHTML = notifications.map(notification => {
      const iconData = getNotificationIcon(notification.type);

      return `
        <a href="notificaciones.html" class="dropdown-item notification-item py-3 px-3">
          <div class="d-flex gap-3">
            <div class="notification-icon-sm ${iconData.wrapper}">
              <i class="bi ${iconData.icon}"></i>
            </div>
            <div class="flex-grow-1">
              <div class="fw-semibold">${notification.title || 'Notificación'}</div>
              <small class="text-muted">${notification.message || ''}</small>
              <div class="small text-muted mt-1">${timeAgo(notification.createdAtUtc)}</div>
            </div>
          </div>
        </a>
      `;
    }).join('');
  }

  async function loadNotificationWidgets() {
    const badge = document.getElementById('notificationBadge');
    const list = document.getElementById('dashboardNotificationList');

    if (!badge && !list) return;

    try {
      const unreadResponse = await apiFetch('/api/notifications/unread-count');
      if (unreadResponse.ok) {
        const unreadData = await safeJson(unreadResponse);
        renderNotificationBadge(unreadData?.count || 0);
      }

      const notificationsResponse = await apiFetch('/api/notifications');
      if (notificationsResponse.ok) {
        const notificationsData = await safeJson(notificationsResponse);
        renderDropdownNotifications((notificationsData || []).slice(0, 5));
      }
    } catch (error) {
      console.error(error);
    }
  }

  function getStatusBadgeClass(status) {
    switch ((status || '').toLowerCase()) {
      case 'atrasado':
        return 'text-bg-danger';
      case 'por vencer':
        return 'text-bg-warning';
      case 'en tiempo':
        return 'text-bg-success';
      case 'disponible':
        return 'text-bg-success';
      case 'prestado':
        return 'text-bg-warning';
      case 'mantenimiento':
        return 'text-bg-danger';
      case 'hoy':
        return 'text-bg-primary';
      case 'urgente':
        return 'text-bg-danger';
      case 'próximo':
      case 'proximo':
        return 'text-bg-warning';
      default:
        return 'text-bg-primary';
    }
  }

  function getUpcomingReturnStyles(label) {
    switch ((label || '').toLowerCase()) {
      case 'urgente':
        return { iconWrapper: 'bg-danger', icon: 'bi-exclamation-triangle', badge: 'Urgente' };
      case 'hoy':
        return { iconWrapper: 'bg-primary', icon: 'bi-laptop', badge: 'Hoy' };
      default:
        return { iconWrapper: 'bg-warning', icon: 'bi-clock-history', badge: 'Próximo' };
    }
  }

  function getEquipmentIcon(tipoEquipo) {
    const tipo = (tipoEquipo || '').toLowerCase();

    if (tipo.includes('laptop')) return 'bi-laptop';
    if (tipo.includes('tablet')) return 'bi-tablet-landscape';
    if (tipo.includes('cámara') || tipo.includes('camara')) return 'bi-camera';
    if (tipo.includes('proyector')) return 'bi-projector';
    if (tipo.includes('vr') || tipo.includes('virtual')) return 'bi-headset-vr';

    return 'bi-box-seam';
  }

  function getEquipmentActionButton(item) {
    if ((item.estado || '').toLowerCase() === 'disponible') {
      return `<button class="btn btn-primary" type="button" data-loan-item-id="${item.id}">Solicitar</button>`;
    }

    if ((item.estado || '').toLowerCase() === 'prestado') {
      return `<button class="btn btn-outline-primary" type="button" disabled>Prestado</button>`;
    }

    return `<button class="btn btn-outline-dark" type="button" disabled>Mantenimiento</button>`;
  }

  function setupLogoutLinks() {
    const logoutLinks = document.querySelectorAll('[data-logout]');
    logoutLinks.forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        logout();
      });
    });
  }

  function setupLoginPage() {
    const loginForm = document.getElementById('loginForm');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const loginButton = document.getElementById('loginButton');
    const loginError = document.getElementById('loginError');

    if (!loginForm || !emailInput || !passwordInput) return;

    function showError(message) {
      if (!loginError) {
        alert(message);
        return;
      }

      loginError.textContent = message;
      loginError.classList.remove('d-none');
    }

    function clearError() {
      if (!loginError) return;
      loginError.textContent = '';
      loginError.classList.add('d-none');
    }

    function setLoginLoading(isLoading) {
      if (!loginButton) return;
      loginButton.disabled = isLoading;
      loginButton.textContent = isLoading ? 'Entrando...' : 'Entrar';
    }

    loginForm.addEventListener('submit', async e => {
      e.preventDefault();
      clearError();
      setLoginLoading(true);

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email || !password) {
        showError('Debes completar correo y contraseña.');
        setLoginLoading(false);
        return;
      }

      try {
        clearSession();
        const token = await login(email, password);
        saveSession(token);
        window.location.href = 'dashboard.html';
      } catch (error) {
        showError(error.message || 'No fue posible iniciar sesión.');
      } finally {
        setLoginLoading(false);
      }
    });
  }

  function setupNewLoanButton() {
    const button = document.getElementById('newLoanButton');
    if (!button) return;

    button.addEventListener('click', () => {
      window.location.href = 'equipos.html';
    });
  }

  function renderDashboardStats(stats) {
    const activeLoansCount = document.getElementById('activeLoansCount');
    const weeklyReturnsCount = document.getElementById('weeklyReturnsCount');

    if (activeLoansCount) activeLoansCount.textContent = stats?.activeLoans ?? 0;
    if (weeklyReturnsCount) weeklyReturnsCount.textContent = stats?.weeklyReturns ?? 0;
  }

  function renderActiveLoansTable(rows) {
    const tableBody = document.getElementById('activeLoansTableBody');
    if (!tableBody) return;

    if (!rows || rows.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="4" class="text-center text-muted py-4">No hay préstamos activos.</td>
        </tr>
      `;
      return;
    }

    tableBody.innerHTML = rows.map(row => `
      <tr>
        <td>${row.articleName || 'Artículo'}</td>
        <td>${formatDate(row.loanDate)}</td>
        <td>${formatDate(row.dueDate)}</td>
        <td><span class="badge ${getStatusBadgeClass(row.status)}">${row.status || 'Activo'}</span></td>
      </tr>
    `).join('');
  }

  function formatUpcomingReturnText(dueDate, label) {
    const date = new Date(dueDate);

    if ((label || '').toLowerCase() === 'urgente') {
      return `Con retraso desde ${formatDateTime(dueDate)}`;
    }

    if ((label || '').toLowerCase() === 'hoy') {
      return `Devuelve hoy a las ${formatTime(dueDate)}`;
    }

    return `Devuelve el ${formatDate(dueDate)} a las ${formatTime(dueDate)}`;
  }

  function renderUpcomingReturns(items) {
    const list = document.getElementById('upcomingReturnsList');
    if (!list) return;

    if (!items || items.length === 0) {
      list.innerHTML = `<li class="text-muted">No hay devoluciones próximas.</li>`;
      return;
    }

    list.innerHTML = items.map(item => {
      const style = getUpcomingReturnStyles(item.label);

      return `
        <li class="notice-item">
          <div class="notice-icon ${style.iconWrapper}">
            <i class="bi ${style.icon}"></i>
          </div>
          <div class="flex-grow-1">
            <div class="fw-semibold">${item.articleName || 'Artículo'}</div>
            <div class="text-secondary small">${formatUpcomingReturnText(item.dueDate, item.label)}</div>
          </div>
          <span class="badge text-bg-light">${style.badge}</span>
        </li>
      `;
    }).join('');
  }

  async function loadDashboard() {
    if (!isDashboardPage) return;

    const response = await apiFetch('/api/dashboard');

    if (!response.ok) {
      throw new Error('No fue posible cargar el dashboard.');
    }

    const data = await safeJson(response);

    renderSidebarUser(data?.user?.username, data?.user?.role);
    renderNotificationBadge(data?.notifications?.unreadCount || 0);
    renderDropdownNotifications(data?.notifications?.recent || []);
    renderDashboardStats(data?.stats || {});
    renderActiveLoansTable(data?.activeLoansTable || []);
    renderUpcomingReturns(data?.upcomingReturns || []);
  }

  function fillEquiposFilters(filters) {
    const tipoFilter = document.getElementById('tipoFilter');
    const estadoFilter = document.getElementById('estadoFilter');
    const sedeFilter = document.getElementById('sedeFilter');

    if (tipoFilter && !equiposFiltersLoaded) {
      tipoFilter.innerHTML = '<option value="">Todos</option>' +
        (filters?.tipos || []).map(tipo => `
          <option value="${tipo.id}">${tipo.nombre}</option>
        `).join('');
    }

    if (estadoFilter && !equiposFiltersLoaded) {
      estadoFilter.innerHTML = '<option value="">Todos</option>' +
        (filters?.estados || []).map(estado => `
          <option value="${estado}">${estado}</option>
        `).join('');
    }

    if (sedeFilter && !equiposFiltersLoaded) {
      sedeFilter.innerHTML = '<option value="">Todas</option>' +
        (filters?.sedes || []).map(sede => `
          <option value="${sede.id}">${sede.nombre}</option>
        `).join('');
    }

    equiposFiltersLoaded = true;
  }

  function renderEquiposGrid(items) {
    const grid = document.getElementById('equiposGrid');
    if (!grid) return;

    if (!items || items.length === 0) {
      grid.innerHTML = `
        <div class="col-12">
          <div class="surface-card">
            <div class="text-muted">No se encontraron equipos con los filtros seleccionados.</div>
          </div>
        </div>
      `;
      return;
    }

    grid.innerHTML = items.map(item => `
      <div class="col-12 col-md-6 col-xl-3">
        <div class="equipment-card">
          <div class="equipment-image">
            <i class="bi ${getEquipmentIcon(item.tipoEquipo)}"></i>
          </div>
          <div class="p-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="badge badge-soft rounded-pill">${item.tipoEquipo || 'Sin tipo'}</span>
              <span class="badge ${getStatusBadgeClass(item.estado)}">${item.estado || 'Sin estado'}</span>
            </div>

            <h3 class="h5">${item.nombre || 'Artículo'}</h3>

            <p class="text-secondary small mb-2">
              ${item.descripcion || 'Sin descripción'}
            </p>

            <div class="small text-secondary mb-1">
              <strong>Código:</strong> ${item.codigo || '-'}
            </div>
            <div class="small text-secondary mb-1">
              <strong>Sede:</strong> ${item.sede || 'Sin sede'}
            </div>
            <div class="small text-secondary mb-3">
              <strong>Stock:</strong> ${item.stock ?? 0} · <strong>Prestados:</strong> ${item.prestamosActivos ?? 0}
            </div>

            <div class="d-grid gap-2">
              ${getEquipmentActionButton(item)}
            </div>
          </div>
        </div>
      </div>
    `).join('');
  }

  function buildEquiposQuery() {
    const tipoId = document.getElementById('tipoFilter')?.value?.trim();
    const estado = document.getElementById('estadoFilter')?.value?.trim();
    const sedeId = document.getElementById('sedeFilter')?.value?.trim();
    const search = document.getElementById('equiposSearchInput')?.value?.trim();

    const params = new URLSearchParams();

    if (tipoId) params.append('tipoId', tipoId);
    if (estado) params.append('estado', estado);
    if (sedeId) params.append('sedeId', sedeId);
    if (search) params.append('q', search);

    const query = params.toString();
    return query ? `?${query}` : '';
  }

  async function loadEquipos() {
    if (!isEquiposPage) return;

    hideFeedback('equiposFeedback');

    const grid = document.getElementById('equiposGrid');
    if (grid) {
      grid.innerHTML = `
        <div class="col-12">
          <div class="text-muted">Cargando equipos...</div>
        </div>
      `;
    }

    const response = await apiFetch(`${ARTICULOS_CATALOGO_ENDPOINT}${buildEquiposQuery()}`);

    if (!response.ok) {
      throw new Error('No fue posible cargar los equipos.');
    }

    const data = await safeJson(response);

    equiposItemsCache = data?.items || [];

    fillEquiposFilters(data?.filters);
    renderEquiposGrid(data?.items || []);
    renderSidebarUserFromStorage();
    await loadNotificationWidgets();
  }

  function toDateTimeLocalString(date) {
  const pad = n => String(n).padStart(2, '0');

  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function showLoanModalError(message) {
  const errorEl = document.getElementById('loanModalError');
  if (!errorEl) return;

  errorEl.textContent = message;
  errorEl.classList.remove('d-none');
}

function clearLoanModalError() {
  const errorEl = document.getElementById('loanModalError');
  if (!errorEl) return;

  errorEl.textContent = '';
  errorEl.classList.add('d-none');
}

function openLoanRequestModal(item) {
  selectedLoanItem = item;
  clearLoanModalError();

  const now = new Date();
  const maxDate = new Date();
  maxDate.setDate(now.getDate() + 7);

  const dueDateInput = document.getElementById('loanDueDateInput');

  document.getElementById('loanModalArticleName').textContent = item.nombre || '-';
  document.getElementById('loanModalArticleCode').textContent = item.codigo || '-';
  document.getElementById('loanModalArticleType').textContent = item.tipoEquipo || '-';
  document.getElementById('loanModalArticleSede').textContent = item.sede || 'Sin sede';
  document.getElementById('loanModalArticleStatus').textContent = item.estado || '-';

  if (dueDateInput) {
    const defaultDueDate = new Date();
    defaultDueDate.setDate(defaultDueDate.getDate() + 3);

    dueDateInput.min = toDateTimeLocalString(now);
    dueDateInput.max = toDateTimeLocalString(maxDate);
    dueDateInput.value = toDateTimeLocalString(defaultDueDate);
  }

  const modalElement = document.getElementById('loanRequestModal');
  if (!modalElement) return;

  if (!loanRequestModalInstance) {
    loanRequestModalInstance = new bootstrap.Modal(modalElement);
  }

  loanRequestModalInstance.show();
}

async function confirmLoanRequest() {
  if (!selectedLoanItem) {
    showLoanModalError('No se encontró el artículo seleccionado.');
    return;
  }

  const dueDateInput = document.getElementById('loanDueDateInput');
  const confirmButton = document.getElementById('confirmLoanRequestBtn');

  if (!dueDateInput || !dueDateInput.value) {
    showLoanModalError('Debes seleccionar una fecha de devolución.');
    return;
  }

  const now = new Date();
  const selectedDueDate = new Date(dueDateInput.value);
  const maxAllowedDate = new Date();
  maxAllowedDate.setDate(maxAllowedDate.getDate() + 7);

  if (selectedDueDate <= now) {
    showLoanModalError('La fecha de devolución debe ser posterior a la fecha actual.');
    return;
  }

  if (selectedDueDate > maxAllowedDate) {
    showLoanModalError('No puedes solicitar un préstamo por más de una semana.');
    return;
  }

  clearLoanModalError();

  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.textContent = 'Confirmando...';
  }

  try {
    const response = await apiFetch('/api/loans', {
      method: 'POST',
      body: JSON.stringify({
        articleId: selectedLoanItem.id,
        borrowerName: localStorage.getItem(STORAGE_KEYS.username) || 'Usuario',
        borrowerEmail: localStorage.getItem(STORAGE_KEYS.username) || 'usuario@universidad.edu',
        dueDate: selectedDueDate.toISOString(),
        notes: `Préstamo solicitado desde la vista de equipos (${selectedLoanItem.nombre})`
      })
    });

    const data = await safeJson(response);

    if (!response.ok) {
      throw new Error(data?.message || 'No fue posible crear el préstamo.');
    }

    closeLoanRequestModal();
    showFeedback('equiposFeedback', 'Préstamo creado correctamente.', 'success');
    await loadEquipos();
  } catch (error) {
    console.error(error);
    showLoanModalError(error.message || 'Error creando el préstamo.');
  } finally {
    if (confirmButton) {
      confirmButton.disabled = false;
      confirmButton.textContent = 'Confirmar solicitud';
    }
  }
}

function setupLoanModal() {
  const confirmButton = document.getElementById('confirmLoanRequestBtn');
  if (!confirmButton) return;

  confirmButton.addEventListener('click', async () => {
    await confirmLoanRequest();
  });
}

function closeLoanRequestModal() {
  if (loanRequestModalInstance) {
    loanRequestModalInstance.hide();
  }
}

  function setupEquiposFilters() {
    if (!isEquiposPage) return;

    const filtersForm = document.getElementById('equiposFiltersForm');
    const searchForm = document.getElementById('equiposSearchForm');

    if (filtersForm) {
      filtersForm.addEventListener('submit', async e => {
        e.preventDefault();

        try {
          await loadEquipos();
        } catch (error) {
          console.error(error);
          showFeedback('equiposFeedback', error.message || 'Error cargando equipos.', 'danger');
        }
      });
    }

    if (searchForm) {
      searchForm.addEventListener('submit', async e => {
        e.preventDefault();

        try {
          await loadEquipos();
        } catch (error) {
          console.error(error);
          showFeedback('equiposFeedback', error.message || 'Error cargando equipos.', 'danger');
        }
      });
    }
  }

  function setupEquiposActions() {
    if (!isEquiposPage) return;

    document.addEventListener('click', async e => {
      const loanButton = e.target.closest('[data-loan-item-id]');
      const detailButton = e.target.closest('[data-detail-item-id]');

      if (loanButton) {
  const articleId = loanButton.getAttribute('data-loan-item-id');
  const item = equiposItemsCache.find(x => x.id === articleId);

  if (!item) {
    showFeedback('equiposFeedback', 'No se encontró el equipo seleccionado.', 'danger');
    return;
  }

  openLoanRequestModal(item);
}

      if (detailButton) {
        const articleId = detailButton.getAttribute('data-detail-item-id');
        alert(`Pendiente: ver detalle del artículo ${articleId}`);
      }
    });
  }

  function startOfWeek(date) {
    const result = new Date(date);
    const day = result.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    result.setDate(result.getDate() + diff);
    result.setHours(0, 0, 0, 0);
    return result;
  }

  function getCurrentDisplayedWeek() {
    const today = new Date();
    const start = startOfWeek(today);
    start.setDate(start.getDate() + (calendarWeekOffset * 7));

    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);

    return { start, end };
  }

  function formatWeekTitle(start, end) {
    const startText = start.toLocaleDateString('es-DO', { day: 'numeric', month: 'long' });
    const endText = end.toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' });
    return `${startText} - ${endText}`;
  }

  function isSameDay(dateA, dateB) {
    return dateA.getFullYear() === dateB.getFullYear() &&
           dateA.getMonth() === dateB.getMonth() &&
           dateA.getDate() === dateB.getDate();
  }

  function getCalendarLoanLabel(dueDate) {
    const now = new Date();
    const date = new Date(dueDate);

    if (date < now) return 'Urgente';
    if (isSameDay(date, now)) return 'Hoy';
    return 'Próximo';
  }

  function getCalendarItemClass(label) {
    switch ((label || '').toLowerCase()) {
      case 'urgente':
        return 'border-danger';
      case 'hoy':
        return 'border-primary';
      default:
        return 'border-warning';
    }
  }

  function renderCalendarWeek(loans, weekStart) {
    const weekGrid = document.getElementById('calendarWeekGrid');
    if (!weekGrid) return;

    const dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(date.getDate() + index);

      const items = loans
        .filter(loan => isSameDay(new Date(loan.dueDate), date))
        .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

      return {
        name: dayNames[index],
        date,
        items
      };
    });

    weekGrid.innerHTML = days.map(day => `
      <div class="col-12 col-md-6 col-xl">
        <div class="surface-card h-100">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <div>
              <h4 class="h6 mb-1">${day.name}</h4>
              <small class="text-muted">${day.date.toLocaleDateString('es-DO')}</small>
            </div>
            <span class="badge text-bg-light">${day.items.length}</span>
          </div>

          ${day.items.length === 0
            ? `<div class="text-muted small">Sin devoluciones.</div>`
            : `<div class="d-grid gap-3">
                ${day.items.map(item => {
                  const label = getCalendarLoanLabel(item.dueDate);
                  return `
                    <div class="notice-item ${getCalendarItemClass(label)}">
                      <div class="flex-grow-1">
                        <div class="fw-semibold">${item.article?.nombre || 'Artículo'}</div>
                        <div class="text-secondary small">${formatTime(item.dueDate)}</div>
                      </div>
                      <span class="badge ${getStatusBadgeClass(label)}">${label}</span>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </div>
      </div>
    `).join('');
  }

  async function loadCalendar() {
    if (!isCalendarPage) return;

    hideFeedback('calendarFeedback');

    const weekGrid = document.getElementById('calendarWeekGrid');
    const weekTitle = document.getElementById('calendarWeekTitle');

    if (weekGrid) {
      weekGrid.innerHTML = `
        <div class="col-12">
          <div class="text-muted">Cargando calendario...</div>
        </div>
      `;
    }

    const { start, end } = getCurrentDisplayedWeek();

    if (weekTitle) {
      weekTitle.textContent = formatWeekTitle(start, end);
    }

    const response = await apiFetch('/api/loans/active');

    if (!response.ok) {
      throw new Error('No fue posible cargar el calendario.');
    }

    const loans = await safeJson(response);
    const searchText = document.getElementById('calendarSearchInput')?.value?.trim().toLowerCase() || '';

    const filteredLoans = (loans || []).filter(loan => {
      const dueDate = new Date(loan.dueDate);
      const insideWeek = dueDate >= start && dueDate <= end;

      if (!insideWeek) return false;

      if (!searchText) return true;

      const articleName = loan.article?.nombre?.toLowerCase() || '';
      return articleName.includes(searchText);
    });

    renderCalendarWeek(filteredLoans, start);
    renderSidebarUserFromStorage();
    await loadNotificationWidgets();
  }

  function setupCalendarControls() {
    if (!isCalendarPage) return;

    const prevBtn = document.getElementById('prevWeekBtn');
    const nextBtn = document.getElementById('nextWeekBtn');
    const searchForm = document.getElementById('calendarSearchForm');

    if (prevBtn) {
      prevBtn.addEventListener('click', async () => {
        calendarWeekOffset -= 1;
        try {
          await loadCalendar();
        } catch (error) {
          console.error(error);
          showFeedback('calendarFeedback', error.message || 'Error cargando el calendario.', 'danger');
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', async () => {
        calendarWeekOffset += 1;
        try {
          await loadCalendar();
        } catch (error) {
          console.error(error);
          showFeedback('calendarFeedback', error.message || 'Error cargando el calendario.', 'danger');
        }
      });
    }

    if (searchForm) {
      searchForm.addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await loadCalendar();
        } catch (error) {
          console.error(error);
          showFeedback('calendarFeedback', error.message || 'Error cargando el calendario.', 'danger');
        }
      });
    }
  }
  function getFilteredNotifications() {
  const search = document.getElementById('notificationsSearchInput')?.value?.trim().toLowerCase() || '';
  const unreadOnly = document.getElementById('filterUnreadOnly')?.checked || false;

  const checkedTypes = Array.from(document.querySelectorAll('.notification-type-filter:checked'))
    .map(x => x.value);

  return notificationsCache.filter(notification => {
    if (unreadOnly && notification.isRead) {
      return false;
    }

    const type = notification.type || '';
    const knownTypes = ['LoanCreated', 'LoanReturned'];

    const matchesType =
      checkedTypes.includes(type) ||
      (checkedTypes.includes('__other__') && !knownTypes.includes(type));

    if (!matchesType) {
      return false;
    }

    if (!search) {
      return true;
    }

    const title = (notification.title || '').toLowerCase();
    const message = (notification.message || '').toLowerCase();

    return title.includes(search) || message.includes(search);
  });
}

function renderNotificationsPageList(items) {
  const list = document.getElementById('notificationsList');
  if (!list) return;

  if (!items || items.length === 0) {
    list.innerHTML = `<div class="text-muted">No hay notificaciones para mostrar.</div>`;
    return;
  }

  list.innerHTML = items.map(notification => {
    const iconData = getNotificationIcon(notification.type);

    return `
      <div class="notice-item ${notification.isRead ? '' : 'border-primary'}">
        <div class="notice-icon ${iconData.wrapper.replace('-subtle', '')}">
          <i class="bi ${iconData.icon}"></i>
        </div>

        <div class="flex-grow-1">
          <div class="d-flex justify-content-between align-items-start gap-3 flex-wrap">
            <div>
              <div class="fw-semibold">${notification.title || 'Notificación'}</div>
              <div class="text-secondary small mt-1">${notification.message || ''}</div>
            </div>

            <div class="text-end">
              ${notification.isRead
                ? '<span class="badge text-bg-light">Leída</span>'
                : '<span class="badge text-bg-primary">Nueva</span>'}
              <div class="small text-muted mt-2">${timeAgo(notification.createdAtUtc)}</div>
            </div>
          </div>

          <div class="d-flex gap-2 mt-3">
            ${notification.isRead
              ? ''
              : `<button class="btn btn-sm btn-outline-primary" type="button" data-mark-read-id="${notification.id}">
                   Marcar como leída
                 </button>`}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderNotificationsUnreadSummary() {
  const unreadBadge = document.getElementById('notificationsUnreadBadge');
  if (!unreadBadge) return;

  const unreadCount = notificationsCache.filter(x => !x.isRead).length;
  unreadBadge.textContent = `${unreadCount} nueva${unreadCount === 1 ? '' : 's'}`;
}
async function loadNotificationsPage() {
  if (!isNotificationsPage) return;

  hideFeedback('notificationsFeedback');

  const list = document.getElementById('notificationsList');
  if (list) {
    list.innerHTML = `<div class="text-muted">Cargando notificaciones...</div>`;
  }

  const response = await apiFetch('/api/notifications');

  if (!response.ok) {
    throw new Error('No fue posible cargar las notificaciones.');
  }

  notificationsCache = await safeJson(response) || [];

  renderSidebarUserFromStorage();
  renderNotificationsUnreadSummary();
  renderNotificationsPageList(getFilteredNotifications());
  await loadNotificationWidgets();
}
async function markNotificationAsRead(notificationId) {
  const response = await apiFetch(`/api/notifications/${notificationId}/read`, {
    method: 'PUT'
  });

  if (!response.ok) {
    const data = await safeJson(response);
    throw new Error(data?.message || 'No fue posible marcar la notificación como leída.');
  }
}

async function markAllNotificationsAsRead() {
  const response = await apiFetch('/api/notifications/read-all', {
    method: 'PUT'
  });

  if (!response.ok) {
    const data = await safeJson(response);
    throw new Error(data?.message || 'No fue posible marcar todas como leídas.');
  }
}
function setupNotificationsPage() {
  if (!isNotificationsPage) return;

  const filtersForm = document.getElementById('notificationsFiltersForm');
  const searchForm = document.getElementById('notificationsSearchForm');
  const clearFiltersBtn = document.getElementById('clearNotificationsFiltersBtn');
  const markAllReadBtn = document.getElementById('markAllReadBtn');

  if (filtersForm) {
    filtersForm.addEventListener('submit', e => {
      e.preventDefault();
      renderNotificationsPageList(getFilteredNotifications());
    });
  }

  if (searchForm) {
    searchForm.addEventListener('submit', e => {
      e.preventDefault();
      renderNotificationsPageList(getFilteredNotifications());
    });
  }

  if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener('click', () => {
      const unreadOnly = document.getElementById('filterUnreadOnly');
      if (unreadOnly) unreadOnly.checked = false;

      document.querySelectorAll('.notification-type-filter').forEach(input => {
        input.checked = true;
      });

      const searchInput = document.getElementById('notificationsSearchInput');
      if (searchInput) searchInput.value = '';

      renderNotificationsPageList(getFilteredNotifications());
    });
  }

  if (markAllReadBtn) {
    markAllReadBtn.addEventListener('click', async () => {
      try {
        await markAllNotificationsAsRead();
        showFeedback('notificationsFeedback', 'Todas las notificaciones fueron marcadas como leídas.', 'success');
        await loadNotificationsPage();
      } catch (error) {
        console.error(error);
        showFeedback('notificationsFeedback', error.message || 'Error actualizando notificaciones.', 'danger');
      }
    });
  }

  document.addEventListener('click', async e => {
    const markReadBtn = e.target.closest('[data-mark-read-id]');
    if (!markReadBtn) return;

    const notificationId = markReadBtn.getAttribute('data-mark-read-id');

    try {
      await markNotificationAsRead(notificationId);
      await loadNotificationsPage();
    } catch (error) {
      console.error(error);
      showFeedback('notificationsFeedback', error.message || 'Error actualizando la notificación.', 'danger');
    }
  });
}

  setupLogoutLinks();

  if (isLoginPage) {
    setupLoginPage();
  } else {
    requireAuth();
    renderSidebarUserFromStorage();
    setupNewLoanButton();
    setupEquiposFilters();
    setupEquiposActions();
    setupCalendarControls();
    setupNotificationsPage();
    setupLoanModal();

    if (isDashboardPage) {
      loadDashboard().catch(error => {
        console.error(error);
        alert(error.message || 'Error cargando el dashboard.');
      });
    } else if (isEquiposPage) {
      loadEquipos().catch(error => {
        console.error(error);
        showFeedback('equiposFeedback', error.message || 'Error cargando equipos.', 'danger');
      });
    } else if (isCalendarPage) {
      loadCalendar().catch(error => {
        console.error(error);
        showFeedback('calendarFeedback', error.message || 'Error cargando el calendario.', 'danger');
      });
    } 
      else if (isNotificationsPage) {
    loadNotificationsPage().catch(error => {
      console.error(error);
      showFeedback('notificationsFeedback', error.message || 'Error cargando notificaciones.', 'danger');
    });
  }else {
      loadNotificationWidgets().catch(error => {
        console.error(error);
      });
    }
  }

  window.CampusLoanAuth = {
    login,
    logout,
    requireAuth,
    isAuthenticated,
    apiFetch,
    getToken,
    getTenantId: () => localStorage.getItem(STORAGE_KEYS.tenantId),
    getUsername: () => localStorage.getItem(STORAGE_KEYS.username),
    getRole: () => localStorage.getItem(STORAGE_KEYS.role),
    getUserId: () => localStorage.getItem(STORAGE_KEYS.userId)
  };
});