# Run Toru on your computer

Toru is a browser-based, 18+ campus chat app. You need Node.js 24, pnpm 11.25 and Docker Compose. Run the commands from the project root.

## First launch

```sh
pnpm install --frozen-lockfile
pnpm run local:env
docker compose up -d --wait
pnpm exec prisma generate
pnpm run db:setup
pnpm run db:seed
pnpm dev
```

The environment script creates random local keys and refuses to overwrite an existing .env. Keep those keys across restarts. Database setup syncs a **fresh development database** and installs the append-only audit trigger. Seed once on an empty local database. Never run these demo commands against a live database.

## Try both sides of chat

1. Open [Toru](http://localhost:3000/login) and select **Create account**. Enter `river.demo_cs.26@college.example`. The last two digits represent the joining year, so choose a recent cohort if necessary.
2. Open [Mailpit](http://localhost:8025) on the same machine and open the latest verification link for your test student in the same browser profile. Choose a Toru password of at least 15 characters.
3. Complete the age check, choose a generated alias and review the documents. An under-18 result blocks activation for 24 hours for that email.
4. Use a second browser profile or private window with `sky.demo_cs.26@college.example`. Exchange messages in the campus room. Choose **One to one** and **Find someone** in both windows to match. Ending a conversation excludes an immediate rematch for ten minutes.
5. Use **Safety** in private chat or the menu next to a campus message to report or block. Sign in separately at [Admin](http://localhost:3000/admin/login) with `superadmin@college.example` and the generated password in .env.owner to review reports.

Use localhost consistently in the browser. Cookie scope and Socket.IO origin checks depend on the host. The web app proxies /api to Express on port 4000. Local chat connects to that same API on port 4000. Restrict Mailpit to your own machine.

## Later launches

```sh
docker compose up -d --wait
pnpm dev
```

Stop the development processes with Ctrl+C, then run `docker compose stop`. Keep the database volume and .env together. If the API cannot start, check the secret lengths, database schema, Redis, SMTP and allowed origin. See [testing](TESTING.md) for the separate test databases.
