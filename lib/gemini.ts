/**
 * @deprecated Gemini-specific entry point kept for backward compatibility.
 * All AI routes now use the provider-agnostic `lib/ai-provider.ts`; Gemini is
 * one selectable provider (explicit `AI_PROVIDER=gemini` or a configured
 * `GEMINI_API_KEY`). New code should import from `@/lib/ai-provider`.
 */
export { generateJson, generateText } from './ai-provider';
