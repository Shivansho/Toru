import nodemailer from 'nodemailer';

const smtpHost = process.env.SMTP_HOST || 'localhost';
const smtpPort = parseInt(process.env.SMTP_PORT || '1025', 10);
const smtpUser = process.env.SMTP_USER || '';
const smtpPass = process.env.SMTP_PASS || '';
const mailFrom = process.env.MAIL_FROM || 'noreply@campuschat.local';

export const mailer = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: process.env.NODE_ENV === 'production' && smtpPort !== 465,
  connectionTimeout: 10000,
  socketTimeout: 15000,
  auth: smtpUser ? { user: smtpUser, pass: smtpPass } : undefined,
});

export async function sendAccountLink(to: string, link: string, reset: boolean) {
  const action = reset ? 'Reset your Toru password' : 'Verify your college email';
  await mailer.sendMail({
    from: mailFrom,
    to,
    subject: action,
    text:
      action +
      ' by opening this private link within 15 minutes.\n\n' +
      link +
      '\n\nNever forward this link. If you did not request it, ignore this message.',
  });
}
