# Data management options

**In short:** DreamSuite keeps the web Admin's own records in PostgreSQL, and that database can live on your own
server, on Render, on Azure, on AWS, on **Databricks Lakebase** or on **Snowflake Postgres**. Separately, each Mission
can read from the team's **Databricks** SQL warehouse or **Snowflake** account, so agents can look at real data while
they build, read only, with the token kept in that PC's vault.

**Status, said plainly:** the Admin's test suite runs on PostgreSQL 16, 17, 18 and 19 with TLS required and the
certificate checked, and the Mission connectors are tested against stand-in servers that answer the way each
company's published API says. Neither has yet been run against a live Databricks or Snowflake account. Until a release
note says so, they are **built to Databricks' and Snowflake's published interfaces, not yet proven on a live account**.
The Connection check below is how a team proves it on their own account.

## 1. Where the Admin's database can live

The Admin needs PostgreSQL 16 or later, one database and one user that may create tables in it (the Admin makes and
upgrades its own tables at start, under a lock). Set `DATABASE_URL`, then TLS with `DATABASE_SSL=require` or, when the
database's certificate is signed by the service's own authority, `DATABASE_CA` ([WEB-EDITION.md](WEB-EDITION.md),
Settings). Leave `sslmode` out of `DATABASE_URL` when you use either: the server refuses to start on both.

| Home | What to set | Notes |
|---|---|---|
| Your own server, Docker Compose | Included ([SELF-HOSTING.md](SELF-HOSTING.md)) | PostgreSQL 18 runs beside the Admin |
| Render | Made by the Blueprint | Render's PostgreSQL |
| Azure | Made by `web/deploy/azure/dreamsuite.bicep` ([CLOUD.md](CLOUD.md)) | Private to its network, `DATABASE_SSL=require` |
| AWS | Made by `web/deploy/aws/dreamsuite.yaml` ([CLOUD.md](CLOUD.md)) | `DATABASE_CA` with Amazon's bundle, added to the image by the workflow |
| Databricks Lakebase | `DATABASE_URL=postgresql://<role>:<password>@<ep-...host>:5432/databricks_postgres` and `DATABASE_SSL=require` | Lakebase requires TLS. New projects turn native password sign-in off: turn it on in the project's settings and make a Postgres role with a password for the Admin. If the certificate check fails, ask Databricks for the authority's certificate and set `DATABASE_CA` |
| Snowflake Postgres | `DATABASE_URL=postgresql://<user>:<password>@<host>.snowflake.app:5432/<database>` and `DATABASE_CA` set to your account's root certificate | Versions 16 to 18. Each account's server certificates are signed by its own Snowflake authority: download it in Snowsight (the instance's More options, Download certificate) or with `DESCRIBE POSTGRES INSTANCE` |

Whichever you pick, the Admin's records stay the same: people, roles, Missions, work, chat (sealed), tickets, stories,
clients (sealed) and the audit log. Sign-in vaults and the chat and client keys stay in the data folder, never in the
database. Moving between homes is a `pg_dump` and restore plus a copy of the data folder.

Docs used: [Lakebase connection strings](https://docs.databricks.com/aws/en/oltp/projects/connection-strings),
[Lakebase release notes](https://docs.databricks.com/aws/en/release-notes/lakebase/),
[Connecting to Snowflake Postgres](https://docs.snowflake.com/en/user-guide/snowflake-postgres/connecting-to-snowflakepg),
[Snowflake Postgres SSL certificates](https://docs.snowflake.com/en/user-guide/snowflake-postgres/postgres-ssl-certs).

## 2. Mission data connections (read only)

A Mission can name one data connection: Databricks (a SQL warehouse) or Snowflake (a warehouse and a role). Agents then
have a `data_query` tool that runs **one reading statement** (SELECT, WITH, SHOW, DESCRIBE or EXPLAIN) and gets back
at most 200 rows and 1 MB, as text.

| Guard | How |
|---|---|
| The token | `DATABRICKS_TOKEN` or `SNOWFLAKE_TOKEN` in the PC vault, used for the one call; never shown to the agent, removed from anything that comes back |
| Where it goes | Only to the service's own address (`*.cloud.databricks.com`, `*.azuredatabricks.net`, `*.gcp.databricks.com`, `*.snowflakecomputing.com`), over HTTPS with redirects off |
| Read only | DreamSuite refuses more than one statement and any statement that is not a reading one. **The real wall is yours:** give the token a role that can only read (Snowflake: a programmatic access token restricted to a read-only role; Databricks: a token for a user or service principal with only SELECT grants) |
| Who allows it | The person at the PC allows each query with their 2FA Auth Code on the approval card, which shows the query, or ticks the box to let that agent query for 30 minutes; allowing a key action never allows data queries, nor the other way round; locking the app ends every window. A refused query never leaves |
| Changing the setting | Saving or removing a Mission's data connection needs the 2FA Auth Code, since the setting says where the token goes |
| What leaves to the AI | The rows the agent asked for go into its conversation, and so to the AI service it runs on. Point connections at data your team may share with that service |

**Set it up:** in DreamSuite on the PC, open the Mission, then the **Data** screen, card **Data connection**: pick
Databricks or Snowflake, type the host, the warehouse (and for Snowflake the read-only role), optionally a catalog or
database and a schema, type your 2FA Auth Code and Save. Add the token to the **Key vault** as `DATABRICKS_TOKEN` or
`SNOWFLAKE_TOKEN` (the card says which until it is there). Press **Connection check**: it runs `SELECT 1` and says
what came back.

Docs used: [Databricks Statement Execution API](https://docs.databricks.com/api/workspace/statementexecution),
[Snowflake SQL API reference](https://docs.snowflake.com/developer-guide/sql-api/reference),
[Snowflake programmatic access tokens](https://docs.snowflake.com/en/user-guide/programmatic-access-tokens).
