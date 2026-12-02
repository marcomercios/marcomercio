/**
 * js/ui.js
 * Interacciones de la interfaz: aparición al hacer scroll, avisos (toast) y menú móvil.
 */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Aparición suave al hacer scroll ----
const revealObserver = ('IntersectionObserver' in window && !reduceMotion)
  ? new IntersectionObserver((entries) => {
      entries.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return;
        target.classList.add('visible');
        revealObserver.unobserve(target);
        // Al terminar, quitamos las clases para no interferir con los hover de las tarjetas
        setTimeout(() => {
          target.classList.remove('reveal', 'visible');
          target.style.transitionDelay = '';
        }, 1200);
      });
    }, { threshold: 0.12 })
  : null;

export function observeReveal(elements) {
  if (!revealObserver) return;
  [...elements].forEach((el, index) => {
    el.classList.add('reveal');
    el.style.transitionDelay = `${Math.min(index, 5) * 80}ms`;
    revealObserver.observe(el);
  });
}

// ---- Aviso discreto (toast) ----
let toastTimer;

export function showToast(message, { actionLabel, onAction } = {}) {
  const toast = document.getElementById('toast');
  if (!toast) return;

  const text = document.createElement('span');
  text.textContent = message;
  toast.replaceChildren(text);

  if (actionLabel && onAction) {
    const action = document.createElement('button');
    action.type = 'button';
    action.textContent = actionLabel;
    action.addEventListener('click', () => {
      onAction();
      toast.classList.remove('show');
    });
    toast.appendChild(action);
  }

  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

// ---- Menú hamburguesa (móvil) y secciones estáticas ----
document.addEventListener('DOMContentLoaded', () => {
  const menuBtn = document.getElementById('menu-toggle');
  const navLinks = document.getElementById('nav-links');

  if (menuBtn && navLinks) {
    const setMenu = (open) => {
      navLinks.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    menuBtn.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
    navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
  }

  observeReveal(document.querySelectorAll(
    '.hero-content, .section-title, .title-underline, .category-filters, .catalog-tools, .category-card, .trust-item, .quote'
  ));
});