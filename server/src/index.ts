import express from 'express';
import path from 'node:path';
import { errorHandler } from './middleware/error.js';
import { configRouter } from './routes/config.js';
import { createFilesRouter } from './routes/files.js';
import { createDetectRouter } from './routes/detect.js';
import { createApplyRouter } from './routes/apply.js';
import { rejectionsRouter } from './routes/rejections.js';
import { UPLOADS_DIR } from './constants.js';

const PORT = Number(process.env.PORT) || 3001;
const uploadsBase = path.resolve(UPLOADS_DIR);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/config', configRouter);
app.use('/api/files', createFilesRouter({ uploadsBase }));
app.use('/api/jobs', createDetectRouter({ uploadsBase }));
app.use('/api/jobs', createApplyRouter({ uploadsBase }));
app.use('/api/rejections', rejectionsRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
