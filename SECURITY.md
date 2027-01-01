# Toru security

Report a concern privately to the repository maintainer. Never include a real student email, message, one-time code or session cookie in a public issue.

## Identity and access

Student and admin sign-in use SMTP-delivered six-digit codes, with separate OTP namespaces. PostgreSQL stores keyed digests with a ten-minute lifetime and a five-attempt limit. Email and IP limits run in Redis. The student cookie holds a random identifier with a two-hour server-side session. The admin cookie has a separate one-hour idle timeout. Both cookies are HttpOnly and SameSite Strict, with Secure enabled in production.

The browser copies the readable csrfToken cookie into the X-CSRF-Token header on writes. The test-only exemption is for the API unit tests. The browser suite must exercise the normal middleware.

A new student has a ten-minute pending registration until they pass the self-declared age check. A completed profile and current consent records are required for chat. AES-256-GCM protects student email addresses, private message bodies and authenticator secrets in application storage. Campus posts are visible to eligible campus members and stored as text. The service can decrypt private messages for moderation. This is not end-to-end encryption.

## Deployment

Read the [deployment checklist](docs/DEPLOYMENT.md) before inviting students. Review logs, restore procedures, retention jobs, SMTP, proxy configuration, tenant policies, moderator access and legal placeholders in staging. Use synthetic accounts and an isolated local database for tests.
