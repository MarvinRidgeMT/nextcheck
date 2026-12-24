# NextCheck

Helps the people caring for someone who can't speak find out what's wrong, one check at a time. Built for GenHacks.

## Run it
You need Node 22 or newer, pnpm, uv and PostgreSQL.

```
pnpm install
pnpm dev
pnpm test
```

Sharing between phones also needs the server. `.env.example` lists its settings and database names.

```
pnpm api
```

The browser tests start their own server and use their own database:

```
createdb nextcheck_e2e
pnpm e2e
```

## Put it online
The `Dockerfile` puts the phone app and the server in one container, at one address. The host needs to allow WebSockets, and to set:

- `DATABASE_URL`: a PostgreSQL address. Leave out `channel_binding=require` if the address has it, because the server won't start with it.
- `ALLOWED_ORIGIN`: the live address, such as `https://nextcheck.example`.
- `PORT`: only if the host doesn't use 8000.

Then check it from the outside, and run the browser tests against it:

```
node scripts/check-live.mjs https://the-address
E2E_URL=https://the-address pnpm e2e
```

The plan is in `docs/nextcheck-build-plan.md`.
