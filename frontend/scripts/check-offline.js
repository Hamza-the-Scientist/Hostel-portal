const fs = require('fs');
const path = require('path');

const distDir = path.resolve(__dirname, '..', 'dist', 'frontend');
if (!fs.existsSync(distDir)) {
  console.error('Build output not found at:', distDir);
  process.exit(1);
}

const ALLOW_HOSTS = new Set(['localhost', '127.0.0.1', 'w3.org', 'www.w3.org', 'angular.dev']);
const EXTS = new Set(['.html', '.js', '.css']);
const URL_RX = /https?:\/\/([a-zA-Z0-9.-]+)(?::\d+)?(?:\/[^\s'"`<>)]*)?/g;

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (EXTS.has(path.extname(f))) out.push(p);
  }
  return out;
}

const violations = [];
for (const file of walk(distDir)) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  URL_RX.lastIndex = 0;
  while ((m = URL_RX.exec(content)) !== null) {
    const fullUrl = m[0];
    const host = m[1].toLowerCase();
    if (!ALLOW_HOSTS.has(host)) {
      violations.push({
        file: path.relative(distDir, file),
        url: fullUrl.slice(0, 120),
      });
    }
  }
}

if (violations.length > 0) {
  console.error(`Offline check FAILED: ${violations.length} external URL(s) found in dist/frontend:`);
  for (const v of violations.slice(0, 20)) {
    console.error(`  - ${v.file}: ${v.url}`);
  }
  process.exit(1);
}

console.log('Offline check PASSED: 0 external non-localhost URLs found in dist/frontend.');
