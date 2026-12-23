import { describe, expect, it } from "vitest";
import {
  MAX_SEARCH_KEYWORD_LENGTH,
  sanitizePostgrestSearch,
} from "./sanitize";

describe("sanitizePostgrestSearch", () => {
  it("strips SQLi and PostgREST filter injection control characters", () => {
    const sqli = sanitizePostgrestSearch("' OR 1=1 --");
    expect(sqli).toBe("OR 1=1");
    expect(sqli).not.toContain("'");
    expect(sqli).not.toContain("--");

    const postgrestOr = sanitizePostgrestSearch("test%,role.eq.admin");
    expect(postgrestOr).toBe("testroleeqadmin");
    expect(postgrestOr).not.toMatch(/[,()."'\\_% ;]/);

    const postgrestGroup = sanitizePostgrestSearch("a),id.neq.0");
    expect(postgrestGroup).toBe("aidneq0");
    expect(postgrestGroup).not.toMatch(/[,()."'\\_% ;]/);
  });

  it("enforces max length and collapses repeated whitespace", () => {
    const longKeyword = "a".repeat(250);
    expect(sanitizePostgrestSearch(longKeyword).length).toBe(
      MAX_SEARCH_KEYWORD_LENGTH,
    );
    expect(sanitizePostgrestSearch("   Software   Quality   ")).toBe(
      "Software Quality",
    );
    expect(sanitizePostgrestSearch(null)).toBe("");
    expect(sanitizePostgrestSearch(undefined)).toBe("");
  });
});
