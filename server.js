import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeSamples } from './lib/sample-analyzer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Cache for analyzed samples (populated on startup)
let samplesCache = null;

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// GET /api/samples - return JSON array of analyzed samples
app.get('/api/samples', async (req, res) => {
  try {
    if (!samplesCache) {
      samplesCache = await analyzeSamples(path.join(__dirname, 'samples'));
    }
    res.json(samplesCache);
  } catch (err) {
    console.error('Error analyzing samples:', err);
    res.status(500).json({ error: 'Failed to analyze samples' });
  }
});

// GET /api/samples/:filename - serve a WAV file
app.get('/api/samples/:filename', (req, res) => {
  const filename = decodeURIComponent(req.params.filename);
  const filePath = path.join(__dirname, 'samples', filename);

  res.set('Content-Type', 'audio/wav');
  res.sendFile(filePath, (err) => {
    if (err) {
      if (!res.headersSent) {
        res.status(404).json({ error: 'File not found' });
      }
    }
  });
});

// Analyze samples on startup and cache the result, then start server
async function start() {
  try {
    samplesCache = await analyzeSamples(path.join(__dirname, 'samples'));
    console.log(`Analyzed ${samplesCache.length} samples`);
  } catch (err) {
    console.error('Warning: Could not pre-analyze samples:', err.message);
  }

  app.listen(PORT, () => {
    console.log('Sample Chopper running on http://localhost:3000');
  });
}

start();
