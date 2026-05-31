const express = require('express');
const fs = require('fs');
const path = require('path');
const { Transformer } = require('markmap-lib');
const { fillTemplate } = require('markmap-render');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'web')));

const MAPS_DIR = path.join(__dirname, 'maps');
const OUTPUT_DIR = path.join(__dirname, 'output');

function isXMindMark(md) {
  return /^\[.+\]/m.test(md);
}

function renderMarkmap(md) {
  const t = new Transformer();
  const { root, features } = t.transform(md);
  const { scripts, styles } = t.getUsedAssets(features);
  return fillTemplate(root, { scripts, styles });
}

async function renderXMindMark(md) {
  const { createMapByXMindMark } = require('@markxmind/markxmind-core');
  // Convert xmindmark to markmap-compatible markdown for rendering
  // Use xmindmark parser then render as markmap
  const lines = md.split('\n');
  const converted = lines.map(l => l.replace(/^\[(.+)\]\s*/, '[$1] ')).join('\n');
  return renderMarkmap(converted);
}

async function render(md) {
  if (isXMindMark(md)) return renderXMindMark(md);
  return renderMarkmap(md);
}

// Generate mind map from markdown string
app.post('/api/generate', async (req, res) => {
  try {
    const { markdown, name } = req.body;
    if (!markdown) return res.status(400).json({ error: 'markdown required' });
    const html = await render(markdown);
    const filename = (name || `map-${Date.now()}`) + '.html';
    const outPath = path.join(OUTPUT_DIR, filename);
    fs.writeFileSync(outPath, html);
    if (name) {
      fs.writeFileSync(path.join(MAPS_DIR, name + '.md'), markdown);
    }
    res.json({ filename, html });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Preview only (no save)
app.post('/api/preview', async (req, res) => {
  try {
    const { markdown } = req.body;
    if (!markdown) return res.status(400).json({ error: 'markdown required' });
    const html = await render(markdown);
    res.json({ html });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// List saved maps
app.get('/api/maps', (req, res) => {
  const files = fs.existsSync(MAPS_DIR)
    ? fs.readdirSync(MAPS_DIR).filter(f => f.endsWith('.md'))
    : [];
  res.json(files.map(f => ({
    name: f.replace('.md', ''),
    md: fs.readFileSync(path.join(MAPS_DIR, f), 'utf8'),
  })));
});

// Get single map
app.get('/api/maps/:name', (req, res) => {
  const file = path.join(MAPS_DIR, req.params.name + '.md');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'not found' });
  res.json({ name: req.params.name, md: fs.readFileSync(file, 'utf8') });
});

// Delete a map
app.delete('/api/maps/:name', (req, res) => {
  const mdFile = path.join(MAPS_DIR, req.params.name + '.md');
  const htmlFile = path.join(OUTPUT_DIR, req.params.name + '.html');
  if (fs.existsSync(mdFile)) fs.unlinkSync(mdFile);
  if (fs.existsSync(htmlFile)) fs.unlinkSync(htmlFile);
  res.json({ ok: true });
});

// Serve generated HTML files
app.use('/output', express.static(OUTPUT_DIR));

// Deploy to GitHub Pages
app.post('/api/deploy', (req, res) => {
  const { execSync } = require('child_process');
  try {
    // Build gallery index
    const files = fs.existsSync(OUTPUT_DIR)
      ? fs.readdirSync(OUTPUT_DIR).filter(f => f.endsWith('.html') && f !== 'index.html')
      : [];
    const links = files.map(f => `<li><a href="${f}">${f.replace('.html', '')}</a></li>`).join('\n');
    fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'),
      `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Mind Maps</title>
<style>body{font-family:sans-serif;max-width:600px;margin:40px auto;padding:0 20px}
h1{margin-bottom:20px}li{margin:8px 0}a{color:#2563eb;text-decoration:none}
a:hover{text-decoration:underline}</style></head>
<body><h1>Mind Maps</h1><ul>${links}</ul></body></html>`);
    execSync('npx gh-pages -d output', { cwd: __dirname, stdio: 'pipe' });
    // Derive GitHub Pages URL from git remote
    let url = null;
    try {
      const remote = execSync('git remote get-url origin', { cwd: __dirname }).toString().trim();
      const m = remote.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
      if (m) url = `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
    } catch {}
    res.json({ message: 'Deployed!', url });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mind Map server running at http://localhost:${PORT}`));
