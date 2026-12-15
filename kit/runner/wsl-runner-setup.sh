#!/usr/bin/env bash
# kit/runner/wsl-runner-setup.sh - a GitHub Actions self-hosted runner inside a WSL distro of its own on a Windows PC,
# the way this kit's home project runs its gate on its owner's PC (its tools/tower-runner-setup.sh, ported). See
# kit/runner/RUNNER.md, "A runner on your Windows PC (WSL)". For a private repository only: a self-hosted runner on a
# public repository can run a stranger's pull request on your machine (GitHub's own advice).
#
# Run it as root inside a WSL distro made for it alone (Ubuntu 24.04, imported with `wsl --import`), never your own
# everyday distro. What it does, in order, each step safe to run again:
#   1. checks where it runs (root, Ubuntu 24.04, the inputs well formed)
#   2. writes the distro's settings: systemd on; the Windows drives readable by root only, so the runner's user cannot
#      read them; interop off, so nothing in the distro can start a Windows program. A change stops the script and asks
#      for `wsl --terminate <distro>` and a second run
#   3. leaves the clock to WSL (a second syncer stepped it back every half minute in the home project, its CI-123)
#   4. installs what GitHub's ubuntu-24.04 image gives a job (git, gh, jq, zip, Python, fonts; Chrome on request)
#   5. makes the runner's own user (no sudo), downloads GitHub's runner app, checks it against RUNNER_SHA256 before
#      unpacking anything, registers it with the labels you give and starts it as a systemd service
#   6. a weekly tidy of the runner's own leftovers
#
#   wsl -d <distro> -u root -- env REPO_URL=https://github.com/<owner>/<repo> RUNNER_VERSION=<x.y.z> \
#       RUNNER_SHA256=<64 hex> RUNNER_NAME=<name> RUNNER_LABELS=harness [INSTALL_CHROME=1] [IMAGE_OS=<stamp>] \
#       bash wsl-runner-setup.sh
#
# The registration token (GitHub's New self-hosted runner page, or its API) is read from standard input, never an
# argument or a file: typed in a terminal it is not shown, and a program can pipe it in. It stops working after an hour.
set -euo pipefail

RUNNER_USER="${RUNNER_USER:-ci-runner}"
RUNNER_HOME=/home/$RUNNER_USER
RUNNER_DIR=$RUNNER_HOME/runner
RUNNER_NAME="${RUNNER_NAME:-$(hostname -s)}"
RUNNER_LABELS="${RUNNER_LABELS:-harness}"
IMAGE_OS="${IMAGE_OS:-$RUNNER_NAME}"
INSTALL_CHROME="${INSTALL_CHROME:-0}"
DISTRO="${WSL_DISTRO_NAME:-this distro}"

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

# ---- 1. where this may run --------------------------------------------------------------------------------------------
[ "$(id -u)" = 0 ] || stop "run it as root: wsl -d <distro> -u root -- ..."
grep -qi microsoft /proc/version 2>/dev/null || stop "this is not WSL. On Ubuntu installed straight on a machine, use linux-runner-setup.sh."
. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = "24.04" ] \
  || stop "this is ${PRETTY_NAME:-an unknown system}; the runner is set up on Ubuntu 24.04, as GitHub's own runner is."
[ "$(uname -m)" = x86_64 ] || stop "this machine is $(uname -m); this script sets up the x64 runner."
[[ "${REPO_URL:-}" =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] \
  || stop "REPO_URL should look like https://github.com/<owner>/<repo>."
[[ "${RUNNER_VERSION:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop "RUNNER_VERSION should be three numbers, like 2.339.0 (no v)."
[[ "${RUNNER_SHA256:-}" =~ ^[0-9a-fA-F]{64}$ ]] || stop "RUNNER_SHA256 should be the 64 letters and digits of the Linux x64 download's hash."
[[ "$RUNNER_NAME" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || stop "RUNNER_NAME should be letters, digits, dot, dash or underscore."
[[ "$RUNNER_LABELS" =~ ^[A-Za-z0-9._-]+(,[A-Za-z0-9._-]+)*$ ]] || stop "RUNNER_LABELS should be names joined by commas, no spaces."
[[ "$IMAGE_OS" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || stop "IMAGE_OS should be letters, digits, dot, dash or underscore."

# ---- 2. the distro's settings -----------------------------------------------------------------------------------------
WSL_CONF='# Written by harness/runner/wsl-runner-setup.sh (harness/runner/RUNNER.md). Run the script again rather than editing this.
[boot]
systemd=true

[automount]
options = "metadata,uid=0,gid=0,umask=077"

[interop]
enabled=false
appendWindowsPath=false

[user]
default=root'
if [ "$(cat /etc/wsl.conf 2>/dev/null || true)" != "$WSL_CONF" ]; then
  printf '%s\n' "$WSL_CONF" > /etc/wsl.conf
  stop "RESTART NEEDED: the distro's settings are written (/etc/wsl.conf). Run: wsl --terminate $DISTRO   then run this again."
fi
[ "$(ps -p 1 -o comm= 2>/dev/null)" = systemd ] || stop "RESTART NEEDED: systemd is not running yet. Run: wsl --terminate $DISTRO   then run this again."

# ---- 3. the clock -----------------------------------------------------------------------------------------------------
say "The clock: WSL keeps it, no second syncer"
for unit in systemd-timesyncd chrony ntp; do systemctl disable --now "$unit.service" >/dev/null 2>&1 || true; done

# ---- 4. what GitHub's image gives a job -------------------------------------------------------------------------------
say "Packages (git, gh, jq, zip, Python, the fonts) and the latest Ubuntu updates"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get full-upgrade -y -q
apt-get install -y -q --no-install-recommends ca-certificates curl gnupg git jq zip unzip xz-utils python3 gh \
  fonts-liberation fonts-dejavu-core fonts-noto-core fonts-noto-color-emoji tzdata locales
CHROME="no-chrome"
if [ "$INSTALL_CHROME" = 1 ]; then
  say "Google Chrome, from Google's signed repository"
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list
  apt-get update -q
  apt-get install -y -q google-chrome-stable
  CHROME="chrome-$(google-chrome --version 2>/dev/null | grep -oE '[0-9]+' | head -1)"
fi

# ---- 5. the runner ----------------------------------------------------------------------------------------------------
id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$RUNNER_USER"
if id -nG "$RUNNER_USER" | tr ' ' '\n' | grep -qx sudo; then stop "$RUNNER_USER is in the sudo group; the runner's user must not be."; fi
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 0750 "$RUNNER_DIR"

TARBALL="actions-runner-linux-x64-$RUNNER_VERSION.tar.gz"
if [ "$(cat "$RUNNER_DIR/.kit-runner-version" 2>/dev/null || true)" != "$RUNNER_VERSION" ]; then
  say "GitHub's runner app $RUNNER_VERSION, checked against its hash before anything is unpacked"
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

# ImageOS and ImageVersion file this machine's records of passes apart from GitHub's (bin/proven-suites.mjs). GitHub's
# runners keep UTC and C.UTF-8; WSL would take the Windows clock's zone.
say "The runner's image stamp"
cat > .env <<EOF
ImageOS=$IMAGE_OS
ImageVersion=$(date -u +%Y%m%d)-$CHROME
TZ=UTC
LANG=C.UTF-8
LC_ALL=C.UTF-8
EOF
chown "$RUNNER_USER:$RUNNER_USER" .env

if [ ! -f .runner ]; then
  say "Register it with GitHub"
  [ -t 0 ] && echo "Paste the registration token (it is not shown as you type):"
  read -rs TOKEN || true
  [ -t 0 ] && echo
  [ -n "${TOKEN:-}" ] || stop "no registration token was given on standard input."
  # The token goes to GitHub's config.sh through its own input variable, not its command line (actions/runner
  # CommandSettings reads ACTIONS_RUNNER_INPUT_<name> and masks the token).
  sudo -u "$RUNNER_USER" env ACTIONS_RUNNER_INPUT_TOKEN="$TOKEN" ./config.sh --unattended --url "$REPO_URL" \
    --name "$RUNNER_NAME" --labels "$RUNNER_LABELS" --work _work --replace
  unset TOKEN
else
  echo "Already registered as $(jq -r .agentName .runner 2>/dev/null || echo "$RUNNER_NAME"); kept."
fi

say "The service (starts with the distro)"
if ! ls /etc/systemd/system/actions.runner.*.service >/dev/null 2>&1; then ./svc.sh install "$RUNNER_USER"; fi
./svc.sh stop >/dev/null 2>&1 || true
./svc.sh start
./svc.sh status | head -5 || true

# ---- 6. the weekly tidy -----------------------------------------------------------------------------------------------
say "The weekly tidy"
cat > /usr/local/bin/kit-runner-tidy <<'TIDY'
#!/usr/bin/env bash
# The runner's weekly tidy, written by harness/runner/wsl-runner-setup.sh: its logs older than 14 days, and what its
# user left at the top of /tmp more than a day ago. Another user's file is never touched.
set -u
RUNNER_DIR="${1:?the runner folder}"
find "$RUNNER_DIR/_diag" -type f -mtime +14 -delete 2>/dev/null
find /tmp -mindepth 1 -maxdepth 1 -user "$(id -un)" -mtime +0 -exec rm -rf {} + 2>/dev/null
echo "kit-runner-tidy: done $(date -u +%FT%TZ)"
exit 0
TIDY
chmod 0755 /usr/local/bin/kit-runner-tidy
cat > /etc/systemd/system/kit-runner-tidy.service <<UNIT
[Unit]
Description=The runner's weekly tidy: old runner logs and old /tmp leftovers
[Service]
Type=oneshot
User=$RUNNER_USER
ExecStart=/usr/local/bin/kit-runner-tidy $RUNNER_DIR
UNIT
cat > /etc/systemd/system/kit-runner-tidy.timer <<'UNIT'
[Unit]
Description=The runner's weekly tidy
[Timer]
OnCalendar=weekly
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now kit-runner-tidy.timer

say "Done"
echo "RUNNER READY: $RUNNER_NAME (labels self-hosted, Linux, X64, $RUNNER_LABELS) for $REPO_URL."
echo "The kit's gate goes to it once the repository variable HARNESS_RUNNER is own."
