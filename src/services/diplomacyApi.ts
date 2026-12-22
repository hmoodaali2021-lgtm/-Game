import {
  buildCompactDiplomaticContext,
  generateLocalDiplomaticReply,
  type DiplomaticAIResponse,
} from '../engine/localDiplomacy';
import type { ChatChannel, DiplomaticRepresentative, GameState, Treaty } from '../types/game';

export async function requestDiplomaticReply(
  state: GameState,
  targetCountryId: string,
  rep: DiplomaticRepresentative,
  channel: ChatChannel,
  playerMessage: string,
  attachedTreaty?: Treaty
): Promise<DiplomaticAIResponse> {
  // Always use local engine if player chose strict offline mode or browser is offline
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (state.aiMode === 'offline' || !isOnline) {
    return generateLocalDiplomaticReply(state, targetCountryId, rep, channel, playerMessage, attachedTreaty);
  }

  const context = buildCompactDiplomaticContext(state, targetCountryId, rep, channel, attachedTreaty);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22000);
    const res = await fetch('/api/diplomacy/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, playerMessage }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return generateLocalDiplomaticReply(state, targetCountryId, rep, channel, playerMessage, attachedTreaty);
    }

    const data = await res.json();
    if (!data || !data.replyText) {
      return generateLocalDiplomaticReply(state, targetCountryId, rep, channel, playerMessage, attachedTreaty);
    }

    return {
      replyText: data.replyText,
      tone: data.tone ?? 'neutral',
      relationshipDelta: Math.max(-8, Math.min(8, Number(data.relationshipDelta) || 0)),
      memoryNote: data.memoryNote ?? '',
      treatyDecision: data.treatyDecision ?? 'none',
      counterTerms: data.counterTerms,
      intentDetected: data.intentDetected ?? 'statement',
      agreedAction: data.agreedAction,
      aiSource: 'gemini',
    };
  } catch {
    return generateLocalDiplomaticReply(state, targetCountryId, rep, channel, playerMessage, attachedTreaty);
  }
}
