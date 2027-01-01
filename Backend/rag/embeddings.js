import { Embeddings } from "@langchain/core/embeddings";
import { fileURLToPath } from "node:url";

export const modelName = "Xenova/all-MiniLM-L6-v2";
export const indexVersion = modelName + ":q8:mean:v1";
let extractor;

async function loadModel() {
  const { pipeline, env } = await import("@huggingface/transformers");
  const dir = fileURLToPath(new URL("../.models/", import.meta.url));
  env.cacheDir = dir;
  env.localModelPath = dir;
  return pipeline("feature-extraction", modelName, {
    dtype: "q8", device: "cpu", session_options: { intraOpNumThreads: 2 }
  });
}

class MiniLMEmbeddings extends Embeddings {
  constructor() { super({ maxConcurrency: 1 }); }

  async embedDocuments(texts) {
    if (!texts.length) return [];
    extractor ??= loadModel().catch(error => { extractor = undefined; throw error; });
    const model = await extractor;
    const result = [];
    for (let i = 0; i < texts.length; i += 12) {
      const output = await model(texts.slice(i, i + 12), { pooling: "mean", normalize: true });
      result.push(...output.tolist());
    }
    if (result.some(v => v.length !== 384 || !v.every(Number.isFinite))) {
      throw new Error("Unexpected embedding shape.");
    }
    return result;
  }

  async embedQuery(text) { return (await this.embedDocuments([text]))[0]; }
}
export const embeddings = new MiniLMEmbeddings();
