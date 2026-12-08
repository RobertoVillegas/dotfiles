# Agent skills

Every skill lives once in `~/.agents/skills`. Each skill has exactly one owner:

| Owner | Owns | Where it is declared |
| --- | --- | --- |
| chezmoi | personal and locally adapted skills | `home/dot_agents/skills/<name>/` |
| dotagents | third-party skills used unmodified | `home/dot_agents/agents.toml.tmpl` |

```text
chezmoi apply
  ├── personal skills        → ~/.agents/skills/<name>   (chezmoi)
  ├── ~/.agents/agents.toml  (chezmoi)
  └── run_after_32-install-agent-skills
        ├── dotagents install → ~/.agents/skills/<name>   (dotagents)
        └── ~/.claude/skills/<name> → ~/.agents/skills/<name>   (symlinks)
```

Codex, OpenCode, and Pi read `~/.agents/skills` directly. Claude Code does not,
so the script links every skill there into `~/.claude/skills`. It creates and
removes only symlinks; Claude's own `synced/` and `.trash/` directories are never
touched. That is also why `claude` is not a dotagents target: that target turns
`~/.claude/skills` into a symlink to the shared directory, which would expose
Claude's synced skills to every other agent.

## Inventory

Personal (chezmoi):

| Skill | Why it is personal |
| --- | --- |
| `devbox-network` | written for these devboxes (devbox only) |
| `herdr` | the output of `herdr --skill` for the pinned Herdr binary |
| `wait-what` | `mattpocock/skills`, rewritten: plain re-explanation in the conversation's language |
| `show-me` | `humanlayer/skills`, adapted: no macOS `open`, model-invocable |
| `files-upload` | publishes files to the personal host files.roberto.lol; pairs with `~/.local/bin/files-upload` |
| `secret-safe-executor` | moves secrets through Executor without exposing them to the agent; pairs with `~/.local/bin/executor-pipe` |
| `pr-description` | personal PR-writing workflow: problem, behavior, evidence, and rollout; optional `show-me` diagrams |
| `course-library` | searches the personal course notes that `syllabus` generates |

Third-party (dotagents): `diagnosing-bugs`, `grilling`, `prototype`, and
`writing-for-agents` from `mattpocock/skills`; `hallmark` from
`nutlope/hallmark`; `find-docs` from `upstash/context7`; `find-skills` from
`vercel-labs/skills`; `microsandbox` from `superradcompany/skills`; and, on devboxes only, `agent-browser` from
`vercel-labs/agent-browser`.

App-owned, outside this repository: `ardia` and `cua-driver` are written by
the Ardia app (each carries an `.ardia-skill` marker) into both
`~/.agents/skills` and `~/.claude/skills`, and `rex` is a stub the Rex app
writes into the same places. The apps update them; do not declare them here, or
they would gain a second owner.

An adapted copy is a fork, so it stays personal. Declaring it in dotagents would
replace the adaptation with upstream on the next install.

## pstack (Pi only)

[pstack](https://github.com/cursor/plugins/tree/main/pstack) is installed apart
from everything above, because Codex and OpenCode should not load it. It is a
second dotagents project at `~/.pi/agent/pstack`, read by Pi through its
`skills` setting and by Claude Code only through `/poteto-mode`:

```text
chezmoi apply
  ├── ~/.pi/agent/pstack/{agents.toml,HARNESSES.md}  (chezmoi)
  ├── ~/.pi/agent/prompts/poteto-mode.md             (chezmoi)  → /poteto-mode in Pi
  ├── ~/.claude/skills/poteto-mode/SKILL.md          (chezmoi)  → /poteto-mode in Claude Code
  ├── ~/.cursor/rules/pstack-models.mdc              (chezmoi)  model per role
  └── run_after_33-install-pstack
        ├── dotagents --project install → ~/.pi/agent/pstack/.agents/skills
        ├── Pi settings.json `skills` += "pstack/.agents/skills"
        └── poteto-agent and comment-sicko, built from pstack/agents/ at the
            commit dotagents resolved:
              ~/.pi/agent/pstack/agents/<name>.md   role a T3 child reads
              ~/.claude/agents/<name>.md            Claude Code agent
```

- `HARNESSES.md` maps pstack's Cursor tools (`Task`, `AskQuestion`, Custom Mode,
  transcripts, `/deslop`) onto each harness. The agent detects its harness from
  its tools: Claude Code (the `Agent` tool), Pi inside T3 Code (the `t3-code`
  MCP server, so `Task` becomes `delegate_task`), or Pi alone (no subagents;
  the roles run in sequence). Every pstack prompt reads it first.
- The models rule lives at Cursor's path because the skills read it from there.
  Every role runs Claude Opus 5.5.
- `poteto-mode` declares `name: Poteto Mode`. dotagents' wildcard skips that
  name, so the manifest lists it explicitly, and Pi cannot reach it through
  `/skill:`, which is why the `/poteto-mode` prompt template exists.
- Claude Code gets only the `/poteto-mode` skill, which reads pstack's files
  from `~/.pi/agent/pstack` on demand, not every pstack skill in its list.

## aiforui.dev (paid, token-gated)

The `emil-*` skills from [aiforui.dev](https://aiforui.dev) are paid content
fetched per account, so neither they nor the install token are versioned.
`run_after_29-install-aiforui-skills` is their owner: it runs the pinned
`@aiforui/install` against a throwaway `HOME` and copies the result into
`~/.agents/skills`, where `run_after_32` links them for Claude like any other
skill. It records the names it owns in `~/.local/state/dotfiles/aiforui-skills`,
never overwrites a skill another owner has, and removes skills the account no
longer receives.

The token lives per machine, outside the repository:

```sh
install -d -m 700 ~/.config/aiforui
pbpaste | tr -d '[:space:]' > ~/.config/aiforui/token   # from the install command
chmod 600 ~/.config/aiforui/token
DOTFILES_SKILLS_FORCE=1 chezmoi apply
```

`AIFORUI_TOKEN` takes precedence over the file. A host with neither skips the
script, so devboxes stay untouched until they get their own token file.
`~/.config/aiforui` is in `.chezmoiignore`, so `chezmoi add` refuses it.

The installer only accepts the token as `--token=`, so it is visible in the
process list for the few seconds the install takes.

## Versions follow upstream

Third-party sources carry no `ref`. Each install takes the newest upstream
commit that is at least four hours old (`minimum_release_age = 240`), the same
quarantine mise and pnpm use. The daily `dotfiles-autoupdate` is therefore what
moves them forward. Pin a `ref` (tag or commit) only for a skill that must not
move.

`~/.agents/agents.lock` is not managed by chezmoi. dotagents rewrites it on every
install, and its `resolved_commit` is informational: dotagents 3 has no frozen
install mode (`--frozen` is deprecated and installs normally). Versioning it
would make every apply revert what the install just wrote.

The dotagents CLI itself is pinned in the mise inventory.

## Trust

Skills are executable agent instructions. `[trust]` in the manifest allowlists
exact repositories; dotagents rejects any other source before touching the
network. Adding a repository is a reviewed change to that list. Do not use
`allow_all`, and do not add a whole GitHub organization when one repository is
enough.

## Add, update, or remove a skill

Edit the chezmoi source, not the target: `dotagents add` writes to
`~/.agents/agents.toml`, and the next apply would revert it.

```sh
chezmoi edit ~/.agents/agents.toml   # add or remove a [[skills]] entry and its trust rule
chezmoi apply                         # installs, prunes, and relinks for Claude
dotagents list                        # every declared skill should be ✓
```

Removing an entry deletes that skill from `~/.agents/skills`; the script then
removes its dangling Claude link. To make a third-party skill personal (to adapt
it), remove its entry first, apply, then add the adapted copy under
`home/dot_agents/skills` and record why in the table above.

The install is skipped unless `~/.agents/agents.toml` or the dotagents version
changed, or the last successful install is over 20 hours old: dotagents fetches
every source on each install, and a busy source whose newest commit is nearly
always inside the release-age window refetches its whole history each time. The stamp lives in
`~/.local/state/dotfiles/agent-skills-installed`. Relinking for Claude runs on
every apply.

To refresh before the next scheduled update, run
`DOTFILES_SKILLS_FORCE=1 chezmoi apply` or `(cd / && dotagents install)`.

## Discovery is not installation

Use `npx skills find` (or the `find-skills` skill) and https://skills.sh/ to
explore the ecosystem. Do not install with `npx skills add --global`: it writes
untracked copies and its own `~/.agents/.skill-lock.json`, which no other machine
reproduces. Declare what you keep in the manifest. Hosts migrated from that flow
may still carry `.skill-lock.json`; it is harmless and can be deleted.

## Diagnose

```sh
dotagents list        # ✓ installed, ✗ missing, ? unlocked
dotagents doctor
devbox-doctor         # includes the same check on devboxes
```

`dotagents sync` adopts unknown local skills into the manifest, so do not run it
on the global scope: the personal skills would gain a second owner.
