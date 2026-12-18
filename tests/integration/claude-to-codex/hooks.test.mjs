import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { cleanupFixture, createIntegrationFixture, layClaudeHome } from "../helpers/fixture.mjs";
import { readClaudeSettings } from "../helpers/readers.mjs";
import { runSync } from "../helpers/run-cli.mjs";

function withFixture(scenario, body) {
  const fixture = createIntegrationFixture({ scenario });
  let kept = false;
  try {
    body(fixture);
  } catch (error) {
    if (process.env.KEEP_FIXTURE === "1") {
      kept = true;
      error.message = `${error.message}\n[fixture kept at ${fixture.root}]`;
    }
    throw error;
  } finally {
    if (!kept && process.env.KEEP_FIXTURE !== "1") {
      cleanupFixture(fixture);
    }
  }
}

function applyHooks(fixture, from, to) {
  return runSync({
    home: fixture.home,
    projectRoot: fixture.project,
    args: ["--scope", "global", "--include", "hooks", "--from", from, "--to", to, "--apply"],
  });
}

test("claude-only Notification is not written to codex config while PreToolUse is", () => {
  withFixture("hooks-reverse-claude-only-event", (fixture) => {
    layClaudeHome(fixture.home, [{ area: "hooks", variant: "claude-only-event" }]);

    const result = applyHooks(fixture, "claude", "codex");
    assert.equal(result.status, 0, `apply failed: ${result.output}`);

    const toml = readFileSync(join(fixture.home, ".codex", "config.toml"), "utf8");
    assert.match(toml, /^\[\[hooks\.PreToolUse\]\]$/m);
    assert.doesNotMatch(toml, /hooks\.Notification/);
  });
});

test("hook onFailure block survives a claude to codex to claude round trip", () => {
  withFixture("hooks-reverse-on-failure", (fixture) => {
    layClaudeHome(fixture.home, [{ area: "hooks", variant: "on-failure-block" }]);

    const toCodex = applyHooks(fixture, "claude", "codex");
    assert.equal(toCodex.status, 0, `claude to codex apply failed: ${toCodex.output}`);
    const toml = readFileSync(join(fixture.home, ".codex", "config.toml"), "utf8");
    assert.match(toml, /^onFailure = "block"$/m);

    writeFileSync(join(fixture.home, ".claude", "settings.json"), "{}\n");

    const toClaude = applyHooks(fixture, "codex", "claude");
    assert.equal(toClaude.status, 0, `codex to claude apply failed: ${toClaude.output}`);
    const [restoredHook] = readClaudeSettings(fixture.home).hooks.PreToolUse[0].hooks;
    assert.equal(restoredHook.onFailure, "block");
  });
});
