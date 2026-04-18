// ==UserScript==
// @name         ChatGPT 增量归档导出
// @namespace    https://chatgpt.com/
// @version      0.1.0
// @description  增量同步当前账号的 ChatGPT 会话，并下载兼容 archive.json 的完整归档。
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        GM_addStyle
// @grant        GM_download
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function bootstrap(factory) {
  const root = typeof unsafeWindow !== "undefined" ? unsafeWindow : globalThis;
  const api = factory(root);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root && root.document && root.document.body) {
    api.install();
  }
})(function createChatGPTArchiveUserscript(root) {
  "use strict";

  const SCRIPT_VERSION = "0.1.0";
  const DB_NAME = "chatgpt-archive-export-v1";
  const DB_VERSION = 1;
  const ARCHIVE_STORE = "archives";
  const JOB_STORE = "jobs";
  const DEFAULT_PAGE_LIMIT = 50;
  const DETAIL_RETRIES = 3;
  const DETAIL_RETRY_DELAYS_MS = [1000, 2000, 3000];
  const UI_ROOT_ID = "cg-archive-root";
  const STYLE_ID = "cg-archive-style";
  const DEFAULT_LOCALE = "zh-CN";

  let ui = null;
  let runningTask = null;

  function isObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function pickString() {
    for (const candidate of arguments) {
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
      }
      if (typeof candidate === "number" && Number.isFinite(candidate)) {
        return String(candidate);
      }
    }
    return "";
  }

  function safeJsonParse(text) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => root.setTimeout(resolve, ms));
  }

  function sanitizeAlias(value, fallback) {
    const normalize = (input) =>
      pickString(input)
        .replace(/[^A-Za-z0-9._-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[._-]+|[._-]+$/g, "");
    const primary = normalize(value);
    if (primary) {
      return primary;
    }
    const backup = normalize(fallback);
    if (backup) {
      return backup;
    }
    return `archive-${Date.now()}`;
  }

  function getLocale() {
    return pickString(root.navigator && root.navigator.language, DEFAULT_LOCALE) || DEFAULT_LOCALE;
  }

  function deriveAlias(session) {
    const email = pickString(session && session.user && session.user.email, session && session.email);
    if (email) {
      return sanitizeAlias(email.split("@")[0], session && session.account && session.account.id);
    }
    const name = pickString(session && session.user && session.user.name, session && session.name);
    if (name) {
      return sanitizeAlias(name, session && session.account && session.account.id);
    }
    return sanitizeAlias(
      session && session.account && session.account.id,
      session && session.account_id
    );
  }

  function buildAccountMeta(session) {
    const alias = deriveAlias(session);
    const workspaceId = pickString(
      session && session.workspace && session.workspace.id,
      session && session.account && session.account.workspace_id,
      session && session.account && session.account.workspaceId,
      session && session.workspace_id
    );
    const accountId = pickString(
      session && session.account && session.account.id,
      session && session.account_id,
      session && session.accountId
    );
    const meta = {
      alias,
      account_id: accountId,
      name: pickString(session && session.user && session.user.name, session && session.name) || undefined,
      email: pickString(session && session.user && session.user.email, session && session.email) || undefined,
      user_id: pickString(session && session.user && session.user.id, session && session.user_id) || undefined
    };
    if (workspaceId) {
      meta.workspace_id = workspaceId;
    }
    return meta;
  }

  function buildStorageKey(account) {
    return `${pickString(account && account.account_id, "anon")}::${sanitizeAlias(
      account && account.alias,
      "archive"
    )}`;
  }

  function buildManifest(alias, locale, exportedAt) {
    return {
      version: "1",
      exported_at: exportedAt || new Date().toISOString(),
      source_alias: alias,
      locale: locale || DEFAULT_LOCALE
    };
  }

  function buildSummary(rawItem) {
    const id = pickString(rawItem && rawItem.id, rawItem && rawItem.conversation_id, rawItem && rawItem.conversationId);
    if (!id) {
      return null;
    }
    return {
      id,
      title: pickString(rawItem && rawItem.title, rawItem && rawItem.name, "无标题"),
      last_updated: rawItem ? rawItem.update_time || rawItem.updated_at || rawItem.last_updated : undefined,
      is_archived: rawItem ? rawItem.is_archived : undefined,
      is_starred: rawItem ? rawItem.is_starred : undefined,
      metadata: isObject(rawItem) ? rawItem : {}
    };
  }

  function normalizeStoredSummary(item) {
    if (!isObject(item)) {
      return null;
    }
    const rawMetadata = isObject(item.metadata) ? item.metadata : null;
    const id = pickString(item.id, item.conversation_id, item.conversationId);
    if (!id) {
      return buildSummary(rawMetadata || item);
    }
    return {
      id,
      title: pickString(item.title, item.name, "无标题"),
      last_updated: item.last_updated ?? item.updated_at ?? item.lastUpdated,
      is_archived: item.is_archived ?? item.isArchived,
      is_starred: item.is_starred ?? item.isStarred,
      metadata: rawMetadata || item
    };
  }

  function sortConversationSummaries(items) {
    return [...items].sort((left, right) => {
      const leftUpdated = pickString(left && left.last_updated, left && left.updated_at);
      const rightUpdated = pickString(right && right.last_updated, right && right.updated_at);
      const updatedCompare = rightUpdated.localeCompare(leftUpdated);
      if (updatedCompare !== 0) {
        return updatedCompare;
      }
      return pickString(left && left.id).localeCompare(pickString(right && right.id));
    });
  }

  function normalizeMessage(rawMessage, parentId) {
    if (!isObject(rawMessage)) {
      return {};
    }
    let parts = [];
    const content = isObject(rawMessage.content) ? rawMessage.content : {};
    if (Array.isArray(content.parts)) {
      parts = content.parts;
    } else if (Array.isArray(rawMessage.parts)) {
      parts = rawMessage.parts;
    } else if (typeof rawMessage.text === "string") {
      parts = [rawMessage.text];
    }
    return {
      id: pickString(rawMessage.id, rawMessage.message_id, rawMessage.messageId),
      parent_id: pickString(parentId, rawMessage.parent_id, rawMessage.parentMessageId) || null,
      author_role: pickString(
        rawMessage.author && rawMessage.author.role,
        rawMessage.author_role,
        rawMessage.authorRole,
        rawMessage.role,
        "assistant"
      ),
      created_at: pickString(
        rawMessage.create_time,
        rawMessage.created_at,
        rawMessage.createdAt,
        rawMessage.timestamp
      ),
      content_blocks: parts.map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (isObject(part) && typeof part.text === "string") {
          return part.text;
        }
        return String(part ?? "");
      }),
      attachments: Array.isArray(content.attachments)
        ? content.attachments
        : Array.isArray(rawMessage.attachments)
          ? rawMessage.attachments
          : [],
      metadata: isObject(rawMessage.metadata) ? rawMessage.metadata : {}
    };
  }

  function normalizeMessages(rawDetail) {
    if (!isObject(rawDetail)) {
      return [];
    }
    if (isObject(rawDetail.mapping)) {
      const mapped = [];
      for (const node of Object.values(rawDetail.mapping)) {
        if (!isObject(node) || !isObject(node.message)) {
          continue;
        }
        mapped.push(normalizeMessage(node.message, node.parent));
      }
      return mapped;
    }
    const candidates = Array.isArray(rawDetail.messages)
      ? rawDetail.messages
      : Array.isArray(rawDetail.items)
        ? rawDetail.items
        : [];
    return candidates.filter(isObject).map((item) => normalizeMessage(item));
  }

  function isDetailMissing(detail) {
    return isObject(detail) && detail.detail_missing === true;
  }

  function ensureArchiveShape(archive, account, locale) {
    const base = isObject(archive) ? archive : {};
    const baseAccount = isObject(base.account) ? base.account : {};
    const conversations = Array.isArray(base.conversations)
      ? base.conversations.map((item) => normalizeStoredSummary(item)).filter(Boolean)
      : [];
    const normalized = {
      manifest: buildManifest(
        sanitizeAlias(account.alias, baseAccount.alias || (base.manifest && base.manifest.source_alias)),
        pickString(locale, base.manifest && base.manifest.locale, DEFAULT_LOCALE),
        base.manifest && base.manifest.exported_at
      ),
      account: {
        alias: sanitizeAlias(account.alias, baseAccount.alias),
        account_id: pickString(account.account_id, baseAccount.account_id) || undefined,
        name: pickString(account.name, baseAccount.name) || undefined,
        email: pickString(account.email, baseAccount.email) || undefined,
        user_id: pickString(account.user_id, baseAccount.user_id) || undefined
      },
      conversations: sortConversationSummaries(conversations),
      records: isObject(base.records) ? base.records : {},
      raw: isObject(base.raw) ? base.raw : {}
    };
    if (account.workspace_id || baseAccount.workspace_id) {
      normalized.account.workspace_id = pickString(account.workspace_id, baseAccount.workspace_id) || undefined;
    }
    return normalized;
  }

  function mergeRemoteSummaries(conversations, remoteItems) {
    const summaryMap = new Map();
    for (const summary of Array.isArray(conversations) ? conversations : []) {
      const normalized = normalizeStoredSummary(summary);
      if (normalized) {
        summaryMap.set(normalized.id, normalized);
      }
    }
    for (const remoteItem of Array.isArray(remoteItems) ? remoteItems : []) {
      const normalized = buildSummary(remoteItem);
      if (normalized) {
        summaryMap.set(normalized.id, normalized);
      }
    }
    return sortConversationSummaries(Array.from(summaryMap.values()));
  }

  function isConversationDirty(localSummary, localRecord, localRaw, remoteItem, forceFull) {
    if (forceFull) {
      return true;
    }
    if (!remoteItem) {
      return false;
    }
    const remoteSummary = buildSummary(remoteItem);
    if (!remoteSummary) {
      return false;
    }
    if (!localSummary || !isObject(localRecord) || !isObject(localRaw)) {
      return true;
    }
    const localUpdated = pickString(localSummary.last_updated);
    const remoteUpdated = pickString(remoteSummary.last_updated);
    if (localUpdated !== remoteUpdated) {
      return true;
    }
    if (!Array.isArray(localRecord.messages)) {
      return true;
    }
    return isDetailMissing(localRaw.detail);
  }

  function collectDirtyConversationIds(archive, remoteItems, forceFull) {
    const summaryMap = new Map();
    for (const summary of Array.isArray(archive.conversations) ? archive.conversations : []) {
      if (summary && summary.id) {
        summaryMap.set(summary.id, summary);
      }
    }
    const dirtyIds = [];
    for (const remoteItem of Array.isArray(remoteItems) ? remoteItems : []) {
      const summary = buildSummary(remoteItem);
      if (!summary) {
        continue;
      }
      const localSummary = summaryMap.get(summary.id);
      const localRecord = isObject(archive.records) ? archive.records[summary.id] : undefined;
      const localRaw = isObject(archive.raw) ? archive.raw[summary.id] : undefined;
      if (isConversationDirty(localSummary, localRecord, localRaw, remoteItem, forceFull)) {
        dirtyIds.push(summary.id);
      }
    }
    return dirtyIds;
  }

  function planIncrementalSync(archive, remoteItems, forceFull) {
    return {
      dirtyIds: collectDirtyConversationIds(archive, remoteItems, forceFull),
      conversations: mergeRemoteSummaries(archive.conversations, remoteItems)
    };
  }

  function finalizeArchive(archive, account, locale) {
    const normalized = ensureArchiveShape(archive, account, locale);
    normalized.manifest = buildManifest(normalized.account.alias, locale || normalized.manifest.locale, new Date().toISOString());
    normalized.conversations = sortConversationSummaries(normalized.conversations);
    return normalized;
  }

  function buildFilename(alias, now) {
    const date = now instanceof Date ? now : new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const stamp = [
      date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate())
    ].join("") + "-" + [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds())].join("");
    return `${sanitizeAlias(alias, "archive")}-archive-${stamp}.json`;
  }

  function readCookie(name) {
    const raw = pickString(root.document && root.document.cookie);
    if (!raw) {
      return "";
    }
    const prefix = `${name}=`;
    for (const chunk of raw.split(";")) {
      const item = chunk.trim();
      if (item.startsWith(prefix)) {
        return decodeURIComponent(item.slice(prefix.length));
      }
    }
    return "";
  }

  function getOaiDeviceId() {
    try {
      const value = root.localStorage && root.localStorage.getItem("oai-did");
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    } catch {}
    return readCookie("oai-did");
  }

  function getOrigin() {
    return pickString(root.location && root.location.origin, "https://chatgpt.com");
  }

  function buildApiHeaders(session, authorization, targetPath) {
    const headers = {
      Accept: "application/json, text/plain, */*",
      Authorization: authorization,
      "oai-language": getLocale()
    };
    const accountId = pickString(session && session.account && session.account.id, session && session.account_id);
    if (accountId) {
      headers["chatgpt-account-id"] = accountId;
    }
    const deviceId = getOaiDeviceId();
    if (deviceId) {
      headers["oai-device-id"] = deviceId;
    }
    const buildId = pickString(root.document && root.document.documentElement && root.document.documentElement.getAttribute("data-build"));
    if (buildId) {
      headers["oai-client-version"] = buildId;
    }
    if (targetPath) {
      const route = targetPath.split("?")[0];
      headers["x-openai-target-path"] = route;
      headers["x-openai-target-route"] = route;
    }
    return headers;
  }

  async function fetchSession() {
    const response = await root.fetch(`${getOrigin()}/api/auth/session`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: {
        Accept: "application/json, text/plain, */*"
      }
    });
    const text = await response.text();
    const body = safeJsonParse(text);
    const accessToken = pickString(body && body.accessToken);
    if (!response.ok || !isObject(body) || !accessToken) {
      throw new Error("未登录或会话已失效，请先在当前页面确认 ChatGPT 登录状态。");
    }
    return body;
  }

  async function fetchApiJson(path, session, authorization) {
    const response = await root.fetch(`${getOrigin()}${path}`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: buildApiHeaders(session, authorization, path)
    });
    const text = await response.text();
    return {
      status: response.status,
      text,
      json: safeJsonParse(text)
    };
  }

  async function listConversationsPage(session, authorization, offset, limit, isArchived) {
    const query = new URLSearchParams({
      offset: String(offset),
      limit: String(limit),
      order: "updated",
      is_archived: String(Boolean(isArchived)),
      is_starred: "false"
    });
    const path = `/backend-api/conversations?${query.toString()}`;
    const result = await fetchApiJson(path, session, authorization);
    if (result.status !== 200 || !isObject(result.json)) {
      throw new Error(`会话列表请求失败: HTTP ${result.status}`);
    }
    return result.json;
  }

  async function listAllConversations(session, authorization, onProgress) {
    const seen = new Map();
    for (const archived of [false, true]) {
      let offset = 0;
      while (true) {
        const payload = await listConversationsPage(session, authorization, offset, DEFAULT_PAGE_LIMIT, archived);
        const items = Array.isArray(payload.items) ? payload.items : [];
        const batchSize = Number(payload.limit) || items.length || DEFAULT_PAGE_LIMIT;
        const total = Number(payload.total) || offset + items.length;
        for (const item of items) {
          const id = pickString(item && item.id);
          if (id && !seen.has(id)) {
            seen.set(id, item);
          }
        }
        if (typeof onProgress === "function") {
          onProgress({
            archived,
            discovered: seen.size,
            pageOffset: offset,
            pageTotal: total
          });
        }
        offset += batchSize;
        if (!items.length || offset >= total) {
          break;
        }
      }
    }
    return Array.from(seen.values());
  }

  async function fetchConversationDetailOnce(session, authorization, conversationId) {
    const paths = [
      `/backend-api/conversation/${encodeURIComponent(conversationId)}`,
      `/backend-api/f/conversation/${encodeURIComponent(conversationId)}`
    ];
    let lastFailure = null;
    for (const path of paths) {
      const result = await fetchApiJson(path, session, authorization);
      if (result.status === 200 && isObject(result.json)) {
        return result.json;
      }
      if (result.status === 404 || result.status === 410) {
        continue;
      }
      lastFailure = new Error(`会话详情请求失败: HTTP ${result.status}`);
    }
    if (lastFailure) {
      throw lastFailure;
    }
    return null;
  }

  async function fetchConversationDetailWithRetries(session, authorization, conversationId) {
    let lastError = null;
    for (let attempt = 1; attempt <= DETAIL_RETRIES; attempt += 1) {
      try {
        return await fetchConversationDetailOnce(session, authorization, conversationId);
      } catch (error) {
        lastError = error;
        if (attempt >= DETAIL_RETRIES) {
          throw error;
        }
        await sleep(DETAIL_RETRY_DELAYS_MS[attempt - 1] || 1000);
      }
    }
    throw lastError || new Error("会话详情请求失败");
  }

  function createMissingDetail(conversationId, error) {
    const detail = {
      conversation_id: conversationId,
      detail_missing: true
    };
    const message = pickString(error && error.message);
    if (message) {
      detail.error = message;
    }
    return detail;
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB 请求失败"));
    });
  }

  function openDatabase() {
    if (!root.indexedDB) {
      return Promise.reject(new Error("当前环境不支持 IndexedDB，无法保存增量归档。"));
    }
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ARCHIVE_STORE)) {
          db.createObjectStore(ARCHIVE_STORE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(JOB_STORE)) {
          db.createObjectStore(JOB_STORE, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB 打开失败"));
    });
  }

  async function getStoreRecord(storeName, key) {
    const db = await openDatabase();
    try {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      return await requestToPromise(store.get(key));
    } finally {
      db.close();
    }
  }

  async function putStoreRecord(storeName, value) {
    const db = await openDatabase();
    try {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const result = await requestToPromise(store.put(value));
      await new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error("IndexedDB 写入失败"));
        tx.onabort = () => reject(tx.error || new Error("IndexedDB 事务已中止"));
      });
      return result;
    } finally {
      db.close();
    }
  }

  async function deleteStoreRecord(storeName, key) {
    const db = await openDatabase();
    try {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      await requestToPromise(store.delete(key));
      await new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("IndexedDB 删除失败"));
        tx.onabort = () => reject(tx.error || new Error("IndexedDB 事务已中止"));
      });
    } finally {
      db.close();
    }
  }

  function createJobRecord(params) {
    return {
      key: params.key,
      alias: params.alias,
      accountId: params.accountId,
      mode: params.mode,
      archive: params.archive,
      rawSummariesById: params.rawSummariesById,
      pendingIds: params.pendingIds,
      completedIds: params.completedIds || [],
      failedIds: params.failedIds || [],
      remoteTotal: params.remoteTotal,
      startedAt: params.startedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  function ensureJobShape(job, account, locale) {
    return createJobRecord({
      key: pickString(job && job.key, buildStorageKey(account)),
      alias: sanitizeAlias(job && job.alias, account.alias),
      accountId: pickString(job && job.accountId, account.account_id),
      mode: pickString(job && job.mode, "incremental"),
      archive: ensureArchiveShape(job && job.archive, account, locale),
      rawSummariesById: isObject(job && job.rawSummariesById) ? job.rawSummariesById : {},
      pendingIds: Array.isArray(job && job.pendingIds) ? job.pendingIds.filter(Boolean) : [],
      completedIds: Array.isArray(job && job.completedIds) ? job.completedIds.filter(Boolean) : [],
      failedIds: Array.isArray(job && job.failedIds) ? job.failedIds.filter(Boolean) : [],
      remoteTotal: Number(job && job.remoteTotal) || 0,
      startedAt: pickString(job && job.startedAt) || new Date().toISOString()
    });
  }

  function buildArchiveRecord(key, account, archive) {
    return {
      key,
      alias: account.alias,
      accountId: account.account_id,
      archive,
      updatedAt: new Date().toISOString()
    };
  }

  function updateJobStats(job, account) {
    if (!ui) {
      return;
    }
    const dirtyTotal = job.pendingIds.length + job.completedIds.length + job.failedIds.length;
    ui.stats.textContent = [
      `账号: ${account.alias}`,
      `远端会话: ${job.remoteTotal}`,
      `待处理: ${job.pendingIds.length}`,
      `已完成: ${job.completedIds.length}`,
      `失败/缺失: ${job.failedIds.length}`,
      `本次脏项: ${dirtyTotal}`
    ].join("\n");
  }

  function setStatus(message, tone) {
    if (!ui) {
      return;
    }
    ui.status.textContent = message;
    ui.status.dataset.tone = tone || "info";
  }

  function setBusy(busy) {
    if (!ui) {
      return;
    }
    for (const element of ui.actionButtons) {
      element.disabled = busy;
    }
  }

  function togglePanel(forceOpen) {
    if (!ui) {
      return;
    }
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : ui.panel.hidden;
    ui.panel.hidden = !shouldOpen;
  }

  function injectStyles() {
    const css = `
#${UI_ROOT_ID} {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2147483647;
  font-family: "SF Pro Display", "PingFang SC", "Hiragino Sans GB", sans-serif;
}
#${UI_ROOT_ID} .cg-archive-toggle {
  border: 0;
  border-radius: 999px;
  background: linear-gradient(135deg, #0d3b66, #2457a6);
  color: #fff;
  padding: 12px 18px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 12px 30px rgba(13, 59, 102, 0.35);
  cursor: pointer;
}
#${UI_ROOT_ID} .cg-archive-panel {
  margin-top: 12px;
  width: 320px;
  border-radius: 18px;
  padding: 16px;
  background: rgba(7, 18, 33, 0.96);
  color: #f7fafc;
  border: 1px solid rgba(142, 202, 230, 0.25);
  box-shadow: 0 22px 60px rgba(7, 18, 33, 0.45);
  backdrop-filter: blur(16px);
}
#${UI_ROOT_ID} .cg-archive-title {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 8px;
}
#${UI_ROOT_ID} .cg-archive-status,
#${UI_ROOT_ID} .cg-archive-stats {
  white-space: pre-line;
  font-size: 12px;
  line-height: 1.65;
}
#${UI_ROOT_ID} .cg-archive-status {
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.08);
  margin-bottom: 10px;
}
#${UI_ROOT_ID} .cg-archive-status[data-tone="error"] {
  background: rgba(190, 50, 77, 0.24);
  color: #ffd7df;
}
#${UI_ROOT_ID} .cg-archive-status[data-tone="success"] {
  background: rgba(66, 153, 105, 0.24);
  color: #d6ffe6;
}
#${UI_ROOT_ID} .cg-archive-stats {
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  margin-bottom: 12px;
}
#${UI_ROOT_ID} .cg-archive-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
#${UI_ROOT_ID} .cg-archive-actions button {
  border: 1px solid rgba(142, 202, 230, 0.18);
  border-radius: 12px;
  padding: 10px 12px;
  color: #f7fafc;
  background: rgba(255, 255, 255, 0.06);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
#${UI_ROOT_ID} .cg-archive-actions button:hover:enabled {
  background: rgba(142, 202, 230, 0.18);
}
#${UI_ROOT_ID} .cg-archive-actions button:disabled {
  cursor: wait;
  opacity: 0.5;
}
`;
    if (typeof GM_addStyle === "function") {
      GM_addStyle(css);
      return;
    }
    if (root.document.getElementById(STYLE_ID)) {
      return;
    }
    const style = root.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = css;
    root.document.head.appendChild(style);
  }

  async function getCurrentAccountContext() {
    const session = await fetchSession();
    const authorization = `Bearer ${pickString(session && session.accessToken)}`;
    const account = buildAccountMeta(session);
    return {
      session,
      authorization,
      account,
      key: buildStorageKey(account)
    };
  }

  async function refreshResumeHint() {
    if (!ui) {
      return;
    }
    try {
      const context = await getCurrentAccountContext();
      const job = await getStoreRecord(JOB_STORE, context.key);
      ui.resumeButton.hidden = !job;
    } catch {
      ui.resumeButton.hidden = true;
    }
  }

  async function downloadArchivePayload(archive) {
    const text = JSON.stringify(archive, null, 2) + "\n";
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const filename = buildFilename(archive.account && archive.account.alias ? archive.account.alias : archive.manifest.source_alias);
    try {
      if (typeof GM_download === "function") {
        try {
          await new Promise((resolve, reject) => {
            GM_download({
              url,
              name: filename,
              saveAs: true,
              onload: resolve,
              onerror: (error) => reject(error || new Error("GM_download 下载失败")),
              onabort: () => reject(new Error("下载已取消")),
              ontimeout: () => reject(new Error("下载超时"))
            });
          });
        } catch {
          const anchor = root.document.createElement("a");
          anchor.href = url;
          anchor.download = filename;
          anchor.style.display = "none";
          root.document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        }
      } else {
        const anchor = root.document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        anchor.style.display = "none";
        root.document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
    } finally {
      root.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  async function prepareSyncJob(context, forceFull) {
    setStatus("正在扫描远端会话列表…", "info");
    const archiveRecord = await getStoreRecord(ARCHIVE_STORE, context.key);
    const locale = getLocale();
    const baseArchive = ensureArchiveShape(archiveRecord && archiveRecord.archive, context.account, locale);
    const remoteItems = await listAllConversations(context.session, context.authorization, (progress) => {
      if (!ui) {
        return;
      }
      ui.stats.textContent = [
        `账号: ${context.account.alias}`,
        `已发现会话: ${progress.discovered}`,
        `扫描页游标: ${progress.pageOffset}`,
        `当前归档区: ${progress.archived ? "已归档" : "未归档"}`
      ].join("\n");
    });
    const planned = planIncrementalSync(baseArchive, remoteItems, forceFull || !archiveRecord);
    baseArchive.account = {
      ...baseArchive.account,
      ...context.account
    };
    baseArchive.conversations = planned.conversations;
    const rawSummariesById = {};
    for (const item of remoteItems) {
      const id = pickString(item && item.id);
      if (id) {
        rawSummariesById[id] = item;
        if (isObject(baseArchive.raw[id])) {
          baseArchive.raw[id].summary = item;
        }
      }
    }
    return createJobRecord({
      key: context.key,
      alias: context.account.alias,
      accountId: context.account.account_id,
      mode: forceFull ? "full" : "incremental",
      archive: baseArchive,
      rawSummariesById,
      pendingIds: planned.dirtyIds,
      remoteTotal: remoteItems.length
    });
  }

  async function processJob(context, job) {
    const locale = getLocale();
    const account = context.account;
    updateJobStats(job, account);
    if (!job.pendingIds.length) {
      const finalArchive = finalizeArchive(job.archive, account, locale);
      await putStoreRecord(ARCHIVE_STORE, buildArchiveRecord(context.key, account, finalArchive));
      await deleteStoreRecord(JOB_STORE, context.key);
      await downloadArchivePayload(finalArchive);
      setStatus("没有新增或变更会话，已直接下载完整归档。", "success");
      await refreshResumeHint();
      updateJobStats(createJobRecord({
        key: context.key,
        alias: account.alias,
        accountId: account.account_id,
        mode: job.mode,
        archive: finalArchive,
        rawSummariesById: {},
        pendingIds: [],
        completedIds: [],
        failedIds: [],
        remoteTotal: Array.isArray(finalArchive.conversations) ? finalArchive.conversations.length : 0
      }), account);
      return;
    }
    while (job.pendingIds.length) {
      const conversationId = job.pendingIds[0];
      setStatus(`正在同步会话 ${conversationId} …`, "info");
      updateJobStats(job, account);
      const rawSummary = job.rawSummariesById[conversationId] || (job.archive.raw && job.archive.raw[conversationId] && job.archive.raw[conversationId].summary) || {};
      let detail = null;
      let failed = false;
      try {
        detail = await fetchConversationDetailWithRetries(context.session, context.authorization, conversationId);
      } catch (error) {
        detail = createMissingDetail(conversationId, error);
        failed = true;
      }
      if (!detail) {
        detail = createMissingDetail(conversationId);
        failed = true;
      }
      job.archive.raw[conversationId] = {
        summary: rawSummary,
        detail
      };
      job.archive.records[conversationId] = {
        id: conversationId,
        messages: normalizeMessages(detail),
        metadata: isObject(detail && detail.metadata) ? detail.metadata : {}
      };
      job.pendingIds.shift();
      if (failed) {
        if (!job.failedIds.includes(conversationId)) {
          job.failedIds.push(conversationId);
        }
      } else if (!job.completedIds.includes(conversationId)) {
        job.completedIds.push(conversationId);
      }
      job.updatedAt = new Date().toISOString();
      await putStoreRecord(JOB_STORE, job);
    }
    const finalArchive = finalizeArchive(job.archive, account, locale);
    await putStoreRecord(ARCHIVE_STORE, buildArchiveRecord(context.key, account, finalArchive));
    await deleteStoreRecord(JOB_STORE, context.key);
    await downloadArchivePayload(finalArchive);
    const message = job.failedIds.length
      ? `同步完成，已下载完整归档；有 ${job.failedIds.length} 个会话详情缺失，后续增量会继续补抓。`
      : "同步完成，已下载完整归档。";
    setStatus(message, "success");
    updateJobStats(createJobRecord({
      key: context.key,
      alias: account.alias,
      accountId: account.account_id,
      mode: job.mode,
      archive: finalArchive,
      rawSummariesById: {},
      pendingIds: [],
      completedIds: job.completedIds,
      failedIds: job.failedIds,
      remoteTotal: job.remoteTotal
    }), account);
    await refreshResumeHint();
  }

  async function startSync(options) {
    const forceFull = Boolean(options && options.forceFull);
    const resume = Boolean(options && options.resume);
    const context = await getCurrentAccountContext();
    let job = null;
    if (resume) {
      const storedJob = await getStoreRecord(JOB_STORE, context.key);
      if (!storedJob) {
        throw new Error("当前账号没有可恢复的同步任务。");
      }
      job = ensureJobShape(storedJob, context.account, getLocale());
    } else {
      job = await prepareSyncJob(context, forceFull);
      await putStoreRecord(JOB_STORE, job);
    }
    await processJob(context, job);
  }

  async function downloadCurrentArchive() {
    const context = await getCurrentAccountContext();
    const archiveRecord = await getStoreRecord(ARCHIVE_STORE, context.key);
    if (!archiveRecord || !archiveRecord.archive) {
      throw new Error("当前账号还没有本地归档，请先执行一次同步。");
    }
    await downloadArchivePayload(finalizeArchive(archiveRecord.archive, context.account, getLocale()));
    setStatus("已下载本地缓存中的完整归档。", "success");
  }

  async function clearCurrentCache() {
    const confirmed = root.confirm("确认清理当前账号的本地归档缓存和未完成同步任务吗？");
    if (!confirmed) {
      return;
    }
    const context = await getCurrentAccountContext();
    await deleteStoreRecord(ARCHIVE_STORE, context.key);
    await deleteStoreRecord(JOB_STORE, context.key);
    updateJobStats(createJobRecord({
      key: context.key,
      alias: context.account.alias,
      accountId: context.account.account_id,
      mode: "incremental",
      archive: createEmptyArchive(context.account, getLocale()),
      rawSummariesById: {},
      pendingIds: [],
      completedIds: [],
      failedIds: [],
      remoteTotal: 0
    }), context.account);
    setStatus("当前账号的本地缓存已清理。", "success");
    await refreshResumeHint();
  }

  function createEmptyArchive(account, locale) {
    return {
      manifest: buildManifest(account.alias, locale || getLocale()),
      account: {
        ...account
      },
      conversations: [],
      records: {},
      raw: {}
    };
  }

  function runAction(handler) {
    togglePanel(true);
    if (runningTask) {
      setStatus("已有同步任务在运行，请稍后再试。", "error");
      return runningTask;
    }
    runningTask = (async () => {
      setBusy(true);
      try {
        await handler();
      } catch (error) {
        setStatus(pickString(error && error.message, "操作失败。"), "error");
        if (root.console && typeof root.console.error === "function") {
          root.console.error("[chatgpt-archive]", error);
        }
      } finally {
        runningTask = null;
        setBusy(false);
        await refreshResumeHint();
      }
    })();
    return runningTask;
  }

  function registerMenuCommands() {
    if (typeof GM_registerMenuCommand !== "function") {
      return;
    }
    GM_registerMenuCommand("ChatGPT 归档: 增量同步", () => {
      runAction(() => startSync({ forceFull: false, resume: false }));
    });
    GM_registerMenuCommand("ChatGPT 归档: 继续上次同步", () => {
      runAction(() => startSync({ resume: true }));
    });
    GM_registerMenuCommand("ChatGPT 归档: 强制全量重建", () => {
      runAction(() => startSync({ forceFull: true, resume: false }));
    });
    GM_registerMenuCommand("ChatGPT 归档: 下载当前完整归档", () => {
      runAction(() => downloadCurrentArchive());
    });
  }

  function install() {
    if (root.document.getElementById(UI_ROOT_ID)) {
      return;
    }
    injectStyles();
    const container = root.document.createElement("div");
    container.id = UI_ROOT_ID;
    container.innerHTML = `
      <button type="button" class="cg-archive-toggle">归档同步</button>
      <section class="cg-archive-panel" hidden>
        <div class="cg-archive-title">ChatGPT 增量归档</div>
        <div class="cg-archive-status" data-tone="info">尚未开始同步。</div>
        <div class="cg-archive-stats">账号: 未检测
远端会话: 0
待处理: 0
已完成: 0
失败/缺失: 0
本次脏项: 0</div>
        <div class="cg-archive-actions">
          <button type="button" data-action="sync">增量同步归档</button>
          <button type="button" data-action="resume" hidden>继续上次同步</button>
          <button type="button" data-action="download">下载当前归档</button>
          <button type="button" data-action="rebuild">强制全量重建</button>
          <button type="button" data-action="clear">清理本地缓存</button>
          <button type="button" data-action="close">收起面板</button>
        </div>
      </section>
    `;
    root.document.body.appendChild(container);
    ui = {
      root: container,
      toggle: container.querySelector(".cg-archive-toggle"),
      panel: container.querySelector(".cg-archive-panel"),
      status: container.querySelector(".cg-archive-status"),
      stats: container.querySelector(".cg-archive-stats"),
      resumeButton: container.querySelector('[data-action="resume"]'),
      actionButtons: Array.from(container.querySelectorAll(".cg-archive-actions button"))
    };
    ui.toggle.addEventListener("click", () => togglePanel());
    container.querySelector('[data-action="sync"]').addEventListener("click", () => {
      runAction(() => startSync({ forceFull: false, resume: false }));
    });
    container.querySelector('[data-action="resume"]').addEventListener("click", () => {
      runAction(() => startSync({ resume: true }));
    });
    container.querySelector('[data-action="download"]').addEventListener("click", () => {
      runAction(() => downloadCurrentArchive());
    });
    container.querySelector('[data-action="rebuild"]').addEventListener("click", () => {
      runAction(() => startSync({ forceFull: true, resume: false }));
    });
    container.querySelector('[data-action="clear"]').addEventListener("click", () => {
      runAction(() => clearCurrentCache());
    });
    container.querySelector('[data-action="close"]').addEventListener("click", () => {
      togglePanel(false);
    });
    registerMenuCommands();
    refreshResumeHint().catch(() => {});
  }

  return {
    SCRIPT_VERSION,
    sanitizeAlias,
    deriveAlias,
    buildAccountMeta,
    buildSummary,
    normalizeStoredSummary,
    normalizeMessage,
    normalizeMessages,
    sortConversationSummaries,
    mergeRemoteSummaries,
    isConversationDirty,
    collectDirtyConversationIds,
    planIncrementalSync,
    ensureArchiveShape,
    finalizeArchive,
    buildStorageKey,
    buildFilename,
    install
  };
});
