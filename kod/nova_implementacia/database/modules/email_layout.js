// =============================================================================
// Zdieľaná HTML obálka e-mailových šablón
// =============================================================================

const { escapeHtml } = require('./ics_builder');

function renderEmailDocument({
  headerTitle,
  headerSub = 'Automatická analýza pohovorov · FIIT Slovenská technická univerzita',
  headerBg = '#7c3aed',
  headerExtraHtml = '',
  extraCss = '',
  bodyHtml = '',
  footerHtml = '',
}) {
  return `
  <!DOCTYPE html>
  <html lang="sk">
  <head>
    <meta charset="utf-8">
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
      .email-card { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.06); }
      .email-header { background: ${headerBg}; padding: 30px 24px; color: white; text-align: center; }
      .email-header h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
      .email-header p { margin: 6px 0 0; opacity: 0.92; font-size: 13px; }
      .email-body { padding: 32px 28px; line-height: 1.6; }
      .info-row { display: flex; margin-bottom: 8px; font-size: 14px; }
      .info-label { font-weight: 600; width: 140px; color: #64748b; }
      .info-value { font-weight: 700; color: #0f172a; }
      .btn-container { text-align: center; margin: 22px 0; }
      .notice { font-size: 12px; color: #64748b; background: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 12px; margin-top: 20px; }
      .reason-box { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 10px 14px; font-size: 13px; color: #475569; margin: 16px 0; }
      .email-footer { background: #f8fafc; padding: 16px 20px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
      ${extraCss}
    </style>
  </head>
  <body>
    <div class="email-card">
      <div class="email-header">
        <h1>${escapeHtml(headerTitle)}</h1>
        <p>${escapeHtml(headerSub)}</p>
        ${headerExtraHtml}
      </div>
      <div class="email-body">
        ${bodyHtml}
      </div>
      <div class="email-footer">
        ${footerHtml}
      </div>
    </div>
  </body>
  </html>
  `.trim();
}

module.exports = { renderEmailDocument };
