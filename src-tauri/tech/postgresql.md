---
id: postgresql
name: PostgreSQL
area: Database
kind: service
licence: PostgreSQL
osi: yes
version: not pinned yet (each mission pins its own)
hosts: the mission's database host
ports: 5432 by default; on this PC it binds to 127.0.0.1 inside the mission's port block
keys: DATABASE_URL
sources: https://www.postgresql.org/support/versioning/, https://www.postgresql.org/docs/release/
---
## What it is
An open source relational database.

## In a mission
A Node mission talks to it through the pg package. The connection string is a secret: it lives in the vault as DATABASE_URL and never in a file in the repository.

## Keys
DATABASE_URL (the connection string, with its password).

## Backup and restore
pg_dump makes a backup and pg_restore or psql puts it back. Each mission's backups go in backups/<mission-id>/ once the Data page is built.

## Upgrades
A major version change needs a dump and restore or pg_upgrade; read the release notes first.
