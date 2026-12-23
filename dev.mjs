import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.join(rootDir, "backend");
const frontendDir = path.join(rootDir, "frontend");

const isWindows = process.platform === "win32";
const noReload = process.argv.includes("--no-reload");

const COLORS = {
  reset: "\x1b[0m",
  be: "\x1b[36m", // cyan
  fe: "\x1b[32m", // green
  err: "\x1b[31m", // red
  dim: "\x1b[90m", // gray
};

function logLines(prefix, color, chunk, isErr = false) {
  const text = chunk.toString("utf8");
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.length) continue;
    const tag = `${color}[${prefix}]${COLORS.reset}`;
    const out = isErr ? process.stderr : process.stdout;
    out.write(`${tag} ${line}\n`);
  }
}

const uvicornPath = isWindows
  ? path.join(backendDir, ".venv", "Scripts", "uvicorn.exe")
  : path.join(backendDir, ".venv", "bin", "uvicorn");

if (!existsSync(uvicornPath)) {
  console.error(
    `${COLORS.err}[ERR] Không tìm thấy ${uvicornPath}. Hãy tạo virtualenv và cài requirements ở thư mục backend/ trước.${COLORS.reset}`,
  );
  process.exit(1);
}

const backendArgs = [
  "app.main:app",
  "--host",
  "127.0.0.1",
  "--port",
  "8000",
  ...(noReload ? [] : ["--reload"]),
];

function freeStalePortWindows(port) {
  if (!isWindows) return;
  const result = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `$pids = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; foreach ($p in $pids) { $proc = Get-Process -Id $p -ErrorAction SilentlyContinue; if ($proc -and ($proc.ProcessName -match '^(python|uvicorn|node)')) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue; Write-Output "$($proc.ProcessName):$p" } }`,
    ],
    { encoding: "utf8" },
  );
  const killed = (result.stdout || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (killed.length > 0) {
    console.log(
      `${COLORS.dim}Đã dọn tiến trình cũ đang chiếm cổng ${port}: ${killed.join(", ")}${COLORS.reset}`,
    );
  }
}

freeStalePortWindows(8000);
freeStalePortWindows(3000);

console.log(
  `${COLORS.dim}Starting StudyCorner (BE: http://127.0.0.1:8000 | FE: http://localhost:3000) — Nhấn Ctrl+C để dừng cả hai.${COLORS.reset}`,
);

const children = [];
let shuttingDown = false;

function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (isWindows) {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${COLORS.dim}Đang dừng cả Backend và Frontend...${COLORS.reset}`);
  for (const child of children) {
    killTree(child);
  }
  process.exit(exitCode);
}

const be = spawn(uvicornPath, backendArgs, {
  cwd: backendDir,
  env: {
    ...process.env,
    PYTHONUNBUFFERED: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
children.push(be);

be.stdout.on("data", (d) => logLines("BE", COLORS.be, d, false));
be.stderr.on("data", (d) => logLines("BE", COLORS.be, d, true));
be.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(
      `${COLORS.err}[BE] Đã dừng đột ngột (exit code ${code ?? "unknown"}). Đang dừng Frontend...${COLORS.reset}`,
    );
    shutdown(code ?? 1);
  }
});

const existingNodeOpts = process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : "";
const feCmd = isWindows ? "cmd.exe" : "npx";
const feArgs = isWindows
  ? ["/d", "/s", "/c", "npx next dev --webpack"]
  : ["next", "dev", "--webpack"];

const fe = spawn(feCmd, feArgs, {
  cwd: frontendDir,
  env: {
    ...process.env,
    NODE_OPTIONS: `${existingNodeOpts}--max-old-space-size=1024 --max-http-header-size=32768`,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
children.push(fe);

fe.stdout.on("data", (d) => logLines("FE", COLORS.fe, d, false));
fe.stderr.on("data", (d) => logLines("FE", COLORS.fe, d, true));
fe.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(
      `${COLORS.err}[FE] Đã dừng đột ngột (exit code ${code ?? "unknown"}). Đang dừng Backend...${COLORS.reset}`,
    );
    shutdown(code ?? 1);
  }
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
