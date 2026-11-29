'use strict';

const SCRIPT_FURTIVO = `
(function() {
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'plugins', { get: () => [1,2,3,4,5] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    window.chrome = { runtime: {} };
    const originalQuery = window.navigator.permissions.query;
    window.navigator.permissions.query = (parameters) =>
      parameters.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : originalQuery(parameters);
  } catch(e) {}
})();
`;

const SCRIPT_DETECTAR_EMAIL = `
(function() {
  try {
    const isEmail = (str) => {
      if (!str) return false;
      return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$/.test(str.trim());
    };

    // 1. Google accounts signout button aria-label
    let signOutBtn = document.querySelector('a[href*="SignOutOptions"]');
    if (signOutBtn) {
      let label = signOutBtn.getAttribute('aria-label') || '';
      let match = label.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) return match[0];
    }

    // 2. Elements with data-email attribute
    let dataEmailEl = document.querySelector('[data-email]');
    if (dataEmailEl) {
      let email = dataEmailEl.getAttribute('data-email');
      if (isEmail(email)) return email;
    }

    // 3. Input value that looks like an email
    let emailInput = document.querySelector('input[type="email"], input[name="identifier"], input[id*="email" i], input[name*="email" i]');
    if (emailInput && emailInput.value && isEmail(emailInput.value)) {
      return emailInput.value;
    }

    // 4. Header elements
    let profileHeader = document.querySelector('div[aria-label*="@"], div[title*="@"]');
    if (profileHeader) {
      let val = profileHeader.getAttribute('aria-label') || profileHeader.getAttribute('title') || '';
      let match = val.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) return match[0];
    }

    // 5. Common profile / account containers
    let elements = document.querySelectorAll('[class*="profile" i], [class*="user" i], [class*="account" i], [id*="profile" i], [id*="user" i], [id*="account" i], header, nav');
    for (let el of elements) {
      let text = el.innerText || '';
      let match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) {
        const email = match[0].toLowerCase();
        if (!email.includes('support') && !email.includes('info') && !email.includes('help') && !email.includes('service') && !email.includes('noreply')) {
          return match[0];
        }
      }
    }

    // 6. Generic body search
    let bodyText = document.body ? document.body.innerText : '';
    let match = bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
    if (match && isEmail(match[0])) {
      const email = match[0].toLowerCase();
      if (!email.includes('support') && !email.includes('info') && !email.includes('help') && !email.includes('service') && !email.includes('noreply')) {
        return match[0];
      }
    }
  } catch(e) {}
  return null;
})();
`;

const SCRIPT_FECHAR_AVISOS = `
(function() {
  try {
    const notNowPatterns = [/not now/i, /not_now/i, /dismiss/i, /close/i, /cancel/i, /no thanks/i, /later/i, /not now, thanks/i];
    
    const matchesPattern = (text) => {
      if (!text) return false;
      const clean = text.trim().toLowerCase();
      if (clean.length > 40) return false;
      return notNowPatterns.some(pat => pat.test(clean));
    };

    const checkAndClick = (el) => {
      if (!el) return false;
      const text = el.textContent || el.innerText || '';
      if (matchesPattern(text)) {
        const clickTarget = el.closest('button') || el.closest('a') || el;
        clickTarget.click();
        const rect = clickTarget.getBoundingClientRect();
        const opts = { bubbles: true, view: window, clientX: rect.left + rect.width/2, clientY: rect.top + rect.height/2 };
        clickTarget.dispatchEvent(new MouseEvent('mousedown', opts));
        clickTarget.dispatchEvent(new MouseEvent('mouseup', opts));
        clickTarget.dispatchEvent(new MouseEvent('click', opts));
        return true;
      }
      return false;
    };

    const elements = document.querySelectorAll('button, a, div, span, p, [role="button"]');
    for (let el of elements) {
      if (checkAndClick(el)) return true;
    }

    const scanShadowDOM = (root) => {
      if (!root) return false;
      const shadowEls = root.querySelectorAll('*');
      for (let el of shadowEls) {
        if (el.shadowRoot) {
          if (scanShadowDOM(el.shadowRoot)) return true;
        }
        if (checkAndClick(el)) return true;
      }
      return false;
    };
    if (scanShadowDOM(document)) return true;

    let closeBtn = document.querySelector('[aria-label*="close" i], [class*="close" i] button, [class*="modal" i] svg, .tiktok-modal-close, [class*="ButtonClose"]');
    if (closeBtn) {
      closeBtn.click();
      return true;
    }
  } catch(e) {}
  return false;
})();
`;

module.exports = { SCRIPT_FURTIVO, SCRIPT_DETECTAR_EMAIL, SCRIPT_FECHAR_AVISOS };
