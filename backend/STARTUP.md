# 后端服务启动指南

## 环境准备

1. **安装Node.js**
   - 版本要求：18.0.0 或更高
   - 下载地址：https://nodejs.org/

2. **安装依赖**
   ```bash
   # 在backend目录下执行
   npm install
   ```

3. **配置API密钥**
   - 确保根目录的 `.env.local` 文件中已配置 `GEMINI_API_KEY`
   - 格式：`GEMINI_API_KEY=your_api_key_here`

## 启动命令

### 开发模式
```bash
# 在backend目录下执行
npm run dev
```

### 生产模式
```bash
# 构建
npm run build

# 启动
npm start
```

## 服务信息

- **后端API地址**: http://localhost:3001
- **WebSocket地址**: ws://localhost:3001
- **健康检查**: http://localhost:3001/health

## API端点

| 端点 | 方法 | 功能 |
|------|------|------|
| `/api/analyze` | POST | 数据分析 |
| `/api/impute` | POST | 缺失值补全 |
| `/api/balance` | POST | 数据平衡 |
| `/api/ai/summary` | POST | AI数据摘要 |
| `/api/ai/recommend/imputation` | POST | 缺失值补全推荐 |
| `/api/ai/recommend/balancing` | POST | 数据平衡推荐 |
| `/api/ai/chat` | POST | AI对话 |

## 前端配置

前端会自动连接到 `http://localhost:3001/api`，无需额外配置。

## 测试步骤

1. 启动后端服务
2. 启动前端服务（根目录的 `npm run dev`）
3. 访问 http://localhost:5173
4. 上传测试数据进行测试

## 故障排查

### 常见问题

1. **API Key 错误**
   - 检查 `.env.local` 文件中的 `GEMINI_API_KEY` 是否正确
   - 确保API Key有足够的配额

2. **端口占用**
   - 检查3001端口是否被占用
   - 可以修改 `config/index.ts` 中的端口配置

3. **CORS错误**
   - 确保前端运行在 http://localhost:5173
   - 可以修改 `config/index.ts` 中的CORS配置

4. **内存不足**
   - 对于大数据集，可能需要增加Node.js内存限制
   - 命令：`NODE_OPTIONS="--max-old-space-size=4096" npm run dev`

## 性能优化

- **大数据集**：建议处理100万行以内的数据
- **计算密集型任务**：SMOTE等算法可能需要较长时间
- **并发请求**：建议限制并发API调用数量

## 日志

- 开发模式下，日志会输出到控制台
- 生产模式下，建议配置专门的日志系统
