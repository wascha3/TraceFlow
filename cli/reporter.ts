/**
 * CLI Reporter — terminal (pretty), JSON, HTML
 */

import { writeFile } from "fs/promises";
import type { CollectionRunReport, RequestRunResult } from "./types.js";

// ── ANSI colors ────────────────────────────────────────────────────────────────

const c = {
  reset:  "\x1b[0m",
  bold:   "\x1b[1m",
  dim:    "\x1b[2m",
  green:  "\x1b[32m",
  red:    "\x1b[31m",
  yellow: "\x1b[33m",
  blue:   "\x1b[34m",
  violet: "\x1b[35m",
  cyan:   "\x1b[36m",
  gray:   "\x1b[90m",
};

const tick  = `${c.green}✓${c.reset}`;
const cross = `${c.red}✗${c.reset}`;
const warn  = `${c.yellow}⚠${c.reset}`;

function statusIcon(s: string) {
  if (s === "pass")    return tick;
  if (s === "fail")    return cross;
  if (s === "error")   return warn;
  if (s === "skip")    return `${c.gray}–${c.reset}`;
  return "·";
}

function methodColor(m: string) {
  const colors: Record<string, string> = {
    GET: c.green, POST: c.blue, PUT: c.yellow,
    PATCH: c.cyan, DELETE: c.red,
  };
  return (colors[m] ?? c.gray) + m + c.reset;
}

// ── Pretty terminal reporter ───────────────────────────────────────────────────

export function printPretty(report: CollectionRunReport): void {
  console.log(`\n${c.bold}${c.violet}▶ ${report.collectionName}${c.reset}`);
  console.log(`${c.gray}${"─".repeat(60)}${c.reset}`);

  for (const req of report.results) {
    const icon  = statusIcon(req.status);
    const dur   = req.duration ? `${c.gray}${req.duration}ms${c.reset}` : "";
    const http  = req.httpStatus ? ` ${c.gray}[${req.httpStatus}]${c.reset}` : "";
    console.log(`  ${icon}  ${methodColor(req.method)} ${c.bold}${req.requestName}${c.reset}${http} ${dur}`);

    // Response assertion results
    for (const a of req.responseAssertionResults ?? []) {
      const ai = statusIcon(a.status);
      const msg = a.status === "fail" ? `${c.red}${a.message}${c.reset}` : `${c.gray}${a.message}${c.reset}`;
      console.log(`       ${ai} ${msg}`);
    }

    // Trace assertion results
    for (const a of req.traceAssertionResults ?? []) {
      const ai  = statusIcon(a.status);
      const msg = a.status === "fail"
        ? `${c.red}${a.message}${c.reset}`
        : a.status === "skip"
          ? `${c.gray}${a.message}${c.reset}`
          : `${c.gray}${a.message}${c.reset}`;
      console.log(`       ${ai} ${c.violet}[trace]${c.reset} ${msg}`);
    }

    if (req.error) {
      console.log(`       ${c.red}${req.error}${c.reset}`);
    }
  }

  console.log(`\n${c.gray}${"─".repeat(60)}${c.reset}`);

  const total = report.passed + report.failed + report.errors;
  const summary = [
    report.passed  ? `${c.green}${report.passed} passed${c.reset}` : "",
    report.failed  ? `${c.red}${report.failed} failed${c.reset}`   : "",
    report.errors  ? `${c.yellow}${report.errors} errors${c.reset}` : "",
  ].filter(Boolean).join("  ");

  console.log(`  ${summary}  ${c.gray}(${total} total · ${report.duration}ms)${c.reset}\n`);
}

// ── JSON reporter ──────────────────────────────────────────────────────────────

export function toJson(reports: CollectionRunReport[]): string {
  return JSON.stringify({
    generatedAt: new Date().toISOString(),
    summary: {
      total:   reports.reduce((s, r) => s + r.passed + r.failed + r.errors, 0),
      passed:  reports.reduce((s, r) => s + r.passed,  0),
      failed:  reports.reduce((s, r) => s + r.failed,  0),
      errors:  reports.reduce((s, r) => s + r.errors,  0),
      duration: reports.reduce((s, r) => s + r.duration, 0),
    },
    collections: reports,
  }, null, 2);
}

// ── HTML reporter ──────────────────────────────────────────────────────────────

function statusBadge(s: string): string {
  const colors: Record<string, string> = {
    pass: "#22c55e", fail: "#ef4444", error: "#f59e0b", skip: "#6b7280",
  };
  const color = colors[s] ?? "#6b7280";
  return `<span style="background:${color}20;color:${color};padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;text-transform:uppercase">${s}</span>`;
}

function assertionRows(results: RequestRunResult["responseAssertionResults"], type: "Response" | "Trace") {
  if (!results?.length) return "";
  return results.map((a) => `
    <tr>
      <td style="padding:4px 12px 4px 32px;color:#94a3b8;font-size:12px">${type}</td>
      <td style="padding:4px 8px">${statusBadge(a.status)}</td>
      <td style="padding:4px 8px;font-size:12px;color:#cbd5e1;font-family:monospace">${a.message}</td>
    </tr>`).join("");
}

export function toHtml(reports: CollectionRunReport[]): string {
  const totalPassed  = reports.reduce((s, r) => s + r.passed,  0);
  const totalFailed  = reports.reduce((s, r) => s + r.failed,  0);
  const totalErrors  = reports.reduce((s, r) => s + r.errors,  0);
  const totalRequests = totalPassed + totalFailed + totalErrors;
  const totalDuration = reports.reduce((s, r) => s + r.duration, 0);
  const allPassed    = totalFailed === 0 && totalErrors === 0;
  const generatedAt  = new Date().toLocaleString();

  const collectionsHtml = reports.map((report) => {
    const rows = report.results.map((req) => `
      <tr>
        <td style="padding:8px 12px">
          <span style="font-size:11px;font-weight:700;color:${req.method === "GET" ? "#22c55e" : req.method === "POST" ? "#3b82f6" : req.method === "DELETE" ? "#ef4444" : "#94a3b8"}">${req.method}</span>
        </td>
        <td style="padding:8px 12px;font-weight:500;color:#e2e8f0">${req.requestName}</td>
        <td style="padding:8px 12px">${statusBadge(req.status)}</td>
        <td style="padding:8px 12px;color:#64748b;font-family:monospace;font-size:12px">${req.httpStatus ?? "–"}</td>
        <td style="padding:8px 12px;color:#64748b;font-size:12px">${req.duration ?? 0}ms</td>
        <td style="padding:8px 12px;color:#64748b;font-family:monospace;font-size:11px;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${req.url}">${req.url}</td>
      </tr>
      ${assertionRows(req.responseAssertionResults, "Response")}
      ${assertionRows(req.traceAssertionResults as RequestRunResult["responseAssertionResults"], "Trace")}
      ${req.error ? `<tr><td colspan="6" style="padding:4px 12px 8px 32px;color:#ef4444;font-size:12px;font-family:monospace">${req.error}</td></tr>` : ""}
    `).join("");

    return `
      <div style="margin-bottom:24px;background:#1e2130;border-radius:8px;overflow:hidden;border:1px solid #2a2d3e">
        <div style="padding:12px 16px;background:#252838;display:flex;align-items:center;gap:12px">
          <span style="font-size:16px;font-weight:700;color:#e2e8f0">${report.collectionName}</span>
          <span style="color:#64748b;font-size:13px">${report.passed + report.failed + report.errors} requests · ${report.duration}ms</span>
          <span style="margin-left:auto;display:flex;gap:8px">
            ${report.passed ? `<span style="color:#22c55e;font-size:13px">✓ ${report.passed} passed</span>` : ""}
            ${report.failed ? `<span style="color:#ef4444;font-size:13px">✗ ${report.failed} failed</span>` : ""}
            ${report.errors ? `<span style="color:#f59e0b;font-size:13px">⚠ ${report.errors} errors</span>` : ""}
          </span>
        </div>
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr style="background:#1a1d2e">
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">Method</th>
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">Name</th>
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">Status</th>
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">HTTP</th>
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">Duration</th>
              <th style="padding:8px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em">URL</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TraceFlow Test Report</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0c0e16; color: #e2e8f0; padding: 32px; }
  </style>
</head>
<body>
  <div style="max-width:1100px;margin:0 auto">
    <!-- Header -->
    <div style="display:flex;align-items:center;gap:16px;margin-bottom:32px">
      <div style="width:40px;height:40px;background:#7c3aed;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;color:white">TF</div>
      <div>
        <h1 style="font-size:22px;font-weight:700;color:#e2e8f0">TraceFlow Test Report</h1>
        <p style="color:#64748b;font-size:13px">${generatedAt}</p>
      </div>
      <div style="margin-left:auto">
        <span style="padding:6px 16px;border-radius:6px;font-weight:700;font-size:14px;background:${allPassed ? "#22c55e20" : "#ef444420"};color:${allPassed ? "#22c55e" : "#ef4444"}">
          ${allPassed ? "✓ ALL PASSED" : "✗ FAILED"}
        </span>
      </div>
    </div>

    <!-- Summary cards -->
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:32px">
      ${[
        { label: "Total",    value: totalRequests, color: "#94a3b8" },
        { label: "Passed",   value: totalPassed,   color: "#22c55e" },
        { label: "Failed",   value: totalFailed,   color: "#ef4444" },
        { label: "Duration", value: `${totalDuration}ms`, color: "#7c3aed" },
      ].map(({ label, value, color }) => `
        <div style="background:#1e2130;border:1px solid #2a2d3e;border-radius:8px;padding:16px">
          <p style="color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px">${label}</p>
          <p style="font-size:28px;font-weight:700;color:${color}">${value}</p>
        </div>`).join("")}
    </div>

    <!-- Collections -->
    ${collectionsHtml}

    <p style="text-align:center;color:#334155;font-size:12px;margin-top:24px">Generated by TraceFlow CLI</p>
  </div>
</body>
</html>`;
}

// ── Save to file ───────────────────────────────────────────────────────────────

export async function saveReport(
  reports: CollectionRunReport[],
  format: "json" | "html",
  outputPath: string,
): Promise<void> {
  const content = format === "html" ? toHtml(reports) : toJson(reports);
  await writeFile(outputPath, content, "utf-8");
  console.log(`  ${c.gray}Report saved → ${outputPath}${c.reset}`);
}
