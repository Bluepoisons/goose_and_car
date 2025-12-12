const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const { initSchema, run, get, all } = require('./db');

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

function nowIso() {
  return new Date().toISOString();
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || null;
}

async function main() {
  await initSchema();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  // Start a new game session
  app.post('/api/sessions/start', async (req, res) => {
    try {
      const id = crypto.randomUUID();
      const startedAt = nowIso();
      const userAgent = req.headers['user-agent'] || null;
      const ip = getClientIp(req);

      const usernameRaw = typeof req.body?.username === 'string' ? req.body.username : '';
      const username = usernameRaw.trim().slice(0, 24) || null;

      await run(
        'INSERT INTO sessions (id, started_at, username, user_agent, ip, last_score) VALUES (?, ?, ?, ?, ?, 0)',
        [id, startedAt, username, userAgent, ip]
      );

      res.json({ sessionId: id, startedAt });
    } catch (err) {
      res.status(500).json({ error: 'failed_to_start_session' });
    }
  });

  // Realtime progress updates (score/elapsed)
  app.post('/api/sessions/:id/update', async (req, res) => {
    try {
      const sessionId = req.params.id;
      const score = Number(req.body?.score);
      const elapsedMs = Number(req.body?.elapsedMs);

      if (!Number.isFinite(score) || !Number.isFinite(elapsedMs) || score < 0 || elapsedMs < 0) {
        return res.status(400).json({ error: 'invalid_payload' });
      }

      const ts = nowIso();

      const existing = await get('SELECT id FROM sessions WHERE id = ?', [sessionId]);
      if (!existing) return res.status(404).json({ error: 'session_not_found' });

      await run(
        'INSERT INTO session_updates (session_id, ts, elapsed_ms, score) VALUES (?, ?, ?, ?)',
        [sessionId, ts, Math.floor(elapsedMs), Math.floor(score)]
      );

      await run('UPDATE sessions SET last_score = ? WHERE id = ?', [Math.floor(score), sessionId]);

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'failed_to_update_session' });
    }
  });

  // End a session (final score)
  app.post('/api/sessions/:id/end', async (req, res) => {
    try {
      const sessionId = req.params.id;
      const finalScore = Number(req.body?.finalScore);
      const durationMs = Number(req.body?.durationMs);

      if (!Number.isFinite(finalScore) || !Number.isFinite(durationMs) || finalScore < 0 || durationMs < 0) {
        return res.status(400).json({ error: 'invalid_payload' });
      }

      const endedAt = nowIso();

      const existing = await get('SELECT id FROM sessions WHERE id = ?', [sessionId]);
      if (!existing) return res.status(404).json({ error: 'session_not_found' });

      await run(
        'UPDATE sessions SET ended_at = ?, duration_ms = ?, final_score = ?, last_score = ? WHERE id = ?',
        [endedAt, Math.floor(durationMs), Math.floor(finalScore), Math.floor(finalScore), sessionId]
      );

      res.json({ ok: true, endedAt });
    } catch (err) {
      res.status(500).json({ error: 'failed_to_end_session' });
    }
  });

  // Simple leaderboard
  app.get('/api/leaderboard', async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
      const rows = await all(
        `SELECT id, username, started_at, ended_at, duration_ms, final_score
         FROM sessions
         WHERE final_score IS NOT NULL
         ORDER BY final_score DESC, duration_ms ASC
         LIMIT ?`,
        [limit]
      );
      res.json({ rows });
    } catch (err) {
      res.status(500).json({ error: 'failed_to_get_leaderboard' });
    }
  });

  // Session detail + latest updates
  app.get('/api/sessions/:id', async (req, res) => {
    try {
      const sessionId = req.params.id;
      const session = await get('SELECT * FROM sessions WHERE id = ?', [sessionId]);
      if (!session) return res.status(404).json({ error: 'session_not_found' });

      const updates = await all(
        'SELECT ts, elapsed_ms, score FROM session_updates WHERE session_id = ? ORDER BY id DESC LIMIT 200',
        [sessionId]
      );

      res.json({ session, updates });
    } catch (err) {
      res.status(500).json({ error: 'failed_to_get_session' });
    }
  });

  app.listen(PORT, () => {
    console.log(`Backend listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
