# GPT Viewer

一个基于 React + Vite 的 ChatGPT 对话归档本地查看器，支持导入 `.json` 归档并按会话浏览消息内容。

## 项目状态

- 当前版本：`0.1.0`
- 项目定位：离线查看器（不调用在线模型）
- 适用场景：本地浏览、检索、复用已导出的 ChatGPT 对话记录

## 功能概览

- 导入聊天归档：支持一次导入多个 `.json` 文件。
- 多账号切换：按 `source_alias` 维度保存归档并切换查看。
- 会话列表与搜索：按标题快速检索已导入对话。
- 对话渲染：
  - Markdown / GFM（列表、表格、任务列表等）
  - 数学公式（KaTeX）
  - Mermaid 图（预览、缩放、源码查看、SVG 下载）
  - 附件与元数据摘要展示
- 项目管理（本地）：可创建并进入项目页面（当前为基础结构）。
- 本地持久化：
  - `IndexedDB`：保存归档数据
  - `localStorage`：保存当前账号、侧边栏状态、项目列表

## 技术栈

- React 18
- TypeScript
- Vite 5
- React Router 6
- react-markdown + remark-gfm + remark-math + rehype-katex
- Mermaid
- idb（IndexedDB 封装）

## 开发命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动开发服务器（默认 `4173`） |
| `pnpm build` | TypeScript 编译 + 生产构建 |
| `pnpm preview` | 本地预览构建产物 |

## 快速开始

### 1) 安装依赖

```bash
cd "/Users/zjj/workspace/chat/viewer"
pnpm install
```

> 如果你使用 npm，也可以执行 `npm install`。

### 2) 启动开发环境

```bash
pnpm dev
```

默认地址：`http://localhost:4173`

### 3) 构建与预览

```bash
pnpm build
pnpm preview
```

## 使用方式

1. 启动项目后，在左侧点击“导入对话”。
2. 选择一个或多个 ChatGPT 归档 `.json` 文件。
3. 在“最近”列表中选择会话进入查看。
4. 可使用“搜索聊天”按标题过滤会话。

## 配套插件文件

如果你在 `viewer` 项目内配合油猴导出脚本使用，插件副本文件位于：

- `./插件/chatgpt_archive.user.js`
- `./插件/chatgpt_archive_userscript.test.js`

## 数据存储说明

- 归档数据：保存在浏览器 `IndexedDB`（数据库名 `chatgpt-viewer`，对象仓库 `archives`）。
- 界面状态与项目数据：保存在 `localStorage`。
- 所有数据仅在本机浏览器保存，不会自动上传到任何服务器。

## 归档数据格式（最小建议）

导入逻辑会做一定兼容与归一化，建议输入 JSON 至少包含以下结构：

```json
{
  "manifest": {
    "source_alias": "my-account"
  },
  "account": {
    "name": "Your Name",
    "email": "you@example.com"
  },
  "conversations": [
    {
      "id": "conversation-id",
      "title": "对话标题"
    }
  ],
  "records": {
    "conversation-id": {
      "messages": [
        {
          "id": "msg-1",
          "author_role": "user",
          "content_blocks": [{ "text": "你好" }]
        }
      ]
    }
  }
}
```

兼容要点：

- `conversation.id` 也可来自 `conversationId`。
- 消息文本支持 `content_blocks` / `contentBlocks` / `text`。
- 作者角色支持 `author_role` / `authorRole` / `author.role` / `role`。

## 项目结构

```text
viewer/
├─ public/               # 静态资源
├─ src/
│  ├─ components/        # 组件（含 MessageBubble 渲染核心）
│  ├─ routes/            # 页面路由
│  ├─ store/             # 归档与项目状态管理
│  ├─ utils/             # 归档标准化、存储封装
│  ├─ styles/            # 全局样式
│  ├─ types/             # 类型定义
│  ├─ App.tsx
│  └─ main.tsx
├─ index.html
├─ vite.config.ts
└─ tsconfig.json
```

## 当前限制

- 当前是“查看器”定位，聊天输入框仅用于 UI 展示，不会调用真实模型。
- 项目页（Project）目前是基础占位与本地管理能力，未与会话进行完整关联。
- 未包含后端服务，所有数据仅保存在浏览器本地。

## 计划中的增强

- 支持会话级导出（Markdown / JSON）。
- 支持按时间、标签、关键词组合筛选。
- 支持更完整的附件类型预览与下载。
