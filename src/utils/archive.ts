import { Archive, ArchiveManifest, ConversationRecord, ConversationSummary, NormalizedMessage } from "@/types/archive";

function guessAlias(candidate?: string): string {
  if (candidate && candidate.trim().length) {
    return candidate.trim();
  }
  return `archive-${Date.now()}`;
}

function normalizeConversationSummary(summary: any): ConversationSummary | null {
  const id: string = summary?.id ?? summary?.conversationId;
  if (!id) {
    return null;
  }
  return {
    id,
    title: summary?.title ?? "无标题",
    lastUpdated: summary?.last_updated ?? summary?.updated_at ?? summary?.last_updated_at,
    isArchived: summary?.is_archived ?? false,
    isStarred: summary?.is_starred ?? false,
    metadata: summary?.metadata ?? {}
  };
}

function normalizeMessages(rawMessages: any[] = []): NormalizedMessage[] {
  return rawMessages
    .filter(Boolean)
    .map((message) => {
      const contentBlocks: string[] = Array.isArray(message?.content_blocks)
        ? message.content_blocks.map((block: any) => String(block?.text ?? block ?? ""))
        : Array.isArray(message?.contentBlocks)
        ? message.contentBlocks.map((block: any) => String(block?.text ?? block ?? ""))
        : typeof message?.text === "string"
        ? [message.text]
        : [];
      return {
        id: message?.id ?? message?.messageId ?? `${message?.author?.role ?? "msg"}-${Date.now()}-${Math.random()}`,
        parentId: message?.parent_id ?? message?.parentMessageId ?? null,
        authorRole: message?.author_role ?? message?.authorRole ?? message?.author?.role ?? message?.role ?? "assistant",
        createdAt: message?.created_at ?? message?.create_time ?? message?.timestamp ?? new Date().toISOString(),
        contentBlocks,
        attachments: Array.isArray(message?.attachments) ? message.attachments : [],
        metadata: message?.metadata ?? {}
      };
    });
}

function normalizeRecords(rawRecords: Record<string, any>): Record<string, ConversationRecord> {
  if (!rawRecords) {
    return {};
  }
  return Object.entries(rawRecords).reduce((acc, [key, value]) => {
    if (!value) {
      return acc;
    }
    const record: ConversationRecord = {
      id: key,
      messages: normalizeMessages(Array.isArray(value?.messages) ? value.messages : []),
      metadata: value?.metadata ?? {}
    };
    acc[key] = record;
    return acc;
  }, {} as Record<string, ConversationRecord>);
}

export function normalizeArchive(payload: any): Archive {
  const manifest: ArchiveManifest = {
    version: payload?.manifest?.version,
    exported_at: payload?.manifest?.exported_at,
    source_alias: guessAlias(payload?.manifest?.source_alias ?? payload?.account?.alias ?? payload?.account?.name),
    locale: payload?.manifest?.locale
  };
  const alias = manifest.source_alias;
  const account = {
    alias,
    name: payload?.account?.name,
    email: payload?.account?.email,
    workspace_id: payload?.account?.workspace_id,
    user_id: payload?.account?.user_id
  };
  const conversations = Array.isArray(payload?.conversations)
    ? payload.conversations
        .map((summary: any) => normalizeConversationSummary(summary))
        .filter((summary: ConversationSummary | null): summary is ConversationSummary => summary !== null)
    : [];
  const records = normalizeRecords(payload?.records ?? {});
  conversations.sort((left: ConversationSummary, right: ConversationSummary) =>
    String(right.lastUpdated ?? "").localeCompare(String(left.lastUpdated ?? ""))
  );
  return {
    manifest,
    account,
    conversations,
    records,
    raw: payload?.raw ?? {}
  };
}
