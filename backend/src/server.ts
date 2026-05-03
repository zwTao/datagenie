import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config';
import { setupWebSocket } from './api/websocket';

// 导入路由
import analyzeRouter from './api/routes/analyze';
import imputeRouter from './api/routes/impute';
import balanceRouter from './api/routes/balance';
import aiRouter from './api/routes/ai';

const app = express();
const server = http.createServer(app);

// 设置WebSocket
const wss = setupWebSocket(server);

// 中间件
app.use(helmet());
app.use(cors(config.cors));
app.use(morgan('combined'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// 路由
app.use('/api/analyze', analyzeRouter);
app.use('/api/impute', imputeRouter);
app.use('/api/balance', balanceRouter);
app.use('/api/ai', aiRouter);

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404处理
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// 错误处理中间件
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// 启动服务器
const PORT = config.port;
server.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log(`WebSocket server available on ws://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

export default app;
