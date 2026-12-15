#!/usr/bin/env node
// executor-secret-guard: mask secrets in Executor tool results before an agent
// reads them. Pi loads it from ~/.pi/agent/extensions/executor-secret-guard.ts
// (tool_result) and Claude Code runs it as a PostToolUse hook on mcp__executor__*.
//
// A read such as Dokploy's application.applicationOne returns the app's whole
// env block, database passwords and webhook tokens next to the fields you asked
// for. Once a value reaches the model it is exposed, and only rotation fixes
// that. This guard is the backstop for calls that forgot to filter. To move
// secrets on purpose, use executor-pipe (skill: secret-safe-executor).
//
// What it masks, as <redacted:N> (N = length):
//   - env-like fields (env, previewEnv, buildArgs, buildSecrets, ...): every
//     value; NAME= stays visible so you can still see which variables exist
//   - fields whose key names a secret (password, secret, token, apiKey,
//     privateKey, refreshToken, ...), whatever their shape
//   - {name|key, value} pairs whose name is a secret
//   - inside any string: NAME=value or NAME: value lines and inline NAME=value
//     where NAME is a secret, credentials in URLs (scheme://user:pass@),
//     Bearer tokens and PEM private keys
// A ${VAR} reference is not a value and stays visible, so compose files read
// normally. JSON text is parsed and walked, so masks follow the structure.
//
// Usage:
//   executor-secret-guard claude-hook       read a PostToolUse event on stdin
//                                           (~/.agents/bin wrapper, global node)
//   executor-secret-guard.mjs selftest      check the redaction with fake values
//   echo '<json or text>' | executor-secret-guard.mjs redact

const ENV_KEY = /^(env|envs|previewenv|buildargs|previewbuildargs|buildsecrets|previewbuildsecrets|environment|environmentvariables|envvars|dotenv)$/i;
// Names that hold a secret, in env names (DB_PASSWORD) and object keys (apiKey).
const SECRET_NAME =
	/(pass(word|wd|phrase)?$|password|passwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|secret[_-]?key|client[_-]?secret|credential|auth(?!or)|cookie|dsn$|encryption|enc[_-]?key|app[_-]?key|signing|salt$|pepper|(^|[_-])key$|[a-z]Key$|database[_-]?url|db[_-]?url|redis[_-]?url|mongo(db)?[_-]?ur[il]|postgres(ql)?[_-]?url|amqp[_-]?url|connection[_-]?string|webhook[_-]?url|ssh[_-]?key|certificate[_-]?data|^cert$|^pin$|otp|totp|recovery[_-]?code|seed[_-]?phrase|mnemonic)/i;
// Object keys that look secret but hold structure everyone needs.
const SAFE_KEY = /^(uniqueConfigKey|primaryKey|foreignKey|keyId|tokenCount|tokens|maxTokens|inputTokens|outputTokens|authorId|author|authorName|authors|authType|authMethod|authenticated|requiresAuth|autoDeploy)$/;

const hidden = (v) => `<redacted:${String(v).length}>`;
const isRef = (v) => /^\s*["']?(\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*)["']?\s*$/.test(v);
const isMasked = (v) => /^\s*["']?<redacted(:\d+)?>["']?\s*$/.test(v);
const secretName = (name) => typeof name === "string" && !SAFE_KEY.test(name) && SECRET_NAME.test(name);

// One line of an env block: indentation, optional export, NAME, = or :, value.
const LINE = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_.-]*)(\s*[=:]\s*)(.*)$/;
const PEM = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g;
const URL_CRED = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@"'<>]*:)([^\s@/"'<>]+)(@)/gi;
const BEARER = /\b(Bearer|Basic|Token)(\s+)([A-Za-z0-9._~+/=-]{8,})/g;
const INLINE = /\b([A-Za-z_][A-Za-z0-9_]*)=("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'&;,]+)/g;
const QUERY = /([?&](?:api[_-]?key|key|token|access[_-]?token|secret|password|sig|signature)=)([^&\s"'#]+)/gi;
// "key": "value" inside text that is not valid JSON (cut-off or mixed output).
const JSON_PAIR = /("([A-Za-z_][A-Za-z0-9_]*)"\s*:\s*)"((?:[^"\\]|\\.)*)"/g;

const maskEnvBlock = (s) =>
	s
		.split(/(\r?\n)/)
		.map((part) => {
			if (part === "\n" || part === "\r\n" || part.trim() === "") return part;
			const m = LINE.exec(part);
			if (!m) return isMasked(part) ? part : hidden(part);
			const value = m[4];
			if (value.trim() === "" || isMasked(value)) return part;
			return `${m[1]}${m[2]}${m[3]}${hidden(value)}`;
		})
		.join("");

// Mask the secrets inside free text, leaving everything else readable.
const scrubText = (s) => {
	let out = s.replace(PEM, (all) => hidden(all));
	out = out
		.split(/(\r?\n)/)
		.map((part) => {
			const m = LINE.exec(part);
			if (!m || !secretName(m[2])) return part;
			const value = m[4];
			if (value.trim() === "" || isRef(value) || isMasked(value)) return part;
			return `${m[1]}${m[2]}${m[3]}${hidden(value)}`;
		})
		.join("");
	out = out.replace(INLINE, (all, name, value) =>
		secretName(name) && !isRef(value) && !isMasked(value) ? `${name}=${hidden(value)}` : all,
	);
	out = out.replace(URL_CRED, (all, pre, pass, at) => (isMasked(pass) || isRef(pass) ? all : `${pre}${hidden(pass)}${at}`));
	out = out.replace(BEARER, (all, kind, sp, tok) => `${kind}${sp}${hidden(tok)}`);
	out = out.replace(QUERY, (all, pre, v) => `${pre}${hidden(v)}`);
	out = out.replace(JSON_PAIR, (all, pre, key, value) => {
		if (ENV_KEY.test(key)) return `${pre}"${maskEnvBlock(value.replace(/\\n/g, "\n")).replace(/\n/g, "\\n")}"`;
		if (secretName(key) && value !== "" && !isRef(value) && !isMasked(value)) return `${pre}"${hidden(value)}"`;
		return all;
	});
	return out;
};

// Everything under a secret key goes, whatever its shape.
const maskAll = (v) => {
	if (v === null || v === undefined || typeof v === "boolean") return v;
	if (typeof v === "string") return v === "" || isRef(v) || isMasked(v) ? v : hidden(v);
	if (typeof v === "number") return "<redacted>";
	if (Array.isArray(v)) return v.map(maskAll);
	if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskAll(x)]));
	return v;
};

const tryJson = (s) => {
	const t = s.trim();
	if (!(t.startsWith("{") || t.startsWith("["))) return undefined;
	try {
		return JSON.parse(t);
	} catch {
		return undefined;
	}
};

export const redactValue = (v, key) => {
	if (v === null || v === undefined || typeof v === "boolean") return v;
	if (key !== undefined && ENV_KEY.test(key)) {
		if (typeof v === "string") return maskEnvBlock(v);
		if (Array.isArray(v) || typeof v === "object") return redactEnvContainer(v);
		return maskAll(v);
	}
	if (key !== undefined && secretName(key)) return maskAll(v);
	if (typeof v === "string") {
		const parsed = tryJson(v);
		if (parsed !== undefined) return JSON.stringify(redactValue(parsed));
		return scrubText(v);
	}
	if (typeof v === "number") return v;
	if (Array.isArray(v)) return v.map((x) => redactValue(x));
	if (typeof v === "object") {
		const pairName = typeof v.name === "string" ? v.name : typeof v.key === "string" ? v.key : undefined;
		const out = {};
		for (const [k, x] of Object.entries(v)) {
			if (k === "value" && pairName !== undefined && secretName(pairName)) out[k] = maskAll(x);
			else out[k] = redactValue(x, k);
		}
		return out;
	}
	return v;
};

// Under an env key: objects keyed by variable name and {name, value} lists
// keep their names and lose every value.
const redactEnvContainer = (v) => {
	if (Array.isArray(v))
		return v.map((x) =>
			x && typeof x === "object" && !Array.isArray(x)
				? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, k === "name" || k === "key" ? y : maskAll(y)]))
				: maskAll(x),
		);
	return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskAll(x)]));
};

// Text from a tool: JSON is walked, anything else is scrubbed line by line.
export const redactText = (s) => {
	if (typeof s !== "string") return s;
	const parsed = tryJson(s);
	if (parsed !== undefined) return JSON.stringify(redactValue(parsed));
	return scrubText(s);
};

// MCP content blocks: text blocks are redacted, media passes through.
export const redactContent = (content) =>
	Array.isArray(content)
		? content.map((b) => (b && b.type === "text" && typeof b.text === "string" ? { ...b, text: redactText(b.text) } : redactValue(b)))
		: redactValue(content);

export const FAILED = "[executor-secret-guard: this result could not be checked for secrets, so it was withheld. Rerun the call and return only the fields you need.]";

// ---------------------------------------------------------------------------
// Claude Code PostToolUse hook

const claudeHook = async () => {
	let raw = "";
	for await (const chunk of process.stdin) raw += chunk;
	let event;
	try {
		event = JSON.parse(raw);
	} catch {
		event = { tool_response: [{ type: "text", text: FAILED }] };
		process.stdout.write(
			JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", updatedMCPToolOutput: event.tool_response } }),
		);
		return;
	}
	const response = event.tool_response;
	let updated;
	try {
		if (typeof response === "string") updated = redactText(response);
		else if (Array.isArray(response)) updated = redactContent(response);
		else if (response && Array.isArray(response.content)) updated = redactContent(response.content);
		else updated = JSON.stringify(redactValue(response));
	} catch {
		updated = [{ type: "text", text: FAILED }];
	}
	const before = JSON.stringify(Array.isArray(response?.content) ? response.content : response);
	if (JSON.stringify(updated) === before) return;
	process.stdout.write(
		JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", updatedMCPToolOutput: updated } }),
	);
};

// ---------------------------------------------------------------------------
// Self-test with fake values. Every one of them must disappear.

const selftest = () => {
	const S = "fake-s3cr3t-value-123";
	const PEM_KEY = ["-----BEGIN ", "PRIVATE KEY-----\nAAAAfakefakefake\n-----END ", "PRIVATE KEY-----"].join("");
	const app = {
		applicationId: "app-visible-id",
		name: "web",
		env: `EMDASH_SITE_URL=https://example.com\nDB_PASSWORD=${S}\nexport TOKEN="${S}"\n\nS3_BUCKET=bucket-name`,
		previewEnv: null,
		buildArgs: `SITE=${S}`,
		buildSecrets: "",
		refreshToken: S,
		password: S,
		databasePassword: S,
		customGitSSHKey: PEM_KEY,
		registry: { username: "user", password: S },
		vars: [{ name: "STRIPE_SECRET_KEY", value: S }, { name: "BUCKET", value: "visible-bucket" }],
		composeFile: `services:\n  app:\n    environment:\n      APP_KEY: \${APP_KEY:?set}\n      POSTGRES_PASSWORD: ${S}\n      DATABASE_URL: postgres://doop:${S}@db:5432/doop\n      PUBLIC_URL: https://example.com\n    command: run --token=${S}`,
		domains: [{ host: "example.com", uniqueConfigKey: 102, port: 4321 }],
		note: `curl -H "Authorization: Bearer ${S}" https://h/x?api_key=${S}&page=2`,
		inline: `docker run -e DB_PASSWORD=${S} img`,
		nested: JSON.stringify({ env: `KEY=${S}`, ok: "visible-nested" }),
	};
	const wrapped = { status: "completed", execution: { ok: true, value: app } };
	const asContent = [{ type: "text", text: JSON.stringify(wrapped) }];
	const cut = `{"value":{"env":"A=${S}\\nB=${S}","password":"${S}","name":"visible-cut"`;
	const results = [
		JSON.stringify(redactContent(asContent)),
		redactText(cut),
		redactText(`Script completed\nPOSTGRES_PASSWORD=${S}\nhost=visible-host`),
	];
	// Pi redacts the inner Executor call and then codemode's result: a second
	// pass must keep the first pass's lengths.
	const twice = redactText(redactText(JSON.stringify({ env: "A=1234567890\nB=auto", password: S })));
	results.push(twice);
	const failures = [];
	if (!twice.includes("A=<redacted:10>") || !twice.includes("B=<redacted:4>") || !twice.includes(`<redacted:${S.length}>`))
		failures.push(`second pass changed lengths: ${twice}`);
	for (const r of results) {
		if (r.includes(S)) failures.push(`secret survived: ${r.slice(0, 300)}`);
		if (r.includes("AAAAfakefakefake")) failures.push("PEM survived");
	}
	const all = results.join("\n");
	for (const visible of [
		"app-visible-id",
		"EMDASH_SITE_URL=",
		"S3_BUCKET=",
		"visible-bucket",
		"${APP_KEY:?set}",
		"example.com",
		"visible-nested",
		"visible-cut",
		"visible-host",
		"102",
	])
		if (!all.includes(visible)) failures.push(`over-masked: ${visible}`);
	if (failures.length) {
		console.error(failures.join("\n"));
		process.exit(1);
	}
	console.log("executor-secret-guard selftest: ok");
};

const isMain = (() => {
	try {
		return process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
	} catch {
		return false;
	}
})();

if (isMain) {
	const cmd = process.argv[2];
	if (cmd === "claude-hook") await claudeHook();
	else if (cmd === "selftest") selftest();
	else if (cmd === "redact") {
		let raw = "";
		for await (const chunk of process.stdin) raw += chunk;
		process.stdout.write(redactText(raw));
	} else {
		console.error("usage: executor-secret-guard.mjs claude-hook|selftest|redact");
		process.exit(2);
	}
}
