import type { z } from "zod";
import type {
  LLMCapabilities,
  LLMGenerateRequest,
  LLMProvider,
} from "@quatis/core";

export interface OllamaProviderOptions {
  baseUrl?: string;
  model?: string;
  supportsVision?: boolean;
}

/**
 * Provedor preparado para LLMs locais via Ollama (Estágio 2).
 * Permite rodar auditorias 100% offline e sem custo de tokens.
 */
export class OllamaProvider implements LLMProvider {
  readonly id = "ollama";
  readonly model: string;
  readonly capabilities: LLMCapabilities;
  private readonly baseUrl: string;

  constructor(options: OllamaProviderOptions = {}) {
    this.baseUrl = options.baseUrl ?? process.env.OLLAMA_BASE_URL ?? "http://localhost:11434";
    this.model = options.model ?? "qwen2.5-coder:14b";
    this.capabilities = {
      vision: options.supportsVision ?? false,
      structuredOutput: true,
      local: true,
    };
  }

  async generateText(request: LLMGenerateRequest): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        system: request.systemPrompt,
        prompt: request.prompt,
        images: this.capabilities.vision
          ? request.images?.map((i) => i.base64Data)
          : undefined,
        stream: false,
        options: { temperature: request.temperature ?? 0.2 },
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama respondeu com erro HTTP ${res.status}`);
    }
    const data = (await res.json()) as { response?: string };
    return data.response ?? "";
  }

  async generateStructured<T>(
    request: LLMGenerateRequest,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const text = await this.generateText({
      ...request,
      prompt: `${request.prompt}\n\nResponda EXCLUSIVAMENTE com um JSON válido.`,
    });
    const parsed = JSON.parse(text);
    return schema.parse(parsed);
  }
}
