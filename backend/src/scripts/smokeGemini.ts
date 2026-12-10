// Quick manual check that the key, model names and embedding size all work together.
// Run inside the container: docker compose exec backend node dist/scripts/smokeGemini.js
import { embedTexts, generateText } from "../gemini.js";

const vectors = await embedTexts(["hello world", "bonjour le monde"], "document");
console.log(`embeddings: ${vectors.length} vectors of ${vectors[0].length} numbers`);

const { text, model } = await generateText({
  system: "You answer in one word.",
  prompt: "Reply with exactly one word: ready",
});
console.log(`chat model used: ${model} | reply: ${text.trim()}`);
