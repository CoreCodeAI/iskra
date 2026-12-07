import { buildLlmsTxt } from "@/i18n/llms";

export function GET() {
  return new Response(buildLlmsTxt(true), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
