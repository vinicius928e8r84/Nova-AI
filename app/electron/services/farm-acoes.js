'use strict';

const TEXTO_PADRAO_DO_COMENTARIO = 'Great content! 🔥';
const ESPERA_DE_ASSISTIR_EM_MS = 45000;

const SCRIPT_CURTIR = `
      (async () => {
        try {
          // Human scroll simulation
          window.scrollBy({ top: 350, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 2000 + Math.random() * 1000));
          window.scrollTo({ top: 0, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 1500));

          // YouTube selectors
          let btn = document.querySelector(
            'ytd-toggle-button-renderer:first-child button[aria-pressed], ' +
            '#top-level-buttons-computed ytd-toggle-button-renderer:first-child button, ' +
            'button[aria-label*="like" i]:not([aria-label*="dislike" i])'
          );
          // TikTok
          if (!btn) btn = document.querySelector('[data-e2e="like-icon"], [class*="likeWrapper"]');
          // Instagram
          if (!btn) btn = document.querySelector('svg[aria-label*="Like" i]')?.closest('button');
          // Twitter
          if (!btn) btn = document.querySelector('[data-testid="like"]');

          if (!btn) return { success: false, error: 'Like button not found — try scrolling or logging in' };

          // Random offset jitter
          const rect = btn.getBoundingClientRect();
          btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: rect.x + (Math.random()-0.5)*6, clientY: rect.y + (Math.random()-0.5)*6 }));
          await new Promise(r => setTimeout(r, Math.random() * 500 + 400));
          btn.click();
          return { success: true };
        } catch(e) { return { success: false, error: e.message }; }
      })()
    `;

const SCRIPT_INSCREVER = `
      (async () => {
        try {
          // Simulate reading comments / human scrolling before subscribing
          window.scrollBy({ top: 450, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 2500 + Math.random() * 1000));
          window.scrollBy({ top: -300, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));
          window.scrollTo({ top: 0, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 1500));

          let btn = document.querySelector(
            'ytd-subscribe-button-renderer button, tp-yt-paper-button#subscribe-button, ' +
            'button[aria-label*="Subscribe" i], [class*="subscribe" i] button, ' +
            '[data-e2e="follow-button"], button[class*="follow" i]'
          );
          if (!btn) return { success: false, error: 'Subscribe/Follow button not found' };

          // Hover and wait
          btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          await new Promise(r => setTimeout(r, 600 + Math.random() * 400));
          btn.click();
          return { success: true };
        } catch(e) { return { success: false, error: e.message }; }
      })()
    `;

const scriptDeComentario = texto => `
      (async () => {
        try {
          window.scrollBy({ top: 700, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 2200));

          let box = document.querySelector(
            '#simplebox-placeholder, [aria-label*="Add a comment" i], ' +
            '[placeholder*="comment" i], .DPvwYc, [contenteditable="true"]'
          );
          if (!box) return { success: false, error: 'Comment box not found' };

          box.click();
          await new Promise(r => setTimeout(r, 800));

          // Type human-like
          const text = ${JSON.stringify(texto)};
          const active = document.activeElement;
          for (const ch of text) {
            const ev = new KeyboardEvent('keypress', { key: ch, charCode: ch.charCodeAt(0), bubbles: true });
            active.dispatchEvent(new InputEvent('input', { data: ch, inputType: 'insertText', bubbles: true }));
            if (active.isContentEditable) {
              document.execCommand('insertText', false, ch);
            } else {
              active.value = (active.value || '') + ch;
              active.dispatchEvent(new Event('input', { bubbles: true }));
            }
            await new Promise(r => setTimeout(r, Math.random() * 90 + 50));
          }

          await new Promise(r => setTimeout(r, 1200));

          const submitBtn = document.querySelector(
            '[aria-label="Comment" i], #submit-button button, button[type="submit"], ' +
            '.commentBox-submitBtn, [data-e2e="comment-post"]'
          );
          if (submitBtn) { submitBtn.click(); return { success: true }; }
          return { success: false, error: 'Submit button not found' };
        } catch(e) { return { success: false, error: e.message }; }
      })()
    `;

const SCRIPT_COMPARTILHAR = `
      (async () => {
        try {
          const btn = document.querySelector(
            'button[aria-label*="share" i], [data-e2e="share-icon"], ' +
            '[aria-label*="Share" i], .share-button'
          );
          if (!btn) return { success: false, error: 'Share button not found' };
          btn.click();
          return { success: true };
        } catch(e) { return { success: false, error: e.message }; }
      })()
    `;

const textoDoComentario = comentario => comentario || TEXTO_PADRAO_DO_COMENTARIO;

const ACOES_NA_PAGINA = {
  like: { aviso: () => `👍 Looking for Like button...`, script: () => SCRIPT_CURTIR },
  subscribe: { aviso: () => `🔔 Looking for Subscribe button...`, script: () => SCRIPT_INSCREVER },
  comment: {
    aviso: comentario => `💬 Typing comment: "${textoDoComentario(comentario).substring(0, 30)}..."`,
    script: comentario => scriptDeComentario(textoDoComentario(comentario)),
  },
  share: { aviso: () => `📤 Looking for Share button...`, script: () => SCRIPT_COMPARTILHAR },
};

const janelaDaPagina = pagina => ({
  webContents: { executeJavaScript: async script => pagina.evaluate(script) },
});

async function rodarNaPagina(janela, script) {
  try {
    return await janela.webContents.executeJavaScript(script) || { success: true };
  } catch (e) { return { success: false, error: e.message }; }
}

async function assistir(farm, perfilId) {
  farm._log(perfilId, `👁 Watching for 45s...`, 'info');
  await farm._sleep(ESPERA_DE_ASSISTIR_EM_MS);
  return { success: true };
}

const acaoNaPagina = acao => (typeof acao === 'string' && Object.hasOwn(ACOES_NA_PAGINA, acao) ? ACOES_NA_PAGINA[acao] : null);

async function executarAcao(farm, janela, pedido) {
  const { acao, comentario, perfilId, plataforma } = pedido;
  farm._log(perfilId, `Platform: ${plataforma} | Action: ${acao}`, 'info');
  if (acao === 'watch') return assistir(farm, perfilId);
  const passo = acaoNaPagina(acao);
  if (!passo) return { success: false, error: 'Unknown action' };
  farm._log(perfilId, passo.aviso(comentario), 'info');
  return rodarNaPagina(janela, passo.script(comentario));
}

module.exports = { executarAcao, janelaDaPagina };
