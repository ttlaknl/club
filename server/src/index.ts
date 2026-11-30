import express from 'express';
import cors from 'cors';
import { seedDatabase } from './db/seed';
import { closeDatabase, getDbPath } from './db/database';
import { warnIfUsingDefaultSecrets } from './utils/security';
import { memberRouter } from './routes/memberRoutes';
import { bookingRouter } from './routes/bookingRoutes';
import { posRouter } from './routes/posRoutes';
import { custodyRouter } from './routes/custodyRoutes';
import { adminRouter } from './routes/adminRoutes';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ClubHarmony Backend API',
    dbPath: getDbPath(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/members', memberRouter);
app.use('/api/bookings', bookingRouter);
app.use('/api/pos', posRouter);
app.use('/api/custody', custodyRouter);
app.use('/api/admin', adminRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[API Error]', err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({ error: err?.message || '服务器内部错误' });
});

async function bootstrap() {
  warnIfUsingDefaultSecrets();
  // 初始化建表与演示数据
  await seedDatabase(false);

  const server = app.listen(PORT, () => {
    console.log(`==================================================`);
    console.log(`🏯 澜庭私密会所管理系统 API 服务已启动`);
    console.log(`🌐 服务地址: http://localhost:${PORT}/api/health`);
    console.log(`💾 数据库连接: ${getDbPath()}`);
    console.log(`==================================================`);
  });

  const shutdown = async (signal: string) => {
    console.log(`🛑 收到退出信号 (${signal})，正在优雅关闭服务与数据库连接...`);
    server.close(async () => {
      await closeDatabase().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('❌ 服务启动失败:', err);
  process.exit(1);
});
