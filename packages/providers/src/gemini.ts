import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import type {
  LLMCapabilities,
  LLMGenerateRequest,
  LLMProvider,
} from "@quatis/core";

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
}

export class GeminiProvider implements LLMProvider {
  readonly id = "gemini";
  readonly model: string;
  readonly capabilities: LLMCapabilities = {
    vision: true,
    structuredOutput: true,
    local: false,
  };

  private readonly client: GoogleGenAI;

  constructor(options: GeminiProviderOptions = {}) {
    const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        "GEMINI_API_KEY não configurada. Defina a variável de ambiente ou passe apiKey nas opções.",
      );
    }
    this.model = options.model ?? "gemini-2.5-flash";
    this.client = new GoogleGenAI({ apiKey });
  }

  private buildParts(request: LLMGenerateRequest) {
    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: request.prompt }];

    if (request.images?.length) {
      for (const img of request.images) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64Data,
          },
        });
      }
    }
    return parts;
  }

  async generateText(request: LLMGenerateRequest): Promise<string> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: "user", parts: this.buildParts(request) }],
      config: {
        systemInstruction: request.systemPrompt,
        temperature: request.temperature ?? 0.2,
      },
    });

    return response.text ?? "";
  }

  async generateStructured<T>(
    request: LLMGenerateRequest,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: "user", parts: this.buildParts(request) }],
      config: {
        systemInstruction: request.systemPrompt,
        temperature: request.temperature ?? 0.1,
        responseMimeType: "application/json",
      },
    });

    const rawText = response.text ?? "{}";
    const parsed = JSON.parse(rawText);
    return schema.parse(parsed);
  }
}
