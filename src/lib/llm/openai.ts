import { z } from "zod";
import { GenerationError } from "../generate/input";
import { parseModelJson, record, type CompletionRequest, type LlmProvider } from "./types";

export const openai: LlmProvider = {
  name: "openai",
  async complete(request: CompletionRequest) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new GenerationError("The OpenAI provider needs an API key.");
    const model = request.researchQueries
      ? process.env.OPENAI_EXTRACT_MODEL || "gpt-6.1-terra"
      : process.env.OPENAI_MODEL || "gpt-6.2-sol";
    const schema = z.toJSONSchema(request.schema, { target: "draft-7", io: "input" });
    delete schema.$schema;

    const send = (format: object) => fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: request.signal,
      body: JSON.stringify({
        model,
        store: false,
        input: request.prompt,
        ...(request.researchQueries ? { tools: [{ type: "web_search" }] } : {}),
        text: { format },
      }),
    });

    let response = await send({ type: "json_schema", name: "runway", strict: false, schema });
    if (response.status === 400) {
      await response.body?.cancel();
      response = await send({ type: "json_object" });
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new GenerationError(`OpenAI failed with HTTP ${response.status}.`, response.status >= 429);
    }
    const result = record(await response.json());
    const items: unknown[] = Array.isArray(result.output) ? result.output : [];
    const messages = items.flatMap((item) => {
      const { content } = record(item);
      return Array.isArray(content) ? content.map(record) : [];
    });
    const output = messages.filter((part) => part.type === "output_text").map((part) => part.text).join("");
    return { value: parseModelJson(output), model: typeof result.model === "string" ? result.model : model };
  },
};
