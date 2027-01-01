# Self-host Toru for GLA University

Use this guide for a **fresh, single-server pilot**. Toru runs in a phone or desktop browser. You run the server, receive the reports and control access. No native phone app or paid hosting account is bundled.

## 1. Prepare the server

Use a Linux server with Docker Engine, Compose v2, Git and Node.js 24. Choose a hostname you control, point its DNS at the server and allow incoming TCP ports 80 and 443. Allow outbound SMTP to your mail provider. Use one hostname for the site, API and chat. Keep PostgreSQL, Redis and the internal application ports private.

```sh
git clone --single-branch --branch codex/toru-campus-chat https://github.com/Shivansho/Toru.git
cd Toru
node scripts/self-host.mjs
```

Run setup once. It creates **.env.production** and **.env.owner** with private permissions. Read .env.owner locally, put that generated administrator password in your password manager, then remove the plaintext file. Keep an encrypted, private backup of .env.production separately from database backups. Losing its keys can make emails and transcripts unreadable. Never share these files or run the demo seed on this server.

## 2. Fill the blank fields in .env.production

| Field | What to enter |
| --- | --- |
| TORU_HOST | The bare DNS name you control, without a scheme, port or trailing slash |
| ADMIN_BOOTSTRAP_EMAIL | Your private owner login address |
| SUPPORT_EMAIL | A working public mailbox you monitor for complaints and appeals |
| SMTP_HOST and SMTP_PORT | Your mail provider's server and port, 587 or 2525 with STARTTLS, or 465 with TLS |
| SMTP_USER and SMTP_PASS | Your provider's SMTP credentials, quoted with single quotes |
| MAIL_FROM | A sender address your provider has verified |

Use a sender domain you control. You do not need access to the university mail server. Turn off tracking and link rewriting for authentication emails so the URL fragment survives delivery. Do not give Toru your campus account password.

The first start registers GLA University and the gla.ac.in domain. It accepts two dot-separated alphanumeric name parts, an underscore, branch, dot, alphabetic subbranch, and a two-digit or four-digit admission year. Only cs and cse are enabled initially, both four years. The academic year starts on 1 July UTC. Verify actual subbranch formats with a consenting student before widening access. The campus name identifies eligible addresses and does not imply endorsement.

## 3. Start and verify

```sh
docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build --wait
docker compose --env-file .env.production -f docker-compose.prod.yml ps
```

Caddy serves HTTPS and routes /api and /socket.io to Express. The API applies migrations, installs the audit trigger and initializes one owner without demo accounts. Restarting preserves the campus settings. Redis is temporary. Restarting it clears sessions, verification links, matching queues and rate limits.

1. Open **/api/ready** over HTTPS. Expect ready. This checks the database and Redis. Test SMTP separately.
2. Visit **/admin/login** and sign in with your owner email and generated password. Check **College settings**. Edit course lengths there after first start. Changing the bootstrap variables will not replace an existing owner or reset campus settings.
3. Open **/legal/grievance-officer** signed out. Confirm the public contact and review all student notices with an appropriate reviewer before inviting students.
4. With two consenting eligible adults, use **Create account**, open each private email link, set a unique password, complete onboarding and exchange test messages. Check sign-out, sign-in, reset and expired links. If a message is missing, check the provider dashboard and API logs for delivery failures. Requests intentionally return a neutral response.
5. Send a test report. Under **Reports**, open the evidence, confirm who wrote each message, dismiss it with a reason and check **Audit log**. Monitor the report queue and public inbox yourself. There is no automatic email or university escalation.

## Operations

- Run `bash scripts/backup.sh` before updates and on a schedule. Move encrypted backups off the host. Rehearse `bash scripts/restore.sh backups/your-file.dump` on an isolated copy with matching keys. It replaces that database, stops traffic and clears sessions. If restore fails, investigate before restarting services.
- For upgrades, back up first, review changes, use `git pull --ff-only`, then repeat the Compose build command. Do not run migrations against an older untracked schema. Rehearse baselining on a clone, including old credentials, email hashes and encryption formats.
- For owner password replacement, run the setup script in a separate empty directory. Replace **only** ADMIN_PASSWORD_HASH in your original configuration, store the new password securely, stop the API and Redis, then repeat the Compose launch command. This signs everyone out.
- Review JobRun failures. Hourly cleanup preserves active reviews and locked chats. Large deletions pause for inspection. Set backup expiry and a policy for retained account, audit and complaint records.
- Before broader use, verify mail delivery, backup restoration, monitoring, campus access rules, independent security and privacy review and load under expected traffic. Age is self-declared. Moderation relies on local rules, configured word lists and human review. This setup has one API process.
