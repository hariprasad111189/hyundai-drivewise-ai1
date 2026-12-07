import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

type Finding = {
  file: string;
  line: number;
  rule: string;
  sample: string;
};

const ALLOWED_ENV_FILES = new Set([
  '.env.example',
  'backend/.env.example',
  'frontend/.env.example',
]);

const SKIP_BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.lock',
]);

const PLACEHOLDER_RE =
  /(your[-_]|example|placeholder|dummy|sample|test[-_]?key|changeme|xxx|\*{4})/i;

const RULES: Array<{ name: string; regex: RegExp }> = [
  { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { name: 'Supabase secret key', regex: /\bsb_secret_[0-9A-Za-z_-]{16,}\b/g },
  {
    name: 'Long JWT / bearer token literal',
    regex: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    name: 'Private key block',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
  },
  {
    name: 'Hardcoded secret assignment',
    regex:
      /\b(?:SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|JWT_SECRET|API_SECRET)\s*=\s*(?!process\.env\b)["']?[A-Za-z0-9_.-]{16,}["']?/g,
  },
];

function redactPreview(raw: string): string {
  if (raw.length <= 10) return '[REDACTED]';
  return `${raw.slice(0, 6)}...${raw.slice(-4)}`;
}

function main() {
  const root = process.cwd();
  const stdout = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
  const trackedFiles = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const findings: Finding[] = [];

  for (const relPath of trackedFiles) {
    const normalized = relPath.replace(/\\/g, '/');
    const baseName = normalized.split('/').pop() ?? '';

    if (
      (baseName === '.env' || baseName.startsWith('.env.')) &&
      !ALLOWED_ENV_FILES.has(normalized)
    ) {
      findings.push({
        file: normalized,
        line: 1,
        rule: 'Tracked .env file (only *.env.example may be tracked)',
        sample: normalized,
      });
      continue;
    }

    const dotIdx = baseName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? baseName.slice(dotIdx).toLowerCase() : '';
    if (SKIP_BINARY_EXTENSIONS.has(ext)) {
      continue;
    }

    const absPath = resolve(root, normalized);
    let content = '';
    try {
      if (statSync(absPath).size > 2 * 1024 * 1024) continue;
      content = readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx] ?? '';
      if (lineText.includes('secret-scan-ignore')) continue;

      for (const rule of RULES) {
        rule.regex.lastIndex = 0;
        let match: RegExpExecArray | null = null;
        while ((match = rule.regex.exec(lineText)) !== null) {
          const hit = match[0];
          if (PLACEHOLDER_RE.test(hit) || PLACEHOLDER_RE.test(lineText)) {
            continue;
          }
          findings.push({
            file: normalized,
            line: idx + 1,
            rule: rule.name,
            sample: redactPreview(hit),
          });
        }
      }
    }
  }

  console.log(`Scanned ${trackedFiles.length} tracked files.`);
  console.log('Reminder: verify git history contains no committed .env files via:');
  console.log('  git log --all -- "*.env" "*.env.*"');

  if (findings.length > 0) {
    console.error(`\nFAILED: Found ${findings.length} potential secret exposure(s):`);
    for (const f of findings) {
      console.error(`  - ${f.file}:${f.line} [${f.rule}] (${f.sample})`);
    }
    process.exit(1);
  }

  console.log('PASS secret:scan — no secrets or tracked .env files detected.');
}

main();
