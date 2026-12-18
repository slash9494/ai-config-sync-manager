# Ai-config-sync-manager

## v0.1.14 (2026-12-18)

### 🐛 Bug Fixes

- **permissions**: stop writing argument-scoped MCP rules into `config.toml`, where they broke the whole file. Claude Code 2.1.348 added deny and ask rules on one argument of an MCP tool, such as `mcp__github__create_pull_request(repo:acme*)`. The tool name was read as `create_pull_request(repo:acme*)` and written as a bare TOML key — `[mcp_servers.github.tools.merge_pull_request(repo:prod*)]` — and into `disabled_tools`, so Codex refused to load `config.toml` at all (`invalid unquoted key`), and `status` labelled the rule `[exact]`. Codex has no per-argument MCP permission, so these rules are now `metadata-only`: they are recorded in the managed permissions block and no Codex tool table is touched. **Check your Codex config if you synced such a rule with v0.1.13 or earlier** — remove the `[mcp_servers.*.tools.*(...)]` tables and the matching `disabled_tools` entry by hand.
- **permissions**: stop writing `approval_mode = "deny"` for a denied MCP tool. Codex's tool approval values are `auto`, `prompt`, `writes` and `approve` — `deny` has never been one of them — so every synced MCP deny rule made Codex refuse the whole `config.toml` (`unknown variant deny`). A deny now goes into the server's `disabled_tools` only, which is how Codex turns a tool off and what the reverse sync already read. **If Codex reports `unknown variant deny`, delete the `approval_mode = "deny"` lines (and any `[mcp_servers.*.tools.*]` table left empty) from `config.toml` by hand** — this release stops writing them but does not remove ones already there.
- **permissions**: stop creating a `[mcp_servers.<server>]` table for a server Codex does not have. A permission for a claude.ai connector or plugin server (`mcp__claude_ai_Notion__search`) wrote a table holding only `enabled_tools` / `disabled_tools` / tool approvals, with no `command` or `url`, and Codex refused the whole config (`invalid transport`). Such permissions are now left out until the server itself is in `config.toml`; a sync that brings the server and its permissions together still writes both, because the mcp area is applied first.
- **permissions**: keep MCP rules whose server or tool name is not a plain TOML key — `mcp__github__get*`, a tool name with a `.` — out of Codex tool tables. `*` broke the config (`invalid unquoted key`) and `.` silently nested the table; these rules are now `metadata-only`, like the argument-scoped ones.
- **permissions**: stop gluing the next table onto `disabled_tools` / `enabled_tools`. With two or more MCP tools on one server's list, the array line lost its trailing newline and the following `[mcp_servers.<server>.tools.<tool>]` header was appended to it, which Codex rejects (`unexpected key or value, expected newline`). The array is now replaced within its own line.
- **hooks**: move only the hook events both hosts define. Codex has `PreModelRequest`, `PostModelRequest` and `Interrupt`, and Claude has events such as `Notification` that Codex lacks; every event name used to be copied across and labelled equivalent, so a Codex-only event landed in Claude `settings.json` (whose schema rejects unknown hook events) and a Claude-only one in `config.toml`. Events are now judged against the target host's schema: shared events sync, events an older version wrongly wrote to the other host are deleted, and each host's own events are left alone — a codex-to-claude apply no longer deletes Claude's `Notification`.
- **hooks**: keep a hook's `onFailure` (`"continue"` / `"block"`) when writing to Codex. The renderer dropped it, so a Claude hook set to block on failure became a Codex hook that let the action through when it failed. Events already synced keep their old value until they are synced again.

### 🛠 Chore

- **rules/agents-map**: map Claude Fable 5.2, Haiku 5.5, Opus 5.5, Sonnet 5.5 and GPT-6.3 Astra to their model tiers (#65, #66). GPT-6.3 Astra (`gpt-6.3-astra`) becomes the Codex alias of the mythos tier, with `gpt-6-astra` kept in its terms; the third-party spellings `claude-opus-4.8`, Opus 4.6 and Sonnet 4.6 are added so prose such as "Opus 4.6" is no longer half-rewritten through the bare "Opus" term.
- **rules**: keep Claude and Codex rules equivalent after the 2026-10 upstream changes (#65): Bash deny/ask rules with a mid-pattern wildcard are cut at the wildcard (allow rules are skipped with a note), project scope no longer proposes creating `CLAUDE.md` from `AGENTS.md`, and MCP sync keeps unmapped server keys such as Codex `startup_readiness` or Claude `alwaysLoad` while the transport stays the same.
- **snapshots/rules**: refresh the upstream snapshots and record the 2026-10-02 and 2026-12-12 Codex drift verdicts (#65, #66): 330 new keys filed as intentionally unmapped, 19 entries for keys upstream removed or renamed dropped.
- **tests**: accept codex 0.179's login stop as proof that `config.toml` loaded in the upstream round-trip test (#67).

## v0.1.13 (2026-09-20)

### 🚀 Features

- **compat-review**: run the weekly upstream drift review unattended, read-only, instead of only notifying that one is waiting. The `launchd` job used to send a macOS notification and stop there, so a drift PR sat unreviewed until someone ran `/compat-review` by hand. It now runs the Layer 2/3/4 review itself: because the material under review is third-party vendor changelog text, the agent is denied `Bash`, `Edit`, `Write`, `Agent`, `Skill`, `WebFetch` and MCP tools (`--allowedTools 'Read Grep Glob'`, prompts auto-denied), and the script — not the agent — fetches the PR body, diff and snapshots and posts the resulting comment. Rule edits, commits and `npm test` stay in an interactive, permission-gated session; nothing on this path writes to the repo. Guards added to the unattended run: the PR number and head branch name are validated before they reach a shell string, a lock directory stops overlapping runs and self-clears after 2 hours so a crashed run can't retire the job permanently, every fetched input is checked for content before the agent runs, a marker comment stops the same PR from being reviewed twice, and running the agent through `exec` makes it reachable by the timeout kill.

### 🐛 Bug Fixes

- **agents**: keep `omitClaudeMd` through a codex-to-claude sync, and stop it (and other agent/skill booleans) from being written back out as quoted strings. Claude Code 2.1.271 added `omitClaudeMd` to agent frontmatter — `true` stops a subagent loading the user, project and local `CLAUDE.md` files, though managed policy files still load — and Codex has no counterpart, so the field only survives a sync if the Claude side explicitly preserves it. It did not: `mapAgentToClaude`'s preserve list was `["tools", "color", "memory"]`, so a codex-to-claude sync dropped the field and silently re-enabled CLAUDE.md loading for that subagent. A second, independent defect corrupted the type on the way through: `parseFrontmatterScalar` read bare `true`/`false` as the strings `"true"`/`"false"`, so `serializeYamlScalar` quoted them on the way out and the host then read a string where it expects a boolean. The parser now types them as real booleans, the same shape `parseTomlScalar` already uses for the Codex side, and `serializeYamlScalar` emits a JS boolean bare; a value that genuinely is the string `"true"` still round-trips quoted. The parse/serialize pair is shared with skill-manifest frontmatter, so the same bug was corrupting real boolean fields there too — measured on real manifests, `disable-model-invocation: true` and `interactive: true` came back as `disable-model-invocation: "true"` / `interactive: "false"`. **Check your skill manifests if you ran a skills sync on v0.1.12 or earlier** — the next sync rewrites the quoted booleans correctly, but anything synced before this release is carrying a string where the host expects a boolean.

### 🛠 Chore

- **docs**: state that skills synced from a claude.ai account are in scope (#64). Claude Code 2.1.275 can sync the skills enabled on a signed-in claude.ai account into a terminal session (`syncClaudeAiSkills: false` opts out), which puts skills nobody authored locally into the directories this tool scans. They are treated no differently from local skills — they sync to Codex and take part in Claude-side deletion propagation — which the README now states next to the opt-out, so nobody is surprised by it.
- **snapshots/rules**: refresh the upstream snapshots and record the 2026-09-18 Codex drift verdict (#64). The schema refresh adds 20 keys under `model_providers.*.aws` (credential export), `network_proxy` (credential providers), `memories` (pipeline version/dual write), `tui` (server-version notice, agents keymap archive/delete/hide) and the per-profile feature table; none lands in a synced area (instructions, skills, agents, mcp, permissions, hooks, commands, plugins), so all 20 are recorded as intentionally unmapped. They were derived by walking both schemas recursively and diffing property paths rather than trusting the workflow's own scan, which under-reports leaves whose names collide with unrelated strings in `rules/` and `bin/` — it reported 17 of the 20.
- **rules/agents-map**: map GPT-6 Astra and Claude Fable 5.1 into the `mythos-class-model` tier (#60). GPT-6 Astra (released 2026-09-03) supersedes GPT-5.6 Sol as the OpenAI flagship, so the Codex alias moves to `gpt-6-astra`, with Sol and the Astra Pro variant carried in `terms` — matching how superseded ids are kept alongside the frontier tier rather than dropped. The 2026-09-11 drift report named only Claude Fable 5.1 on the Claude side: `snapshots/codex/changelog.md` is a stub pointing at the releases page and release bodies carry no model names, so no Codex model could reach the prose detector from that snapshot and the `gpt-6-astra` side is a derived mapping, not a detected one.
- **snapshots/rules**: refresh the upstream snapshots and record the 2026-09-11 Codex drift verdict (#60). The scan adds 3 top-level and 53 nested Codex schema keys; none has a Claude counterpart reachable through the six synced areas, so all 56 are filed as explicit drop decisions rather than an unmapped gap the next scan would re-report. `tui.auto_recap` and Claude's `awaySummaryEnabled` describe the same feature, but the bidirectional-equivalence check only pairs keys within matching scopes (nested to nested, top-level to top-level), so the pairing is recorded in both keys' `reason` fields instead of a single cross-scope link.

## v0.1.12 (2026-09-02)

### 🚀 Features

- **mcp**: carry a Codex `http_headers_helper` across as a Claude `headersHelper` (#53, #54). Remote MCP servers that mint their auth headers with a shell command now keep that command through a sync in either direction, instead of arriving on the other host with no way to authenticate. The value is written with full escaping and read back through the same parser, so a command containing `"` or `\` — which is the normal shape for a header-minting one-liner — survives repeated round-trips unchanged. A helper is also part of what `status` compares, so a difference in it is reported rather than passing as in-sync; earlier the field was invisible to the comparison whenever both hosts already had the server, which is the case for anyone who had it set up.

### 🐛 Bug Fixes

- **mcp**: stop the last `[mcp_servers.*]` table from swallowing the rest of `config.toml`. The reader ended a server's block only at the next `[mcp_servers.` header, so everything after the final server — `[features]`, `[[hooks.*]]`, anything — was read as that server's own fields. Measured: a hook's `command = "echo Pre"` came back as an MCP server's command on the next sync. The same over-reach in the delete path removed every section that followed a deleted server, and left the server's own `[mcp_servers.<name>.env]` sub-table behind as an entry with no command, which Codex then loads as a broken server. Both now end at any table header, and a delete takes the server's sub-tables with it.
- **mcp**: stop deleting an `http_headers_helper` from `config.toml`. **Check your Codex config if you ran `sync --apply` on v0.1.11 or earlier**: the key was not modelled at all then, so every helper command on every server was dropped the moment any MCP apply rewrote the block — including servers you never named in `--include`, and with nothing said about it in the plan preview. Restore from the backup taken by that apply if a remote server has stopped authenticating. The loss is now down to nothing: all four TOML string forms are handled — basic, literal (`'…'`) and multi-line literal (`'''…'''`) values are decoded, and a value that cannot be decoded is carried back and rewritten byte for byte instead of being read as empty and discarded. That last group covers the multi-line basic form (`"""…"""`) and TOML-only escapes JSON rejects, such as `\U0001F600` or a raw tab.
- **mcp**: stop dropping a server's `command`, `url`, or `bearer_token_env_var` when it is written in any TOML string form but the plain one. The reader matched `"([^"]*)"` and nothing else, so a table using the literal form — `command = 'C:\bin\thing.exe'`, the form that avoids doubling every backslash on Windows — or either multi-line form read as having no command at all, and the next MCP apply rewrote that table without the line. Measured: a server left holding only its `args`, on a server that was never named in `--include`; Codex has nothing to launch, and the same server reaches Claude with neither `command` nor `type`. The same pattern also cut a basic string short at its first escaped quote. All three fields now read every TOML string form, and the one form still not decodable (`"""…"""`) is rewritten byte for byte rather than read as empty.
- **mcp**: stop writing `transport = "streamable_http"` into `config.toml`. It is not a Codex configuration key: measured against codex-cli 0.144.1, `--strict-config` refuses the whole file with `unknown configuration field`, while the same table with only `url` loads and starts normally. Anyone running Codex with strict config had every synced remote server break the entire config load; the key was never required to begin with.
- **launcher**: below 1.0, a minor version difference now runs the pinned version instead of stopping. The abort exited before the step that resolves exactly the pinned version through `npm exec`, and the host plugin ships no runtime of its own, so the plugin was unusable inside the host until the global install was changed by hand. It now warns and uses the pin. A major difference still aborts.
- **launcher**: a prerelease no longer counts as the pinned build. The version compare dropped the tag, so `0.2.0-beta.1` read as `0.2.0` and ran silently — the opposite of npm's own rule, under which `^0.2.0` does not accept it. It now warns and falls back to the pin.
- **launcher**: the version-mismatch hint no longer tells you to break the other host. Each host plugin carries its own pin but both check the one global install, so `npm install -g <pkg>@<pin>` fixed whichever host printed the message and broke the other; following each message in turn never reached a state where both worked. The hint now points at refreshing the stale plugin and says plainly that pinning the global install is not a per-host fix.

### 🛠 Chore

- **snapshots/rules**: refresh the upstream snapshots and record the 2026-08-21 and 2026-08-28 Codex drift verdicts (#53, #56). The August 28 scan added 36 keys, of which 35 are filed as unsupported: Codex's new per-origin browser policy (`browser_use`) and OS-level app-control policy (`computer_use`) have no faithful Claude target — Claude's nearest keys are managed-only on/off switches for the desktop Browser pane, so folding a per-origin capability grant into one boolean would widen or narrow access rather than map it. The remaining entries extend families already filed (per-profile feature flags, Guardian v2, token budget, TUI keymaps).

## v0.1.11 (2026-08-16)

### 🐛 Bug Fixes

- **skills**: write `SKILL.md` on both hosts, not lowercase on the Claude side (#48). Claude does not load a manifest named `skill.md`. On macOS and Windows the two spellings are the same file, so nothing looked wrong; on Linux and any other case-sensitive filesystem every Codex-to-Claude sync produced a skill Claude could not find. Skills already written under the old spelling still load and are renamed on the next apply.
- **skills**: stop repeating a sync that never lands. A skill folder holding both spellings compared as different forever, so every `sync --apply` reported `applied` and wrote a backup while nothing on disk changed. `status` now flags a lowercase manifest as an item to fix and names the host that cannot load it, instead of calling it in sync; `--compact` and `--tree` name the skill rather than printing a bare area row; and a duplicate manifest dropped during a copy is named in the apply result instead of disappearing without a word. A difference inside a skill's own subfolders (`references/` and the like) is reported again — it used to vanish when both spellings appeared there.
- **skills**: stop an unusable manifest name in a `terminology-map` override from emptying a skill folder. An empty or path-shaped value deleted the copied manifest, failed to write the replacement, and aborted every skill after it. Such values now fall back to `SKILL.md`.
- **sync/terminology**: rewrite `skill.md` mentions in body text in both directions. Only Claude-to-Codex was rewriting them; the reverse left the old spelling in place. Hyphenated filenames such as `my-skill.md` are no longer caught by the rule.

## v0.1.10 (2026-08-02)

### 🐛 Bug Fixes

- **agents**: stop writing agent names Claude rejects, and stop the cleanup from deleting its own write (#40). Claude has rejected `:` in an agent name since CLI 2.1.218, where it is reserved for plugin namespacing, but the frontmatter `name:` still carried it through from Codex — the file name was sanitized while the field inside was not. The new `claudeSafeAgentName` is deliberately narrower than the flat file-name form: `/` is kept because Claude uses it for harness grouping, so agents like `browser-audit/scope-mapper` are no longer flattened. Two names differing only in a separator (`docs:writer` and `docs-writer`) canonicalize to one key, which used to let whichever name `readdir` returned last overwrite the other agent's body without a word; the pair is now reported and skipped rather than silently resolved. A Codex agent whose toml omits `name` falls back to the file stem instead of emitting a Claude file with no `name:` line at all. The superseded-path cleanup compared path strings, so on a case-insensitive volume — the macOS and Windows default — an agent whose frontmatter name differed in case from its file stem produced a target path that read as different but resolved to the same inode: the apply wrote the new content into it and immediately removed it as superseded, reporting `applied` while leaving no agent file on disk. It now compares device and inode.
- **sync/ledger**: attest the write target, not the superseded path (#40). Agents are matched by name rather than by path, so the file on disk can sit at a different filename than the one about to be written. In that case the ledger recorded the superseded file's hash and backup as the before-state of the newly written path, so restoring from that entry would write the wrong file's bytes — defeating the point of the per-item attestation. The write target is now hashed and backed up on its own and the superseded-path deletion carries its own before-state; as a side effect the target is backed up even when it was not the indexed agent, so a stray file at that path is no longer clobbered without a copy.
- **sync/terminology**: stop term mapping from eating the head of a longer identifier (#42). Literal replacement matched `gpt-5.3-codex` inside `gpt-5.3-codex-spark`, `fable` inside `affable`, and `Opus 5` inside `Opus 5.1`. A plain `\b` cannot express this — it sits between `6` and `-`, so a version-shaped term still matches the head of a longer id. The new boundary rejects a neighbouring word character or hyphen on either side, with deliberately asymmetric dot handling: a dot that continues a version (`5` then `.1`) extends the identifier, while a dot ending a sentence (`opus(latest).`) does not.
- **compat**: resolve `$ref` in the enum-drift guard so it can fire (#41). The guard was inline `jq` reading each watched key's own `.enum`, but the schema states those keys as `$ref` indirections, so the read always came back empty and the check had never once reported drift. Detection moves to `scripts/detect-enum-drift.mjs`, which walks refs (cycle-safe, hop-bounded) and treats `allOf` as an intersection while `oneOf`/`anyOf` union — the difference decides whether a hardcoded value is still accepted. A key that stops being an enum entirely now still reports STALE rather than falling silent, and a snapshot with no properties at all is treated as unusable instead of diffing as "every member of every watched key was removed", which an upstream error body served with a 200 would otherwise turn into six false alarms.

### 🛠 Chore

- **rules/agents-map**: point the model tiers at the shipping lineups (#47, #45). Four tiers now map fable ↔ `gpt-5.6-sol`, opus ↔ `gpt-5.6-terra`, sonnet ↔ `gpt-5.6-luna`, haiku ↔ `gpt-5.4-mini`, with `terms` carrying the superseded ids and vendor-tagged variants so a frontmatter model written in any accepted spelling still converts. Bare `gpt-5.6` deliberately stays on the opus tier: moving it to the new mythos tier would silently upgrade every existing pin to a model at roughly twice the price and make each of those pins read as a conflict on the next status run. Every tier also gains its hyphenated model id — no tier carried one at all, while the Codex side carried every real id, so `model: claude-opus-5` (and `claude-sonnet-5`, `claude-fable-5`, the dated haiku id) passed straight through unconverted into the Codex agent. `fable` is no longer filtered out of the drift detector's Claude stopwords, which is why the family had never surfaced.
- **snapshots**: refresh Claude/Codex upstream snapshots and record the 2026-07-31 drift verdicts (#45). 27 keys are filed as unsupported on both sides — 17 Claude client settings (IDE attach, the desktop Browser and Simulator panes, Artifact, vim remaps, workflow sizing) and 10 Codex ones (code mode, unprefixed MCP tool names, `update_plan`, shell env filters, a TUI keybinding). `maxSkillDescriptionChars` was not dropped upstream but renamed to `skillListingMaxDescChars` with an identical description, default and type, so the existing verdict moves to the new name rather than being re-decided. `teammateDefaultModel` is deliberately left unlisted: it is the first Claude settings-level default for teammate models, which is what `AgentsToml.default_subagent_model` expresses on the Codex side, so it is a mapping to build rather than a key to drop — and leaving it out keeps the weekly scan raising it until that happens.
- **compat**: write the generated drift PR body in English (#46). The model-drift section was Korean while the rest of the report — checklist, uncovered keys, enum drift — was English. That body is a repo artifact read by whoever triages the drift, so the one mixed section was the odd one out.

### 🛠 CI

- **compat**: move the weekly drift schedule so the local notifier lands after it (#38). The schedule ran Fridays at 03:17 UTC and the local notifier fired 30 minutes later, a gap GitHub's scheduled-workflow delay — measured at up to 3h38m late — never survived, so the notifier kept checking before the PR existed and reported "no open drift PR". The cron moves to 13:17 UTC (22:17 KST), putting the notifier 4h43m behind it.

## v0.1.9 (2026-07-21)

### 💅 Styles

- **board**: rework the board's visual design to read like a production dashboard rather than a generic template. Following the Vercel Geist and Linear conventions, status color is now confined to the 8px dot (plus a paired text label per row) instead of also painting a left border stripe, so hue signals data rather than decoration; the redundant dot-plus-stripe double encoding is gone. Each row now carries an explicit status word (In sync / Conflict / Claude only / …) next to the dot so color is never the only signal. The surface palette moves to a near-black canvas with hairline (low-opacity white) borders and a single indigo focus/active accent, and the status swatches switch to saturated Radix/Geist hues that stay legible at dot size. Pure-renderer boundary and self-contained output are unchanged.

## v0.1.8 (2026-07-20)

### 🚀 Features

- **board**: add an HTML inventory board of both hosts colored by sync status (#35, #36). A new read-only `board` subcommand renders every skill, agent, hook, and MCP server from Claude and Codex into a single self-contained HTML page (no external requests, zero runtime deps), reusing the existing `status` engine for diff data. Items split into per-area tabs and are colored by sync state — green in-sync, red conflict, blue Claude-only, purple Codex-only, amber unsupported — with agents grouped under their harness (the `agents/` subfolder). A filter box narrows by name, description, or harness. The board opens in the default browser by default (`--no-open` to skip). The renderer is a pure module (`bin/util/board-html.mjs`); the CLI normalizes the engine's diff shape into an overlay DTO so the renderer never reaches into engine internals. Overlays are restricted to the four inventoried areas and honor status-ignore rules, so the board never contradicts `status`; the browser opener is a detached fire-and-forget `spawn` (with a no-op error listener) so a missing or wedged opener never blocks or crashes the CLI.

## v0.1.7 (2026-07-12)

### 🛠 Chore

- **rules/agents-map**: bump `models.tiers` to the current frontier (#31) — latest-frontier `Opus 4.7 → 4.8` and `gpt-5.5 → gpt-5.6`, balanced tier gains `Claude Sonnet 5`. Version-independent aliases (`opus`/`sonnet`) keep old configs mapping; the `terms` lists carry the new display names so free-text terminology mapping rewrites the new model names too.
- **snapshots**: refresh Claude/Codex upstream snapshots and record the resulting uncovered keys (#31). Claude changelog/settings-schema and Codex config-schema/releases are updated; 47 new upstream keys that have no cross-host mapping are registered as intentional drops in `rules/upstream-known-unsupported.json` (each with `reason`/`decided_in`/`decided_at`/`direction`/`recheck_after`) so they stop reappearing as drift noise.

## v0.1.6 (2026-07-09)

### 🐛 Bug Fixes

- **sync/backup**: back up correctly when the target lives on a Windows drive root (#28). `backupPath` mirrored the target under the backup root after stripping only a leading `/`, which never removes a `C:\` drive — so on Windows the leftover `:`/`\` produced an invalid path segment, `mkdir` failed, and the backup (plus the `--apply` that depends on it) aborted. The backup path is now derived through `parse`/`relative` with a sanitized drive label (`E:\ → E`); POSIX layout is preserved byte-for-byte, so Linux/macOS backups are unchanged. Thanks to @VVeb1250 for the report and fix.

## v0.1.5 (2026-06-27)

### 🚀 Features

- **sync/apply-ledger**: record a per-item apply ledger with sha256 attestation (#13). Every `sync --apply` now writes `~/.ai-config-sync-manager/ledgers/<timestamp>.json` capturing, for each operation, its `scope`/`area`/`item`/`action`/`status`, the `before_hash` and `after_hash` of the on-disk target (full sha256, no truncation — distinct from the casing-normalized 12-char `skillContentHash` family so the ledger attests exact bytes), the `backup_path` taken, a `plan_hash`, and a run `summary`. Coverage spans every apply path including `vocab-fix` rewrites, with `before_hash` captured before the mutation. The directory-tree hash walk skips symlinks to avoid infinite recursion on cyclic links. `--ledger <path>` writes an extra copy to an arbitrary path and `--ledger-json` prints the ledger to stdout (both `--apply` only); the default ledger directory is pruned FIFO to `LEDGER_RETENTION` (300).

## v0.1.4 (2026-06-21)

### 🚀 Features

- **sync/call-templates**: promote `TeamDelete` from unsupported to `supported`, mapping a Claude `TeamDelete({ team_name })` call to a Codex teardown prose line through a new `ai-config-sync:team-delete-call` marker. Mirrors the v0.1.3 `TeamCreate` rule so the bare-call form finally has a conversion path: `terminology-map` excludes bare calls via the `(?!\s*\()` lookahead and defers them to `call-templates.json`, which previously had no `TeamDelete` entry — so the call fell through both layers and left a permanent phantom `TeamDelete → multiple spawn_agent invocations` vocab auto-fix that no sync path ever resolved. Reverse sync round-trips the marker back to `TeamDelete({...})`.
- **status**: always write the per-run detail file and print its path, not only when diff entries or vocab findings exist. `renderStatus` previously gated `writeStatusDetailFile` behind `hasDetail = entries > 0 || vocabFindings > 0`, so a clean run — or one carrying only stale paraphrase overrides — produced no detail file, leaving stale entries impossible to inspect from disk. `STATUS_DETAILS_RETENTION` pruning already bounds file growth.

### 🐛 Bug Fixes

- **sync/terminology**: stop the generic `claude-codex-prefix` catchall from rewriting `.claude/rules` references to `.codex/rules` (#15). The rule swapped any `.claude/<rest>` prefix to `.codex/<rest>`, collapsing `.claude/rules` (path-scoped guidance docs Claude Code loads by file match, `paths:` frontmatter) into `.codex/rules` (Codex `prefix_rule` command-approval policy) — unrelated concepts, so the synced `AGENTS.md` pointed at non-existent files and the terminology map masked it as a no-diff equivalence. `rules` is now carved out of the catchall in both directions via the same negative-lookahead that already protects `settings.json`/`mcp.json`/`config.toml`; the `\b` boundary keeps it precise so a non-exact segment like `.claude/rulesfoo/...` still falls through to the generic swap.
- **status/host-vocab**: drop the `Task*` family (`TaskCreate`, `TaskUpdate`, `TaskGet`, `TaskList`, `TaskOutput`, `TaskStop`) from `host-strict-vocab.json` `claude_only`. `lintHostVocab` matches tokens with a bare `\bTOKEN\b` and no bare-call lookahead, so a `TaskCreate(...)` call sitting in a Codex file was flagged as a vocab mismatch and reported as an `auto-fix` — yet `terminology-map` excludes the bare-call form via `(?!\s*\()` and v0.1.3 removed `TaskCreate`/`TaskUpdate` from the template registry for verbatim pass-through, so no code path ever performed the advertised rewrite. Codex interprets (or skips) these tokens on its own; they must not be flagged.
- **status/skill equivalence**: fold the skill model alias to canonical in the masked and override hashes (#10, #14). `skillContentHash` normalized every manifest to the canonical (claude) model alias on read, but the sibling equivalence hashes (`maskedSkillContentHash`, `overriddenTransformedSkillContentHash`) applied `transformTextForHost` without folding the model token back, so a skill differing only by a model alias hashed differently and surfaced as a phantom manual-risk conflict in `status`. Running the post-transform text back through `normalizeSkillFileText` closes the gap left by the alias-keyed `normalizeModelAlias` — a tier _term_ like "Opus" stays unfolded on read and is only collapsed by the post-transform normalize. Follow-up to the v0.1.2 skill preview/copy alias normalization.
- **status/skill diff**: eliminate phantom `model:` lines in the `status` skill diff preview (#10, #14). `skillDirChangePreview` rendered the `<host> current` side from `readSkillFileForHash` (which folds the model alias to canonical, e.g. codex `gpt-5.5 → opus`) but built the `After apply` side from a bare `transformTextForHost` forward pass (`opus → gpt-5.5`) without folding back, so a skill with real body diffs still surfaced a spurious `- model: opus / + model: gpt-5.5` pair even though apply changes nothing on the target. The forward-transformed source is now wrapped in `normalizeSkillFileText(...)`, matching the canonical fold already used by `transformedSkillContentHash`, so equivalent model aliases collapse and only genuine differences render.

## v0.1.3 (2026-05-24)

### 🚀 Features

- **sync/call-templates**: parse Claude SDK calls authored in flat named-arg form (`Agent( description: ..., model: ..., prompt: ... )`), not just the braced object literal form. `parseSingleObjectArgument` now wraps the trimmed input in synthetic braces and reparses with the strict reader; the dominant style in real `SKILL.md` files no longer collapses to a manual-review marker.
- **sync/call-templates**: promote `TeamCreate` from `unsupported` to `supported`, mapping a Claude `TeamCreate({ team_name, members: [...] })` call to a per-member `multi_agent_v2.spawn_agent` prose block on the Codex side. `renderCodexTemplate` gains a `{{#each FIELD}}...{{/each}}` block expander to fan out the `members` array — one prose section per entry — with the inner template rendered against the entry as its own field bag. Reverse sync (codex→claude) reuses the existing supported-rule loop so the marker round-trips back into a `TeamCreate({...})` call.
- **sync/call-templates**: drop `TaskCreate` and `TaskUpdate` from the template registry entirely. When the surrounding skill prose already documents conditional skip (e.g. "optional / if exposed / otherwise skip"), the call can pass through verbatim and the destination host interprets it on its own — no stripped marker, no archive entry, no round-trip plumbing needed.

### 🛠 Migration

- Legacy codex `SKILL.md` files that already carry a `<!-- ai-config-sync:stripped {"call":"TaskCreate", ...} -->` marker from earlier versions are not rewritten by this release. On the next claude→codex apply the target file is replaced wholesale, so the marker disappears; codex→claude reverse syncs leave the marker in place (no rule to consume it). Cosmetic only — runtime behavior unaffected.

## v0.1.2 (2026-05-24)

### 🐛 Bug Fixes

- **sync/skill preview**: apply model alias normalization in the dry-run/status preview path. `skillPreview` called `normalizeYamlFrontmatter` without `from`/`to`, so the fallback `modelAliasMap("codex","claude")` could not translate `opus → gpt-5.5` for claude→codex previews. Users saw `+ After apply from Claude L4: model: opus` even though apply (fixed in v0.1.1's follow-up) would correctly write `gpt-5.5`. Both `skillPreview` call sites now call `normalizeSkillManifestFrontmatter` with the direction so the preview matches the apply result.
- **sync/skill copy**: `copyFileWithMappings` invoked `normalizeSkillManifestFrontmatter` without `normalizeModelAlias`, so a Claude `SKILL.md` authored with `model: opus` was copied to Codex verbatim instead of being rewritten to `model: gpt-5.5`. The mismatch then surfaced as a manual conflict on every subsequent sync because the destination host could not resolve the foreign alias. Direction-aware lookup (`modelAliasMap(from, to)`) replaces the hardcoded codex→claude map; the codex→claude fallback is kept for the status-side normalizer that intentionally invokes the helper without `from`/`to`.

### 🚀 Features

- **ci/upstream-compat**: harden the compat scan with an allowlist + nested keys + hash drift + recheck expiry + enum drift. Adds `rules/upstream-known-unsupported.json` (bidirectional entries with `reason`/`decided_in`/`decided_at`/`direction`/`schema_desc_hash`/`recheck_after`) so deliberate non-mappings stop reappearing as drift noise. A nested-path scan over `definitions.<Type>.properties.<field>` catches changes to `RawMcpServerConfig`, `HooksToml`, `NetworkProxyConfigToml`, and other `$ref`-targets the top-level scan misses. A hash-drift section flags allowlist entries whose recorded `schema_desc_hash` no longer matches the current upstream description, and a recheck-due section surfaces entries whose `recheck_after` date has passed — forcing periodic re-evaluation instead of permanent exclusion. An enum-drift section watches `sandbox_mode`/`approval_policy`/`web_search` and Claude hook event names, marking `STALE HARDCODED` entries when the value `bin/ai-config-sync.mjs` emits is no longer in the schema enum.
- **ci/upstream-compat**: mark triggered Layer 4 checklist items in the drift PR body. The static 7-entry checklist treated every line as equally relevant regardless of drift content. Keyword matchers now scan added lines from changelog/release diffs and append `_(triggered: …)_` markers to each item that actually applies, so reviewers can skip the irrelevant ones.

### 🛠 Chore

- **snapshots**: refresh Claude/Codex upstream snapshots — Claude changelog through v2.1.148, Codex schema/release snapshots (introduces `apps_mcp_product_sku`, `desktop`, `include_collaboration_mode_instructions`, `model_auto_compact_token_limit_scope`; intentionally unmapped — recorded in `rules/upstream-known-unsupported.json`).
- **docs**: reorder `AGENTS.md` pre-work reading list to put `README.md` first, then `package.json` + `scripts/build-dist.mjs`, with direct source as the last resort.

## v0.1.1 (2026-05-14)

### 🐛 Bug Fixes

- **codex hooks**: rename the native hooks feature flag from `codex_hooks` to `hooks` to match the upstream codex schema rename (openai/codex@0d9a5d2, shipped in codex-cli 0.129.0). `bin/ai-config-sync.mjs` used to write `[features] codex_hooks = true`, leaving the toggle dead on current codex versions; native hooks now activate on apply.
- **vocab**: remove the `^mcp__` entry from `claude_only_patterns` in `rules/host-strict-vocab.json`. MCP tool naming (`mcp__<server>__<tool>`) is shared by both hosts — codex registers MCP servers under the same namespace (e.g. `[mcp_servers.playwright]` in `~/.codex/config.toml`), so flagging every `mcp__*` token on the codex side produced false-positive vocab-mismatch warnings on skills like `visual-bug-hunter` that legitimately call `mcp__playwright__*`. The key is retained empty for future host-specific namespace entries.

### 🚀 Features

- **ci/upstream-compat**: add a "removed upstream keys still referenced" pass to the upstream-compat drift PR. The existing ADDED-only compat scan (`comm -23`) silently passed upstream renames and removals — a top-level schema key deleted upstream but still referenced in `rules/*.json` or `bin/ai-config-sync.mjs` produced no signal. A new `comm -13` pass surfaces these as a dedicated PR body section so renames like `codex_hooks → hooks` are caught at drift time.

### 🛠 Chore

- **snapshots**: refresh Claude upstream snapshots (v2.1.140, v2.1.141) and Codex schema/release snapshots.

## v0.1.0 (2026-05-08)

First stable release. Consolidates the `0.1.0-beta.0` → `0.1.0-beta.6` series. No code changes from beta.6.

## v0.1.0-beta.6 (2026-05-08)

### 🐛 Bug Fixes

- **yaml frontmatter**: extract a strict-safe scalar guard at `bin/util/yaml-scalar.mjs` and route claude→codex sync serialization through it. Bare scalars starting with YAML 1.2 indicators (e.g. `globs: **/*.{js,ts,jsx,tsx,py,go,java}`) used to parse on Claude's lenient loader but trip Codex's strict 1.2 parser as aliases (`unidentified alias "*/*."`), dropping the whole frontmatter — including `name` — so the affected skill silently lost its identity on the Codex side. Guard covers rule [22] c-indicators (`- ? : , [ ] { } # & * ! | > ' " % @ \``), YAML 1.1 coercion compat (single-letter bools `y/Y/n/N`, `null/true/false/yes/no/on/off`variants, integers/floats/exponents/hex/octal/binary, special floats`.NaN/.inf`, ISO 8601 timestamps), and the `<<`merge key. Round-trip verified against`js-yaml`.

### 📝 Docs

- Add `AGENTS.md` (agent-facing project instruction) at the repo root, capturing the ESM/zero-deps conventions, test and build commands, and the yaml-scalar guard rule. `CLAUDE.md` is a symlink to `AGENTS.md` so claude-code reads the same source.

### 🛠 Chore

- Move `lint-staged` config to `.lintstagedrc.mjs` and filter symlinks via `lstatSync` before invoking `prettier`/`eslint`. Prettier 3 hard-errors on symlink arguments and ignores `.prettierignore` for explicit paths, so the previous `package.json` shorthand blocked staging `CLAUDE.md`.

## v0.1.0-beta.4 (2026-05-08)

### 🐛 Bug Fixes

- **connect**: switch Codex plugin install to user-marketplace direct manipulation. `codex plugin install` / `enable` non-interactive subcommands do not exist, and `policy.installation: "INSTALLED_BY_DEFAULT"` on a managed marketplace does not auto-install on `marketplace add`, so beta.3 left the plugin registered but inactive. `connect` now copies the bundle to `~/.ai-config-sync-manager/codex-plugin/` and upserts an entry into `~/.agents/plugins/marketplace.json` (user marketplace, default name `local-plugins`) using the openai/codex#17885 schema, then writes `[plugins."ai-config-sync-manager@local-plugins"] enabled = true` to `~/.codex/config.toml`. Beta.3 stale entries (`[marketplaces.ai-config-sync-manager]`, `[plugins."ai-config-sync-manager@ai-config-sync-manager"]`, `~/.ai-config-sync-manager/codex-marketplace/`) are not auto-cleaned — remove manually if upgrading.

## v0.1.0-beta.3 (2026-05-08)

### 🐛 Bug Fixes

- **connect**: fix Codex marketplace manifest path and schema to the official spec — manifest now lives at `<root>/.agents/plugins/marketplace.json` (not `.codex-plugin/marketplace.json`) and uses `interface.displayName`, `source: { source: "local", path: "./plugins/..." }`, and `policy: { installation: "INSTALLED_BY_DEFAULT", authentication: "ON_INSTALL" }`. `INSTALLED_BY_DEFAULT` triggers automatic plugin install on marketplace add. Resolves "invalid marketplace file: marketplace root does not contain a supported manifest" reported during beta.2 verification.

## v0.1.0-beta.2 (2026-05-08)

### 🐛 Bug Fixes

- **connect**: delegate plugin install to host CLIs (`claude plugin marketplace add` + `claude plugin install`, `codex plugin marketplace add` + `~/.codex/config.toml` enable table) instead of writing plugin manifests directly. Earlier betas wrote a guessed schema that Claude Code cleaned up on launch and Codex never activated; the marketplace appeared but the plugin never did.
- **connect**: every host CLI call is wrapped so a second `connect` run is a noop, and path arguments are quoted to survive whitespace in `$HOME`.

### 🛠 CI

- pre-push hook skips inside CI (`CI=true`), avoiding the duplicate test run that previously failed the release workflow's tag step.

## v0.1.0-beta.1 (2026-05-07)

### 🐛 Bug Fixes

- **connect**: also register the Claude marketplace in `~/.claude/plugins/known_marketplaces.json` so `installed_plugins.json` entries stay valid after `npm i -g` → `connect`. Without this Claude Code dropped the entry on launch and the plugin never appeared.
- **connect**: write Codex marketplace entries using the current schema so freshly registered plugins are picked up by Codex CLI.

## v0.1.0-beta.0 (2026-05-07)

Initial public beta. See README for the full feature surface.
