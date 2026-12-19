// db.mjs - the web edition's PostgreSQL: one pool, numbered migrations applied once each in a transaction, and small
// helpers. Every row is a record of its own that grows in small steps (accounts, sessions, invites, the audit log);
// nothing rewrites a whole table (the SOTC storage rule). Key values never reach the database: each person's keys
// stay in their own sealed vault file (lib/core.mjs).
// Flow: server.mjs calls open(config) then migrate(); routes call q() with parameters, never with built SQL text.
// Works with: lib/auth.mjs (accounts, sessions, invites), lib/audit.mjs, docs/WEB-EDITION.md ("Data").
import pg from 'pg';

// Each migration runs once, in order, inside one transaction; a new one is added at the end, never edited after
// release.
const MIGRATIONS = [
  `CREATE TABLE accounts (
     id text PRIMARY KEY,
     name text NOT NULL UNIQUE CHECK (name ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
     role text NOT NULL CHECK (role IN ('owner', 'member')),
     created timestamptz NOT NULL DEFAULT now(),
     disabled boolean NOT NULL DEFAULT false
   );
   CREATE UNIQUE INDEX accounts_one_owner ON accounts (role) WHERE role = 'owner';
   CREATE TABLE sessions (
     id_hash text PRIMARY KEY,
     account text NOT NULL REFERENCES accounts (id),
     created timestamptz NOT NULL DEFAULT now(),
     seen timestamptz NOT NULL DEFAULT now(),
     ended timestamptz,
     ip text NOT NULL DEFAULT ''
   );
   CREATE TABLE invites (
     token_hash text PRIMARY KEY,
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     expires timestamptz NOT NULL,
     used timestamptz
   );
   CREATE TABLE audit (
     id bigserial PRIMARY KEY,
     at timestamptz NOT NULL DEFAULT now(),
     account text NOT NULL DEFAULT '',
     what text NOT NULL,
     ok boolean NOT NULL,
     detail text NOT NULL DEFAULT '',
     ip text NOT NULL DEFAULT ''
   );
   CREATE TABLE tries (
     who text PRIMARY KEY,
     fails integer NOT NULL DEFAULT 0,
     until timestamptz NOT NULL DEFAULT now()
   );`,
  // 2: several devices, one Admin (lib/link.mjs). A device row keeps its public signing key only; a pairing keeps the
  // code's hash; a job keeps its action and result, never a 2FA Auth Code.
  `CREATE TABLE devices (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     account text NOT NULL REFERENCES accounts (id),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
     pubkey text NOT NULL UNIQUE,
     created timestamptz NOT NULL DEFAULT now(),
     seen timestamptz,
     seq bigint NOT NULL DEFAULT 0,
     ip text NOT NULL DEFAULT '',
     info jsonb NOT NULL DEFAULT '{}',
     unlinked timestamptz
   );
   CREATE TABLE pairings (
     code_hash text PRIMARY KEY,
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     expires timestamptz NOT NULL,
     used timestamptz,
     device text
   );
   CREATE TABLE jobs (
     id bigserial PRIMARY KEY,
     device text NOT NULL REFERENCES devices (id),
     action text NOT NULL,
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     expires timestamptz NOT NULL,
     state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'approved', 'sent', 'done', 'failed', 'cancelled', 'expired')),
     sent timestamptz,
     ended timestamptz,
     result text NOT NULL DEFAULT ''
   );
   CREATE INDEX jobs_device_state ON jobs (device, state);`,
  // 3: roles and Missions (lib/roles.mjs, lib/missions.mjs). Members become Power users; an invite carries its role;
  // a changed switch is one row; a Mission keeps its people and devices as rows of their own.
  `ALTER TABLE accounts DROP CONSTRAINT accounts_role_check;
   UPDATE accounts SET role = 'power' WHERE role = 'member';
   ALTER TABLE accounts ADD CONSTRAINT accounts_role_check CHECK (role IN ('owner', 'admin', 'lead', 'power', 'viewer', 'client'));
   ALTER TABLE invites ADD COLUMN role text NOT NULL DEFAULT 'power' CHECK (role IN ('admin', 'lead', 'power', 'viewer', 'client'));
   CREATE TABLE role_switches (
     role text NOT NULL,
     perm text NOT NULL,
     on_ boolean NOT NULL,
     set_by text NOT NULL REFERENCES accounts (id),
     set_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (role, perm)
   );
   CREATE TABLE missions (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     name text NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 60),
     repo text NOT NULL DEFAULT '' CHECK (length(repo) <= 200),
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     archived timestamptz
   );
   CREATE TABLE mission_people (
     mission text NOT NULL REFERENCES missions (id),
     account text NOT NULL REFERENCES accounts (id),
     added_by text NOT NULL REFERENCES accounts (id),
     added timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (mission, account)
   );
   CREATE TABLE mission_devices (
     mission text NOT NULL REFERENCES missions (id),
     device text NOT NULL REFERENCES devices (id),
     added_by text NOT NULL REFERENCES accounts (id),
     added timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (mission, device)
   );`,
  // 4 (1.4.0): who's on what. Work items on a Mission with an owner, a stage (Development, Pre-production,
  // Production), the device and branch it lives on, a waiting handoff, and a timeline of every change. Mission briefs:
  // every version kept; one current per Mission; suggestions (from a person or an agent on a linked PC) wait for a yes.
  `CREATE TABLE work (
     id text PRIMARY KEY,
     mission text NOT NULL REFERENCES missions (id),
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     owner text REFERENCES accounts (id),
     stage text NOT NULL DEFAULT 'dev' CHECK (stage IN ('dev', 'preprod', 'prod')),
     device text REFERENCES devices (id),
     branch text NOT NULL DEFAULT '' CHECK (length(branch) <= 120),
     state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'done')),
     handoff_to text REFERENCES accounts (id),
     handoff_why text NOT NULL DEFAULT '' CHECK (length(handoff_why) <= 300),
     handoff_owed text NOT NULL DEFAULT '' CHECK (length(handoff_owed) <= 300),
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     changed timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX work_mission ON work (mission, state);
   CREATE TABLE work_events (
     id bigserial PRIMARY KEY,
     work text NOT NULL REFERENCES work (id),
     at timestamptz NOT NULL DEFAULT now(),
     who text REFERENCES accounts (id),
     kind text NOT NULL CHECK (length(kind) <= 30),
     words text NOT NULL DEFAULT '' CHECK (length(words) <= 400)
   );
   CREATE INDEX work_events_work ON work_events (work, id);
   CREATE TABLE mission_briefs (
     id bigserial PRIMARY KEY,
     mission text NOT NULL REFERENCES missions (id),
     body text NOT NULL CHECK (length(body) <= 20000),
     note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
     source text NOT NULL CHECK (source IN ('person', 'agent')),
     by_account text REFERENCES accounts (id),
     by_device text REFERENCES devices (id),
     state text NOT NULL CHECK (state IN ('current', 'old', 'suggested', 'declined')),
     made timestamptz NOT NULL DEFAULT now(),
     decided_by text REFERENCES accounts (id),
     decided timestamptz
   );
   CREATE UNIQUE INDEX mission_briefs_one_current ON mission_briefs (mission) WHERE state = 'current';
   CREATE INDEX mission_briefs_mission ON mission_briefs (mission, id);`,
  // 5 (1.5.0): Rules of Behavior and team chat (lib/rules.mjs, lib/chat.mjs). Every version of the rules is kept with
  // who accepted which and when. A chat is direct (two people, one per pair), a group or a Mission's own; a message
  // is stored sealed (AES-256-GCM with a key in the data folder, never in the database) and deleted 7 days after it
  // was sent.
  `CREATE TABLE rules_texts (
     version serial PRIMARY KEY,
     body text NOT NULL CHECK (length(body) BETWEEN 50 AND 20000),
     made_by text REFERENCES accounts (id) ON DELETE SET NULL,
     made timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE rules_accepts (
     account text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     version integer NOT NULL REFERENCES rules_texts (version),
     at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (account, version)
   );
   CREATE TABLE chats (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     kind text NOT NULL CHECK (kind IN ('direct', 'group', 'mission')),
     name text NOT NULL DEFAULT '' CHECK (length(name) <= 60),
     mission text UNIQUE REFERENCES missions (id) ON DELETE CASCADE,
     pair text UNIQUE CHECK (length(pair) <= 200),
     made_by text REFERENCES accounts (id) ON DELETE SET NULL,
     made timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE chat_members (
     chat text NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     PRIMARY KEY (chat, account)
   );
   CREATE INDEX chat_members_account ON chat_members (account);
   CREATE TABLE chat_messages (
     id bigserial PRIMARY KEY,
     chat text NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
     author text REFERENCES accounts (id) ON DELETE SET NULL,
     sealed bytea NOT NULL CHECK (octet_length(sealed) <= 12000),
     sent timestamptz NOT NULL DEFAULT now(),
     hidden boolean NOT NULL DEFAULT false,
     reported_by text REFERENCES accounts (id) ON DELETE SET NULL,
     reported timestamptz
   );
   CREATE INDEX chat_messages_chat ON chat_messages (chat, id);
   CREATE INDEX chat_messages_sent ON chat_messages (sent);
   CREATE INDEX chat_messages_reported ON chat_messages (reported) WHERE hidden;
   CREATE TABLE chat_reads (
     chat text NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     last_id bigint NOT NULL DEFAULT 0,
     PRIMARY KEY (chat, account)
   );`,
  // 6 (1.6.0): Requirements (Agile), switchable. One system switch (admin_settings 'agile', off on a fresh install);
  // each Mission's own switch, Definition of Ready and Done; a team role per person per Mission; stories of seven kinds
  // (Initiative > Epic > Feature > Story > Task, Bug, Spike) with acceptance criteria, UAT marks and notes (comments
  // and the timeline); sprints with stand-up notes. Everything goes with its Mission when the Mission is deleted.
  `CREATE TABLE admin_settings (
     key text PRIMARY KEY CHECK (key ~ '^[a-z_]{1,40}$'),
     value jsonb NOT NULL,
     set_by text REFERENCES accounts (id),
     set_at timestamptz NOT NULL DEFAULT now()
   );
   ALTER TABLE missions
     ADD COLUMN agile boolean NOT NULL DEFAULT true,
     ADD COLUMN ready text NOT NULL DEFAULT '' CHECK (length(ready) <= 2000),
     ADD COLUMN done_def text NOT NULL DEFAULT '' CHECK (length(done_def) <= 2000);
   ALTER TABLE mission_people
     ADD COLUMN team_role text NOT NULL DEFAULT '' CHECK (team_role IN ('', 'po', 'sm', 'dev', 'tester', 'stakeholder'));
   CREATE TABLE sprints (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
     goal text NOT NULL DEFAULT '' CHECK (length(goal) <= 300),
     starts date,
     ends date,
     state text NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'active', 'closed')),
     review text NOT NULL DEFAULT '' CHECK (length(review) <= 4000),
     retro text NOT NULL DEFAULT '' CHECK (length(retro) <= 4000),
     done_points integer,
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     closed timestamptz
   );
   CREATE UNIQUE INDEX sprints_one_active ON sprints (mission) WHERE state = 'active';
   CREATE INDEX sprints_mission ON sprints (mission, made);
   CREATE TABLE stories (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     kind text NOT NULL DEFAULT 'story'
       CHECK (kind IN ('initiative', 'epic', 'feature', 'story', 'task', 'bug', 'spike')),
     parent text REFERENCES stories (id) ON DELETE SET NULL,
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     as_a text NOT NULL DEFAULT '' CHECK (length(as_a) <= 200),
     i_want text NOT NULL DEFAULT '' CHECK (length(i_want) <= 500),
     so_that text NOT NULL DEFAULT '' CHECK (length(so_that) <= 500),
     details text NOT NULL DEFAULT '' CHECK (length(details) <= 4000),
     points integer CHECK (points IS NULL OR points BETWEEN 0 AND 100),
     priority integer NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 4),
     rank double precision NOT NULL DEFAULT 0,
     owner text REFERENCES accounts (id),
     place text NOT NULL DEFAULT 'inbox'
       CHECK (place IN ('inbox', 'backlog', 'parking', 'out', 'sprint', 'uat', 'released')),
     col text NOT NULL DEFAULT 'todo' CHECK (col IN ('todo', 'doing', 'review', 'done')),
     sprint text REFERENCES sprints (id) ON DELETE SET NULL,
     out_why text NOT NULL DEFAULT '' CHECK (length(out_why) <= 300),
     links text[] NOT NULL DEFAULT '{}' CHECK (cardinality(links) <= 10),
     release text NOT NULL DEFAULT '' CHECK (length(release) <= 40),
     source text NOT NULL DEFAULT 'person' CHECK (source IN ('person', 'uat', 'retro')),
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     changed timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX stories_mission ON stories (mission, place, rank);
   CREATE INDEX stories_sprint ON stories (sprint) WHERE sprint IS NOT NULL;
   CREATE INDEX stories_parent ON stories (parent) WHERE parent IS NOT NULL;
   CREATE TABLE story_criteria (
     id bigserial PRIMARY KEY,
     story text NOT NULL REFERENCES stories (id) ON DELETE CASCADE,
     n integer NOT NULL,
     words text NOT NULL CHECK (length(words) BETWEEN 1 AND 300)
   );
   CREATE INDEX story_criteria_story ON story_criteria (story, n);
   CREATE TABLE story_uat (
     criterion bigint NOT NULL REFERENCES story_criteria (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id),
     result text NOT NULL CHECK (result IN ('pass', 'fail')),
     note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
     at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (criterion, account)
   );
   CREATE TABLE story_notes (
     id bigserial PRIMARY KEY,
     story text NOT NULL REFERENCES stories (id) ON DELETE CASCADE,
     at timestamptz NOT NULL DEFAULT now(),
     who text REFERENCES accounts (id),
     kind text NOT NULL CHECK (kind IN ('comment', 'event')),
     words text NOT NULL CHECK (length(words) BETWEEN 1 AND 2000)
   );
   CREATE INDEX story_notes_story ON story_notes (story, id);
   CREATE TABLE standups (
     sprint text NOT NULL REFERENCES sprints (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id),
     day date NOT NULL,
     words text NOT NULL CHECK (length(words) BETWEEN 1 AND 600),
     at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (sprint, account, day)
   );`,
  // 7 (1.6.1): Help desk, the bell and Flight Deck (lib/helpdesk.mjs, lib/bell.mjs). Switchable per Mission (on by
  // default, off hides it and keeps every ticket). Screenshots are kept only as the fresh WebP the core drew again,
  // never the original. Bell notices hold a sentence and a link inside the Admin; read ones go after 30 days, any
  // after 90. A story can now come from a Help desk ticket ('desk').
  `ALTER TABLE missions ADD COLUMN helpdesk boolean NOT NULL DEFAULT true;
   CREATE TABLE desk_areas (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
     owner text REFERENCES accounts (id),
     UNIQUE (mission, name)
   );
   CREATE TABLE tickets (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     no bigserial NOT NULL UNIQUE,
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     area text REFERENCES desk_areas (id) ON DELETE SET NULL,
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     body text NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
     kind text NOT NULL DEFAULT 'bug' CHECK (kind IN ('bug', 'idea', 'question')),
     status text NOT NULL DEFAULT 'new'
       CHECK (status IN ('new', 'review', 'waiting', 'sprint', 'resolved', 'duplicate', 'cancelled', 'archived')),
     filer text REFERENCES accounts (id),
     assignee text REFERENCES accounts (id),
     story text REFERENCES stories (id) ON DELETE SET NULL,
     dup_of text REFERENCES tickets (id) ON DELETE SET NULL,
     made timestamptz NOT NULL DEFAULT now(),
     changed timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX tickets_mission ON tickets (mission, status, changed);
   CREATE INDEX tickets_filer ON tickets (filer, status);
   CREATE INDEX tickets_assignee ON tickets (assignee, status) WHERE assignee IS NOT NULL;
   CREATE INDEX tickets_story ON tickets (story) WHERE story IS NOT NULL;
   CREATE TABLE ticket_notes (
     id bigserial PRIMARY KEY,
     ticket text NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
     at timestamptz NOT NULL DEFAULT now(),
     who text REFERENCES accounts (id),
     kind text NOT NULL CHECK (kind IN ('comment', 'event', 'thanks')),
     words text NOT NULL CHECK (length(words) BETWEEN 1 AND 2000)
   );
   CREATE INDEX ticket_notes_ticket ON ticket_notes (ticket, id);
   CREATE TABLE ticket_images (
     id bigserial PRIMARY KEY,
     ticket text NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
     by_account text NOT NULL REFERENCES accounts (id),
     webp bytea NOT NULL CHECK (length(webp) BETWEEN 1 AND 3145728),
     width integer NOT NULL CHECK (width BETWEEN 1 AND 4096),
     height integer NOT NULL CHECK (height BETWEEN 1 AND 4096),
     at timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX ticket_images_ticket ON ticket_images (ticket);
   CREATE TABLE bells (
     id bigserial PRIMARY KEY,
     account text NOT NULL REFERENCES accounts (id),
     at timestamptz NOT NULL DEFAULT now(),
     kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 20),
     words text NOT NULL CHECK (length(words) BETWEEN 1 AND 300),
     link text NOT NULL CHECK (length(link) BETWEEN 1 AND 200),
     read boolean NOT NULL DEFAULT false
   );
   CREATE INDEX bells_account ON bells (account, id);
   CREATE INDEX bells_unread ON bells (account) WHERE NOT read;
   CREATE INDEX bells_at ON bells (at);
   ALTER TABLE stories DROP CONSTRAINT stories_source_check;
   ALTER TABLE stories ADD CONSTRAINT stories_source_check CHECK (source IN ('person', 'uat', 'retro', 'desk'));`,
  // 8 (1.6.2): Crew Honors (lib/honors.mjs; on by default per Mission) and the AI review (lib/review.mjs; off by
  // default per Mission). An honor is given once per ticket, person and kind. A story can now come from the AI review
  // ('review') or an agent's suggestion ('agent').
  `ALTER TABLE missions ADD COLUMN honors boolean NOT NULL DEFAULT true, ADD COLUMN ai_review boolean NOT NULL DEFAULT false;
   CREATE TABLE honors (
     id bigserial PRIMARY KEY,
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id),
     kind text NOT NULL CHECK (kind IN ('accepted', 'bug', 'sprint', 'shipped', 'seconded')),
     points integer NOT NULL CHECK (points BETWEEN 0 AND 100),
     ticket text REFERENCES tickets (id) ON DELETE SET NULL,
     title text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
     release text NOT NULL DEFAULT '' CHECK (length(release) <= 40),
     by_account text REFERENCES accounts (id),
     at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (ticket, account, kind)
   );
   CREATE INDEX honors_mission ON honors (mission, account);
   CREATE TABLE badges (
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     account text NOT NULL REFERENCES accounts (id),
     badge text NOT NULL CHECK (badge IN ('first_contact', 'star_spotter', 'co_pilot', 'navigator', 'legend')),
     release text NOT NULL DEFAULT '' CHECK (length(release) <= 40),
     at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (mission, account, badge, release)
   );
   CREATE TABLE reviews (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     kind text NOT NULL CHECK (kind IN ('brief', 'idea')),
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     note text NOT NULL DEFAULT '' CHECK (length(note) <= 600),
     tickets text[] NOT NULL CHECK (cardinality(tickets) BETWEEN 1 AND 20),
     state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'answered', 'planned', 'explore', 'parked')),
     asked_by text REFERENCES accounts (id),
     asked_at timestamptz NOT NULL DEFAULT now(),
     body text NOT NULL DEFAULT '' CHECK (length(body) <= 8000),
     agent text NOT NULL DEFAULT '' CHECK (length(agent) <= 60),
     device text REFERENCES devices (id),
     answered_at timestamptz,
     decided_by text REFERENCES accounts (id),
     decided_at timestamptz,
     parent text REFERENCES reviews (id) ON DELETE SET NULL
   );
   CREATE INDEX reviews_mission ON reviews (mission, state, asked_at);
   ALTER TABLE stories DROP CONSTRAINT stories_source_check;
   ALTER TABLE stories ADD CONSTRAINT stories_source_check
     CHECK (source IN ('person', 'uat', 'retro', 'desk', 'review', 'agent'));`,
  // 9 (1.7.0): the Portfolio Dashboard (lib/portfolio.mjs) and Clients (lib/clients.mjs). Stories keep when work on
  // them started and finished, and sprints when they started and what they planned, set by the database itself on
  // every move so no code path can forget them. A Mission may belong to one client. Each client has a title and up
  // to 20 flex fields the Owner or an Admin defines once; the values are kept sealed (clients.key, never in the
  // database). A linked PC reports its open Mission's gate results (counts only).
  `ALTER TABLE stories ADD COLUMN started timestamptz, ADD COLUMN finished timestamptz;
   ALTER TABLE sprints ADD COLUMN started timestamptz, ADD COLUMN planned_points integer;
   CREATE FUNCTION story_times() RETURNS trigger LANGUAGE plpgsql AS $f$
   BEGIN
     IF NEW.started IS NULL AND NEW.place = 'sprint' AND NEW.col IN ('doing', 'review', 'done') THEN
       NEW.started := now();
     END IF;
     IF NEW.finished IS NULL AND ((NEW.place = 'sprint' AND NEW.col = 'done') OR NEW.place IN ('uat', 'released')) THEN
       NEW.finished := now();
       NEW.started := coalesce(NEW.started, NEW.finished);
     END IF;
     IF NEW.place IN ('backlog', 'inbox', 'parking') OR (NEW.place = 'sprint' AND NEW.col <> 'done') THEN
       NEW.finished := NULL;
     END IF;
     RETURN NEW;
   END $f$;
   CREATE TRIGGER stories_times BEFORE INSERT OR UPDATE OF place, col ON stories
     FOR EACH ROW EXECUTE FUNCTION story_times();
   CREATE FUNCTION sprint_start() RETURNS trigger LANGUAGE plpgsql AS $f$
   BEGIN
     IF NEW.state = 'active' AND OLD.state = 'planned' THEN
       NEW.started := now();
       NEW.planned_points := (SELECT coalesce(sum(coalesce(points, 0)), 0)::int FROM stories WHERE sprint = NEW.id);
     END IF;
     RETURN NEW;
   END $f$;
   CREATE TRIGGER sprints_start BEFORE UPDATE OF state ON sprints FOR EACH ROW EXECUTE FUNCTION sprint_start();
   CREATE INDEX stories_finished ON stories (mission, finished) WHERE finished IS NOT NULL;
   CREATE TABLE client_fields (
     n integer PRIMARY KEY CHECK (n BETWEEN 1 AND 20),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
     kind text NOT NULL CHECK (kind IN ('text', 'dropdown', 'checkbox', 'toggle')),
     choices text[] NOT NULL DEFAULT '{}' CHECK (cardinality(choices) <= 30),
     required boolean NOT NULL DEFAULT false,
     changed timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE clients (
     id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
     title text NOT NULL UNIQUE CHECK (length(title) BETWEEN 1 AND 80),
     fields bytea,
     archived timestamptz,
     made_by text REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     changed timestamptz NOT NULL DEFAULT now()
   );
   ALTER TABLE missions ADD COLUMN client text REFERENCES clients (id) ON DELETE SET NULL,
     ADD COLUMN gate jsonb, ADD COLUMN gate_at timestamptz;`,
  // 10 (1.9.0): post-quantum device keys. Each linked device's ML-DSA-65 (FIPS 204) public key, beside its Ed25519
  // key; once a device has one, every call it makes must carry both signatures (lib/link.mjs).
  `ALTER TABLE devices ADD COLUMN pqkey text;`,
  // 11 (1.11.0): Section 508 reports. Each gate run a linked PC sends, kept exactly as sent (its text, so its hash can
  // be checked again at any time) and never changed: the trigger refuses UPDATE. Ticks of the manual list are kept as
  // first recorded. Each Mission keeps its newest runs (lib/s508.mjs REPORTS_KEPT).
  `CREATE TABLE s508_reports (
     id bigserial PRIMARY KEY,
     mission text NOT NULL REFERENCES missions (id) ON DELETE CASCADE,
     run_id text NOT NULL CHECK (run_id ~ '^[0-9]{14}-[0-9a-f]{6}$'),
     sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
     verdict text NOT NULL CHECK (verdict IN ('pass', 'fail')),
     build text NOT NULL CHECK (length(build) <= 80),
     started timestamptz NOT NULL,
     body text NOT NULL CHECK (octet_length(body) <= 163840),
     device_name text NOT NULL CHECK (length(device_name) <= 80),
     received timestamptz NOT NULL DEFAULT now(),
     UNIQUE (mission, run_id)
   );
   CREATE INDEX s508_reports_newest ON s508_reports (mission, started DESC);
   CREATE FUNCTION s508_reports_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN RAISE EXCEPTION 'a Section 508 report is never changed'; END $$;
   CREATE TRIGGER s508_reports_frozen BEFORE UPDATE ON s508_reports
     FOR EACH ROW EXECUTE FUNCTION s508_reports_frozen();
   CREATE TABLE s508_ticks (
     report bigint NOT NULL REFERENCES s508_reports (id) ON DELETE CASCADE,
     item integer NOT NULL CHECK (item BETWEEN 1 AND 7),
     by_name text NOT NULL CHECK (length(by_name) BETWEEN 1 AND 80),
     at timestamptz NOT NULL,
     PRIMARY KEY (report, item)
   );`,
  // 12 (1.12.2): AI connections. Each linked PC's lights now (devices.ai), its connection events (connected, closed,
  // lost, back, failed with a fixed reason) and its AI requests (AI, action, outcome), with the Mission's name. Fixed
  // words only: no key, code, message text or folder path. Rows older than 400 days are removed (lib/ai.mjs).
  `ALTER TABLE devices ADD COLUMN ai jsonb;
   CREATE TABLE ai_events (
     device text NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
     at timestamptz NOT NULL,
     agent text NOT NULL CHECK (agent ~ '^[a-z]{1,20}$'),
     event text NOT NULL CHECK (event IN ('connected', 'closed', 'lost', 'back', 'failed')),
     reason text NOT NULL DEFAULT '' CHECK (reason ~ '^[a-z_]{0,20}$'),
     mission text NOT NULL DEFAULT '' CHECK (length(mission) <= 80),
     app text NOT NULL DEFAULT '' CHECK (length(app) <= 20),
     UNIQUE (device, at, agent, event, reason)
   );
   CREATE INDEX ai_events_when ON ai_events (device, at);
   CREATE TABLE ai_uses (
     device text NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
     at timestamptz NOT NULL,
     agent text NOT NULL CHECK (agent ~ '^[a-z]{1,20}$'),
     action text NOT NULL CHECK (action ~ '^[a-z0-9_]{1,40}$'),
     outcome text NOT NULL CHECK (outcome ~ '^[a-z]{1,20}$'),
     mission text NOT NULL DEFAULT '' CHECK (length(mission) <= 80),
     UNIQUE (device, at, agent, action, outcome)
   );
   CREATE INDEX ai_uses_when ON ai_uses (device, at);`,
  // Per-device policy and a read-only, short-lived update poll capability.
  `ALTER TABLE devices ADD COLUMN rollout jsonb, ADD COLUMN away_hash text, ADD COLUMN away_until timestamptz;`,
  // Proposed revisions retain evidence and a separate management decision.
  `CREATE TABLE rhe_rules (
    id bigserial PRIMARY KEY, scope text NOT NULL, rule text NOT NULL, body text NOT NULL, retire boolean NOT NULL,
    author text NOT NULL REFERENCES accounts(id), created timestamptz NOT NULL DEFAULT now(), evidence jsonb NOT NULL,
    base text NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
    decided_by text REFERENCES accounts(id), decided timestamptz, reason text
  );
  CREATE TABLE mission_tech (
   id bigserial PRIMARY KEY, mission text NOT NULL REFERENCES missions(id) ON DELETE CASCADE, name text NOT NULL,
   component text NOT NULL, author text NOT NULL REFERENCES accounts(id), reason text NOT NULL,
   state text NOT NULL DEFAULT 'review' CHECK(state IN ('review','approved','rejected','removed')), created timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE devices ADD COLUMN tooling jsonb;
  CREATE TABLE intake_policy(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
  INSERT INTO intake_policy DEFAULT VALUES;
  CREATE TABLE intake_requests(id text PRIMARY KEY,device text NOT NULL REFERENCES devices(id) ON DELETE CASCADE,agent text NOT NULL,plan bytea NOT NULL,state text NOT NULL DEFAULT 'waiting',expires timestamptz NOT NULL DEFAULT now()+interval '5 minutes',reviewer text REFERENCES accounts(id),follow_up boolean NOT NULL DEFAULT true);
  CREATE INDEX rhe_scope ON rhe_rules(scope, rule, id DESC);`,
  `ALTER TABLE accounts ADD COLUMN officer boolean NOT NULL DEFAULT false;
   CREATE TABLE package_history(
    id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),device text NOT NULL,
    owner text NOT NULL,actor text,event text NOT NULL,package text NOT NULL,version text NOT NULL);
   CREATE INDEX package_history_at ON package_history(at DESC,id DESC);
   ALTER TABLE devices ADD COLUMN guard jsonb;
   INSERT INTO rules_texts(body) SELECT body FROM rules_texts ORDER BY version DESC LIMIT 1;`,
  `CREATE TABLE prototype_board(
  num bigserial PRIMARY KEY, device text NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  id text NOT NULL, description varchar(140) NOT NULL, revision text NOT NULL, state text NOT NULL,
  architect text REFERENCES accounts(id), manager text REFERENCES accounts(id), updated timestamptz NOT NULL DEFAULT now(),
  UNIQUE(device,id));`,
  `CREATE TABLE course_progress(
   account text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   course smallint NOT NULL CHECK(course BETWEEN 1 AND 19 OR course IN (101,201,202)),
   lesson smallint NOT NULL CHECK(lesson BETWEEN 0 AND 20),
   step smallint NOT NULL CHECK(step BETWEEN 0 AND 7),
   done boolean NOT NULL, PRIMARY KEY(account,course));`,
  // Client Lobby: sealed revisions and separately published, client-safe Mission summaries.
  `CREATE TABLE lobby_requests (
    id text PRIMARY KEY CHECK(id ~ '^[0-9a-f]{24}$'), sender text NOT NULL REFERENCES accounts(id),
    mission text REFERENCES missions(id) ON DELETE SET NULL, approved_client text REFERENCES clients(id) ON DELETE SET NULL,
    state text NOT NULL, version integer NOT NULL,
    changed timestamptz NOT NULL DEFAULT now());
  CREATE INDEX lobby_sender ON lobby_requests(sender,changed DESC);
  CREATE INDEX lobby_mission ON lobby_requests(mission);
  CREATE TABLE lobby_events (
    request text NOT NULL REFERENCES lobby_requests(id), revision integer NOT NULL, actor text NOT NULL REFERENCES accounts(id),
    state text NOT NULL, body bytea NOT NULL, made timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(request,revision));
  CREATE TABLE lobby_updates (
    id bigserial PRIMARY KEY, mission text NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    actor text NOT NULL REFERENCES accounts(id), kind text NOT NULL, body bytea NOT NULL, image bytea,
    made timestamptz NOT NULL DEFAULT now());
  CREATE INDEX lobby_updates_mission ON lobby_updates(mission,kind,id DESC);
  ALTER TABLE lobby_updates ADD COLUMN previous bigint REFERENCES lobby_updates(id) ON DELETE SET NULL,
    ADD COLUMN withdrawn boolean NOT NULL DEFAULT false;
  CREATE TABLE lobby_signoffs (
    item bigint REFERENCES lobby_updates(id) ON DELETE CASCADE, duty text CHECK(duty IN ('admin','lead')),
    actor text NOT NULL REFERENCES accounts(id), made timestamptz NOT NULL DEFAULT now(),
    policy_id bigint NOT NULL, PRIMARY KEY(item,duty,policy_id), UNIQUE(item,actor,policy_id));
  CREATE TABLE lobby_policies (
    id bigserial PRIMARY KEY, mission text NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    actor text NOT NULL REFERENCES accounts(id), mode text NOT NULL CHECK(mode IN ('dual','lead','off','defer')),
    made timestamptz NOT NULL DEFAULT now());
  ALTER TABLE lobby_updates ADD COLUMN policy bigint REFERENCES lobby_policies(id) ON DELETE SET NULL,
    ADD COLUMN published timestamptz;
  CREATE INDEX lobby_policy_mission ON lobby_policies(mission,id DESC);`,
  // Admit the Admin and Harness Console course without rewriting existing bookmarks.
  `ALTER TABLE course_progress DROP CONSTRAINT course_progress_course_check,
    ADD CONSTRAINT course_progress_course_check CHECK(course BETWEEN 1 AND 20 OR course IN (101,201,202));`,
  // An approval is pending until its paired PC confirms the matching revision.
  `CREATE TABLE contract_reviews(id text PRIMARY KEY, device text NOT NULL REFERENCES devices(id) ON DELETE CASCADE, revision text NOT NULL, work bytea NOT NULL, report boolean NOT NULL DEFAULT false, result text, state text NOT NULL DEFAULT 'waiting', expires timestamptz NOT NULL DEFAULT now()+interval '24 hours', reviewer text REFERENCES accounts(id), decided timestamptz);
  CREATE INDEX contract_device ON contract_reviews(device,expires DESC);`,
  // Add private Test Lab practice to account-scoped learning progress.
  `ALTER TABLE course_progress DROP CONSTRAINT course_progress_course_check,
    ADD CONSTRAINT course_progress_course_check CHECK(course BETWEEN 1 AND 21 OR course IN (101,201,202));`,
  // Bind a single local precheck to one device and one signed offer.
  `CREATE TABLE remote_work(id text PRIMARY KEY,device text NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  revision text NOT NULL,proof text NOT NULL UNIQUE,head text NOT NULL,labels bytea NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),changed timestamptz NOT NULL DEFAULT now(),seen timestamptz,
  expires timestamptz NOT NULL DEFAULT now()+interval '24 hours',state text NOT NULL DEFAULT 'ready',
  reviewer text REFERENCES accounts(id),decided timestamptz);
  CREATE INDEX remote_work_device ON remote_work(device,created DESC);`,
  // A disabled baseline, immutable proposals and per-account subscriptions.
  `ALTER TABLE accounts ADD COLUMN ea boolean NOT NULL DEFAULT false;
 CREATE TABLE ea_active(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),version integer NOT NULL DEFAULT 0,plan jsonb NOT NULL DEFAULT '{"groups":[],"rules":[]}');
  INSERT INTO ea_active DEFAULT VALUES;
  CREATE TABLE ea_requests(id uuid PRIMARY KEY,version integer NOT NULL,kind text NOT NULL,author text NOT NULL REFERENCES accounts(id),reason text NOT NULL,body jsonb NOT NULL,state text NOT NULL DEFAULT 'pending',created timestamptz DEFAULT now(),reviewer text REFERENCES accounts(id),decided timestamptz,expires timestamptz);
  ALTER TABLE ea_requests ADD COLUMN ea_by text REFERENCES accounts(id), ADD COLUMN ea_at timestamptz, ADD COLUMN security_by text REFERENCES accounts(id), ADD COLUMN security_at timestamptz;
 CREATE INDEX ea_by_version ON ea_requests(version,state,author);
  CREATE TABLE phone_subscriptions(id text PRIMARY KEY,account text REFERENCES accounts(id) ON DELETE CASCADE,secret bytea NOT NULL,stamp text NOT NULL DEFAULT '',checked timestamptz,created timestamptz DEFAULT now());
  CREATE INDEX phone_owner ON phone_subscriptions(account);`,
  `ALTER TABLE devices ADD COLUMN paused timestamptz, ADD COLUMN renewed timestamptz, ADD COLUMN idle_warning timestamptz, ADD COLUMN archived_idle boolean NOT NULL DEFAULT false;`,
  `CREATE TABLE art_spaces(mission text PRIMARY KEY REFERENCES missions(id) ON DELETE CASCADE, automatic boolean NOT NULL DEFAULT false);
CREATE TABLE art_sets(id uuid PRIMARY KEY,mission text REFERENCES art_spaces(mission) ON DELETE CASCADE,author text REFERENCES accounts(id),name text NOT NULL,rights text NOT NULL,parts jsonb NOT NULL,preview bytea,state text NOT NULL DEFAULT 'upload',created timestamptz DEFAULT now(),digest text,reason text NOT NULL DEFAULT '',reviewer text REFERENCES accounts(id));
CREATE INDEX art_library ON art_sets(mission,state,created);
CREATE UNIQUE INDEX art_unique ON art_sets(mission,digest) WHERE state IN ('review','accepted','shared');
CREATE TABLE art_chunks(asset uuid REFERENCES art_sets(id) ON DELETE CASCADE,part text,seq int,content bytea NOT NULL,PRIMARY KEY(asset,part,seq));`,
  `ALTER TABLE course_progress DROP CONSTRAINT course_progress_course_check, ADD CONSTRAINT course_progress_course_check CHECK(course BETWEEN 1 AND 22 OR course IN (101,201,202));`,
  // Optional caption preference, private to the signed-in learner.
  `CREATE TABLE learning_captions(account text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
   language text NOT NULL CHECK(language IN ('off','en','es','zh-Hans','zh-Hant','ja','ko')));`,
];

let pool = null;

// Opens the pool from DATABASE_URL; TLS to the database is required when DATABASE_SSL=require or DATABASE_CA is set,
// checked against DATABASE_CA's certificates when given, else the system's.
export function open(config) {
  const ssl =
    config.dbSsl === 'require'
      ? { rejectUnauthorized: true, ...(config.dbCa ? { ca: config.dbCa } : {}) }
      : config.dbSsl === 'off'
        ? false
        : undefined;
  pool = new pg.Pool({ connectionString: config.db, ssl, max: 10, idleTimeoutMillis: 30000, statement_timeout: 15000 });
  pool.on('error', (e) => console.error('[db] idle connection error: ' + e.message));
  return pool;
}

// Runs one parameterised statement and returns its rows.
export async function q(text, params = []) {
  return (await pool.query(text, params)).rows;
}

// Runs a function inside one transaction on one connection, rolling back on any error.
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn((t, p = []) => c.query(t, p).then((x) => x.rows));
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

// Applies every migration not yet applied, each once, under an advisory lock so two servers never race.
export async function migrate() {
  await tx(async (run) => {
    await run('SELECT pg_advisory_xact_lock(784512)');
    await run(
      'CREATE TABLE IF NOT EXISTS schema_version (n integer PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())',
    );
    const done = new Set((await run('SELECT n FROM schema_version')).map((r) => r.n));
    for (let i = 0; i < MIGRATIONS.length; i++) {
      if (done.has(i + 1)) continue;
      await run(MIGRATIONS[i]);
      await run('INSERT INTO schema_version (n) VALUES ($1)', [i + 1]);
    }
  });
}

// Closes the pool (shutdown and tests).
export async function close() {
  if (pool) await pool.end();
  pool = null;
}
