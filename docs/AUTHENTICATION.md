# How Toru signs people in

Browser requests use the same HTTPS site. Caddy strips /api before Express dispatches to the student or administrator router. The web client obtains a CSRF cookie and echoes it in a header for writes. Session cookies are separate, HttpOnly, SameSite Strict and Secure in production.

## Student registration

1. The [login form](../apps/web/src/components/Welcome.tsx) posts the college email and purpose to /api/auth/request-link. The [router](../apps/api/src/routes/auth.ts) checks the active campus, [email pattern and study year](../packages/shared/src/email.ts), account status, bans, age cooldown and request limits. A neutral response avoids confirming membership.
2. The [link service](../apps/api/src/services/accountLink.ts) creates a random 32-byte token. Redis keeps a keyed digest, encrypted account details and a latest-link pointer for 15 minutes. The [mail sender](../apps/api/src/mailer.ts) sends the token in a URL fragment. Opening the page clears the fragment from the address bar. A GET alone never activates the account.
3. The student chooses a Toru password. POST /api/auth/set-password consumes the latest link once, rechecks eligibility and uses [salted scrypt](../apps/api/src/services/password.ts). The provisional cookie references a ten-minute Redis record. The [age check](../apps/api/src/routes/onboarding.ts) discards the date of birth. A successful check saves the student, password hash and age result together. The account needs an alias and current consent before chat.
4. PostgreSQL stores the email encrypted with AES-256-GCM and a separate HMAC lookup value. The email domain, programme and cohort determine access. Other students see an alias. Operators with the keys can access stored data.

## Returning students

POST /api/auth/login validates eligibility and the password, then sets a random session ID backed by Redis for two hours. [Socket.IO](../apps/api/src/socket.ts) reads that cookie, checks account eligibility and joins the campus room. Logout removes the session and closes its sockets. Password recovery uses the reset purpose, changes the password, revokes existing sessions and requires a fresh login.

## Administrator

The [owner login](../apps/api/src/routes/admin.ts) checks the configured email against the admin lookup, verifies the independently generated password and enforces a previously enrolled authenticator if present. A separate Redis session has a one-hour idle lifetime. The dashboard also signs out after 15 minutes of inactivity. Student registration cannot grant an administrator role. A [report reviewer](../apps/api/src/routes/admin_reports.ts) can read reported messages and must give a reason for a decision. Email OTP login is disabled for both roles.
