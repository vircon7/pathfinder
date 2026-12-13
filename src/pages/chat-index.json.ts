import type { APIRoute } from "astro";
import { buildKnowledgeIndex } from "../lib/chatKnowledge";

export const GET: APIRoute = () => {
  const payload = buildKnowledgeIndex();
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
};
