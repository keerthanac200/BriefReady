import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import {
  buildAnalysisResponseJsonSchema,
  buildGeminiResponseJsonSchema,
  GeminiClient,
  type GenAIModelsAdapter,
} from "../src/client/geminiClient";
import { ModelMessyChatExtractionSchema } from "../src/schemas/messyChatSchema";
import { ModelBriefComparisonSchema } from "../src/schemas/versionComparisonSchema";
import type { ResolvedGeminiConfig } from "../src/config/geminiConfig";
import {
  AIConfigurationError,
  AIProviderError,
  AIProviderRateLimitError,
  AIProviderTimeoutError,
  AIStructuredOutputError,
} from "../src/utils/errors";
import { CLEAR_MODEL_RESPONSE } from "./fixtures/sampleRequests";

const BASE_CONFIG: ResolvedGeminiConfig = {
  apiKey: "AIzaSyFakeTestKeyForUnitTestsOnly123456",
  model: "gemini-3.5-flash-lite",
  timeoutMs: 5_000,
  maxRetries: 2,
  temperature: 0.1,
  maxTokens: 4096,
};

const noSleep = async () => {};

describe("buildAnalysisResponseJsonSchema", () => {
  it("strips unsupported JSON Schema keywords ($schema, minLength) and emits root object", () => {
    const schema = buildAnalysisResponseJsonSchema();
    const serialized = JSON.stringify(schema);

    expect(schema.type).toBe("object");
    expect(schema.$schema).toBeUndefined();
    expect(serialized).not.toContain('"minLength"');
    expect(serialized).not.toContain('"maxLength"');
  });

  it("builds Gemini-compatible JSON schemas for Round 3 Messy Chat and Version Comparison workflows", () => {
    const chatSchema = buildGeminiResponseJsonSchema(ModelMessyChatExtractionSchema);
    const cmpSchema = buildGeminiResponseJsonSchema(ModelBriefComparisonSchema);

    expect(chatSchema.type).toBe("object");
    expect(cmpSchema.type).toBe("object");
    expect(JSON.stringify(chatSchema)).not.toContain('"minLength"');
    expect(JSON.stringify(cmpSchema)).not.toContain('"minLength"');
  });
});

describe("GeminiClient", () => {
  it("parses valid structured JSON and extracts tokenUsage metadata", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => ({
        text: JSON.stringify(CLEAR_MODEL_RESPONSE),
        usageMetadata: {
          promptTokenCount: 410,
          candidatesTokenCount: 620,
          thoughtsTokenCount: 50,
          totalTokenCount: 1080,
        },
      })),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    const result = await client.generateStructuredAnalysis({
      systemPrompt: "system",
      userPrompt: "user",
    });

    expect(result.payload).toEqual(CLEAR_MODEL_RESPONSE);
    expect(result.tokenUsage).toEqual({
      promptTokens: 410,
      outputTokens: 620,
      thoughtsTokens: 50,
      totalTokens: 1080,
    });
  });

  it("throws AIStructuredOutputError on malformed JSON without retrying", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => ({
        text: "{not valid json",
      })),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    await expect(
      client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      })
    ).rejects.toBeInstanceOf(AIStructuredOutputError);

    expect(adapter.generateContent).toHaveBeenCalledTimes(1);
  });

  it("throws AIStructuredOutputError on empty response text", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => ({ text: "   " })),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    await expect(
      client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      })
    ).rejects.toBeInstanceOf(AIStructuredOutputError);
  });

  it("retries bounded times on 503 transient API errors and succeeds when a retry recovers", async () => {
    let calls = 0;
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          throw new ApiError({ status: 503, message: "Service unavailable" });
        }
        return { text: JSON.stringify(CLEAR_MODEL_RESPONSE) };
      }),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    const result = await client.generateStructuredAnalysis({
      systemPrompt: "system",
      userPrompt: "user",
    });

    expect(result.payload).toEqual(CLEAR_MODEL_RESPONSE);
    expect(adapter.generateContent).toHaveBeenCalledTimes(2);
  });

  it("retries up to maxRetries on 429 rate limit and then throws AIProviderRateLimitError", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => {
        throw new ApiError({ status: 429, message: "Resource exhausted" });
      }),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    await expect(
      client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      })
    ).rejects.toBeInstanceOf(AIProviderRateLimitError);

    // 1 initial attempt + 2 retries = 3 total calls
    expect(adapter.generateContent).toHaveBeenCalledTimes(3);
  });

  it("does not retry 401/403 authentication errors and maps them to AIConfigurationError", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => {
        throw new ApiError({
          status: 403,
          message: `API key not valid: ${BASE_CONFIG.apiKey}`,
        });
      }),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    let caught: unknown;
    try {
      await client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AIConfigurationError);
    expect((caught as Error).message).not.toContain(BASE_CONFIG.apiKey);
    expect(adapter.generateContent).toHaveBeenCalledTimes(1);
  });

  it("retries bounded times on timeout/AbortError and throws AIProviderTimeoutError", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    await expect(
      client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      })
    ).rejects.toBeInstanceOf(AIProviderTimeoutError);

    expect(adapter.generateContent).toHaveBeenCalledTimes(3);
  });

  it("redacts any leaked Gemini API key in non-retryable 400 API error messages", async () => {
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => {
        throw new ApiError({
          status: 400,
          message: `Bad request with key=${BASE_CONFIG.apiKey}`,
        });
      }),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    let caught: unknown;
    try {
      await client.generateStructuredAnalysis({
        systemPrompt: "system",
        userPrompt: "user",
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AIProviderError);
    expect((caught as Error).message).not.toContain(BASE_CONFIG.apiKey);
    expect((caught as Error).message).toContain("[REDACTED_API_KEY]");
  });

  it("forwards custom responseJsonSchema when specified for Round 3 workflows", async () => {
    const customSchema = buildGeminiResponseJsonSchema(ModelMessyChatExtractionSchema);
    const adapter: GenAIModelsAdapter = {
      generateContent: vi.fn(async () => ({
        text: JSON.stringify({ ok: true }),
      })),
    };

    const client = new GeminiClient(BASE_CONFIG, {
      modelsAdapter: adapter,
      sleepFn: noSleep,
    });

    await client.generateStructuredAnalysis({
      systemPrompt: "system",
      userPrompt: "user",
      responseJsonSchema: customSchema,
    });

    expect(adapter.generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          responseJsonSchema: customSchema,
        }),
      })
    );
  });
});
