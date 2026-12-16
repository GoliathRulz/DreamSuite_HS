#!/usr/bin/env bash
# pg-versions.sh - runs the web Admin's whole test suite on each PostgreSQL version installed here, the way managed
# databases (RDS, Azure, Databricks Lakebase, Snowflake Postgres) are reached: over TLS only, with the server's
# certificate checked against its own authority (DATABASE_CA), and a password (SCRAM) for a role that is not a superuser.
# Flow: make a throwaway authority and server certificate -> for each version: initdb, hostssl-only scram rules, start,
#   make the role and database -> npm test with DREAMSUITE_TEST_DB, DREAMSUITE_TEST_DB_CA and PGPASSWORD -> stop and remove.
# Works with: web/test/*.test.mjs (TLS_DB), web/server/lib/config.mjs and db.mjs (DATABASE_CA), docs/DATA.md.
# Run from web/: PG_VERSIONS="16 17 18 19" test/pg-versions.sh (as root, the clusters run as the postgres user).
set -euo pipefail

# Runs a PostgreSQL program as the postgres user when this script runs as root (initdb refuses root).
pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }

# The versions to test, the folder for the throwaway clusters, and the first port.
VERSIONS="${PG_VERSIONS:-16 17 18 19}"
WORK="$(mktemp -d /tmp/ds-pgv.XXXXXX)"
PORT0=55460
PASS="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
trap 'for d in "$WORK"/pg*; do [ -d "$d" ] && pg "$(cat "$d.bin")/pg_ctl" -D "$d" -m fast stop >/dev/null 2>&1 || true; done; rm -rf "$WORK"' EXIT

# A throwaway authority and a server certificate for localhost signed by it.
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=DreamSuite test authority" \
  -keyout "$WORK/ca.key" -out "$WORK/ca.pem" >/dev/null 2>&1
openssl req -newkey rsa:2048 -nodes -subj "/CN=localhost" -keyout "$WORK/server.key" -out "$WORK/server.csr" >/dev/null 2>&1
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\n' > "$WORK/san.ext"
openssl x509 -req -in "$WORK/server.csr" -CA "$WORK/ca.pem" -CAkey "$WORK/ca.key" -CAcreateserial -days 1 \
  -extfile "$WORK/san.ext" -out "$WORK/server.pem" >/dev/null 2>&1
chmod 600 "$WORK/server.key"
chmod 755 "$WORK"
[ "$(id -u)" = 0 ] && chown postgres "$WORK" "$WORK/server.key" "$WORK/server.pem"

status=0
i=0
for v in $VERSIONS; do
  bin="/usr/lib/postgresql/$v/bin"
  [ -x "$bin/initdb" ] || { echo "PostgreSQL $v: not installed, skipped"; continue; }
  d="$WORK/pg$v"
  port=$((PORT0 + i))
  i=$((i + 1))
  echo "$bin" > "$d.bin"
  pg "$bin/initdb" -D "$d" -U postgres --auth-local=trust --auth-host=reject >/dev/null
  pg cp "$WORK/server.pem" "$WORK/server.key" "$d/"
  pg tee -a "$d/postgresql.conf" >/dev/null <<CONF
listen_addresses = '127.0.0.1'
port = $port
unix_socket_directories = '$WORK'
ssl = on
ssl_cert_file = 'server.pem'
ssl_key_file = 'server.key'
password_encryption = 'scram-sha-256'
CONF
  # Plain TCP is refused; TLS with a password is the only way in.
  printf 'local all postgres trust\nhostnossl all all 0.0.0.0/0 reject\nhostssl dstest ds 127.0.0.1/32 scram-sha-256\n' |
    pg tee "$d/pg_hba.conf" >/dev/null
  pg "$bin/pg_ctl" -D "$d" -l "$d/start.log" -w start >/dev/null
  pg "$bin/psql" -h "$WORK" -p "$port" -U postgres -q -c "CREATE ROLE ds LOGIN PASSWORD '$PASS'" -c "CREATE DATABASE dstest OWNER ds"
  echo "PostgreSQL $v (port $port, TLS + SCRAM, certificate checked):"
  out="$(DREAMSUITE_TEST_DB="postgresql://ds@localhost:$port/dstest" DREAMSUITE_TEST_DB_CA="$WORK/ca.pem" \
    PGPASSWORD="$PASS" npm test 2>&1)" || status=1
  printf '%s\n' "$out" | grep -E '^# (tests|pass|fail|skipped)' | sed 's/^/  /'
  if printf '%s\n' "$out" | grep -qE '^# (fail|skipped) [1-9]'; then
    status=1
    printf '%s\n' "$out" | grep -E 'not ok|error:|Error' | head -8 | sed 's/^/    /'
  fi
  if ! DREAMSUITE_TEST_DB="postgresql://ds@localhost:$port/dstest" DREAMSUITE_TEST_DB_CA="$WORK/ca.pem" PGPASSWORD="$PASS" \
    node -e "
      const pg = require('pg');
      const c = new pg.Client({ connectionString: process.env.DREAMSUITE_TEST_DB, ssl: { ca: require('fs').readFileSync(process.env.DREAMSUITE_TEST_DB_CA), rejectUnauthorized: true } });
      c.connect().then(() => c.query('SHOW server_version')).then((r) => { console.log('  server ' + r.rows[0].server_version); return c.end(); }).catch((e) => { console.error(e.message); process.exit(1); });
    "; then status=1; fi
  pg "$bin/pg_ctl" -D "$d" -m fast stop >/dev/null
done
exit $status
