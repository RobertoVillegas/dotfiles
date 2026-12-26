# Devbox setup

The devbox role turns an existing macOS or Linux machine into a headless
development host without installing workstation or personal applications.

```sh
./bootstrap --devbox
```

The command is idempotent. Existing Homebrew packages, Oh My Zsh, mise,
Tailscale, OrbStack, and agent CLIs are reused or updated in place.

## Automated setup

The role installs the portable development toolchain, Mosh, Hunk, tmux,
Worktrunk, Portless, agent CLIs, Ax, Agent Browser,
the shared devbox context, global networking, browser-automation,
skill-discovery, Context7 documentation skills, and the reviewed Pi extension
set shared with workstations. macOS receives Tailscale and OrbStack; Linux
receives Docker clients but leaves the daemon to the distribution package
manager.

T3 Code provides a remote control surface over the Codex, Claude Code,
OpenCode, and Pi installations already on the host, and delegates work across
them with Orchestrator V2. On macOS the T3 app owns the server;
on native Linux the official systemd user service is installed once. Pairing,
Tailscale Serve, projects, and Git workspace policy require deliberate setup and
are documented in [T3 Code](t3-code.md).

T3 Code is the main way agents are driven, and tmux holds persistent terminals
on the devbox. Orca is no longer installed; a host that still has the
app keeps it until it is removed by hand.

The CLI toolbox includes Fastfetch, bottom, btop, dust, duf, procs, just,
Watchexec, Hyperfine, yq, ShellCheck, shfmt, Git LFS, and tealdeer. LazyGit and
Delta cover local Git work, ghui covers GitHub pull requests and Actions, and
LazyDocker provides an interactive view of Docker and Compose. Fastfetch is
available on demand and is not run automatically during SSH login. macOS also gets Mole's `mo` command for interactive
maintenance and disk analysis.

The dotfiles install and update the reviewed Pi extensions, including the
Claude Code bridge and the `claude-accounts` extension. Pi credentials, sessions, memory, backups, account
state, and local settings remain machine-private; logging in additional Claude
accounts is described in [Pi accounts](pi-accounts.md).

Antigravity CLI is installed from Google's native installer as `agy` in
`~/.local/bin`. The binary manages its own updates; authentication and local
session data remain machine-private.

On Linux, install and enroll the distro-supported Tailscale package and install
Docker Engine through the distribution's supported packages. The profile does
not attempt privileged cross-distribution daemon installation.

Run the read-only validation after bootstrap:

```sh
devbox-doctor
```

## JavaScript toolchain

mise installs the latest Node LTS line, pnpm, Bun, and global npm CLIs from
`~/.config/mise/config.toml`. It also honors Node's idiomatic version files such
as `.nvmrc` and `.node-version`. pnpm and Bun remain available side by side. For
each project, follow its `packageManager` field and existing lockfile. Do not
create a second lockfile or migrate package managers implicitly.

## macOS system setup

Keep the machine connected to power and configure it not to sleep while on AC.
The dotfiles do not change power settings, FileVault, Remote Login, or the
hostname.

Set the hostname if desired:

```sh
sudo scutil --set ComputerName devbox
sudo scutil --set LocalHostName devbox
sudo scutil --set HostName devbox
```

Enable Remote Login for only the development account in System Settings under
General, Sharing. Enroll Tailscale, enable MagicDNS, and confirm both commands:

```sh
ssh USER@devbox
tailscale status
```

## Remote desktop

The macOS devbox gets [TailRemote](https://tailremote.com), a browser remote
desktop served over Tailscale at `https://<devbox>.<tailnet>.ts.net:7443`. Use
it for the few things that need the screen, such as macOS permission prompts,
which cannot be answered over SSH. The macOS workstation gets it too, so its
desktop is reachable from another device on the tailnet in the same way.

`run_onchange_after_29-install-tailremote.sh.tmpl` installs the notarized
release into `/Applications` after checking its SHA-256, signature, and team ID,
and links `tailremote` into `~/.local/bin`. The pin is a floor: the app updates
itself with `tailremote update`, and the script never downgrades it.

The first run needs a person at the Mac once:

1. Run `tailremote start`, then `open -a TailRemote`.
2. Grant Screen Recording and Accessibility with the window's Grant buttons.
3. Confirm `tailremote status` reports `Status: Ready`.

If nobody can reach the Mac, enable built-in Screen Sharing over SSH
(`sudo launchctl enable system/com.apple.screensharing` and
`sudo launchctl bootstrap system /System/Library/LaunchDaemons/com.apple.screensharing.plist`),
connect to `vnc://<devbox>` to grant the permissions, then turn it back off.

## Incoming SSH access

Create a distinct Ed25519 key for each client device and append only its public
key to `~/.ssh/authorized_keys`. Keep private keys and `authorized_keys` out of
this repository. Test every client before disabling password login.

On macOS, confirm `/etc/ssh/sshd_config` includes
`/etc/ssh/sshd_config.d/*`, then create a local root-owned drop-in such as:

```text
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
AllowUsers YOUR_USERNAME
```

Validate with `sudo sshd -t` while an existing session remains open.

Mosh starts through SSH and then uses UDP ports 60000–61000. Include that range
if the tailnet access policy restricts traffic.

## Dedicated GitHub identity

Generate a machine-only key on the devbox:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/devbox_github -C devbox-github
```

Add the public key to GitHub once as an authentication key and again as a
signing key. Configure `~/.ssh/config` locally:

```sshconfig
Host github.com
    HostName github.com
    User git
    IdentityFile ~/.ssh/devbox_github
    IdentitiesOnly yes
```

`~/.config/git/allowed_signers` is generated by chezmoi from the signing key
that `~/.gitconfig.local` declares, so the key may carry any per-host name and
the verification file still resolves to it. Set that identity up first, then
apply.

Put the machine-specific Git identity and signing configuration in
`~/.gitconfig.local`, which the managed global Git config already includes:

```gitconfig
[user]
    name = YOUR_NAME
    email = YOUR_VERIFIED_EMAIL
    signingkey = ~/.ssh/devbox_github.pub
[gpg]
    format = ssh
[gpg "ssh"]
    allowedSignersFile = ~/.config/git/allowed_signers
[commit]
    gpgsign = true
[tag]
    gpgsign = true
```

## GitHub CLI OAuth on a headless macOS host

Git uses the dedicated SSH key for clone, fetch, pull, and push. GitHub CLI uses
OAuth for API operations such as pull requests, issues, and Actions.

An OAuth credential stored in the macOS login Keychain may be available to the
local graphical login session but unavailable to a separate SSH audit session.
After the normal browser login, refresh it into GitHub CLI's headless storage:

```sh
gh auth login --hostname github.com --git-protocol ssh --skip-ssh-key --web
gh auth refresh --hostname github.com --reset-scopes --insecure-storage
chmod 600 "$HOME/.config/gh/hosts.yml"
```

The resulting default OAuth scopes are `repo`, `read:org`, and `gist`. The
credential file is private to the devbox account and must never be managed by
chezmoi or committed. Keep a personal email as the global default. Override it
only inside repositories that require a different identity:

```sh
git config user.email WORK_EMAIL
```

## Services

Every tailnet route is a lease that ends with its process. Run HTTP development
servers through `dev`, which starts Portless with tailnet sharing on (its proxy
listens on loopback port 1355):

```sh
dev                      # infer the project's dev script
dev myapp bun run dev    # explicit name and command
dev list
```

For raw TCP or an HTTP server Portless cannot front, `expose` runs the command
beside a foreground Tailscale Serve session. Tailscale ties that route to the
CLI's connection and withdraws it when the process stops, even under SIGKILL:

```sh
expose --tcp 5432 -- postgres -D ./data
expose 5432              # share a service that is already running, until Ctrl+C
```

Avoid `tailscale serve --bg` for development: it is persisted config that
outlives its owner and survives reboots. Portless itself registers `--bg`
routes and withdraws them only on a clean exit, and it can drop a dead
session's record before `portless prune` sees it. `devbox-serve-gc` closes that
gap: every two minutes (LaunchAgent on macOS, systemd timer on Linux) and
whenever `dev` starts, it withdraws routes whose loopback backend has stayed
down past a two-minute grace period, and stops orphaned `expose` sessions.
Services shared on purpose, such as T3 Code at the root, are listed in
`~/.config/devbox/serve-keep` and never touched.

```sh
devbox-serve-gc --check  # list dead routes, change nothing
devbox-serve-gc          # withdraw them now
```

Never commit application passwords. Use ignored `.env` files or the project's
existing secret-management mechanism.

Worktrunk runs `wt step copy-ignored --require-include` before starting a new
worktree. Repositories that need local environment files must commit a narrow
`.worktreeinclude`, for example:

```gitignore
.env
.env.local
.env.*.local
```

Files must also be gitignored. A missing `.worktreeinclude` copies nothing.

## Agent web tools

Use `ax` for inexpensive HTTP fetch, discovery, extraction, and Markdown
conversion. Use the global `agent-browser` skill when a page needs JavaScript,
interaction, screenshots, console inspection, or end-to-end testing. Agent
Browser uses its own downloaded Chrome for Testing and does not require an MCP
server. Page-content boundary markers are enabled globally as a defense against
prompt injection; other security policies remain task-specific.

## Global agent skills

Codex, Pi, and OpenCode discover the portable skills in `~/.agents/skills`.
Claude Code receives symlinks to the same directories under
`~/.claude/skills`. Personal skills come from chezmoi and third-party skills
from dotagents; [Agent skills](skills.md) explains the split. Pi also receives
the shared devbox policy through `~/.pi/agent/AGENTS.md`.

- `find-skills` searches the public agent-skills ecosystem.
- `find-docs` is Context7's official documentation lookup workflow.
- `grilling`, `wait-what`, `diagnosing-bugs`, `prototype`, and
  `writing-for-agents` are Matt Pocock's workflows (`wait-what`
  locally adapted).
- `show-me` provides portable visual explanations.
- `microsandbox` runs untrusted code in a disposable microVM through `msb`,
  which mise installs.
- `hallmark` builds new pages and, when named, redesigns or audits existing
  ones against a list of AI-generated design tells.
- `agent-browser` and `devbox-network` cover browser automation and leased,
  private service exposure.

Herdr was retired on 2026-12-21. `run_onchange_after_31-remove-herdr.sh.tmpl`
removes its Codex, Pi, Claude Code, and OpenCode integrations from hosts that
still have them, then uninstalls the binary; its configuration and skill go
through `.chezmoiremove`.

## Integrating devbox pull requests

GitHub's Verified badge also accepts each devbox's SSH key. Unattended dotfiles
updates trust only the authoring workstation's key in
`~/.config/dotfiles/allowed_signers`, so a devbox-authored PR needs a local merge
signed by the workstation, as used for PR #4. Review and validate the PR, fetch
the current main and PR branch, and prepare the integration on an isolated
branch:

```sh
git switch -c integrate/reviewed-update origin/main
git merge --no-ff -S origin/<reviewed-pr-branch>
git -c gpg.ssh.allowedSignersFile=home/dot_config/dotfiles/allowed_signers \
  verify-commit HEAD
```

Publish the reviewed integration with `git push origin HEAD:main` only after
approval. A normal push rejects concurrent main changes; fetch, reintegrate,
and sign again rather than force-pushing. A GitHub-generated merge or squash
commit uses GitHub's signing key and fails the devbox trust check. Every commit
added after the merge must also leave a workstation-signed tip on main. The
devboxes can then fetch and apply through `dotfiles-autoupdate`.

`find-docs` calls `npx ctx7@latest` directly and does not install or configure a
Context7 MCP server. It works without authentication at the public rate limit;
Context7 login or an API key is optional and remains machine-private.
