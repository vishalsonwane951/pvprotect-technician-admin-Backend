// server.js
// ✅ dotenv MUST be the very first import so all env vars are ready
import dotenv from 'dotenv';
dotenv.config();

// Quick credential check on startup — remove after confirming it works
console.log('KEY:   ', process.env.AWS_ACCESS_KEY_ID    ? '✅ loaded' : '❌ MISSING');
console.log('SECRET:', process.env.AWS_SECRET_ACCESS_KEY ? '✅ loaded' : '❌ MISSING');
console.log('PDF BUCKET:', process.env.S3_PDF_BUCKET_NAME        ? '✅ loaded' : '❌ MISSING');
console.log('IMAGE BUCKET:', process.env.S3_BUCKET_NAME_IMAGES        ? '✅ loaded' : '❌ MISSING');

import express from 'express';
// import cors from 'cors';
import reportsRouter from './routes/reports.js';
import assignRoutes from './routes/assign.js';

const app = express();
const PORT = process.env.PORT || 5000;

// ─── Middleware ───────────────────────────────────────────────────────────────
// app.use(cors({
//   origin: process.env.CLIENT_URL || 'http://localhost:3000',
//   methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
//   allowedHeaders: ['Content-Type'],
// }));

// Replace whatever cors setup you have with this exact block
// Place it as the VERY FIRST middleware, before anything else

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'http://localhost:3000');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Photos no longer travel through the API as base64 — they're uploaded
// directly from the browser to S3 via presigned URLs, and the report only
// carries S3 object keys. 10mb is plenty for the rest of the report payload.
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    env: process.env.NODE_ENV || 'development',
    awsKey: process.env.AWS_ACCESS_KEY_ID ? '✅ loaded' : '❌ MISSING',
    s3Bucket: process.env.S3_BUCKET_NAME ? '✅ loaded' : '❌ MISSING',
  });
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api', reportsRouter);
app.use('/api', assignRoutes);


// ─── 404 Handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n✅ Server running on http://localhost:${PORT}`);
  console.log(`   DynamoDB table : ${process.env.DYNAMODB_TABLE_NAME || 'solar_audit_reports_draft'}`);
  console.log(`   S3 bucket      : ${process.env.S3_BUCKET_NAME_IMAGES || 'NOT SET'}`);
  console.log(`   AWS region     : ${process.env.AWS_REGION || 'ap-south-1'}`);
  console.log(`   Client origin  : ${process.env.CLIENT_URL || 'http://localhost:3000'}\n`);
});