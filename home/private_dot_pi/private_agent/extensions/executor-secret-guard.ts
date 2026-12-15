// Masks secrets in Executor results before the model reads them: env blocks,
// passwords, tokens, keys. The redaction lives in ~/.agents/lib/executor-secret-guard.mjs,
// shared with the Claude Code PostToolUse hook; read its header for the rules.
//
// It covers the Executor MCP tools (execute, call, resume, ...) and codemode,
// whose scripts call them and return their results. When the redactor cannot
// load or throws, the result is withheld rather than passed through.
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Guard = {
	redactContent: (content: unknown) => unknown;
	redactValue: (value: unknown) => unknown;
	FAILED: string;
};

const GUARDED = /executor|^codemode$/i;
const FALLBACK = "[executor-secret-guard: the redactor did not load, so this Executor result was withheld.]";

export default function (pi: ExtensionAPI) {
	let guard: Promise<Guard | undefined> | undefined;
	const load = () =>
		(guard ??= import(pathToFileURL(join(homedir(), ".agents/lib/executor-secret-guard.mjs")).href).then(
			(m) => m as Guard,
			() => undefined,
		));

	pi.on("tool_result", async (event) => {
		if (!GUARDED.test(event.toolName)) return;
		const g = await load();
		if (!g) return { content: [{ type: "text", text: FALLBACK }], details: undefined };
		try {
			const patch: Record<string, unknown> = { content: g.redactContent(event.content) };
			if (event.structuredContent !== undefined) patch.structuredContent = g.redactValue(event.structuredContent);
			if (event.details !== undefined) patch.details = g.redactValue(event.details);
			return patch;
		} catch {
			return { content: [{ type: "text", text: g.FAILED }], details: undefined };
		}
	});
}
