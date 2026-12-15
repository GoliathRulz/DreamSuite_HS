# A runner of your own: Ubuntu on a spare machine

`runner/linux-runner-setup.sh` turns a spare x64 machine into a GitHub Actions self-hosted runner for one repository.
It is for Ubuntu Server 24.04 LTS installed straight on the disk (the same Ubuntu as GitHub's `ubuntu-24.04` image, so
a suite that passes on one passes on the other). It stops on WSL, on another Ubuntu and on another architecture.

The steps were written from Canonical's and GitHub's documented steps (GitHub's "Requirements for self-hosted runner
machines" and its New self-hosted runner page). The first run on a real machine is the proof: if a line says something
different from what is written here, stop there.

## What it sets up

| Part | What | Why |
| --- | --- | --- |
| Updates | `apt-get full-upgrade`, then Ubuntu's automatic security updates every day | a runner guards a deploy; an old one is a way in |
| Restarts | a timer every 15 minutes restarts for an update only while no job runs (`Runner.Worker` absent) | Ubuntu's own automatic restart would cut a job off |
| Firewall | `ufw`: every incoming connection refused; SSH let in only from `SSH_FROM` when given | the runner only calls out to GitHub on port 443 |
| SSH | when OpenSSH is installed: no root, only the user who ran the script, keys only once that user has one | |
| Awake | the sleep targets masked; the clock synced (`systemd-timesyncd`), in UTC | a sleeping runner leaves jobs queued |
| Runner | its own user (no sudo), GitHub's runner app checked against the page's SHA-256 before unpacking, registered with your labels, run as a systemd service | it starts at power on with no one signed in |
| Stamp | `ImageOS` and `ImageVersion` in the runner's `.env` | `bin/proven-suites.mjs` keeps each machine's records of passes apart |
| Tidy | weekly: the runner's logs older than 14 days, its user's `/tmp` leftovers older than a day | |

## Running it

On the runner machine, as the user you made when installing Ubuntu:

```bash
sudo REPO_URL=https://github.com/<owner>/<repo> RUNNER_VERSION=<x.y.z> RUNNER_SHA256=<hash> \
     RUNNER_NAME=<name> RUNNER_LABELS=<label,label> bash linux-runner-setup.sh
```

| Setting | Needed | Meaning |
| --- | --- | --- |
| `REPO_URL` | yes | the repository the runner serves |
| `RUNNER_VERSION`, `RUNNER_SHA256` | yes | from GitHub's New self-hosted runner page, **Linux** and **x64** (the `curl` and `shasum` lines). Not secrets |
| `RUNNER_NAME` | no, the host name | how GitHub's Runners page names it |
| `RUNNER_LABELS` | no, the name | labels your workflow's `runs-on` asks for, joined by commas |
| `RUNNER_USER` | no, `ci-runner` | the runner's own user; never in the sudo group |
| `IMAGE_OS` | no, the name | the stamp a record of passes is filed under |
| `SSH_FROM` | no | an address range such as `192.168.1.0/24` let in on port 22; empty lets nothing in |
| `INSTALL_CHROME` | no | `1` installs Google Chrome from Google's signed repository, and fonts, for browser suites |
| `EXTRA_PACKAGES` | no | Ubuntu package names, separated by spaces |

It asks for the registration token from the same page in the terminal, hidden as you type. The token is never put in
a file, an argument you type or a chat, and it stops working after an hour. Running the script again is safe: it keeps
the registration, brings the packages and the browser up to date and writes a new stamp. A new `RUNNER_VERSION` and
hash move it to a newer runner app.

## A runner on your Windows PC (WSL)

`runner/wsl-runner-setup.sh` puts the same Ubuntu runner inside a WSL distro made for it alone on a Windows PC, the
way this kit's home project runs its gate on its owner's PC. Use it for a **private** repository only: GitHub warns
that a self-hosted runner on a public repository can run a stranger's pull request on your machine.

1. WSL: `wsl --version` in PowerShell. If it does not answer, run `wsl --install --no-distribution` in PowerShell as
   administrator and restart.
2. A distro of its own, on the drive you pick (Canonical's Ubuntu 24.04 WSL image, checked against its SHA256SUMS
   file from the same folder):

   ```powershell
   curl.exe -L -o ubuntu.rootfs.tar.gz https://cloud-images.ubuntu.com/wsl/releases/24.04/current/ubuntu-noble-wsl-amd64-24.04lts.rootfs.tar.gz
   curl.exe -L -o SHA256SUMS https://cloud-images.ubuntu.com/wsl/releases/24.04/current/SHA256SUMS
   (Get-FileHash .\ubuntu.rootfs.tar.gz -Algorithm SHA256).Hash.ToLower()
   Select-String "amd64-24.04lts.rootfs" .\SHA256SUMS
   wsl --import Harness-CI D:\Harness-CI\wsl .\ubuntu.rootfs.tar.gz --version 2
   ```

   The two hash lines must show the same 64 characters before the import.
3. Run the script in it as root, with the same settings as above (`REPO_URL`, `RUNNER_VERSION`, `RUNNER_SHA256` from
   the **Linux x64** download, `RUNNER_NAME`, `RUNNER_LABELS`, `IMAGE_OS`, `INSTALL_CHROME`):

   ```powershell
   wsl -d Harness-CI -u root -- env REPO_URL=https://github.com/<owner>/<repo> RUNNER_VERSION=<x.y.z> RUNNER_SHA256=<hash> RUNNER_NAME=<name> RUNNER_LABELS=harness bash /mnt/d/<project>/harness/runner/wsl-runner-setup.sh
   ```

   The first run writes the distro's settings and stops with `RESTART NEEDED`: run `wsl --terminate Harness-CI` and
   the same line again. The token is read from standard input (typed hidden, or piped in by a program) and given to
   GitHub's `config.sh` through its `ACTIONS_RUNNER_INPUT_TOKEN` variable, never its command line.
4. The distro's settings keep the runner's user out of the Windows drives (they are root's only) and turn interop
   off, so a job cannot start a Windows program. WSL stops an idle distro, so keep one `wsl -d Harness-CI` session
   open while the runner should take jobs.
5. Set the repository variable `HARNESS_RUNNER` to `own` and the gate's `runs-on` asks for `self-hosted`, `linux`,
   `x64`, `harness`.

## Two runners, one gate

Give both machines a label in common and ask for it in `runs-on`: GitHub hands each job to an idle runner whose labels
match, so two jobs run at once. Give each its own `IMAGE_OS`: a record of passes then counts only on the machine that
made it, and each machine's first run checks every suite.

## Taking it out

GitHub's Runners page, the runner, **Remove**, and its steps; or turn the machine off, and jobs go to the other
runners.
