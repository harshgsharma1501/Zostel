const config = require('../config');
const logger = require('../utils/logger');
const { AppError } = require('../utils/errors');

let customProvider = null;

function setEmailProvider(fn) {
  customProvider = fn;
}

async function sendEmail({ to, subject, htmlContent, textContent }) {
  if (customProvider) {
    return customProvider({ to, subject, htmlContent, textContent });
  }

  if (!config.brevo.apiKey) {
    logger.warn('BREVO_API_KEY is not configured; email not sent', { to, subject });
    return { skipped: true };
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.brevo.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: config.brevo.senderName,
        email: config.brevo.senderEmail,
      },
      to: [{ email: to }],
      subject,
      htmlContent,
      textContent,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    logger.error('Brevo email delivery failed', { status: res.status, body });
    throw new AppError('Email delivery service failed. Please verify Brevo API configuration.', 502, 'EMAIL_DELIVERY_FAILED');
  }

  return res.json().catch(() => ({ ok: true }));
}

module.exports = { sendEmail, setEmailProvider };
