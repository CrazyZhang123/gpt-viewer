const test = require("node:test");
const assert = require("node:assert/strict");

const userscript = require("./chatgpt_archive.user.js");

test("sanitizeAlias 只保留允许字符并回退到后备值", () => {
  assert.equal(userscript.sanitizeAlias(" Foo Bar/@baz ", ""), "Foo-Bar-baz");
  assert.equal(userscript.sanitizeAlias("!!!", "account_1"), "account_1");
});

test("deriveAlias 优先使用邮箱本地部分", () => {
  const alias = userscript.deriveAlias({
    user: { email: "alice.demo+lab@example.com", name: "Alice Demo" },
    account: { id: "acct-1" }
  });
  assert.equal(alias, "alice.demo-lab");
});

test("normalizeStoredSummary 保留已有 summary 字段", () => {
  const summary = userscript.normalizeStoredSummary({
    id: "conv-1",
    title: "旧标题",
    last_updated: "2026-04-13T10:00:00Z",
    metadata: {}
  });
  assert.deepEqual(summary, {
    id: "conv-1",
    title: "旧标题",
    last_updated: "2026-04-13T10:00:00Z",
    is_archived: undefined,
    is_starred: undefined,
    metadata: {}
  });
});

test("normalizeMessages 支持 mapping 结构", () => {
  const messages = userscript.normalizeMessages({
    mapping: {
      first: {
        parent: "root",
        message: {
          id: "msg-1",
          author: { role: "user" },
          create_time: "1710000000",
          content: { parts: ["你好"] },
          metadata: { a: 1 }
        }
      }
    }
  });
  assert.deepEqual(messages, [
    {
      id: "msg-1",
      parent_id: "root",
      author_role: "user",
      created_at: "1710000000",
      content_blocks: ["你好"],
      attachments: [],
      metadata: { a: 1 }
    }
  ]);
});

test("mergeRemoteSummaries 会覆盖远端变更并保留本地旧会话", () => {
  const merged = userscript.mergeRemoteSummaries(
    [
      {
        id: "conv-old",
        title: "旧会话",
        last_updated: "2026-04-10T10:00:00Z",
        metadata: {}
      },
      {
        id: "conv-1",
        title: "旧标题",
        last_updated: "2026-04-11T10:00:00Z",
        metadata: {}
      }
    ],
    [
      {
        id: "conv-1",
        title: "新标题",
        update_time: "2026-04-13T09:00:00Z",
        is_archived: false,
        is_starred: false
      }
    ]
  );
  assert.deepEqual(
    merged.map((item) => [item.id, item.title, item.last_updated]),
    [
      ["conv-1", "新标题", "2026-04-13T09:00:00Z"],
      ["conv-old", "旧会话", "2026-04-10T10:00:00Z"]
    ]
  );
});

test("collectDirtyConversationIds 仅返回新增、更新时间变化或缺失详情的会话", () => {
  const archive = {
    conversations: [
      { id: "conv-1", title: "A", last_updated: "2026-04-13T09:00:00Z", metadata: {} },
      { id: "conv-2", title: "B", last_updated: "2026-04-12T09:00:00Z", metadata: {} }
    ],
    records: {
      "conv-1": { id: "conv-1", messages: [{ id: "m1" }] },
      "conv-2": { id: "conv-2", messages: [] }
    },
    raw: {
      "conv-1": { detail: { ok: true } },
      "conv-2": { detail: { detail_missing: true } }
    }
  };
  const dirtyIds = userscript.collectDirtyConversationIds(
    archive,
    [
      { id: "conv-1", title: "A", update_time: "2026-04-13T09:00:00Z" },
      { id: "conv-2", title: "B", update_time: "2026-04-12T09:00:00Z" },
      { id: "conv-3", title: "C", update_time: "2026-04-13T11:00:00Z" }
    ],
    false
  );
  assert.deepEqual(dirtyIds, ["conv-2", "conv-3"]);
});

test("planIncrementalSync 在合并 summary 前先计算脏会话", () => {
  const archive = {
    conversations: [
      { id: "conv-1", title: "A", last_updated: "2026-04-10T09:00:00Z", metadata: {} }
    ],
    records: {
      "conv-1": { id: "conv-1", messages: [{ id: "m1" }] }
    },
    raw: {
      "conv-1": { detail: { ok: true } }
    }
  };
  const plan = userscript.planIncrementalSync(
    archive,
    [
      { id: "conv-1", title: "A", update_time: "2026-04-13T09:00:00Z" }
    ],
    false
  );
  assert.deepEqual(plan.dirtyIds, ["conv-1"]);
  assert.equal(plan.conversations[0].last_updated, "2026-04-13T09:00:00Z");
});

test("finalizeArchive 生成完整 manifest 并保持排序", () => {
  const archive = userscript.finalizeArchive(
    {
      manifest: { exported_at: "old", source_alias: "old" },
      account: { alias: "old" },
      conversations: [
        { id: "conv-1", title: "A", last_updated: "2026-04-11T09:00:00Z", metadata: {} },
        { id: "conv-2", title: "B", last_updated: "2026-04-13T09:00:00Z", metadata: {} }
      ],
      records: {},
      raw: {}
    },
    {
      alias: "account-1",
      account_id: "acct-1"
    },
    "zh-CN"
  );
  assert.equal(archive.manifest.source_alias, "account-1");
  assert.equal(archive.account.alias, "account-1");
  assert.deepEqual(
    archive.conversations.map((item) => item.id),
    ["conv-2", "conv-1"]
  );
  assert.match(archive.manifest.exported_at, /^\d{4}-\d{2}-\d{2}T/);
});
