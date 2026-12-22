import { EMBEDDING_DIM, LOCAL_EMBEDDING_MODEL, localEmbedding } from "@/domain/text";
import { db } from "../db";
import { openAiFetch } from "./provider";

const external = () => process.env.EMBEDDING_PROVIDER === "openai" && !!process.env.OPENAI_API_KEY;
export const embeddingModel = () => (external() ? process.env.EMBEDDING_MODEL || "text-embedding-3-small" : LOCAL_EMBEDDING_MODEL);

/** Vectors from different models are not comparable, so the model name is stored and filtered on. */
export async function embed(text: string, allowExternal = true): Promise<{ vector: string; model: string }> {
  if (external() && allowExternal) {
    try {
      const r = await openAiFetch("/embeddings", { model: embeddingModel(), input: text.slice(0, 24000), dimensions: EMBEDDING_DIM });
      return { vector: JSON.stringify(r.data[0].embedding), model: embeddingModel() };
    } catch (e) {
      console.error("[embeddings]", (e as Error).message);
    }
  }
  return { vector: JSON.stringify(localEmbedding(text)), model: LOCAL_EMBEDDING_MODEL };
}

export async function embedJob(id: string, text: string) {
  const e = await embed(text);
  await db.$executeRaw`UPDATE "Job" SET "embedding" = ${e.vector}::vector, "embeddingModel" = ${e.model}, "searchText" = ${text} WHERE "id" = ${id}`;
}
export async function embedProfile(id: string, text: string, consent: boolean) {
  const e = await embed(text, consent);
  await db.$executeRaw`UPDATE "CandidateProfile" SET "embedding" = ${e.vector}::vector, "embeddingModel" = ${e.model}, "searchText" = ${text} WHERE "id" = ${id}`;
}
