export async function onRequestGet({env}){
 return Response.json({
  app:"Samantha AI Ultimate",
  version:"2.1.0",
  api:"online",
  providers:{openai:Boolean(env.OPENAI_API_KEY),gemini:Boolean(env.GEMINI_API_KEY)},
  accessControlConfigured:Boolean(env.SAMANTHA_ACCESS_ACODE),
  capabilities:{
   chat:true,hybridFallback:true,providerRetry:true,providerStatus:true,localBrowserMemory:true,taskPlanning:true,
   voiceBrowser:true,textAttachments:true,imageUnderstandingEndpoint:true,
   chatExport:true,pwa:true,androidCapacitorScaffold:true
  },
  limitations:["Offline mode is rule-based; no on-device LLM is bundled.","Memory is stored locally in this browser only.","No autonomous external actions or native Android controls are enabled."]
 });
}
