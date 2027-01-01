# Toru verification

Run the local setup first. Run API tests only against **disposable** services. Their fixtures truncate the selected PostgreSQL tables and flush the selected Redis database. The test setup requires a database name ending in _test or _testdb and a dedicated local Redis database 14. Do not use shared or production resources.

In a separate POSIX shell using the default local Compose services, run the following from the repository root.

```sh
export DATABASE_URL='postgresql://user:password@127.0.0.1:5432/toru_test?connection_limit=3'
export REDIS_URL='redis://127.0.0.1:6379/14'
pnpm run db:setup
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

The API tests use SMTP on 127.0.0.1 port 1025. The audit integration test needs the trigger installed by db:setup. Supertest runs with the test-only CSRF exemption. The browser tests use the regular API with CSRF enabled.

For the browser tests, start the seeded local demo with `pnpm dev` in a fresh shell without the exported test database variables. Run the commands below in a separate terminal with no real accounts or real SMTP credentials. These tests create synthetic accounts, a report and a block.

```sh
pnpm -F e2e exec playwright install chromium
pnpm -F e2e run browser
```

The tests use the local Mailpit HTTP inbox, two independent browser contexts, and the demo admin. They cover rejection of underage activation, onboarding, desktop and phone-sized views, campus chat, a private match, reporting, blocking, logout and admin review. No real mail is needed.
