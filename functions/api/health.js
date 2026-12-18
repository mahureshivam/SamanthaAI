
export async function onRequestGet({ env }) {
  const names = Object.keys(env || {})
    .filter(k => /SAMANTHA|GEMINI|OPENAI/i.test(k))
    .sort();

  return Response.json({
    app: "Samantha AI Ultimate",
    version: "2.1.0",
    api: "online",
    samAccessBindingExists: Object.prototype.hasOwnProperty.call(
      env || {},
      "SAMANTHA_ACCESS_CODE"
    ),
    samAccessConfigured: Boolean(env?.SAMANTHA_ACCESS_CODE),
    providerBindings: names
  });
}
