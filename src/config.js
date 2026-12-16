'use strict';
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

// zona waktu untuk batas hari ringkasan harian (mis. TZ=Asia/Makassar)
if (process.env.TZ) process.env.TZ = process.env.TZ.trim();

const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};

const config = {
  port: int(process.env.PORT, 2552),
  host: process.env.HOST || '0.0.0.0',
  password: process.env.DASHBOARD_PASSWORD || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  sessionHours: int(process.env.SESSION_HOURS, 24),
  trustProxy: process.env.TRUST_PROXY === '1',
  dbPath: path.resolve(__dirname, '..', process.env.DB_PATH || './data/monitor.db'),
  retentionDays: int(process.env.RETENTION_DAYS, 30),
  pollInterval: int(process.env.POLL_INTERVAL, 10),
  countInterval: int(process.env.COUNT_INTERVAL, 30),
  storeInterval: int(process.env.STORE_INTERVAL, 60),
  snmpTimeout: int(process.env.SNMP_TIMEOUT, 3000),
  snmpRetries: Math.max(0, parseInt(process.env.SNMP_RETRIES ?? '1', 10) || 0),
  concurrency: int(process.env.POLL_CONCURRENCY, 10),
  dailyRetentionDays: int(process.env.DAILY_RETENTION_DAYS, 730),
};

if (!config.sessionSecret) {
  config.sessionSecret = crypto.randomBytes(32).toString('hex');
  config.sessionSecretGenerated = true;
}

module.exports = config;
