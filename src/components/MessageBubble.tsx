import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import mermaid from "mermaid";
import type { Components } from "react-markdown";
import type { NormalizedMessage } from "@/types/archive";
import AppIcon from "@/components/AppIcon";

type Props = {
  message: NormalizedMessage;
};

const COPY_STATE_RESET_MS = 1600;
const MERMAID_MIN_SCALE = 0.25;
const MERMAID_MAX_SCALE = 2;

const ignoredMetadataKeys = new Set([
  "turn_exchange_id",
  "request_id",
  "reasoning_status",
  "is_thinking_preamble_message",
  "is_visually_hidden_from_conversation",
  "can_save",
  "message_source",
  "parent_id",
  "model_slug",
  "timestamp_",
  "safe_urls",
  "blocked_urls"
]);

let mermaidInitialized = false;

async function copyTextToClipboard(text: string): Promise<void> {
  const fallbackCopy = () => {
    if (typeof document === "undefined") {
      throw new Error("clipboard unavailable");
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    if (!copied) {
      throw new Error("execCommand copy failed");
    }
  };

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    const clipboardWrite = navigator.clipboard.writeText(text);
    try {
      const result = await Promise.race([
        clipboardWrite.then(() => "ok" as const).catch(() => "failed" as const),
        new Promise<"timeout">((resolve) => {
          window.setTimeout(() => resolve("timeout"), 250);
        })
      ]);
      if (result === "ok") {
        return;
      }
    } catch (error) {
      console.warn("Clipboard API 不可用，回退到 execCommand 复制。", error);
    }
    void clipboardWrite.catch(() => undefined);
    fallbackCopy();
    return;
  }
  fallbackCopy();
}

function scheduleCopiedReset(setCopied: React.Dispatch<React.SetStateAction<boolean>>) {
  window.setTimeout(() => setCopied(false), COPY_STATE_RESET_MS);
}

function showCopiedFeedback(setCopied: React.Dispatch<React.SetStateAction<boolean>>) {
  setCopied(true);
  scheduleCopiedReset(setCopied);
}

function resetScrollablePosition(element: HTMLElement | null) {
  element?.scrollTo({ left: 0, top: 0 });
}

function ensureMermaidInitialized() {
  if (mermaidInitialized || typeof window === "undefined") {
    return;
  }
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    fontFamily: "OpenAI Sans, Circle, PingFang SC, Microsoft YaHei, sans-serif",
    themeVariables: {
      background: "#ffffff",
      primaryColor: "#f4f4f2",
      primaryBorderColor: "#b8b8b3",
      primaryTextColor: "#161616",
      lineColor: "#7d7d77",
      secondaryColor: "#fafaf9",
      tertiaryColor: "#ffffff",
      fontSize: "15px"
    },
    flowchart: {
      curve: "basis",
      htmlLabels: false,
      padding: 18
    }
  });
  mermaidInitialized = true;
}

function normalizeMermaidSvg(svgMarkup: string): string {
  if (typeof DOMParser === "undefined") {
    return svgMarkup;
  }

  const document = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
  const svg = document.documentElement;
  if (svg.nodeName.toLowerCase() !== "svg") {
    return svgMarkup;
  }

  const viewBox = svg.getAttribute("viewBox") ?? "";
  const [minX, minY, width, height] = viewBox
    .split(/[\s,]+/)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));

  const normalizedWidth = Number.isFinite(width) && width > 0 ? width : null;
  const normalizedHeight = Number.isFinite(height) && height > 0 ? height : null;

  const widthAttr = svg.getAttribute("width");
  const heightAttr = svg.getAttribute("height");
  if (!widthAttr || widthAttr === "100%") {
    svg.setAttribute("width", normalizedWidth ? String(normalizedWidth) : "960");
  }
  if (!heightAttr || heightAttr === "100%") {
    svg.setAttribute("height", normalizedHeight ? String(normalizedHeight) : "640");
  }

  svg.setAttribute("preserveAspectRatio", "xMinYMin meet");

  const currentStyle = svg.getAttribute("style") ?? "";
  const cleanedStyle = currentStyle
    .replace(/(?:^|;)\s*width\s*:[^;]*/gi, "")
    .replace(/(?:^|;)\s*height\s*:[^;]*/gi, "")
    .replace(/(?:^|;)\s*max-width\s*:[^;]*/gi, "")
    .trim()
    .replace(/^;+|;+$/g, "");
  const styleParts = [cleanedStyle, "display:block", "height:auto", "max-width:none"]
    .filter((value) => value.length > 0)
    .join(";");
  svg.setAttribute("style", styleParts);

  if (normalizedWidth && normalizedHeight) {
    svg.setAttribute("viewBox", `${Number.isFinite(minX) ? minX : 0} ${Number.isFinite(minY) ? minY : 0} ${normalizedWidth} ${normalizedHeight}`);
  }

  return svg.outerHTML;
}

function triggerDownload(filename: string, payload: string, mimeType: string) {
  const blob = new Blob([payload], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

function getPlainNodeText(node: Element): string {
  return (node.textContent ?? "").replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

function escapeMarkdownTableCell(text: string): string {
  return text.replace(/\|/g, "\\|").trim();
}

function serializeTableElement(table: HTMLTableElement | null): string {
  if (!table) {
    return "";
  }
  const rows = Array.from(table.rows)
    .map((row) => Array.from(row.cells).map((cell) => escapeMarkdownTableCell(getPlainNodeText(cell))))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (rows.length === 0) {
    return "";
  }

  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const normalizeRow = (row: string[]) =>
    Array.from({ length: columnCount }, (_, index) => row[index] ?? "");

  const header = normalizeRow(rows[0]);
  const separator = Array.from({ length: columnCount }, () => "---");
  const body = rows.slice(1).map(normalizeRow);

  return [header, separator, ...body]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n")
    .trim();
}

type CodeBlockCardProps = {
  content: string;
  language?: string;
};

type TableCardProps = {
  children: React.ReactNode;
};

type MermaidCardProps = {
  content: string;
};

function getCodeLanguageLabel(language?: string): string | null {
  if (!language) {
    return null;
  }
  const normalized = language.trim().toLowerCase();
  if (!normalized || normalized === "text" || normalized === "plaintext") {
    return null;
  }
  return normalized;
}

function CodeBlockCard({ content, language }: CodeBlockCardProps) {
  const [copied, setCopied] = useState(false);
  const languageLabel = getCodeLanguageLabel(language);

  const handleCopy = () => {
    showCopiedFeedback(setCopied);
    void copyTextToClipboard(content).catch((error) => {
      console.error("复制代码失败", error);
    });
  };

  return (
    <div className="message-code-wrap">
      <div className="message-code-toolbar">
        {languageLabel ? <span className="message-code-label">{languageLabel}</span> : null}
        <button
          type="button"
          className={`message-code-copy${copied ? " is-copied" : ""}`}
          onClick={handleCopy}
          aria-label={copied ? "代码已复制" : "复制代码"}
          title={copied ? "代码已复制" : "复制代码"}
        >
          <AppIcon name={copied ? "check" : "copy"} />
          <span className="message-code-copy-label">{copied ? "已复制" : "复制"}</span>
        </button>
      </div>
      <pre className="message-code">
        <code className={language ? `language-${language}` : undefined}>{content}</code>
      </pre>
    </div>
  );
}

function TableCard({ children }: TableCardProps) {
  const tableRef = useRef<HTMLTableElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    resetScrollablePosition(wrapRef.current);
  }, [children]);

  const handleCopy = () => {
    const payload = serializeTableElement(tableRef.current);
    if (!payload) {
      return;
    }
    showCopiedFeedback(setCopied);
    void copyTextToClipboard(payload).catch((error) => {
      console.error("复制表格失败", error);
    });
  };

  return (
    <div className="message-table-card">
      <div className="message-table-toolbar">
        <span className="message-table-label">表格</span>
        <button
          type="button"
          className={`message-table-copy${copied ? " is-copied" : ""}`}
          aria-label={copied ? "表格已复制" : "复制表格"}
          title={copied ? "表格已复制" : "复制表格"}
          onClick={handleCopy}
        >
          <AppIcon name={copied ? "check" : "copy"} />
          <span className="message-table-copy-label">{copied ? "已复制" : "复制"}</span>
        </button>
      </div>
      <div ref={wrapRef} className="message-table-wrap">
        <table ref={tableRef} className="message-table">
          {children}
        </table>
      </div>
    </div>
  );
}

function MermaidCard({ content }: MermaidCardProps) {
  const [copied, setCopied] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [renderError, setRenderError] = useState("");
  const [isRendering, setIsRendering] = useState(true);
  const [fitScale, setFitScale] = useState(1);
  const [scale, setScale] = useState(1);
  const mermaidId = useId().replace(/:/g, "-");
  const scrollShellRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    const renderDiagram = async () => {
      try {
        ensureMermaidInitialized();
        setIsRendering(true);
        const { svg } = await mermaid.render(`viewer-mermaid-${mermaidId}`, content);
        if (cancelled) {
          return;
        }
        setSvgMarkup(normalizeMermaidSvg(svg));
        setRenderError("");
      } catch (error) {
        if (cancelled) {
          return;
        }
        console.error("Mermaid 渲染失败", error);
        setRenderError("Mermaid 渲染失败，已保留源码视图。");
        setSvgMarkup("");
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    };

    void renderDiagram();

    return () => {
      cancelled = true;
    };
  }, [content, mermaidId]);

  useEffect(() => {
    if (!svgMarkup || showSource) {
      return;
    }

    const updateFitScale = () => {
      const shell = scrollShellRef.current;
      const scroller = scrollerRef.current;
      const svg = scroller?.querySelector("svg");
      if (!shell || !scroller || !svg) {
        return;
      }

      const viewBoxWidth = svg.viewBox?.baseVal?.width ?? 0;
      const renderedWidth = viewBoxWidth > 0 ? viewBoxWidth : svg.getBoundingClientRect().width;
      const availableWidth = Math.max(shell.clientWidth - 80, 0);
      if (!renderedWidth || !availableWidth) {
        return;
      }

      const nextFitScale = Math.max(MERMAID_MIN_SCALE, Math.min(1, Number((availableWidth / renderedWidth).toFixed(3))));
      setFitScale(nextFitScale);
      setScale(nextFitScale);
    };

    updateFitScale();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateFitScale);
      return () => window.removeEventListener("resize", updateFitScale);
    }

    const resizeObserver = new ResizeObserver(() => updateFitScale());
    if (scrollShellRef.current) {
      resizeObserver.observe(scrollShellRef.current);
    }

    return () => resizeObserver.disconnect();
  }, [showSource, svgMarkup]);

  useEffect(() => {
    if (!svgMarkup || showSource) {
      return;
    }

    const resetScroll = () => {
      resetScrollablePosition(scrollShellRef.current);
      resetScrollablePosition(scrollerRef.current);
    };
    const frameId = window.requestAnimationFrame(resetScroll);
    const timeoutIds = [48, 160, 320].map((delay) => window.setTimeout(resetScroll, delay));

    return () => {
      window.cancelAnimationFrame(frameId);
      timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
    };
  }, [showSource, svgMarkup]);

  const handleCopy = () => {
    showCopiedFeedback(setCopied);
    void copyTextToClipboard(content).catch((error) => {
      console.error("复制 Mermaid 源码失败", error);
    });
  };

  const handleDownload = () => {
    if (!svgMarkup) {
      return;
    }
    triggerDownload("diagram-mermaid.svg", svgMarkup, "image/svg+xml;charset=utf-8");
  };

  const handleZoomIn = () => setScale((value) => Math.min(MERMAID_MAX_SCALE, Number((value + 0.15).toFixed(2))));
  const handleZoomOut = () => setScale((value) => Math.max(MERMAID_MIN_SCALE, Number((value - 0.15).toFixed(2))));
  const handleResetZoom = () => setScale(fitScale);

  return (
    <section className={`message-mermaid-card${showSource ? " is-source" : ""}`}>
      <div className="message-mermaid-header">
        <div className="message-mermaid-title">
          <span className="message-mermaid-title-icon">
            <AppIcon name="code" />
          </span>
          <span className="message-mermaid-title-text">Mermaid</span>
        </div>
        <div className="message-mermaid-actions">
          <button
            type="button"
            className={`message-mermaid-action${copied ? " is-copied" : ""}`}
            aria-label={copied ? "源码已复制" : "复制源码"}
            title={copied ? "源码已复制" : "复制源码"}
            onClick={handleCopy}
          >
            <AppIcon name={copied ? "check" : "copy"} />
          </button>
          <button
            type="button"
            className="message-mermaid-action"
            aria-label={showSource ? "查看图表" : "查看源码"}
            title={showSource ? "查看图表" : "查看源码"}
            onClick={() => setShowSource((value) => !value)}
          >
            <AppIcon name="code" />
          </button>
          <button
            type="button"
            className="message-mermaid-action"
            aria-label="下载 SVG"
            title="下载 SVG"
            onClick={handleDownload}
            disabled={!svgMarkup}
          >
            <AppIcon name="download" />
          </button>
        </div>
      </div>
      {showSource || renderError ? (
        <div className="message-mermaid-source">
          <pre className="message-code">
            <code className="language-mermaid">{content}</code>
          </pre>
        </div>
      ) : (
        <div className="message-mermaid-stage">
          {isRendering ? (
            <div className="message-mermaid-loading">Mermaid 渲染中…</div>
          ) : (
            <div ref={scrollShellRef} className="message-mermaid-scroll-shell">
              <div ref={scrollerRef} className="message-mermaid-scroller">
                <div
                  className="message-mermaid-canvas"
                  style={{ transform: `scale(${scale})` }}
                  dangerouslySetInnerHTML={{ __html: svgMarkup }}
                />
              </div>
            </div>
          )}
          <button
            type="button"
            className="message-mermaid-fit"
            aria-label="重置缩放"
            title="重置缩放"
            onClick={handleResetZoom}
          >
            <AppIcon name="focus" />
          </button>
          <div className="message-mermaid-zoom">
            <button type="button" className="message-mermaid-zoom-button" aria-label="放大" title="放大" onClick={handleZoomIn}>
              +
            </button>
            <button type="button" className="message-mermaid-zoom-button" aria-label="缩小" title="缩小" onClick={handleZoomOut}>
              -
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

const markdownComponents: Components = {
  pre: ({ children }) => <>{children}</>,
  p: ({ children }) => <p className="message-paragraph">{children}</p>,
  strong: ({ children }) => <strong className="message-strong">{children}</strong>,
  em: ({ children }) => <em className="message-emphasis">{children}</em>,
  a: ({ href, children }) => (
    <a className="message-link" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  del: ({ children }) => <del className="message-delete">{children}</del>,
  hr: () => <hr className="message-rule" />,
  blockquote: ({ children }) => <blockquote className="message-quote">{children}</blockquote>,
  ul: ({ children }) => <ul className="message-list message-list-bullet">{children}</ul>,
  ol: ({ children }) => <ol className="message-list message-list-numbered">{children}</ol>,
  li: ({ children }) => <li className="message-list-item">{children}</li>,
  input: ({ checked }) => (
    <input className="message-task-checkbox" type="checkbox" checked={Boolean(checked)} readOnly disabled />
  ),
  table: ({ children }) => <TableCard>{children}</TableCard>,
  thead: ({ children }) => <thead className="message-table-head">{children}</thead>,
  tbody: ({ children }) => <tbody className="message-table-body">{children}</tbody>,
  tr: ({ children }) => <tr className="message-table-row">{children}</tr>,
  th: ({ children }) => <th className="message-table-head-cell">{children}</th>,
  td: ({ children }) => <td className="message-table-cell">{children}</td>,
  h1: ({ children }) => <h1 className="message-heading message-heading-1">{children}</h1>,
  h2: ({ children }) => <h2 className="message-heading message-heading-2">{children}</h2>,
  h3: ({ children }) => <h3 className="message-heading message-heading-3">{children}</h3>,
  h4: ({ children }) => <h4 className="message-heading message-heading-4">{children}</h4>,
  img: ({ src, alt }) => <img className="message-image" src={src ?? ""} alt={alt ?? ""} loading="lazy" />,
  code: ({ className, children }) => {
    const content = String(children).replace(/\n$/, "");
    const language = className?.replace("language-", "").trim();
    const isBlock = Boolean(language) || /\n/.test(content);
    if (!isBlock) {
      return <code className="message-inline-code">{children}</code>;
    }
    if (language?.toLowerCase() === "mermaid") {
      return <MermaidCard content={content} />;
    }
    return <CodeBlockCard content={content} language={language} />;
  }
};

function getMessageLabel(role: string): string {
  if (role === "user") {
    return "你";
  }
  if (role === "assistant") {
    return "ChatGPT";
  }
  return role;
}

function formatMetadataLabel(key: string): string {
  return key.replace(/_/g, " ");
}

function getMetadataPreviewText(label: string, value: unknown): string | null {
  if (Array.isArray(value)) {
    return value.length > 0 ? `${label} ${value.length} 项` : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? `${label}：${trimmed.slice(0, 120)}` : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return `${label}：${String(value)}`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>);
    return keys.length > 0 ? `${label}：已记录 ${keys.length} 个字段` : null;
  }
  return null;
}

function getMetadataPreviewItems(metadata: Record<string, unknown>): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const mapping: Array<[string, string]> = [
    ["content_references", "引用片段"],
    ["citations", "引用来源"],
    ["search_result_groups", "搜索结果"],
    ["references", "参考资料"],
    ["sources", "来源"],
    ["tool_results", "工具结果"]
  ];
  mapping.forEach(([key, label]) => {
    const value = metadata[key];
    const text = getMetadataPreviewText(label, value);
    if (text) {
      items.push(text);
      seen.add(key);
    }
  });
  Object.entries(metadata).forEach(([key, value]) => {
    if (seen.has(key) || ignoredMetadataKeys.has(key)) {
      return;
    }
    const text = getMetadataPreviewText(formatMetadataLabel(key), value);
    if (text) {
      items.push(text);
    }
  });
  return items.slice(0, 4);
}

function normalizeMathDelimiters(text: string): string {
  return text
    .replace(/\\\[\s*\n?([\s\S]*?)\n?\s*\\\]/g, (_match, expression) => `$$\n${String(expression).trim()}\n$$`)
    .replace(/\\\((.+?)\\\)/g, (_match, expression) => `$${String(expression).trim()}$`)
    .replace(/(^|\n)\[\s*\n([\s\S]*?)\n\](?=\n|$)/g, (match, prefix, expression) => {
      const candidate = String(expression).trim();
      if (!/(\\[A-Za-z]+|[_^{}]|=|\b[a-zA-Z]+_\{)/.test(candidate)) {
        return match;
      }
      return `${prefix}$$\n${candidate}\n$$`;
    });
}

function sanitizeRenderableText(content: string): string {
  return normalizeMathDelimiters(
    content
      .replace(/[\s\S]*?/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}


function renderMarkdownBlock(content: string, key: string) {
  const text = sanitizeRenderableText(content);
  if (!text) {
    return null;
  }
  return (
    <div key={key} className="message-markdown-block">
      <ReactMarkdown
        remarkPlugins={[remarkGfm as any, remarkMath as any]}
        rehypePlugins={[rehypeKatex as any]}
        components={markdownComponents}
        skipHtml
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function describeAttachment(attachment: unknown, index: number): string {
  if (typeof attachment === "string" && attachment.trim()) {
    return attachment;
  }
  if (attachment && typeof attachment === "object") {
    const record = attachment as Record<string, unknown>;
    for (const key of ["name", "filename", "title", "mime_type", "mimeType", "url"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) {
        return value;
      }
    }
  }
  return `附件 ${index + 1}`;
}

export default function MessageBubble({ message }: Props) {
  const [copied, setCopied] = useState(false);
  const label = getMessageLabel(message.authorRole);
  const tone = message.authorRole === "user" ? "user" : "assistant";
  const visibleBlocks = useMemo(
    () => message.contentBlocks.map((block) => sanitizeRenderableText(block)).filter((block) => block.length > 0),
    [message.contentBlocks]
  );
  const metadataPreviewItems = getMetadataPreviewItems(message.metadata);
  const showActionRow = tone !== "user" && (visibleBlocks.length > 0 || message.attachments.length > 0);

  const copyPayload = useMemo(() => {
    if (visibleBlocks.length) {
      return visibleBlocks.join("\n\n").trim();
    }
    if (message.attachments.length) {
      return message.attachments.map((attachment, index) => describeAttachment(attachment, index)).join("\n").trim();
    }
    return "";
  }, [message.attachments, visibleBlocks]);

  if (!visibleBlocks.length && message.attachments.length === 0 && metadataPreviewItems.length === 0) {
    return null;
  }

  const handleCopy = () => {
    if (!copyPayload) {
      return;
    }
    showCopiedFeedback(setCopied);
    void copyTextToClipboard(copyPayload).catch((error) => {
      console.error("复制失败", error);
    });
  };

  return (
    <article className={`message-row ${tone}`}>
      {tone !== "user" && <div className="message-avatar">GPT</div>}
      <div className={`message-bubble ${tone}`}>
        {tone !== "user" && <div className="message-author">{label}</div>}
        <div className="message-blocks">
          {visibleBlocks.length ? (
            visibleBlocks.map((block, index) => renderMarkdownBlock(block, `${message.id}-${index}`))
          ) : (
            <ul className="message-metadata-list">
              {metadataPreviewItems.map((item, index) => (
                <li key={`${message.id}-meta-${index}`} className="message-metadata-item">
                  {item}
                </li>
              ))}
            </ul>
          )}
          {message.attachments.length > 0 && (
            <ul className="attachment-list">
              {message.attachments.map((attachment, index) => (
                <li key={`${message.id}-attachment-${index}`} className="attachment-item">
                  {describeAttachment(attachment, index)}
                </li>
              ))}
            </ul>
          )}
          {showActionRow && (
            <div className="message-action-row">
              <button
                type="button"
                className={`message-action-button message-copy-action${copied ? " is-copied" : ""}`}
                aria-label={copied ? "已复制" : "复制"}
                title={copied ? "已复制" : "复制"}
                onClick={handleCopy}
              >
                <AppIcon name={copied ? "check" : "copy"} />
                <span className="message-action-button-label">{copied ? "已复制" : "复制"}</span>
              </button>
              <button type="button" className="message-action-button" aria-label="赞" title="赞">
                <AppIcon name="thumb-up" />
              </button>
              <button type="button" className="message-action-button" aria-label="踩" title="踩">
                <AppIcon name="thumb-down" />
              </button>
              <button type="button" className="message-action-button" aria-label="朗读" title="朗读">
                <AppIcon name="speaker" />
              </button>
              <button type="button" className="message-action-button" aria-label="更多" title="更多">
                <AppIcon name="more" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
