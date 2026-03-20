import { TraceAssertion, AssertionResult, Trace, TraceSpan } from "../types";

function getSpanValue(span: TraceSpan, property: string): string | number | undefined {
  if (property === "duration") return span.durationMs;
  if (property === "status") return span.hasError ? "error" : "ok";
  if (property === "span.name") return span.name;
  if (property === "service.name") return span.serviceName;
  if (property === "depth") return span.depth;
  // Attribute lookup
  const attr = span.attributes?.find((a) => a.key === property);
  if (!attr) return undefined;
  const v = attr.value;
  return v.stringValue ?? v.intValue ?? v.doubleValue ?? (v.boolValue !== undefined ? String(v.boolValue) : undefined);
}

// ── Span Selector Language ─────────────────────────────────────────────────────
// Supports:
//   ""                        → all spans
//   "db"                      → name or serviceName contains "db"
//   span[attr="value"]        → attribute equals value
//   span[attr~="value"]       → attribute contains value
//   span[name="db.query"]     → name equals
//   span[status="error"]      → status equals
export function matchesSpanSelector(span: TraceSpan, selector: string): boolean {
  if (!selector.trim()) return true;

  // CSS-like: span[key="val"] or span[key~="val"]
  const attrRe = /^span\[([^\]~=\s]+)\s*([~]?=)\s*"([^"]*)"\s*\]$/;
  const m = selector.trim().match(attrRe);
  if (m) {
    const [, key, op, val] = m;
    const actual = key === "name" ? span.name
      : key === "status" ? (span.hasError ? "error" : "ok")
      : key === "service.name" ? span.serviceName
      : String(getSpanValue(span, key) ?? "");
    if (actual === undefined) return false;
    return op === "~=" ? actual.toLowerCase().includes(val.toLowerCase()) : actual === val;
  }

  // Plain text: contains match on name or serviceName
  const lower = selector.toLowerCase();
  return span.name.toLowerCase().includes(lower) || span.serviceName.toLowerCase().includes(lower);
}

function compare(actual: string | number | undefined, operator: TraceAssertion["operator"], expected: string): boolean {
  if (operator === "exists") return actual !== undefined;
  if (operator === "not-exists") return actual === undefined;
  if (actual === undefined) return false;

  const a = String(actual);
  const num = parseFloat(a);
  const expNum = parseFloat(expected);

  switch (operator) {
    case "==": return a === expected || (!isNaN(num) && !isNaN(expNum) && num === expNum);
    case "!=": return a !== expected;
    case "<":  return !isNaN(num) && !isNaN(expNum) && num < expNum;
    case ">":  return !isNaN(num) && !isNaN(expNum) && num > expNum;
    case "<=": return !isNaN(num) && !isNaN(expNum) && num <= expNum;
    case ">=": return !isNaN(num) && !isNaN(expNum) && num >= expNum;
    case "contains": return a.toLowerCase().includes(expected.toLowerCase());
    case "not-contains": return !a.toLowerCase().includes(expected.toLowerCase());
    default: return false;
  }
}

export function runAssertions(assertions: TraceAssertion[], traces: Trace[]): AssertionResult[] {
  if (traces.length === 0) {
    return assertions.map((a) => ({
      assertionId: a.id,
      status: "skip",
      message: "No traces received yet",
      matchedSpans: 0,
    }));
  }

  // Use most recent trace
  const trace = traces[0];
  const allSpans = trace.spans;

  return assertions.map((assertion) => {
    if (!assertion.enabled) {
      return { assertionId: assertion.id, status: "skip", message: "Disabled", matchedSpans: 0 };
    }

    // Filter spans by spanFilter (supports plain text and span[attr="value"] selector)
    const spans = assertion.spanFilter
      ? allSpans.filter((s) => matchesSpanSelector(s, assertion.spanFilter))
      : allSpans;

    if (spans.length === 0) {
      return {
        assertionId: assertion.id,
        status: "fail",
        message: `No spans matching "${assertion.spanFilter}"`,
        matchedSpans: 0,
      };
    }

    const failures: string[] = [];
    let passed = 0;

    for (const span of spans) {
      const actual = getSpanValue(span, assertion.property);
      const ok = compare(actual, assertion.operator, assertion.expected);
      if (ok) {
        passed++;
      } else {
        failures.push(`[${span.name}] ${assertion.property} = ${actual ?? "undefined"}`);
      }
    }

    if (failures.length === 0) {
      return {
        assertionId: assertion.id,
        status: "pass",
        message: `${passed}/${spans.length} span(s) passed`,
        matchedSpans: spans.length,
      };
    }

    return {
      assertionId: assertion.id,
      status: "fail",
      message: `${passed}/${spans.length} passed · Failed: ${failures.slice(0, 2).join(", ")}${failures.length > 2 ? ` +${failures.length - 2} more` : ""}`,
      matchedSpans: spans.length,
    };
  });
}
