import type { z } from "zod";
import type {
  AgentReport,
  AuditPillar,
  AuditTarget,
  ToolExecutionCheck,
} from "./schemas.js";

export interface LLMCapabilities {
  vision: boolean;
  structuredOutput: boolean;
  local: boolean;
}

export interface LLMImageInput {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  base64Data: string;
}

export interface LLMGenerateRequest {
  systemPrompt?: string;
  prompt: string;
  images?: LLMImageInput[];
  temperature?: number;
}

export interface LLMProvider {
  readonly id: string;
  readonly model: string;
  readonly capabilities: LLMCapabilities;

  generateText(request: LLMGenerateRequest): Promise<string>;
  generateStructured<T>(
    request: LLMGenerateRequest,
    schema: z.ZodType<T>,
  ): Promise<T>;
}

export interface ToolRunnerResult<TRaw = unknown> {
  runnerId: string;
  pillar: AuditPillar;
  toolsExecuted: string[];
  toolChecks: ToolExecutionCheck[];
  rawOutput: TRaw;
  metrics: Record<string, number | string | boolean>;
  durationMs: number;
  warnings: string[];
}

export interface ToolRunner<TRaw = unknown> {
  readonly id: string;
  readonly pillar: AuditPillar;
  supports(target: AuditTarget): boolean;
  run(target: AuditTarget): Promise<ToolRunnerResult<TRaw>>;
}

export interface AgentContext {
  target: AuditTarget;
  llm?: LLMProvider;
}

export interface AuditAgent {
  readonly id: string;
  readonly pillar: AuditPillar;
  supports(target: AuditTarget): boolean;
  run(context: AgentContext): Promise<AgentReport>;
}
