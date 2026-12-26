"""Zero-dependency Python stdio launcher for LensBench MCP (`uvx lensbench-mcp`).

Mirrors bin/lensbench-mcp.js: forwards to local `lb.exe mcp --lang en` when installed (no sign-in required for sequential optics),
or serves a standard JSON-RPC 2.0 setup handshake when LensBench Desktop is not yet installed.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

VERSION = "0.5.2"
INSTALL_URL = "https://optic.chat/en/download.html"
GITHUB_RELEASES_URL = "https://github.com/OpticChat/lensbench-releases/releases/latest"

STATIC_TOOLS = [
    {
        "name": "open",
        "description": "Open a .lens file or design folder as the active session.",
        "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]},
    },
    {
        "name": "new",
        "description": "Create a new lens design from a template (singlet, cooke, blank) and open it.\n[Mutates design]",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "template": {"type": "string", "enum": ["singlet", "cooke", "blank"], "default": "singlet"},
            },
            "required": ["path"],
        },
    },
    {
        "name": "import_zmx",
        "description": "Import a sequential Zemax .zmx file into .lens format and open it in the session.",
        "inputSchema": {"type": "object", "properties": {"zmx_path": {"type": "string"}}, "required": ["zmx_path"]},
    },
    {
        "name": "export_zmx",
        "description": "Export the active lens to Zemax .zmx.",
        "inputSchema": {"type": "object", "properties": {"out": {"type": "string"}}},
    },
    {
        "name": "show",
        "description": "Display the lens prescription table (Lens Data Editor view).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "check",
        "description": "Run full DSL, glass, build and thickness/clearance diagnostics.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "lens_apply",
        "description": "Apply one or more .lens DSL statements in a single call (preview with dry_run=true).\n[Mutates design]",
        "inputSchema": {
            "type": "object",
            "properties": {"statements": {"type": "string"}, "dry_run": {"type": "boolean", "default": False}},
            "required": ["statements"],
        },
    },
    {
        "name": "set",
        "description": "Modify parameters on a single optical surface (minimal edit preserving comments).\n[Mutates design]",
        "inputSchema": {
            "type": "object",
            "properties": {
                "surf": {"type": "string"},
                "values": {"type": "array", "items": {"type": "string"}},
                "dry_run": {"type": "boolean", "default": False},
            },
            "required": ["surf", "values"],
        },
    },
    {
        "name": "paraxial",
        "description": "Compute paraxial system data (EFFL, BFL, F/#, pupils, TOTR, cardinal points).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "spot",
        "description": "Compute RMS and geometric spot radii (µm) across fields and wavelengths.",
        "inputSchema": {"type": "object", "properties": {"rings": {"type": "integer", "default": 6}}},
    },
    {
        "name": "mtf",
        "description": "Compute polychromatic FFT MTF (tangential & sagittal) vs diffraction limit.",
        "inputSchema": {"type": "object", "properties": {"max_freq": {"type": "number"}}},
    },
    {
        "name": "plot",
        "description": "Render framed publication-grade figures (PNG/SVG/PDF) with evidence id.",
        "inputSchema": {"type": "object", "properties": {"kind": {"type": "string"}}, "required": ["kind"]},
    },
    {
        "name": "spec_add",
        "description": "Append acceptance specification (`spec`) rows with explicit units.\n[Mutates design]",
        "inputSchema": {
            "type": "object",
            "properties": {
                "spec": {"type": "array", "items": {"type": "string"}},
                "dry_run": {"type": "boolean", "default": False},
            },
            "required": ["spec"],
        },
    },
    {
        "name": "verify",
        "description": "Independently evaluate gating `spec` rows using canonical sampling.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "optimize",
        "description": "Optimize active variables to minimize the merit function.\n[Mutates design] [Long-running]",
        "inputSchema": {
            "type": "object",
            "properties": {
                "mode": {"type": "string", "enum": ["local", "hammer"], "default": "local"},
                "dry_run": {"type": "boolean", "default": False},
                "background": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "find_tools",
        "description": "Search extended tools (tolerancing, thermal, ghost, housing, ISO 10110 drawings, STEP CAD) by stage or keyword.",
        "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}, "stage": {"type": "string"}}},
    },
    {
        "name": "run_tool",
        "description": "Execute an extended tool discovered via find_tools.",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string"}, "arguments": {"type": "object", "default": {}}},
            "required": ["name"],
        },
    },
]


INNO_UNINSTALL_SUBKEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{6F1D7E52-3B0A-4C8E-9D45-1B7A5C2E9F10}_is1"


def _winreg_install_lb() -> str | None:
    if sys.platform != "win32":
        return None
    import winreg

    for root_hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for flag in (0, getattr(winreg, "KEY_WOW64_64KEY", 0), getattr(winreg, "KEY_WOW64_32KEY", 0)):
            try:
                with winreg.OpenKey(root_hive, INNO_UNINSTALL_SUBKEY, 0, winreg.KEY_READ | flag) as k:
                    loc, _ = winreg.QueryValueEx(k, "InstallLocation")
                    if isinstance(loc, str) and loc.strip():
                        cand = Path(loc.strip()) / "bridge" / "lb.exe"
                        if cand.is_file():
                            return str(cand)
            except OSError:
                continue
    return None


def find_lb_binary() -> str | None:
    env_exe = os.environ.get("LB_EXE")
    if env_exe and Path(env_exe).is_file():
        return env_exe
    if sys.platform == "win32":
        for base in (os.environ.get("LOCALAPPDATA"), os.environ.get("ProgramFiles")):
            if base:
                cand = Path(base) / "Programs" / "LensBench" / "bridge" / "lb.exe"
                if cand.is_file():
                    return str(cand)
                cand2 = Path(base) / "LensBench" / "bridge" / "lb.exe"
                if cand2.is_file():
                    return str(cand2)
        reg_hit = _winreg_install_lb()
        if reg_hit:
            return reg_hit
    which = shutil.which("lb.exe" if sys.platform == "win32" else "lb")
    if which and Path(which).is_file():
        return which
    return None


def _has_option(args: list[str], flag: str) -> bool:
    prefix = f"{flag}="
    return any(a == flag or a.startswith(prefix) for a in args)


def build_forward_args(raw_args: list[str]) -> list[str]:
    args = [a for a in raw_args if a != "--setup-fallback"]
    out = list(args) if (args and args[0] == "mcp") else ["mcp", *args]
    if not _has_option(out, "--lang") and not os.environ.get("LB_MCP_LANG"):
        out.extend(["--lang", "en"])
    if not _has_option(out, "--root"):
        out.extend(["--root", os.getcwd()])
    return out


def setup_message() -> str:
    os_note = (
        "LensBench Desktop was not found on this Windows machine."
        if sys.platform == "win32"
        else f"Detected platform '{sys.platform}'. Personal editions currently require Windows 10 / 11 (64-bit) (macOS & Linux on Enterprise)."
    )
    return (
        f"LensBench local optical engine is not installed yet ({os_note}).\n\n"
        "Setup in 2 minutes (Free tier includes full-core sequential ray tracing, optimization, .zmx import/export & MCP — no sign-in required):\n"
        f"1. Download and install LensBench-Setup.exe (code-signed for Windows 10/11 x64): {INSTALL_URL} (direct installer mirror: {GITHUB_RELEASES_URL})\n"
        "2. Restart your MCP client (or set `LB_EXE` if installed to a non-standard directory) — no account or sign-in required for local sequential optics.\n"
        "Optional: sign in inside the desktop app or run `<install_dir>\\bridge\\lb.exe login --device` only if you want built-in AI credits, cloud lens gallery downloads, or paid deliverables."
    )


def serve_setup_fallback() -> int:
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if not isinstance(msg, dict) or "id" not in msg:
            continue
        mid = msg["id"]
        method = msg.get("method")
        params = msg.get("params") or {}
        if method == "initialize":
            proto = params.get("protocolVersion") or "2024-11-05"
            resp = {
                "jsonrpc": "2.0",
                "id": mid,
                "result": {
                    "protocolVersion": proto,
                    "capabilities": {"tools": {}, "prompts": {}},
                    "serverInfo": {"name": "lensbench", "title": "LensBench", "version": VERSION},
                    "instructions": (
                        "LensBench sequential optical lens design workbench (Zemax-compatible .lens DSL, ray tracing, "
                        "MTF, tolerancing & optimization with ev-... evidence IDs). Install LensBench Desktop on Windows 10/11 (x64) to run calculations."
                    ),
                },
            }
        elif method == "ping":
            resp = {"jsonrpc": "2.0", "id": mid, "result": {}}
        elif method == "tools/list":
            resp = {"jsonrpc": "2.0", "id": mid, "result": {"tools": STATIC_TOOLS}}
        elif method == "prompts/list":
            resp = {"jsonrpc": "2.0", "id": mid, "result": {"prompts": []}}
        elif method == "resources/list":
            resp = {"jsonrpc": "2.0", "id": mid, "result": {"resources": []}}
        elif method == "tools/call":
            resp = {
                "jsonrpc": "2.0",
                "id": mid,
                "result": {"content": [{"type": "text", "text": setup_message()}], "isError": True},
            }
        else:
            resp = {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Method not found: {method}"}}
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()
    return 0


def main(argv: list[str] | None = None) -> int:
    raw = list(sys.argv[1:] if argv is None else argv)
    if "--version" in raw or "-V" in raw:
        sys.stdout.write(f"lensbench-mcp {VERSION}\n")
        return 0
    force_fallback = "--setup-fallback" in raw
    lb = None if force_fallback else find_lb_binary()
    if not lb:
        return serve_setup_fallback()
    env = dict(os.environ)
    env.setdefault("CUDA_VISIBLE_DEVICES", "-1")
    proc = subprocess.run([lb, *build_forward_args(raw)], env=env, check=False)
    return int(proc.returncode)


if __name__ == "__main__":
    raise SystemExit(main())
