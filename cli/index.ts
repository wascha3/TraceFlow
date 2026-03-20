#!/usr/bin/env node
/**
 * TraceFlow CLI
 *
 * Usage:
 *   traceflow run --workspace ./my-ws
 *   traceflow run --workspace ./my-ws --collection "API Tests"
 *   traceflow run --workspace ./my-ws --env production --var BASE_URL=https://api.com
 *   traceflow run --workspace ./my-ws --jaeger http://localhost:16686
 *   traceflow run --workspace ./my-ws --reporter html --output report.html
 */

import { loadWorkspace, loadEnvVars } from "./loader.js";
import { runCollection }              from "./runner.js";
import { printPretty, saveReport }    from "./reporter.js";
import { OtlpServer }                 from "./otlp-server.js";
import type { CliOptions, CollectionRunReport } from "./types.js";

// ── Arg parser ─────────────────────────────────────────────────────────────────

function parseArgs(argv: string[]): { command: string; opts: Partial<CliOptions> & { vars: string[] } } {
  const args = argv.slice(2);
  const command = args[0] ?? "help";
  const opts: Partial<CliOptions> & { vars: string[] } = { vars: [] };

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];
    switch (arg) {
      case "--workspace":  case "-w": opts.workspace   = next; i++; break;
      case "--collection": case "-c": opts.collection  = next; i++; break;
      case "--env":        case "-e": opts.env          = next; i++; break;
      case "--var":        case "-v": opts.vars.push(next); i++; break;
      case "--jaeger":                opts.jaeger       = next; i++; break;
      case "--tempo":                 opts.tempo        = next; i++; break;
      case "--otlp-port":             opts.otlpPort     = parseInt(next); i++; break;
      case "--reporter":   case "-r": opts.reporter     = next as CliOptions["reporter"]; i++; break;
      case "--output":     case "-o": opts.output       = next; i++; break;
      case "--trace-wait":            opts.traceWaitMs  = parseInt(next); i++; break;
      case "--bail":                  opts.bail         = true; break;
    }
  }
  return { command, opts };
}

function printHelp() {
  console.log(`
  \x1b[1m\x1b[35mTraceFlow CLI\x1b[0m — API & Trace testing

  \x1b[1mUsage:\x1b[0m
    traceflow run [options]

  \x1b[1mOptions:\x1b[0m
    -w, --workspace <path>     Workspace directory (required)
    -c, --collection <name>    Run only this collection (default: all)
    -e, --env <name>           Environment name to activate
    -v, --var <KEY=VALUE>      Override/set a variable (repeatable)
        --jaeger <url>         Fetch traces from Jaeger (e.g. http://localhost:16686)
        --tempo  <url>         Fetch traces from Grafana Tempo
        --otlp-port <port>     OTLP receiver port (default: 4318)
        --trace-wait <ms>      Wait ms after request before checking traces (default: 2000)
    -r, --reporter <type>      pretty | json | html | all (default: pretty)
    -o, --output <path>        Output file for json/html reporter
        --bail                 Stop after first failure

  \x1b[1mExamples:\x1b[0m
    traceflow run -w ./workspace
    traceflow run -w ./workspace -c "Auth Tests" -r html -o report.html
    traceflow run -w ./workspace --var BASE_URL=https://api.prod.com --jaeger http://localhost:16686
  `);
}

// ── Variable resolver ──────────────────────────────────────────────────────────

function makeResolver(vars: Record<string, string>): (s: string) => string {
  return (s: string) =>
    s.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}

// ── Main ───────────────────────────────────────────────────────────────────────

async function main() {
  const { command, opts } = parseArgs(process.argv);

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    process.exit(0);
  }

  if (command !== "run") {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
  }

  if (!opts.workspace) {
    console.error("\x1b[31mError: --workspace is required\x1b[0m");
    process.exit(1);
  }

  // Build final options
  const cliOpts: CliOptions = {
    workspace:   opts.workspace,
    collection:  opts.collection,
    env:         opts.env,
    vars:        loadEnvVars(opts.vars),
    jaeger:      opts.jaeger,
    tempo:       opts.tempo,
    otlpPort:    opts.otlpPort    ?? 4318,
    reporter:    opts.reporter    ?? "pretty",
    output:      opts.output,
    traceWaitMs: opts.traceWaitMs ?? 2000,
    bail:        opts.bail        ?? false,
  };

  // Start OTLP receiver
  const otlpServer = new OtlpServer(cliOpts.otlpPort);
  try {
    await otlpServer.start();
    console.log(`\x1b[90m  ⬡ OTLP receiver listening on :${cliOpts.otlpPort}\x1b[0m`);
  } catch {
    console.warn(`\x1b[33m  ⚠ Could not start OTLP receiver on :${cliOpts.otlpPort} (port in use?)\x1b[0m`);
  }

  // Load workspace
  let collections = await loadWorkspace(cliOpts.workspace);
  if (cliOpts.collection) {
    collections = collections.filter((c) =>
      c.name.toLowerCase() === cliOpts.collection!.toLowerCase()
    );
    if (!collections.length) {
      console.error(`\x1b[31mCollection "${cliOpts.collection}" not found in workspace\x1b[0m`);
      await otlpServer.stop();
      process.exit(1);
    }
  }

  if (!collections.length) {
    console.warn("\x1b[33mNo collections found in workspace\x1b[0m");
    await otlpServer.stop();
    process.exit(0);
  }

  const resolve = makeResolver(cliOpts.vars);
  const reports: CollectionRunReport[] = [];
  let exitCode = 0;

  // Run collections
  for (const collection of collections) {
    const report = await runCollection(
      collection, resolve, cliOpts, otlpServer,
      (result) => {
        if (result.status === "running") {
          process.stdout.write(`\x1b[90m  … ${result.method} ${result.requestName}\x1b[0m\r`);
        }
      },
    );

    reports.push(report);

    if (cliOpts.reporter === "pretty" || cliOpts.reporter === "all") {
      printPretty(report);
    }

    if (report.failed > 0 || report.errors > 0) exitCode = 1;
    if (cliOpts.bail && exitCode !== 0) break;
  }

  // Save reports
  const outputBase = cliOpts.output ?? "traceflow-report";
  if (cliOpts.reporter === "json" || cliOpts.reporter === "all") {
    const path = cliOpts.output ?? `${outputBase}.json`;
    await saveReport(reports, "json", path);
  }
  if (cliOpts.reporter === "html" || cliOpts.reporter === "all") {
    const path = cliOpts.output ?? `${outputBase}.html`;
    await saveReport(reports, "html", path);
  }

  await otlpServer.stop();
  process.exit(exitCode);
}

main().catch((err) => {
  console.error("\x1b[31m" + err.message + "\x1b[0m");
  process.exit(1);
});
