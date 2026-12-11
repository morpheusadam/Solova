#!/bin/sh
# Container entrypoint: apply pending migrations, then start Next.
# First-run setup (admin user, settings, chart of accounts, templates) happens
# inside the server on boot — see src/server/bootstrap.ts.
set -e

prisma migrate deploy --schema=./prisma/schema

exec node server.js
