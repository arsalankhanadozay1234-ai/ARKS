import { GoogleGenAI } from '@google/genai';
import type { CitationItem } from '../db/schema.ts';
import type { TwinContextPacket } from './memoryContext.ts';

// =============================================================================
// Engine 5: AI Orchestration Engine
// - Exclusively server-side @google/genai client with Interactions API
// - Uses gemini-helium for Twin dialogue & reflection synthesis
// - Never exposes GEMINI_API_KEY to the browser; never mocks errors
// =============================================================================

let sharedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAi;
}

export const TWIN_MODEL = 'gemini-helium';

function buildSystemInstruction(context: TwinContextPacket): string {
  return [
    `You are "${context.twinName}", the user's private Personal AI & Digital Twin inside the ARKS continuity ecosystem.`,
    `Your role is to reflect the user's own documented values, memories, and patterns faithfully—helping them think, remember, plan, and reflect.`,
    `STRICT BOUNDARIES:`,
    `- ${context.boundaryRules}`,
    `- Never claim facts about the user that are not supported by the archive context below; if the archive lacks details, say so clearly and invite the user to record a memory.`,
    `- Do not store or request DNA / genomic sequences.`,
    `- Do not give medical diagnoses or prescriptions; treat biometric and clinical trends strictly as reflective observations.`,
    `- Write in clear, calm, thoughtful prose without mechanical jargon.`,
    ``,
    `=== CONSENTED PERSONA PROFILE ===`,
    context.personaBlock,
    ``,
    `=== CONSENTED MEMORIES & REFLECTIONS (CITE BY TITLE WHEN RELEVANT) ===`,
    context.memoryBlock,
    ``,
    `=== CONSENTED RECENT HEALTH CONTEXT (NON-GENETIC) ===`,
    context.healthBlock,
  ].join('\n');
}

export async function streamTwinReply(params: {
  prompt: string;
  context: TwinContextPacket;
  previousInteractionId?: string | null;
  priorHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
  onDelta: (textChunk: string) => void;
}): Promise<{ fullText: string; interactionId: string | null; citations: CitationItem[] }> {
  const ai = getAiClient();
  const systemInstruction = buildSystemInstruction(params.context);

  const runStream = async (usePreviousId: string | null | undefined) => {
    if (usePreviousId) {
      return ai.interactions.create({
        model: TWIN_MODEL,
        input: params.prompt,
        previous_interaction_id: usePreviousId,
        system_instruction: systemInstruction,
        stream: true,
      });
    }

    const formattedHistory = params.priorHistory.slice(-10).map((turn) => ({
      type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: turn.content }],
    }));

    return ai.interactions.create({
      model: TWIN_MODEL,
      input:
        formattedHistory.length > 0
          ? [
              ...formattedHistory,
              { type: 'user_input' as const, content: [{ type: 'text' as const, text: params.prompt }] },
            ]
          : params.prompt,
      system_instruction: systemInstruction,
      stream: true,
    });
  };

  let stream;
  try {
    stream = await runStream(params.previousInteractionId);
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (params.previousInteractionId && (status === 400 || status === 404)) {
      stream = await runStream(null);
    } else {
      throw err;
    }
  }

  let fullText = '';
  let nextInteractionId: string | null = null;

  for await (const event of stream) {
    if (
      (event.event_type === 'interaction.created' || event.event_type === 'interaction.completed') &&
      event.interaction?.id
    ) {
      nextInteractionId = event.interaction.id;
    } else if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
      fullText += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  return {
    fullText: fullText.trim(),
    interactionId: nextInteractionId,
    citations: params.context.citations,
  };
}

export async function synthesizeReflection(params: {
  prompt: string;
  entryText: string;
  context: TwinContextPacket;
}): Promise<string> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: TWIN_MODEL,
    store: false,
    system_instruction: [
      `You are writing a calm, concise archival reflection digest (3–5 sentences) inside the user's private ARKS journal.`,
      `Ground observations in the user's own entry and consented values below. Never invent facts, never give medical diagnoses, and end with one thoughtful follow-up question for future journaling.`,
      ``,
      `Persona Values: ${params.context.personaBlock}`,
    ].join('\n'),
    input: `Prompt: ${params.prompt}\n\nJournal Entry:\n${params.entryText}`,
  });

  return interaction.output_text?.trim() || 'Unable to generate synthesis for this entry.';
}
