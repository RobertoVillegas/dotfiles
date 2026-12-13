# dotfiles

Mi setup reproducible para una workstation o devbox en macOS y Linux. Usa
[chezmoi](https://www.chezmoi.io/) para administrar la configuración, Homebrew
para herramientas del sistema y [mise](https://mise.jdx.dev/) para Node, pnpm,
Bun y CLIs de los registros de lenguajes.

## Empezar

En una máquina nueva:

```sh
curl -fsSL https://raw.githubusercontent.com/RobertoVillegas/dotfiles/main/bootstrap | bash
```

El instalador muestra un menú con tres opciones:

- **Workstation:** entorno de desarrollo y aplicaciones de macOS.
- **Devbox:** host remoto para desarrollar por SSH, Mosh y Tailscale.
- **Minimal:** shell y herramientas esenciales para terminal.

El proceso es idempotente, así que el mismo comando sirve para terminar una
instalación interrumpida o aplicar una actualización.

## Cómo funciona

Un solo comando levanta todo: el instalador elige el perfil, y chezmoi aplica la
configuración a `$HOME` y ejecuta los scripts que instalan las herramientas.

```mermaid
flowchart TD
    boot["curl …/bootstrap | bash"] --> menu{"Perfil"}
    menu -->|Workstation| w["Dev + apps de macOS"]
    menu -->|Devbox| d["Host remoto<br/>SSH · Mosh · Tailscale"]
    menu -->|Minimal| m["Shell + esenciales"]

    w --> cz
    d --> cz
    m --> cz

    cz["chezmoi init --apply<br/>fuente: home/"]
    cz --> tpl["Plantillas → HOME<br/>~/.zshrc · ~/.gitconfig<br/>~/.config · ~/.ssh · agentes"]
    cz --> scripts[".chezmoiscripts<br/>(hooks run_*)"]

    scripts --> brew["Homebrew<br/>Brewfile"]
    scripts --> mise["mise<br/>Node · pnpm · Bun · CLIs"]
    scripts --> agents["Agentes + CLIs<br/>ax · agent-browser · pi<br/>herdr · worktrunk"]
    scripts --> auto["dotfiles-autoupdate<br/>+ agent services"]

    tpl --> done(["Entorno listo · idempotente"])
    brew --> done
    mise --> done
    agents --> done
    auto --> done
```

## Estructura

```text
home/       configuración administrada por chezmoi
docs/       guías para tareas que requieren intervención manual
bootstrap   instalador y selector de perfiles
```

Los nombres técnicos dentro de `home/` representan atributos de chezmoi. Por
ejemplo, `dot_zshrc.tmpl` produce `~/.zshrc`, mientras que `executable_` y
`symlink_` conservan el tipo correcto del archivo al instalarlo.

## Workstation

La workstation incluye Zsh, Oh My Zsh, Pure, Ghostty, Git, mise, herramientas
de desarrollo, agentes de código y aplicaciones como Raycast, 1Password,
Tailscale y Zen. Durante el setup se puede elegir Zed, VS Code, ambos o ninguno.
Las skills portables de Herdr, descubrimiento y documentación actual se
comparten con el perfil devbox.

Las skills viven una sola vez en `~/.agents/skills`: chezmoi instala las
personales y [dotagents](https://github.com/getsentry/dotagents) las de terceros
declaradas en `~/.agents/agents.toml`; Claude apunta a todas con symlinks. La política y el flujo para revisar actualizaciones upstream están en
[docs/skills.md](docs/skills.md).

### Preparar una Mac personal

Antes de empezar:

- Inicia sesión en Mac App Store para que `mas` pueda instalar Flow.
- Instala y desbloquea 1Password si usarás su agente SSH.
- Ten preparada la llave SSH asociada con GitHub si vas a editar y hacer push.
- Espera solicitudes de la contraseña de macOS para instaladores como Tailscale.

En la computadora principal conviene clonar primero el repositorio. Así la fuente
de chezmoi queda enlazada con el clon editable en `~/Developer/dotfiles`:

```sh
mkdir -p ~/Developer
git clone git@github.com:RobertoVillegas/dotfiles.git ~/Developer/dotfiles
cd ~/Developer/dotfiles
./bootstrap --dev --personal --editor=both --target=macos --container=auto
exec zsh -l
```

Si todavía no hay acceso SSH a GitHub, la instalación completa también puede
arrancarse por HTTPS sin conservar un clon editable en `~/Developer`:

```sh
curl -fsSL https://raw.githubusercontent.com/RobertoVillegas/dotfiles/main/bootstrap \
  | bash -s -- --dev --personal --editor=both --target=macos --container=auto
exec zsh -l
```

Algunas aplicaciones personales con licencia no están en Homebrew. Consulta
[la lista y sus fuentes](docs/personal-apps.md) después del bootstrap. Al
terminar, el instalador muestra cuáles de esas apps todavía faltan.

### Verificar una workstation

```sh
chezmoi diff
brew bundle check --file="$HOME/.config/dotfiles/Brewfile"
mise ls
git config user.name
git config user.email
ssh -T git@github.com
```

`chezmoi diff` no debe mostrar nada y `brew bundle check` debe confirmar que el
Brewfile está satisfecho. GitHub debe responder con el usuario esperado.

Las advertencias de un instalador sobre `~/.local/bin` pueden aparecer antes de
que el shell recargue los archivos recién aplicados. Ejecuta `exec zsh -l` y
comprueba de nuevo con `command -v chezmoi claude ax`.

### Reanudar una instalación

El bootstrap es idempotente. Si una descarga, Homebrew o un instalador falla:

```sh
cd ~/Developer/dotfiles
git pull --ff-only
./bootstrap --dev --personal --editor=both --target=macos --container=auto
exec zsh -l
```

## Devbox

El perfil devbox prepara una máquina macOS o Linux para trabajar remotamente:

- SSH y Mosh sobre Tailscale.
- Herdr, Hunk, tmux y herramientas de terminal.
- T3 Code (Orchestrator V2, canal nightly) como control surface de Codex,
  Claude Code, OpenCode y Pi, con delegación entre ellos.
- Node LTS, npm, pnpm, Bun y CLIs globales administrados por mise.
- Antigravity, Codex, Claude Code, OpenCode y Pi.
- Ax y Agent Browser para acceso y automatización web.
- Context7 por CLI para consultar documentación actual, sin MCP.
- Skills globales para Herdr, descubrimiento y documentación; las de terceros
  siguen upstream mediante dotagents.
- Fastfetch, bottom/btop y utilidades modernas para procesos, disco, tareas y archivos.
- LazyGit y Delta para Git, ghui para pull requests y LazyDocker para contenedores.
- Druk como editor TUI ligero y terminal-code (`tode`) para ejecutar una
  experiencia compatible con VS Code dentro de la terminal.
- Mole (`mo`) para mantenimiento y análisis interactivo de macOS.
- Portless para servicios HTTP con exposición privada por Tailscale y teardown
  ligado al proceso; Tailscale Serve directo queda para TCP y fallbacks.
- OrbStack en macOS o clientes de Docker en Linux.

```sh
curl -fsSL https://raw.githubusercontent.com/RobertoVillegas/dotfiles/main/bootstrap | bash -s -- --devbox
```

La configuración de SSH, GitHub, firmas y acceso remoto está documentada en la
[guía de la devbox](docs/devbox.md). Para validar una instalación:

```sh
devbox-doctor
```

La instalación, pairing por Tailscale y política de checkouts de T3 están en la
[guía de T3 Code](docs/t3-code.md).

Los providers de Pi que no vienen en el catálogo, y las API keys que usan, se
configuran por máquina siguiendo la [guía de modelos de Pi](docs/pi-models.md):
`models.json` y los archivos de `~/.config/pi` no se versionan.

Una devbox Mac que siempre está en casa puede ser el hub de suscripciones de la
tailnet con `--llm-hub`: CLIProxyAPI concentra las cuentas de Claude y Codex y
las demás máquinas apuntan a ella. Las reglas y el riesgo están en la
[guía del hub](docs/llm-hub.md).

### Flujo remoto

Trabajas en el devbox desde la workstation o el móvil sobre Tailscale: las
sesiones viven en Herdr, los agentes reparten el trabajo, y los servicios
regresan por la tailnet.

```text
        TU LADO                                       EL DEVBOX  (headless macOS/Linux · ~/Developer)
   workstation · móvil                                donde corre el trabajo pesado
 ─────────────────────                              ────────────────────────────────────────────────

 ┌─────────────────────┐                            ┌──────────────────────────────────────────────┐
 │ Workstation (mac)   │                            │            H E R D R                          │
 │   terminal · IDE    │                            │   runtime de terminal persistente             │
 │   browser           │       Tailscale (VPN)      │                                               │
 │   T3 Code ──────────┼──┐                         │   ┌────────┐  ┌────────┐  ┌────────┐   panes   │
 └─────────────────────┘  │   ssh                   │   │ Claude │  │ Codex  │  │OpenCode│           │
                          ├════════════════════════▶│   │  Code  │  │        │  │        │           │
 ┌─────────────────────┐  │                         │   └───┬────┘  └────────┘  └────────┘           │
 │ iPhone / iPad       │  │                         │       │ delega                                │
 │  Echo · Termix ·    │  │                         │       ▼                                       │
 │  Rootshell (SSH) ───┼──┘                         │   subagents · workflows                       │
 └─────────────────────┘                            │   worktrunk → 1 worktree por tarea            │
                                                    │   builds · tests · dev servers · docker       │
                                                    └───────────────────────┬───────────────────────┘
                                                                            │
        browser / app  ◀════════ https, privado al tailnet ════════════════┘
                        Portless (dev servers HTTP) · Tailscale Serve (TCP)
```

El plan de Mistral servido por el mismo CLIProxyAPI (allowance de Vibe, tareas
auxiliares de Hermes y modelos de pi) está en la
[guía de Mistral](docs/mistral-cpa.md).

## Minimal

Para una máquina ligera con shell, Git, tmux, mise y utilidades de terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/RobertoVillegas/dotfiles/main/bootstrap | bash -s -- --minimal
```

## Configuración privada

El repositorio es público y no administra credenciales, llaves SSH, sesiones,
memoria de agentes ni tokens. Cada herramienta conserva su autenticación en la
máquina correspondiente.

La identidad inicial puede indicarse durante bootstrap. Chezmoi la conserva en
los datos de esa máquina y la renderiza en `~/.gitconfig`:

```sh
DOTFILES_GIT_NAME="Your Name" DOTFILES_GIT_EMAIL="you@example.com" ./bootstrap
```

`~/.gitconfig.local` se incluye al final y no se versiona; úsalo para overrides
o firma específicos de una máquina sin cambiar el repositorio.

## Actualizar

```sh
chezmoi update
```

El perfil devbox además se actualiza solo una vez al día con
`~/.local/bin/dotfiles-autoupdate`, programado por un agente de launchd en macOS
y por un timer de usuario de systemd en Linux. Ambos recuperan la corrida
perdida si la máquina estaba apagada. La bitácora vive en
`~/.local/state/dotfiles/autoupdate.log`:

```sh
tail -f ~/.local/state/dotfiles/autoupdate.log   # ver la última corrida
dotfiles-autoupdate                              # forzar una ahora
```

Esa misma corrida hace `brew update && brew upgrade --formula` y un `brew
cleanup`. Los casks quedan fuera a propósito: subir 1Password, Ghostty o Raycast
sin supervisión reinicia una app que puedes estar usando. Para esos:

```sh
brew upgrade --cask
```

Para saber qué pins tienen versión más nueva disponible:

```sh
dotfiles-outdated
```

Compara lo instalado contra el upstream de cada herramienta y dice en qué
archivo se edita cada pin. `mise outdated` no sirve para esto: con una versión
exacta, la pedida siempre es la más nueva que satisface la petición.

Las versiones y CLIs administradas por mise se declaran en
`home/dot_config/mise/config.toml.tmpl`. Para agregar una CLI de npm de forma
reproducible, añade una entrada como `"npm:dev3000" = "0.0.178"`; una instalación
manual con `npm install -g` pertenece a la versión activa de Node y no pasa a
formar parte del inventario declarativo. Cada CLI declarada así necesita su
symlink en `home/dot_agents/bin/`, que la arranca con el node del host.

### Quién es dueño de qué

Cada herramienta tiene un solo dueño. Cuando hay dos, el PATH decide en silencio
y cada máquina termina con una versión distinta.

- **mise**: runtimes y cualquier CLI atado a un ecosistema de lenguaje — node,
  pnpm, bun, python, rust, uv, ruff, just y los paquetes `npm:`.
- **brew**: herramientas nativas del sistema y los casks.

Nada puede estar en ambos. Los shims de mise van primero en el PATH, así que una
copia en brew es peso muerto que además deriva.

Tampoco un `npm install -g` de algo que mise ya fija: cae en el `bin` del node de
mise y `mise which` lo encuentra antes que el pin. El botón **Update all** de T3
instala así. `run_after_21-remove-shadowing-npm-globals` quita esas copias en
cada apply; sólo toca paquetes que mise declara.

La excepción son los CLIs de agente, que van antes de los shims. Un shim de
`npm:` resuelve su node desde el directorio, así que el `.nvmrc` de un proyecto
alcanza al agente: en un repo fijado a node 20.17.0, `pi` muere en el import de
`enableCompileCache` (node 22.1 o superior) antes de imprimir una línea.
`~/.agents/bin` envuelve esos CLIs y los arranca con el node del pin global sin
tocar el entorno del proyecto, así que una shell abierta por el agente sigue
viendo el runtime del repo.

### Seguridad de la cadena de suministro

El auto-update ejecuta lo que llegue a `origin/main`, así que una credencial
robada sería ejecución de código en las dos devbox. Cuatro capas:

1. **Firma verificada antes de aplicar.** `dotfiles-autoupdate` hace fetch,
   verifica que el commit venga firmado por una llave en
   `~/.config/dotfiles/allowed_signers`, y sólo entonces hace merge y aplica. Si
   la firma no verifica, aborta sin tocar nada.

   Esa lista trae **sólo la llave de la workstation**, que vive en 1Password. Las
   llaves de cada devbox están a propósito fuera: viven sin cifrar en esas
   máquinas, así que confiar en una dejaría que quien tome un devbox firme un
   commit que la otra ejecuta. Verificar usa nada más la llave pública.

2. **`mise.lock` con checksums.** El pin dice qué versión; el lockfile dice qué
   bytes exactos. Cubre las herramientas que mise descarga él mismo. Los CLIs de
   `npm:` y rust quedan fuera porque esos backends delegan la descarga a npm y
   rustup, que no le entregan a mise nada que verificar.

3. **Scripts npm bloqueados por defecto.** mise bloquea los
   `preinstall`/`postinstall`, que corren como tú al instalar y son la vía
   clásica para robar llaves y tokens. Agent Browser necesita preparar su
   binario, así que sólo su propio script queda en `allow_builds`; no se concede
   una excepción global ni a sus dependencias.

4. **Cuarentena de 4 horas.** Un paquete envenenado casi siempre se retira en
   horas, así que el riesgo no es quedarse atrás: es instalar justo dentro de esa
   ventana. 4 horas cubren los retiros más rápidos sin bloquear un release
   reciente que se necesita en desarrollo, que es lo que pasaba con 24.

   | Capa | Ajuste | Dónde |
   | --- | --- | --- |
   | mise (toolchain) | `minimum_release_age = "4h"` | `dot_config/mise/config.toml.tmpl` |
   | pnpm (deps de proyectos) | `minimumReleaseAge: 240` (min) | `dot_config/pnpm/config.yaml` (Linux) |
   | | | `private_Library/Preferences/pnpm/config.yaml` (macOS) |
   | bun (deps de proyectos) | `minimumReleaseAge = 14400` (seg) | `dot_bunfig.toml` |

   pnpm guarda registry y auth en INI y todo lo demás en YAML, así que la llave
   en `~/.npmrc` se ignora en silencio y npm además advierte por ella. npm no
   tiene equivalente. `dotfiles-outdated` aplica la misma ventana, así que
   tampoco propone bumpear a algo recién publicado.

   Para un hotfix legítimo dentro de la ventana: `minimumReleaseAgeExclude` en
   ese proyecto, o `minimum_release_age_excludes` en mise.

   Los CLIs de agente de primera mano (Codex, Pi y T3) están en
   `minimum_release_age_excludes`: su proveedor ya tiene acceso total a la
   máquina y T3 exige versiones mínimas que cambian con cada release. Claude Code
   y OpenCode se actualizan solos fuera de mise. Las extensiones de terceros
   (paquetes de Pi, plugins de Herdr, skills) siguen en cuarentena.

### Política de versiones

Todo se fija a una versión exacta, no a `latest`. Un `latest` se resuelve el día
que cada máquina instala la herramienta, así que dos devbox configuradas en
fechas distintas terminan en versiones distintas sin que nada lo reporte.
Actualizar es editar el número y hacer push; el auto-update diario lo propaga.

Las versiones viven junto a cada instalador:

| Herramienta | Dónde |
| --- | --- |
| node, pnpm, bun, Herdr, Worktrunk y CLIs de npm como Portless | `dot_config/mise/config.toml.tmpl` |
| Claude Code y OpenCode (piso, se autoactualizan) | `run_onchange_after_20-install-runtime-tools.sh.tmpl` |
| Paquetes de Pi | `run_onchange_after_27-install-pi-packages.sh.tmpl` |
| Skills de terceros (siguen upstream) | `dot_agents/agents.toml.tmpl` |
| T3 Code (nightly) | `npm:t3` en mise + cask `t3-code@nightly` |
| Druk | `dot_config/dotfiles/Brewfile.tmpl` (`letstri/tap`) |
| Ax y terminal-code | su propio `run_onchange_after_*` |
| Plugins de Herdr | `run_onchange_after_30-install-herdr-plugins.sh.tmpl` (`--ref`) |

Antigravity es la excepción: su instalador sólo acepta `--dir` y siempre baja la
release actual, así que queda en la versión del día en que se instaló la máquina.

Para revisar o reinstalar sólo los paquetes de Homebrew:

```sh
brew bundle --file="$HOME/.config/dotfiles/Brewfile"
```


## WSL2 + NVIDIA

La configuración de Windows 11, Ubuntu WSL2, Docker Desktop, CUDA, acceso remoto y rollback está en [docs/wsl-nvidia-devbox.md](docs/wsl-nvidia-devbox.md).
