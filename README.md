# LensBench MCP (`lensbench-mcp`)

> **Platform requirement**: **Windows 10 / 11 (64-bit)** for Free, Personal Basic and Personal Pro desktop editions (macOS & Linux are supported on Enterprise).

Official [Model Context Protocol (MCP)](https://modelcontextprotocol.io) launcher for **[LensBench](https://optic.chat/en/)** by **OpticChat** (`optic.chat`) — a text-first optical lens design workbench with a built-in native ray-tracing and optimization engine, bidirectional Zemax `.zmx` interoperability, deterministic evidence IDs (`ev-...`) and diff-first human review.

**LensBench ships its own local optical calculation engine and requires no external optical software or sign-in** — basic sequential ray tracing, optimization, `.zmx` import/export, standard MCP and CLI are free and login-free across every edition with full CPU cores enabled (the Free edition covers learning, evaluation and teaching), letting you connect Claude Code, Claude Desktop, Cursor, VS Code (GitHub Copilot), OpenAI Codex or Google Antigravity with zero `optic.chat` token usage.

---

## Key Capabilities

- **Plain-text `.lens` DSL**: Git-diffable prescriptions using standard Zemax conventions (`OBJ=0 … IMA`, post-surface glass, `mm` / `µm` / `°`).
- **Bidirectional `.zmx` & `.seq` Interop**: Import existing `.zmx` files, inspect prescriptions, reconcile paraxial/spot/MTF/Seidel numbers, and export `.zmx`.
- **Zero Hallucinated Numbers**: Every optical analysis returns a deterministic `ev-...` evidence ID binding the prescription hash, engine build and sampling parameters, plus framed PNG plots directly to multimodal models.
- **Diff-First Safety & Undo**: Mutating tools support `dry_run=true` to preview `.lens` diffs and before/after `EFFL / BFL / FNO / TOTR` before applying; every edit is journaled and reversible.
- **Context-Friendly On-Demand Toolset (`--toolset auto`)**: Pins 33 core tools (`open`, `new`, `import_zmx`, `show`, `check`, `lens_apply`, `set`, `paraxial`, `spot`, `mtf`, `field_curvature`, `seidel`, `plot`, `spec_add`, `verify`, `optimize`, `job_*`, `find_tools`, `run_tool`) while dynamically unlocking tolerancing, thermal defocus, ghost paths, ISO 10110 / GB 2D drawings, 3D STEP CAD and multi-physics study steps on demand.
- **Strict Workspace Sandbox**: File reads and writes are confined to `--root` (`E-PATH-ROOT` blocks anything outside, including symlinks and `..`), and untrusted strings inside third-party `.lens` / `.zmx` files are fenced inside `⟦ ⟧` markers.

---

## Quick Setup (2 Minutes)

### Step 1 — Install LensBench Desktop (Windows 10/11 x64, No Sign-In Required)

1. Download and install the code-signed installer `LensBench-Setup-<version>.exe` from **[optic.chat/en/download.html](https://optic.chat/en/download.html)** (Global [GitHub Releases CDN](https://github.com/OpticChat/lensbench-releases/releases/latest) & China Mainland mirror, with SHA-256 checksum).
2. Ready to use immediately — **no account or sign-in is required** for full-core local sequential ray tracing, optimization, `.zmx` interop, CLI or MCP. *(Optional: if you want built-in AI credits, a 1-day Personal Pro trial, cloud lens gallery downloads, or paid deliverables, sign in inside the desktop app or run `& "$env:LOCALAPPDATA\Programs\LensBench\bridge\lb.exe" login --device`.)*

### Step 2 — Connect Your MCP Client

#### Option A: Zero-config via `npx` or `uvx`

**OpenAI Codex** (one-liner, writes `~/.codex/config.toml`):

```powershell
codex mcp add lensbench -- npx -y lensbench-mcp --root D:/lens-projects
```

Or add the TOML entry directly to `~/.codex/config.toml` (or project `.codex/config.toml`):

```toml
[mcp_servers.lensbench]
command = "npx"
args = ["-y", "lensbench-mcp", "--root", "D:/lens-projects"]
```

**Claude Code, Claude Desktop, Cursor, or Google Antigravity** (`.mcp.json`, `claude_desktop_config.json`, `~/.cursor/mcp.json`, or `~/.gemini/config/mcp_config.json`):

```json
{
  "mcpServers": {
    "lensbench": {
      "command": "npx",
      "args": ["-y", "lensbench-mcp", "--root", "D:/lens-projects"]
    }
  }
}
```

Or with Python `uvx`:

```json
{
  "mcpServers": {
    "lensbench": {
      "command": "uvx",
      "args": ["lensbench-mcp", "--root", "D:/lens-projects"]
    }
  }
}
```

For **VS Code (`.vscode/mcp.json`)**, use the top-level `"servers"` key:

```json
{
  "servers": {
    "lensbench": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "lensbench-mcp", "--root", "${workspaceFolder}"]
    }
  }
}
```

#### Option B: Direct local binary via `lb mcp-config`

Once LensBench is installed, generate or merge client configs directly using `bridge\lb.exe` (shown below assuming `bridge` is on `PATH`, or replace `lb` with `"$env:LOCALAPPDATA\Programs\LensBench\bridge\lb.exe"`):

```powershell
lb mcp-config --client claude-code --lang en --write
lb mcp-config --client claude-desktop --lang en --write
lb mcp-config --client cursor --scope user --root D:/lens-projects --lang en --write
lb mcp-config --client vscode --lang en --write
lb mcp-config --client codex --lang en
lb mcp-config --client antigravity --lang en --write
```

---

## Privacy & Local Computation

- **Local computation**: Ray tracing, optimization and file I/O run locally on your machine; LensBench **never uploads your design files** (`.lens` prescriptions and scene project files stay on disk).
- **Online features & diagnostics**: Standard local sequential MCP runs locally without requiring sign-in; while running, it checks in periodically with sign-in state, a one-way hashed device code and entry point (no account ID or design content when signed out), and the server logs anonymous per-entry-point daily active device counts and public egress IP for 30 days. If you sign in and invoke online built-in AI, automated proposals or diagnostic advice, LensBench sends diagnostic information and analysis metrics computed from the design to `optic.chat` servers or backend LLM providers; we cannot rule out that hackers or backend LLM providers could reverse-engineer part or all of a design prescription from those diagnostics. See the full [Privacy Policy](https://optic.chat/en/privacy.html) and [Terms of Use](https://optic.chat/en/terms.html).

---

## Links & Support

- **Website & Docs**: [https://optic.chat/en/](https://optic.chat/en/) · [AI & MCP Guide](https://optic.chat/en/manual/ai.html) · [Zemax Mapping](https://optic.chat/en/zemax-mapping.html)
- **Community & Bug Reports**: [https://forum.optic.chat](https://forum.optic.chat)
- **Contact**: `support@optic.chat`
- **Launcher License**: MIT (`bin/lensbench-mcp.js` & `py_launcher/` contain zero proprietary optical kernel code; LensBench Desktop itself is governed by the [LensBench Terms of Use](https://optic.chat/en/terms.html)).

<!-- mcp-name: io.github.OpticChat/lensbench-mcp -->
