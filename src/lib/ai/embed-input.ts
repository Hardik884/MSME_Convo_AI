/**
 * gemini-embedding-001 takes a taskType field; gemini-embedding-2 takes the task as a text prefix
 * instead (it rejects taskType). Queries and stored passages must keep using the same format.
 */
export function embedInput(embedModel: string, text: string, taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  if (embedModel.startsWith("gemini-embedding-00")) return { content: { parts: [{ text }] }, taskType };
  const prefixed = taskType === "RETRIEVAL_QUERY" ? `task: search result | query: ${text}` : `title: none | text: ${text}`;
  return { content: { parts: [{ text: prefixed }] } };
}
