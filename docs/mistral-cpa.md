# Mistral through CLIProxyAPI

Mistral's plan has two separate allowances: one for its own harness (Vibe, $150/month
on the Education plan) and one for the API ($15/month). Since 1 December 2026, usage
made through "third-party coding tools or harnesses" counts against the API allowance,
and only Mistral's own harness keeps drawing on the Vibe one.

A request body carrying `metadata.call_source = "vibe_code"` still bills the Vibe
allowance. CLIProxyAPI (CPA) runs on the devbox with the [MistralBridge][] plugin, which
adds that field whenever the credential's channel is `vibe`, and translates Mistral's
thinking blocks into the OpenAI `reasoning_content` shape. Every agent then talks plain
OpenAI chat completions to one tailnet endpoint.

[MistralBridge]: https://github.com/RzMY/MistralBridge

```text
pi (Mac, devbox) ─┐
Hermes            ├─ OpenAI chat completions ─▶ CPA on devbox ─▶ api.mistral.ai
OpenThesis        ┘      over Tailscale          MistralBridge      (Vibe allowance)
```

## Where it runs

| Piece | Value |
| --- | --- |
| Host | devbox, macOS arm64 |
| Listener | `devbox-air-m1:8317` (MagicDNS, tailnet only, not LAN and not `0.0.0.0`) |
| Service | `brew services start cliproxyapi` (starts at login) |
| Config | `/opt/homebrew/etc/cliproxyapi.conf`, mode `600` |
| Plugin | `~/.cli-proxy-api/plugins/darwin/arm64/mistral-bridge.dylib` |
| Plugin state | `~/.cli-proxy-api/plugin-data/mistral-bridge/state.json` (model mappings and thinking maps live here, not in the config) |
| Console | `http://devbox-air-m1:8317/v0/resource/plugins/mistral-bridge/console` |

Credentials are not in this repository. The management key, the client key the agents
use, and the refuseless upstream key are in the 1Password item
"CLIProxyAPI · Mistral Vibe (devbox-air-m1)"; the Mistral plan key is in
"Mistral AI - API Key - Pi". On the devbox the management key is also at
`~/.config/cpa/mgmt.key` (mode `600`) because CPA stores it hashed in its config.

The `openai-compatibility` block at the end of the config adds refuseless as a second
upstream, so `/v1/models` exposes 19 models: 9 from the Mistral plan and 10 from
refuseless. Refuseless bills its own account; it has no billing trick.

The hub itself — ports, bootstrap flag, what it accepts as risk — is documented in
[the subscription hub guide](llm-hub.md); this page covers the Mistral plan on the same
instance. Custom Pi providers and their key files are in
[the Pi models guide](pi-models.md).

## Consumers

| Consumer | Configuration |
| --- | --- |
| pi (this Mac and the devbox) | provider `mistral-cpa` in `~/.pi/agent/models.json`: `api: openai-completions`, `baseUrl: http://devbox-air-m1:8317/v1`. Use `/model mistral-cpa/<model>` |
| Hermes | `~/.hermes/config.yaml`: `model.provider: mistral-cpa`, `model.default: deepseek-v4-1-flash-1017`, `fallback_providers: [deepseek/deepseek-flash]`, all `auxiliary` tasks on `mistral-cpa`/`zai-glm-5-3-flash`. Key in `~/.hermes/.env` as `MISTRAL_CPA_API_KEY` |
| OpenThesis v2 | `OPENTHESIS_MISTRAL_GATEWAY` and `OPENTHESIS_MISTRAL_GATEWAY_KEY` in its `.env`; `packages/agent/src/models.ts` publishes Mistral models as `openai-completions` against the gateway when the variable is set |

DeepSeek stays on its direct endpoint on purpose: it is Hermes' fallback, so it must not
depend on the devbox being reachable. pi on the Mac reaches refuseless directly for the
same reason (latency).

## Reasoning effort

Mistral validates `reasoning_effort` per model, `medium` exists in almost none of them,
and Hermes' `custom` profile offers the whole OpenAI-compatible vocabulary with `medium`
as its default. Two layers keep that from producing 400s:

1. **Declared in Hermes.** `providers.mistral-cpa.models` is a map, not a list, and each
   model declares `reasoning_efforts`. Hermes then clamps before sending and the
   `/reasoning` menu only offers valid levels.
2. **Mapped in the plugin.** Each CPA model mapping carries a `thinking_map` such as
   `minimal=low,medium=high`, so any client that declares nothing still lands on a
   supported level. A model without reasoning maps every level to empty, which drops the
   field.

Both are static. `~/bin/sync-mistral-models.py` regenerates them from Mistral's catalog:

```sh
~/.hermes/hermes-agent/venv/bin/python ~/bin/sync-mistral-models.py --dry-run
~/.hermes/hermes-agent/venv/bin/python ~/bin/sync-mistral-models.py
~/.hermes/hermes-agent/venv/bin/python ~/bin/sync-mistral-models.py --add   # map new chat models
```

The script reads the catalog (chat, vision, reasoning, context, deprecation with its
replacement), discovers each model's effort set by probing `api.mistral.ai` directly —
one 400 names the whole list, which is why it must not go through CPA — then rewrites the
plugin maps through the management API and Hermes' `reasoning_efforts` with ruamel. It is
idempotent, so a second run reports zero changes. Run it when Mistral announces models,
at the start of a plan cycle, and after reinstalling the plugin.

pi does not discover models over the network: models added with `--add` also need an entry
in `~/.pi/agent/models.json` with their cost and context.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `403 unsafe_example_api_key` | a `your-api-key-*` placeholder survived in `access.api-keys` |
| `remote management disabled` | `management.allow-remote` is `false`; the plugin console and `/v0/management` need it on |
| `401 Invalid API key` from Hermes auxiliary tasks | an `auxiliary` entry has its own `base_url`; leave it empty so the `providers:` entry owns the URL and resolves `key_env` |
| `400 reasoning_effort '<level>' is not supported` | that model's `thinking_map` is missing; run the sync script |
| Agents fail while the devbox is off | expected; Hermes falls back to DeepSeek, pi does not |

## Limits

`call_source` is an internal field, not a published contract: if Mistral stops honouring
it, the fallback is to serve the plan through `vibe-acp` over ACP, which Mistral support
confirmed in writing keeps the Vibe allowance whichever editor launches it. That route
gives up the client's own tool loop, since Vibe runs its own.

The devbox is a single point of failure for both agents, and its egress IP is what
Mistral sees: the machine must not sit behind an exit node, or the plan looks like it is
used from a datacenter. `tailscale status --json | jq .ExitNodeStatus` should print
`null`.
