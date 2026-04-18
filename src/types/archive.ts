export type NormalizedMessage = {
  id: string;
  parentId: string | null;
  authorRole: string;
  createdAt: string;
  contentBlocks: string[];
  attachments: unknown[];
  metadata: Record<string, unknown>;
};

export type ConversationSummary = {
  id: string;
  title: string;
  lastUpdated?: string;
  isArchived?: boolean;
  isStarred?: boolean;
  metadata?: Record<string, unknown>;
};

export type ConversationRecord = {
  id: string;
  messages: NormalizedMessage[];
  metadata: Record<string, unknown>;
};

export type ArchiveManifest = {
  version?: string;
  exported_at?: string;
  source_alias: string;
  locale?: string;
};

export type AccountMeta = {
  alias: string;
  name?: string;
  email?: string;
  workspace_id?: string;
  user_id?: string;
};

export type ArchivePayload = {
  manifest: ArchiveManifest;
  account: AccountMeta;
  conversations: ConversationSummary[];
  records: Record<string, ConversationRecord>;
  raw: Record<string, unknown>;
};

export type Archive = ArchivePayload;

export type StoredArchive = {
  alias: string;
  archive: Archive;
  updatedAt: string;
};
