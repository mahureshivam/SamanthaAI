
export async function onRequestGet({ env }) {
  return new Response(
    JSON.stringify({
      success: true,
      assistant: "Samantha AI",
      status: "online",
      providerConfigured: Boolean(
        env.GEMINI_API_KEY || env.OPENAI_API_KEY
      ),
      version: "3.0"
    }),
    {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    }
  );
}
