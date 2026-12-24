#!/usr/bin/env node
/**
 * LensBench MCP stdio launcher (MIT, zero optical kernel code).
 *
 * 1. If LensBench Desktop (`bridge/lb.exe`) is installed locally, spawns
 *    `lb.exe mcp --lang en --root <dir>` with full stdio pass-through.
 * 2. If LensBench is not installed yet (new marketplace user or cloud registry
 *    scanner such as Glama / Smithery), serves a lightweight stdio JSON-RPC 2.0
 *    handshake advertising the public sequential tool schemas and returning
 *    actionable login-free install instructions on `tools/call`.
 */
"use strict";

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const VERSION = "0.5.2";
const INSTALL_URL = "https://optic.chat/en/download.html";
const GITHUB_RELEASES_URL = "https://github.com/OpticChat/lensbench-releases/releases/latest";

const STATIC_TOOLS = [
  {
    name: "open",
    description: "Open a .lens file or design folder as the active session.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Path to .lens file or design folder inside --root" } },
      required: ["path"],
    },
  },
  {
    name: "new",
    description: "Create a new lens design from a template (singlet, cooke, blank) and open it.\n[Mutates design]",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Design folder or .lens path inside --root" },
        template: { type: "string", enum: ["singlet", "cooke", "blank"], default: "singlet" },
      },
      required: ["path"],
    },
  },
  {
    name: "import_zmx",
    description: "Import a sequential Zemax .zmx file into .lens format and open it in the session.",
    inputSchema: {
      type: "object",
      properties: { zmx_path: { type: "string", description: "Path to .zmx file inside --root" } },
      required: ["zmx_path"],
    },
  },
  {
    name: "export_zmx",
    description: "Export the active lens to Zemax .zmx (preserving compatible solves, pickups and variables).",
    inputSchema: {
      type: "object",
      properties: { out: { type: "string", description: "Output .zmx path inside --root" } },
    },
  },
  {
    name: "show",
    description: "Display the lens prescription table (Lens Data Editor view: surfaces, radii, thicknesses, glasses, semi-diameters, solves).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "check",
    description: "Run full diagnostics: DSL syntax/semantics, exact glass resolution, engine build, edge/center thickness & clearance checks.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "lens_apply",
    description: "Apply one or more .lens DSL statements in a single call (preview with dry_run=true).\n[Mutates design]",
    inputSchema: {
      type: "object",
      properties: {
        statements: { type: "string", description: "Newline-separated .lens statements" },
        dry_run: { type: "boolean", default: false },
      },
      required: ["statements"],
    },
  },
  {
    name: "set",
    description: "Modify parameters on a single optical surface (minimal edit preserving comments).\n[Mutates design]",
    inputSchema: {
      type: "object",
      properties: {
        surf: { type: "string", description: "Surface index or alias ('1', 'OBJ', 'STO', 'IMA')" },
        values: { type: "array", items: { type: "string" }, description: "Key=value pairs, e.g. ['R=-25.4', 'T=4.0']" },
        dry_run: { type: "boolean", default: false },
      },
      required: ["surf", "values"],
    },
  },
  {
    name: "paraxial",
    description: "Compute paraxial system data (Zemax conventions): EFFL, BFL, F/#, entrance/exit pupils, TOTR, magnification and cardinal points.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "spot",
    description: "Compute RMS and geometric spot radii (µm) across fields and wavelengths plus polychromatic weighted values.",
    inputSchema: { type: "object", properties: { rings: { type: "integer", default: 6 } } },
  },
  {
    name: "mtf",
    description: "Compute polychromatic FFT MTF (tangential & sagittal) vs diffraction limit at specified spatial frequencies.",
    inputSchema: { type: "object", properties: { max_freq: { type: "number", description: "Max frequency in lp/mm" } } },
  },
  {
    name: "field_curvature",
    description: "Compute tangential/sagittal field curvature (mm) and distortion (%) across field positions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "seidel",
    description: "Compute surface-by-surface and total third-order Seidel aberration coefficients.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "plot",
    description: "Render framed publication-grade figures (PNG/SVG/PDF with prescription metadata, model hash and evidence id).",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", description: "Figure type (layout, spot, mtf, ray_fan, field_curvature, opd, seidel, ...)" },
        out: { type: "string", description: "Optional output path inside --root" },
      },
      required: ["kind"],
    },
  },
  {
    name: "spec_add",
    description: "Append acceptance specification (`spec`) rows with explicit units.\n[Mutates design]",
    inputSchema: {
      type: "object",
      properties: {
        spec: {
          type: "array",
          items: { type: "string" },
          description: "Spec clauses with units, e.g. ['efl target=50mm tol=0.5mm', 'rms_spot <= 12um']",
        },
        dry_run: { type: "boolean", default: false },
      },
      required: ["spec"],
    },
  },
  {
    name: "verify",
    description: "Independently evaluate every gating `spec` row using canonical sampling and return pass/fail verdicts with evidence id.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "default_merit",
    description: "Build or clear a default merit function (spot/wavefront grid + boundary constraints).\n[Mutates design]",
    inputSchema: { type: "object", properties: { dry_run: { type: "boolean", default: false } } },
  },
  {
    name: "optimize",
    description: "Optimize active variables to minimize the merit function (preview with dry_run=true; background=true for long runs).\n[Mutates design] [Long-running]",
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["local", "hammer"], default: "local" },
        cycles: { type: "integer", default: 50 },
        dry_run: { type: "boolean", default: false },
        background: { type: "boolean", default: false },
      },
    },
  },
  {
    name: "find_tools",
    description: "Search extended tools (tolerancing, thermal, ghost, optomech housing, ISO 10110 drawings, STEP CAD, version diff) by stage or keyword.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords or tool name" },
        stage: { type: "string", description: "design / analysis / optimize / verify / tolerance / deliver / history / system" },
      },
    },
  },
  {
    name: "run_tool",
    description: "Execute an extended tool discovered via find_tools.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Target tool name" },
        arguments: { type: "object", default: {} },
      },
      required: ["name"],
    },
  },
];

const STATIC_PROMPTS = [
  {
    name: "diagnose_optimize",
    title: "Diagnose & Optimize",
    description: "Baseline check -> aberration diagnosis -> confirm specs -> merit function & variables -> optimize -> independent verify.",
  },
  {
    name: "zemax_reconcile",
    title: "Zemax Reconciliation",
    description: "Import .zmx and compare paraxial metrics, spot diagrams, MTF, field curvature and Seidel aberrations item-by-item.",
  },
  {
    name: "report_materials",
    title: "Export Report Pack",
    description: "Export a verified report asset pack or PDF report with framed figures and deterministic conclusions bound to evidence ids.",
  },
  {
    name: "change_study",
    title: "Evaluate Design Change",
    description: "Encode candidate changes as action steps and run before/after optical, thermal, mass and material comparisons.",
  },
];

function isFile(p) {
  try {
    return Boolean(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

const INNO_UNINSTALL_SUBKEY = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{6F1D7E52-3B0A-4C8E-9D45-1B7A5C2E9F10}_is1";

function findLbBinary() {
  if (process.env.LB_EXE && isFile(process.env.LB_EXE)) {
    return process.env.LB_EXE;
  }
  if (process.platform === "win32") {
    const candidates = [];
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, "Programs", "LensBench", "bridge", "lb.exe"));
    }
    if (process.env.ProgramFiles) {
      candidates.push(path.join(process.env.ProgramFiles, "LensBench", "bridge", "lb.exe"));
    }
    for (const c of candidates) {
      if (isFile(c)) return c;
    }
    for (const rootHive of ["HKCU", "HKLM"]) {
      try {
        const out = spawnSync("reg", ["query", `${rootHive}\\${INNO_UNINSTALL_SUBKEY}`, "/v", "InstallLocation"], {
          encoding: "utf8",
          timeout: 2000,
        });
        if (out.status === 0 && out.stdout) {
          const m = out.stdout.match(/InstallLocation\s+REG_SZ\s+(.+)/i);
          if (m && m[1]) {
            const p = path.join(m[1].trim(), "bridge", "lb.exe");
            if (isFile(p)) return p;
          }
        }
      } catch {
        // ignore registry lookup failure
      }
    }
  }
  const whichCmd = process.platform === "win32" ? "where" : "which";
  const binName = process.platform === "win32" ? "lb.exe" : "lb";
  try {
    const out = spawnSync(whichCmd, [binName], { encoding: "utf8", timeout: 2000 });
    if (out.status === 0 && out.stdout) {
      const first = out.stdout.split(/\r?\n/)[0].trim();
      if (isFile(first)) return first;
    }
  } catch {
    // ignore PATH lookup failure
  }
  return null;
}

function hasOption(args, flag) {
  const prefix = `${flag}=`;
  return args.some((a) => a === flag || a.startsWith(prefix));
}

function buildForwardArgs(rawArgs) {
  const args = rawArgs.filter((a) => a !== "--setup-fallback");
  const out = args[0] === "mcp" ? [...args] : ["mcp", ...args];
  if (!hasOption(out, "--lang") && !process.env.LB_MCP_LANG) {
    out.push("--lang", "en");
  }
  if (!hasOption(out, "--root")) {
    out.push("--root", process.cwd());
  }
  return out;
}

function setupMessage() {
  const osNote =
    process.platform === "win32"
      ? "LensBench Desktop was not found on this Windows machine."
      : `Detected platform '${process.platform}'. Personal Free/Basic/Pro installers currently require Windows 10 / 11 (64-bit) (macOS & Linux are available on Enterprise).`;
  return [
    `LensBench local optical engine is not installed yet (${osNote}).`,
    "",
    "Setup in 2 minutes (Free tier includes full-core sequential ray tracing, optimization, .zmx import/export & MCP — no sign-in required):",
    `1. Download and install LensBench-Setup.exe (code-signed for Windows 10/11 x64): ${INSTALL_URL} (direct installer mirror: ${GITHUB_RELEASES_URL})`,
    "2. Restart your MCP client (or set `LB_EXE` if installed to a non-standard directory) — no account or sign-in required for local sequential optics.",
    "Optional: sign in inside the desktop app or run `<install_dir>\\bridge\\lb.exe login --device` only if you want built-in AI credits, cloud lens gallery downloads, or paid deliverables.",
  ].join("\n");
}

function serveSetupFallback() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || msg.id === undefined) {
      return; // notification
    }
    const { id, method, params } = msg;
    if (method === "initialize") {
      const proto = (params && params.protocolVersion) || "2024-11-05";
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: proto,
          capabilities: { tools: {}, prompts: {} },
          serverInfo: { name: "lensbench", title: "LensBench", version: VERSION },
          instructions:
            "LensBench sequential optical lens design workbench (Zemax-compatible .lens DSL, ray tracing, MTF, tolerancing & optimization with deterministic ev-... evidence IDs). Install LensBench Desktop on Windows 10/11 (x64) to execute local optical calculations.",
        },
      });
    } else if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
    } else if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: STATIC_TOOLS } });
    } else if (method === "prompts/list") {
      send({ jsonrpc: "2.0", id, result: { prompts: STATIC_PROMPTS } });
    } else if (method === "resources/list") {
      send({ jsonrpc: "2.0", id, result: { resources: [] } });
    } else if (method === "tools/call") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: setupMessage() }],
          isError: true,
        },
      });
    } else if (method === "prompts/get") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          description: "Install LensBench Desktop to run optical workflows",
          messages: [{ role: "user", content: { type: "text", text: setupMessage() } }],
        },
      });
    } else {
      send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  });
}

function main() {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.includes("--version") || rawArgs.includes("-V")) {
    process.stdout.write(`lensbench-mcp ${VERSION}\n`);
    process.exit(0);
  }
  const forceFallback = rawArgs.includes("--setup-fallback");
  const lb = forceFallback ? null : findLbBinary();
  if (!lb) {
    serveSetupFallback();
    return;
  }
  const child = spawn(lb, buildForwardArgs(rawArgs), {
    stdio: "inherit",
    env: { ...process.env, CUDA_VISIBLE_DEVICES: process.env.CUDA_VISIBLE_DEVICES || "-1" },
  });
  child.on("error", () => serveSetupFallback());
  child.on("exit", (code) => process.exit(code === null ? 1 : code));
}

main();
