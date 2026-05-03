# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

DataGenie - 基于推理大模型的智能数据清洗与处理系统。一个 React 前端 + Express 后端的全栈应用，通过 AI 辅助完成数据分析、缺失值补全、数据平衡和导出。

## 常用命令

### 前端
```bash
npm install                          # 安装依赖
npm run dev                          # 启动开发服务器 (端口 3000)
npm run build                        # 生产构建
npm run preview                      # 预览生产构建
```

### 后端
```bash
cd backend
npm install                          # 安装依赖
npm run dev                          # 开发模式 (tsx watch, 端口 3005)
npm run build                        # 编译 TypeScript
npm start                            # 运行编译后的服务
```

### 环境变量
前端需要 `.env.local`，后端需要 `backend/.env`，均需配置：
- `GEMINI_API_KEY` — Google Gemini API 密钥（前端直接调用 Gemini SDK）
- `DEEPSEEK_API_KEY` — DeepSeek API 密钥（前端和后端均用作 fallback）

## 架构

### 前端 (根目录)

扁平结构，无 `src/` 目录：

- **`App.tsx`** — 顶层组件，管理流水线状态机：`UPLOAD → ANALYSIS → IMPUTATION → BALANCING → EXPORT`。协调所有步骤间的数据流和 session 持久化。
- **`index.tsx`** — React DOM 入口。
- **`types.ts`** — 所有共享类型：`ProcessingStep` 枚举、`DataRow`、`ColumnStat`、`ImputationStrategy`、`BalancingConfig`、`ChatMessage`、`SessionMetadata`。
- **`services/dataUtils.ts`** — 纯前端数据算法：统计计算、相关性矩阵、特征重要性（correlation/ANOVA）、缺失值补全、SMOTE/SMOTE-NC/Borderline-SMOTE/ADASYN 平衡采样。作为后端 API 不可用时的 fallback。
- **`services/geminiService.ts`** — AI 服务编排层，优先调用 Gemini，失败时 fallback 到 DeepSeek。
- **`services/deepseekService.ts`** — DeepSeek API 直接调用（REST POST to `api.deepseek.com/v1`）。
- **`services/apiService.ts`** — 后端 REST API 客户端（base URL 默认 `http://localhost:3005/api`）。
- **`services/storageService.ts`** — IndexedDB 封装，按处理步骤分块存储数据快照（chunk size 500 行），支持 session 持久化。
- **`components/`** — `FileUpload`、`Analysis`、`Imputation`、`Balancing`、`ExportView`、`ChatAssistant`、`ProcessingModal`。

**关键设计决策**：数据操作采用双层策略 — 优先调用后端 API，失败时自动降级到 `dataUtils.ts` 中的纯前端实现。AI 推荐同理（Gemini → DeepSeek fallback）。

### 后端 (`backend/`)

Express.js + TypeScript，端口 3005：

- **`src/server.ts`** — 应用入口，注册中间件（helmet、cors、morgan）和路由，同时挂载 WebSocket。
- **`src/api/routes/analyze.ts`** — 数据分析端点。
- **`src/api/routes/impute.ts`** — 缺失值补全端点。
- **`src/api/routes/balance.ts`** — 数据平衡端点。
- **`src/api/routes/ai.ts`** — AI 功能端点（摘要生成、补全/平衡建议、对话）。
- **`src/api/websocket.ts`** — WebSocket 服务，用于实时处理进度推送。
- **`src/services/aiService.ts`** — 后端 AI 服务封装。
- **`src/config/index.ts`** — 配置中心，从 `.env` 加载环境变量。
- **`src/utils/dataUtils.ts`** — 后端数据处理工具函数。
- **`src/types.ts`** — 后端类型定义。

### 数据流

1. 用户上传 CSV/JSON → `FileUpload` 用 PapaParse 解析
2. 数据写入 IndexedDB（分块存储，key 格式 `{step}_chunk_{N}` + `{step}_meta`）
3. 每个流水线步骤从 IndexedDB 读取当前数据快照
4. 操作结果写入下一步骤的快照，同时更新 session
5. 刷新页面后从 IndexedDB 恢复 session 和步骤状态

### 前端 AI 调用路径

所有 AI 调用从前端直接发出（不走后端代理），`geminiService.ts` 使用 Google GenAI SDK（`@google/genai`），DeepSeek 使用原始 `fetch`。Vite 在构建时将 `GEMINI_API_KEY` 和 `DEEPSEEK_API_KEY` 注入为 `process.env.*`。

### Tailwind CSS

通过 CDN 加载（`index.html` 中的 `<script src="https://cdn.tailwindcss.com">`），自定义主题色 `primary: '#4f46e5'`、`secondary: '#10b981'`。
