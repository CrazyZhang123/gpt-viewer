import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useArchiveContext } from "@/store/archiveStore";
import type { NormalizedMessage } from "@/types/archive";
import MessageBubble from "@/components/MessageBubble";
import AppIcon from "@/components/AppIcon";

function getMessageTimestamp(message: NormalizedMessage): number {
  const numeric = Number(message.createdAt);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric;
  }
  const parsed = Date.parse(message.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function hasTextContent(message: NormalizedMessage): boolean {
  return message.contentBlocks.some((block) => block.trim().length > 0);
}

function hasPrimaryRenderableContent(message: NormalizedMessage): boolean {
  return hasTextContent(message) || message.attachments.length > 0;
}

function hasMetadataPreviewContent(message: NormalizedMessage): boolean {
  if (message.metadata?.can_save === false) {
    return false;
  }
  const metadataPreviewKeys = ["content_references", "citations", "search_result_groups", "references", "sources", "tool_results"];
  return metadataPreviewKeys.some((key) => {
    const value = message.metadata?.[key];
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    if (value && typeof value === "object") {
      return Object.keys(value).length > 0;
    }
    return typeof value === "string" && value.trim().length > 0;
  });
}

function hasRenderableContent(message: NormalizedMessage): boolean {
  if (hasPrimaryRenderableContent(message)) {
    return true;
  }
  return hasMetadataPreviewContent(message);
}

function getTurnExchangeId(message: NormalizedMessage): string | null {
  const value = message.metadata?.turn_exchange_id;
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function isVisuallyHidden(message: NormalizedMessage): boolean {
  return message.metadata?.is_visually_hidden_from_conversation === true;
}

function isAssistantReasoningFrame(message: NormalizedMessage): boolean {
  if (message.authorRole !== "assistant" || hasPrimaryRenderableContent(message)) {
    return false;
  }
  return (
    message.metadata?.reasoning_status === "is_reasoning" ||
    message.metadata?.is_thinking_preamble_message === true ||
    message.metadata?.can_save === false
  );
}

function shouldRenderMessage(message: NormalizedMessage): boolean {
  if (isVisuallyHidden(message)) {
    return false;
  }
  if (message.authorRole !== "assistant" && message.authorRole !== "user") {
    return false;
  }
  if (!hasRenderableContent(message)) {
    return false;
  }
  if (isAssistantReasoningFrame(message)) {
    return false;
  }
  return true;
}

function rankAssistantMessage(message: NormalizedMessage): number {
  let score = 0;
  if (hasPrimaryRenderableContent(message)) {
    score += 8;
  } else if (hasMetadataPreviewContent(message)) {
    score += 3;
  }
  if (message.metadata?.can_save !== false) {
    score += 3;
  }
  if (!isAssistantReasoningFrame(message)) {
    score += 2;
  }
  if (!isVisuallyHidden(message)) {
    score += 1;
  }
  return score;
}

function collapseConversationMessages(messages: NormalizedMessage[]): NormalizedMessage[] {
  const ordered = [...messages].sort((left, right) => {
    const leftTime = getMessageTimestamp(left);
    const rightTime = getMessageTimestamp(right);
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return left.id.localeCompare(right.id);
  });

  const visible: NormalizedMessage[] = [];
  const assistantTurnIndex = new Map<string, number>();

  ordered.forEach((message) => {
    const turnExchangeId = getTurnExchangeId(message);
    if (message.authorRole === "assistant" && turnExchangeId) {
      const existingIndex = assistantTurnIndex.get(turnExchangeId);
      if (existingIndex === undefined) {
        assistantTurnIndex.set(turnExchangeId, visible.length);
        visible.push(message);
        return;
      }
      const current = visible[existingIndex];
      const currentRank = rankAssistantMessage(current);
      const candidateRank = rankAssistantMessage(message);
      if (candidateRank >= currentRank) {
        visible[existingIndex] = message;
      }
      return;
    }
    visible.push(message);
  });

  return visible.filter(shouldRenderMessage);
}

function ConversationPlaceholder() {
  return (
    <div className="route-body">
      <p className="route-title">尚未选择任何对话</p>
      <p className="route-placeholder">请在左侧选择已导入的对话，或点击“导入对话”载入新的归档。</p>
    </div>
  );
}

export default function ConversationRoute() {
  const { conversationId } = useParams();
  const { activeArchive } = useArchiveContext();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [inputText, setInputText] = useState("");

  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  const summary = activeArchive?.conversations.find((item) => item.id === conversationId);
  const record = conversationId ? activeArchive?.records?.[conversationId] : undefined;
  const messages = record?.messages ?? [];
  const visibleMessages = useMemo(() => collapseConversationMessages(messages), [messages]);

  if (!conversationId || !summary) {
    return <ConversationPlaceholder />;
  }

  return (
    <div className="route-body conversation-route">
      <div className="conversation-scroll-shell">
        <div className="message-stream">
          {visibleMessages.length ? (
            visibleMessages.map((message: NormalizedMessage) => <MessageBubble key={message.id} message={message} />)
          ) : (
            <div className="route-placeholder">对话尚无消息或正在加载。</div>
          )}
        </div>
      </div>
      <div className="composer-dock">
        <div className="composer-dock-shell">
          <div className="composer-dock-surface">
            <button type="button" className="prompt-round-button composer-icon-button hoverable-btn" aria-label="添加内容" onClick={handleAttachClick}>
              <AppIcon name="plus" />
            </button>
            <input type="file" style={{ display: "none" }} ref={fileInputRef} multiple />
            <textarea
              ref={textareaRef}
              className="composer-textarea"
              placeholder="给 ChatGPT 发消息"
              value={inputText}
              onChange={handleInput}
              rows={1}
              style={{ paddingTop: '10px', paddingBottom: '10px' }}
            />
            <div className="composer-dock-actions" aria-hidden="true">
              <button type="button" className="prompt-icon-button composer-icon-button hoverable-btn" aria-label="语音输入">
                <AppIcon name="mic" />
              </button>
              <button type="button" className={`prompt-send-button composer-send-button hoverable-btn ${inputText.trim() ? "active" : ""}`} aria-label="发送">
                <AppIcon name="waveform" />
              </button>
            </div>
          </div>
          <div className="composer-toolbar" aria-hidden="true">
            <button type="button" className="composer-toolbar-pill active">
              搜索
            </button>
            <button type="button" className="composer-toolbar-pill">
              深度研究
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
