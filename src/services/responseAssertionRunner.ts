import { ResponseAssertion, ResponseAssertionResult, ResponseData, AssertionOperator } from "../types";

function resolveJsonPath(body: string, path: string): string | undefined {
  try {
    let obj = JSON.parse(body);
    for (const part of path.split(".")) {
      if (obj === null || obj === undefined) return undefined;
      const arrMatch = part.match(/^(\w+)\[(\d+)\]$/);
      if (arrMatch) {
        obj = (obj as Record<string, unknown[]>)[arrMatch[1]]?.[parseInt(arrMatch[2])];
      } else {
        obj = (obj as Record<string, unknown>)[part];
      }
    }
    if (obj === undefined || obj === null) return undefined;
    return String(obj);
  } catch {
    return undefined;
  }
}

function getActual(response: ResponseData, source: string, property: string): string | undefined {
  switch (source) {
    case "status":     return String(response.status);
    case "statusText": return response.statusText;
    case "duration":   return String(response.duration);
    case "size":       return String(Math.round(response.size));
    case "header": {
      const key = property.toLowerCase();
      const entry = Object.entries(response.headers).find(([k]) => k.toLowerCase() === key);
      return entry ? entry[1] : undefined;
    }
    case "body":
      return property ? resolveJsonPath(response.body, property) : response.body;
    default:
      return undefined;
  }
}

function compare(actual: string | undefined, operator: AssertionOperator, expected: string): boolean {
  if (operator === "exists")     return actual !== undefined;
  if (operator === "not-exists") return actual === undefined;
  if (actual === undefined)      return false;

  const num = parseFloat(actual);
  const expNum = parseFloat(expected);

  switch (operator) {
    case "==":          return actual === expected || (!isNaN(num) && !isNaN(expNum) && num === expNum);
    case "!=":          return actual !== expected;
    case "<":           return !isNaN(num) && !isNaN(expNum) && num < expNum;
    case ">":           return !isNaN(num) && !isNaN(expNum) && num > expNum;
    case "<=":          return !isNaN(num) && !isNaN(expNum) && num <= expNum;
    case ">=":          return !isNaN(num) && !isNaN(expNum) && num >= expNum;
    case "contains":    return actual.toLowerCase().includes(expected.toLowerCase());
    case "not-contains":return !actual.toLowerCase().includes(expected.toLowerCase());
    default:            return false;
  }
}

function label(source: string, property: string): string {
  if (source === "header") return `header[${property}]`;
  if (source === "body" && property) return `body.${property}`;
  return source;
}

export function runResponseAssertions(
  assertions: ResponseAssertion[],
  response: ResponseData,
): ResponseAssertionResult[] {
  return assertions.map((a) => {
    if (!a.enabled) {
      return { assertionId: a.id, status: "skip", message: "Disabled", actual: "" };
    }

    const actual = getActual(response, a.source, a.property);
    const ok = compare(actual, a.operator, a.expected);
    const lbl = label(a.source, a.property);

    if (ok) {
      return {
        assertionId: a.id,
        status: "pass",
        message: `${lbl} = ${actual ?? "(exists)"}`,
        actual: actual ?? "",
      };
    }

    return {
      assertionId: a.id,
      status: "fail",
      message: `${lbl} ${a.operator} "${a.expected}" — got "${actual ?? "undefined"}"`,
      actual: actual ?? "",
    };
  });
}
