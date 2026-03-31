document.addEventListener('DOMContentLoaded', () => {
  // Simulación de búsquedas
  const searchForms = document.querySelectorAll('[data-demo-search]');
  searchForms.forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const input = form.querySelector('input');
      const query = input?.value?.trim() || 'sin texto';

      alert(`Búsqueda de demostración: "${query}". Aquí luego conectarás el endpoint del API.`);
    });
  });

  // Simulación de acciones de botones
  const demoButtons = document.querySelectorAll('[data-demo-action]');
  demoButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-demo-action');

      alert(`Acción de demostración: ${action}. Lista para conectar al API.`);
    });
  });

  // Ejemplo futuro de integración con API (comentado)
  /*
  async function login(email, password) {
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (!response.ok) throw new Error(data.message);

      console.log('Login exitoso:', data);
    } catch (error) {
      console.error('Error:', error.message);
    }
  }
  */
});