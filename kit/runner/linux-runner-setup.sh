#!/usr/bin/env bash
# kit/runner/linux-runner-setup.sh - a GitHub Actions self-hosted runner on a machine of your own running Ubuntu
# Server 24.04 LTS, installed straight on the disk (not in WSL, not in a container). See kit/runner/RUNNER.md.
#
# What it does, in order, each step safe to run again:
#   1. checks where it runs (root, Ubuntu 24.04, not WSL, the inputs well formed)
#   2. brings Ubuntu fully up to date and installs the tools a CI job usually needs (git, jq, zip, Python, curl)
#   3. closes the machine to the network: a firewall that refuses every incoming connection (the runner only calls out
#      to GitHub on port 443), with SSH let in only from the address range you name, and SSH passwords turned off once
#      a key is in place
#   4. turns on Ubuntu's automatic security updates, and a timer that restarts the machine for an update only while no
#      job is running
#   5. keeps the machine awake and keeps its clock synced
#   6. makes the runner's own user (no sudo), downloads GitHub's runner app, checks it against the SHA-256 from GitHub's
#      page before unpacking anything, registers it with the labels you give, and starts it as a service that comes
#      back on its own after every restart, with no one signed in
#   7. a weekly tidy of the runner's own leftovers (its old logs, its old /tmp folders)
#
#   sudo REPO_URL=https://github.com/<owner>/<repo> RUNNER_VERSION=<x.y.z> RUNNER_SHA256=<64 hex> \
#        RUNNER_NAME=<name> RUNNER_LABELS=<label,label> [SSH_FROM=192.168.1.0/24] [INSTALL_CHROME=1] \
#        [IMAGE_OS=<stamp>] [RUNNER_USER=ci-runner] bash linux-runner-setup.sh
#
# RUNNER_VERSION and RUNNER_SHA256 come from GitHub's own page: the repository's Settings, Actions, Runners, New
# self-hosted runner, Linux, x64. The registration token on that page is asked for here, typed into this terminal only
# (never a file, never a chat, so it is in no shell history), and is good for one hour; GitHub's config.sh gets it
# for the seconds it takes to register. Nothing secret is written to disk by this script; the runner's own credentials are written by GitHub's
# config.sh, readable by the runner's user only.
set -euo pipefail

RUNNER_USER="${RUNNER_USER:-ci-runner}"
RUNNER_HOME=/home/$RUNNER_USER
RUNNER_DIR=$RUNNER_HOME/runner
RUNNER_NAME="${RUNNER_NAME:-$(hostname -s)}"
RUNNER_LABELS="${RUNNER_LABELS:-}"
IMAGE_OS="${IMAGE_OS:-$RUNNER_NAME}"
SSH_FROM="${SSH_FROM:-}"
INSTALL_CHROME="${INSTALL_CHROME:-0}"
EXTRA_PACKAGES="${EXTRA_PACKAGES:-}"

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

# ---- 1. where this may run --------------------------------------------------------------------------------------------
[ "$(id -u)" = 0 ] || stop "run it with sudo (it installs packages, the firewall and the service)."
if grep -qi microsoft /proc/version 2>/dev/null; then
  stop "this is WSL. This script is for Ubuntu installed straight on a machine; a runner in WSL needs WSL's own settings."
fi
. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = "24.04" ] \
  || stop "this is ${PRETTY_NAME:-an unknown system}; this script is written for Ubuntu 24.04 LTS (GitHub's ubuntu-24.04 image)."
[ "$(uname -m)" = x86_64 ] || stop "this machine is $(uname -m); this script sets up the x64 runner."
[[ "${REPO_URL:-}" =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] \
  || stop "REPO_URL should look like https://github.com/<owner>/<repo>."
[[ "${RUNNER_VERSION:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] \
  || stop "RUNNER_VERSION should be three numbers, like GitHub's New self-hosted runner page shows (no v)."
[[ "${RUNNER_SHA256:-}" =~ ^[0-9a-fA-F]{64}$ ]] \
  || stop "RUNNER_SHA256 should be the 64 letters and digits in that page's shasum line (Linux, x64)."
[[ "$RUNNER_NAME" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || stop "RUNNER_NAME should be letters, digits, dot, dash or underscore."
[[ -z "$RUNNER_LABELS" || "$RUNNER_LABELS" =~ ^[A-Za-z0-9._-]+(,[A-Za-z0-9._-]+)*$ ]] \
  || stop "RUNNER_LABELS should be names joined by commas, no spaces."
[[ "$RUNNER_USER" =~ ^[a-z][a-z0-9-]{1,30}$ ]] || stop "RUNNER_USER should be a plain lower case user name."
[[ "$IMAGE_OS" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || stop "IMAGE_OS should be letters, digits, dot, dash or underscore."
if [ -n "$SSH_FROM" ]; then
  [[ "$SSH_FROM" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]] || stop "SSH_FROM should be an address range like 192.168.1.0/24."
fi
[[ -z "$EXTRA_PACKAGES" || "$EXTRA_PACKAGES" =~ ^[a-z0-9.+-]+([[:space:]]+[a-z0-9.+-]+)*$ ]] \
  || stop "EXTRA_PACKAGES should be Ubuntu package names separated by spaces."

# ---- 2. up to date, and the usual tools --------------------------------------------------------------------------------
say "Ubuntu's updates and the usual CI tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get full-upgrade -y -q
# shellcheck disable=SC2086 # EXTRA_PACKAGES is a checked, space separated list of package names
apt-get install -y -q --no-install-recommends ca-certificates curl gnupg git jq zip unzip xz-utils python3 tzdata \
  locales ufw unattended-upgrades systemd-timesyncd $EXTRA_PACKAGES

if [ "$INSTALL_CHROME" = 1 ]; then
  say "Google Chrome from Google's own signed repository (browser suites look for /usr/bin/google-chrome)"
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" \
    > /etc/apt/sources.list.d/google-chrome.list
  apt-get update -q
  apt-get install -y -q google-chrome-stable fonts-liberation fonts-dejavu-core fonts-noto-core fonts-noto-color-emoji \
    fonts-urw-base35
fi
CHROME=$(google-chrome --version 2>/dev/null || true)

# ---- 3. closed to the network -----------------------------------------------------------------------------------------
# The runner opens no port: it asks GitHub for work over HTTPS (GitHub's "Requirements for self-hosted runner
# machines": outbound 443). So nothing comes in, except SSH from your own network when you ask for it.
say "The firewall: nothing comes in${SSH_FROM:+ but SSH from $SSH_FROM}"
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
if [ -n "$SSH_FROM" ]; then ufw allow from "$SSH_FROM" to any port 22 proto tcp; fi
ufw --force enable
ufw status verbose | sed -n '1,12p'

if [ -d /etc/ssh/sshd_config.d ] && command -v sshd >/dev/null 2>&1; then
  ADMIN_USER="${SUDO_USER:-}"
  KEYS=""
  [ -n "$ADMIN_USER" ] && KEYS="$(getent passwd "$ADMIN_USER" | cut -d: -f6)/.ssh/authorized_keys"
  {
    echo "# Written by linux-runner-setup.sh. Run the script again rather than editing this."
    echo "PermitRootLogin no"
    echo "AllowUsers ${ADMIN_USER:-nobody}"
    if [ -n "$KEYS" ] && [ -s "$KEYS" ]; then
      echo "PasswordAuthentication no"
      echo "KbdInteractiveAuthentication no"
    fi
  } > /etc/ssh/sshd_config.d/50-ci-runner.conf
  if sshd -t; then systemctl reload ssh 2>/dev/null || true; else rm -f /etc/ssh/sshd_config.d/50-ci-runner.conf; stop "the SSH settings did not check out; they were removed."; fi
  if [ -n "$KEYS" ] && [ -s "$KEYS" ]; then echo "SSH: keys only, for $ADMIN_USER only, root never."
  else echo "SSH: no key for ${ADMIN_USER:-your user} yet, so passwords still work. Add a key (RUNNER.md) and run this again."; fi
fi

# ---- 4. security updates on their own, restart only while idle -------------------------------------------------------
say "Automatic security updates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
# Ubuntu's own restart setting would restart in the middle of a job; the timer below waits for an idle runner.
cat > /etc/apt/apt.conf.d/52ci-runner-no-auto-reboot <<'EOF'
Unattended-Upgrade::Automatic-Reboot "false";
EOF

cat > /usr/local/sbin/ci-runner-reboot-when-idle <<'EOF'
#!/usr/bin/env bash
# Restarts the machine when an update asks for it (/var/run/reboot-required) and no job is running. Written by
# linux-runner-setup.sh. A job runs in Runner.Worker; the listener alone is idle.
set -u
[ -f /var/run/reboot-required ] || exit 0
busy() { pgrep -f 'bin/Runner.Worker' >/dev/null; }
busy && { echo "update waiting for a restart; a job is running, trying later"; exit 0; }
UNIT=$(systemctl list-units --type=service --no-legend 'actions.runner.*' | awk '{print $1}' | head -1)
[ -n "$UNIT" ] && systemctl stop "$UNIT"
if busy; then
  echo "a job started as the runner stopped; starting the runner again"
  [ -n "$UNIT" ] && systemctl start "$UNIT"
  exit 0
fi
echo "restarting for the update: $(cat /var/run/reboot-required.pkgs 2>/dev/null | tr '\n' ' ')"
systemctl reboot
EOF
chmod 0755 /usr/local/sbin/ci-runner-reboot-when-idle
cat > /etc/systemd/system/ci-runner-reboot-when-idle.service <<'EOF'
[Unit]
Description=Restart for an update while the CI runner is idle
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/ci-runner-reboot-when-idle
EOF
cat > /etc/systemd/system/ci-runner-reboot-when-idle.timer <<'EOF'
[Unit]
Description=Check every 15 minutes for an update waiting on a restart
[Timer]
OnBootSec=30min
OnUnitActiveSec=15min
[Install]
WantedBy=timers.target
EOF

# ---- 5. awake, and on time -------------------------------------------------------------------------------------------
say "Never sleeps; the clock synced"
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null
systemctl enable --now systemd-timesyncd >/dev/null
timedatectl set-ntp true
timedatectl set-timezone UTC

# ---- 6. the runner ----------------------------------------------------------------------------------------------------
id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$RUNNER_USER"
# No sudo for the runner's user: the code a job runs is the code of whoever can push to the repository.
if id -nG "$RUNNER_USER" | tr ' ' '\n' | grep -qx sudo; then stop "$RUNNER_USER is in the sudo group; take it out (deluser $RUNNER_USER sudo) and run this again."; fi
chmod 0750 "$RUNNER_HOME"
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 0750 "$RUNNER_DIR"

TARBALL="actions-runner-linux-x64-$RUNNER_VERSION.tar.gz"
if [ "$(cat "$RUNNER_DIR/.kit-runner-version" 2>/dev/null || true)" != "$RUNNER_VERSION" ]; then
  say "GitHub's runner app $RUNNER_VERSION, checked against the hash from GitHub's page"
  cd "$RUNNER_DIR"
  sudo -u "$RUNNER_USER" curl -fsSL -o "$TARBALL" "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/$TARBALL"
  echo "${RUNNER_SHA256,,}  $TARBALL" | sha256sum -c - || { rm -f "$TARBALL"; stop "the download does not match the hash. Nothing was unpacked."; }
  sudo -u "$RUNNER_USER" tar xzf "$TARBALL"
  rm -f "$TARBALL"
  echo "$RUNNER_VERSION" > "$RUNNER_DIR/.kit-runner-version"
  chown "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR/.kit-runner-version"
  ./bin/installdependencies.sh
fi
cd "$RUNNER_DIR"

# The runner reads .env at start. ImageOS and ImageVersion name this machine the way GitHub's image names itself, so a
# record of passes made here is never mistaken for one made on another machine.
say "The runner's image stamp"
cat > .env <<EOF
ImageOS=$IMAGE_OS
ImageVersion=$(date -u +%Y%m%d)${CHROME:+-chrome-$(echo "$CHROME" | grep -oE '[0-9]+' | head -1)}
TZ=UTC
LANG=C.UTF-8
LC_ALL=C.UTF-8
EOF
chown "$RUNNER_USER:$RUNNER_USER" .env
chmod 0640 .env
cat .env

if [ ! -f .runner ]; then
  say "Register it with GitHub"
  echo "Paste the registration token from GitHub's New self-hosted runner page (it is not shown as you type):"
  read -rs TOKEN
  echo
  [ -n "$TOKEN" ] || stop "no token was pasted."
  sudo -u "$RUNNER_USER" ./config.sh --unattended --url "$REPO_URL" --token "$TOKEN" --name "$RUNNER_NAME" \
    --labels "${RUNNER_LABELS:-$RUNNER_NAME}" --work _work --replace
  unset TOKEN
else
  echo "Already registered as $(jq -r .agentName .runner 2>/dev/null || echo "$RUNNER_NAME"); kept."
fi

say "The service (starts at power on, no sign-in needed)"
if ! ls /etc/systemd/system/actions.runner.*.service >/dev/null 2>&1; then
  ./svc.sh install "$RUNNER_USER"
fi
./svc.sh stop >/dev/null 2>&1 || true
./svc.sh start
./svc.sh status | head -5 || true

# ---- 7. the weekly tidy ----------------------------------------------------------------------------------------------
say "The weekly tidy"
cat > /usr/local/bin/ci-runner-tidy <<'TIDY'
#!/usr/bin/env bash
# The CI runner's weekly tidy, written by linux-runner-setup.sh: the runner's own logs older than 14 days, and what
# the runner's user left at the top of /tmp more than a day ago. Another user's file is never touched.
set -u
RUNNER_DIR="${1:?the runner folder}"
find "$RUNNER_DIR/_diag" -type f -mtime +14 -delete 2>/dev/null
find /tmp -mindepth 1 -maxdepth 1 -user "$(id -un)" -mtime +0 -exec rm -rf {} + 2>/dev/null
echo "ci-runner-tidy: done $(date -u +%FT%TZ)"
exit 0
TIDY
chmod 0755 /usr/local/bin/ci-runner-tidy
cat > /etc/systemd/system/ci-runner-tidy.service <<UNIT
[Unit]
Description=CI runner weekly tidy: old runner logs, old /tmp leftovers
[Service]
Type=oneshot
User=$RUNNER_USER
ExecStart=/usr/local/bin/ci-runner-tidy $RUNNER_DIR
UNIT
cat > /etc/systemd/system/ci-runner-tidy.timer <<'UNIT'
[Unit]
Description=CI runner weekly tidy
[Timer]
OnCalendar=weekly
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now ci-runner-tidy.timer ci-runner-reboot-when-idle.timer >/dev/null

say "Done"
echo "Runner $RUNNER_NAME (labels self-hosted, Linux, X64${RUNNER_LABELS:+, $RUNNER_LABELS}) works in $RUNNER_DIR/_work as $RUNNER_USER."
echo "GitHub's Runners page should list it as Idle within a minute."
