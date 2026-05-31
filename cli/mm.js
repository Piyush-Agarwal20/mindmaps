#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MAPS_DIR = path.join(ROOT, 'maps');
const OUTPUT_DIR = path.join(ROOT, 'output');

const { Transformer } = require(path.join(ROOT, 'node_modules/markmap-lib'));
const { fillTemplate } = require(path.join(ROOT, 'node_modules/markmap-render'));

function isXMindMark(md) {
  return /^\[.+\]/m.test(md);
}

function renderMarkmap(md) {
  const t = new Transformer();
  const { root, features } = t.transform(md);
  const { scripts, styles } = t.getUsedAssets(features);
  return fillTemplate(root, { scripts, styles });
}

async function render(md) {
  return renderMarkmap(md);
}

async function generate(input, opts = {}) {
  let md, name;

  if (input.endsWith('.md') && fs.existsSync(input)) {
    md = fs.readFileSync(input, 'utf8');
    name = opts.name || path.basename(input, '.md');
  } else if (fs.existsSync(path.join(MAPS_DIR, input + '.md'))) {
    md = fs.readFileSync(path.join(MAPS_DIR, input + '.md'), 'utf8');
    name = input;
  } else {
    // treat as inline markdown or topic string
    md = input.includes('\n') ? input : `# ${input}`;
    name = opts.name || `map-${Date.now()}`;
  }

  const html = await render(md);
  const outFile = path.join(OUTPUT_DIR, name + '.html');
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(outFile, html);

  if (opts.save) {
    fs.mkdirSync(MAPS_DIR, { recursive: true });
    fs.writeFileSync(path.join(MAPS_DIR, name + '.md'), md);
  }

  console.log(`Generated: ${outFile}`);

  if (opts.open) {
    const open = process.platform === 'win32' ? 'start' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    execSync(`${open} "${outFile}"`);
  }

  return outFile;
}

function list() {
  if (!fs.existsSync(MAPS_DIR)) return console.log('No maps yet.');
  const files = fs.readdirSync(MAPS_DIR).filter(f => f.endsWith('.md'));
  if (!files.length) return console.log('No maps yet.');
  files.forEach(f => console.log(' -', f.replace('.md', '')));
}

function deploy() {
  console.log('Deploying output/ to GitHub Pages...');
  try {
    execSync('npx gh-pages -d output', { cwd: ROOT, stdio: 'inherit' });
    console.log('Deployed!');
  } catch (e) {
    console.error('Deploy failed:', e.message);
  }
}

// Build gallery index for GitHub Pages
function buildIndex() {
  if (!fs.existsSync(OUTPUT_DIR)) return;
  const files = fs.readdirSync(OUTPUT_DIR).filter(f => f.endsWith('.html') && f !== 'index.html');
  const links = files.map(f => `<li><a href="${f}">${f.replace('.html', '')}</a></li>`).join('\n');
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Mind Maps</title>
<style>body{font-family:sans-serif;max-width:600px;margin:40px auto;padding:0 20px}
h1{margin-bottom:20px}li{margin:8px 0}a{color:#2563eb;text-decoration:none}
a:hover{text-decoration:underline}</style></head>
<body><h1>Mind Maps</h1><ul>${links}</ul></body>
</html>`;
  fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'), html);
  console.log('Built index.html');
}

const [,, cmd, ...args] = process.argv;

const flags = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--open') flags.open = true;
  else if (args[i] === '--save') flags.save = true;
  else if (args[i] === '--name') flags.name = args[++i];
  else positional.push(args[i]);
}

(async () => {
  switch (cmd) {
    case 'generate':
    case 'gen':
      if (!positional[0]) return console.error('Usage: mm generate <file.md|name|"markdown">');
      await generate(positional[0], flags);
      break;
    case 'list':
    case 'ls':
      list();
      break;
    case 'deploy':
      buildIndex();
      deploy();
      break;
    case 'index':
      buildIndex();
      break;
    case 'serve':
      require(path.join(ROOT, 'server.js'));
      break;
    default:
      console.log(`mm - Mind Map CLI
Commands:
  mm generate <file.md|name|"markdown"> [--open] [--save] [--name <name>]
  mm list
  mm deploy         build index + push output/ to GitHub Pages
  mm index          rebuild gallery index.html
  mm serve          start the web server`);
  }
})();
