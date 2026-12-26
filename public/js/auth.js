/* SW Hotels - Login & Registration Controller */

document.addEventListener('DOMContentLoaded', () => {
  renderNavbar();
  renderFooter();

  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('login-submit');
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      try {
        const res = await SW.api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('login-email').value.trim(),
            password: document.getElementById('login-password').value
          })
        });
        SW.setSession(res.token, res.user);
        SW.toast(`Welcome back, ${res.user.name}!`, 'success');
        setTimeout(() => {
          window.location.href = res.user.role === 'admin' ? '/admin' : '/dashboard';
        }, 550);
      } catch (err) {
        SW.toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });
  }

  const regForm = document.getElementById('register-form');
  if (regForm) {
    const contactInput = document.getElementById('reg-contact');
    SW.bindNumericContact(contactInput, document.getElementById('reg-contact-counter'));

    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const contact = contactInput.value.trim();
      if (!/^\d{10}$/.test(contact)) {
        SW.toast('Contact number must be exactly 10 digits.', 'error');
        contactInput.focus();
        return;
      }

      const btn = document.getElementById('reg-submit');
      btn.disabled = true;
      btn.textContent = 'Creating Account...';
      try {
        const res = await SW.api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('reg-name').value.trim(),
            email: document.getElementById('reg-email').value.trim(),
            contact,
            address: document.getElementById('reg-address').value.trim(),
            password: document.getElementById('reg-password').value
          })
        });
        SW.setSession(res.token, res.user);
        SW.toast('Account created! Welcome to SW Hotels.', 'success');
        setTimeout(() => {
          window.location.href = '/dashboard';
        }, 650);
      } catch (err) {
        SW.toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Create Account';
      }
    });
  }
});
