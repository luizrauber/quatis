import type { ToolRunner } from "@quatis/core";
import { CodeQualityRunner } from "./code-quality.js";
import { PerfDevToolsRunner } from "./perf-devtools.js";
import { SecurityRunner } from "./security.js";
import { UxRunner } from "./ux.js";

export * from "./auth-session.js";
export * from "./code-quality.js";
export * from "./security.js";
export * from "./perf-devtools.js";
export * from "./ux.js";
export * from "./audit.js";

export function createWebRunners(): ToolRunner[] {
  return [
    new CodeQualityRunner(),
    new SecurityRunner(),
    new PerfDevToolsRunner(),
    new UxRunner(),
  ];
}
