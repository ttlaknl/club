import express from 'express';
import cors from 'cors';
import { seedDatabase } from './db/seed';
import { getDbPath } from './db/database';
import { memberRouter } from './routes/memberRoutes';
import { bookingRouter } from './routes/bookingRoutes';
import { posRouter } from './routes/posRoutes';
import { custodyRouter } from './routes/custodyRoutes';
import { adminRouter } from './routes/adminRoutes';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// 初始化建表与演示数据
seedDatabase(false);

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

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🏯 澜庭私密会所管理系统 API 服务已启动`);
  console.log(`🌐 服务地址: http://localhost:${PORT}/api/health`);
  console.log(`💾 数据库文件: ${getDbPath()}`);
  console.log(`==================================================`);
});
