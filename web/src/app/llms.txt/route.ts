import { buildLlmsTxt } from "@/i18n/llms";

export function GET() {
  return new Response(buildLlmsTxt(false), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
