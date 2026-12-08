import fs from 'node:fs';
import path from 'node:path';

const dir = 'superprofile-analysis/raw/pages';
const files = fs.readdirSync(dir).sort();

const patterns = [
  [/com\/[a-z0-9_-]+"?\s*rel=/gi, 'broken_link_fragment'],
  [/rel="nofollow">/gi, 'leaked_rel_nofollow'],
  [/\bPlaceholder\b/gi, 'placeholder_text'],
  [/\bLorem ipsum\b/gi, 'lorem_ipsum'],
  [/This is a text reply/gi, 'mockup_placeholder'],
  [/\bundefined\b|\bNaN\b/g, 'undefined_or_NaN'],
  [/\bGuragon\b|\bLawes\b|\bCountry of Sussex\b|\bSuperpower\b|\bUou may\b|\b1995\b/g, 'legal_typo'],
  [/\bHello\b.*\bHello\b/g, 'repeated_hello_placeholder'],
  [/100,000\+\s*Creators|500,000\+\s*creators|2\s*million\s*creators|2M\+\s*creators/gi, 'creator_count_claim'],
  [/0%\s*Commission|5%\s*(?:per\s*sale|\+\s*GST)|no\s*platform\s*fee/gi, 'fee_claim'],
  [/\$29\/mo|\$4\.99|₹99|₹499/gi, 'price_point'],
  [/superprofile\.com|cosmofeed\.com/gi, 'legacy_or_wrong_domain'],
  [/\[[^\]]+\]\([^)]+\)/g, 'unrendered_markdown_link'],
];

const findings = [];
for (const f of files) {
  const txt = fs.readFileSync(path.join(dir, f), 'utf8');
  const lines = txt.split('\n');
  const url = lines[0]?.replace('URL: ', '') || f;
  const body = lines.slice(8).join('\n');
  for (const [re, label] of patterns) {
    const m = body.match(re);
    if (m) {
      findings.push({ file: f, url, label, count: m.length, samples: [...new Set(m)].slice(0, 5) });
    }
  }
}

console.log('Total QA matches across', files.length, 'pages:', findings.length);
for (const hit of findings) {
  console.log(`[${hit.label}] ${hit.url} (${hit.count}):`, hit.samples.join(' | '));
}
fs.writeFileSync('superprofile-analysis/raw/qa_scan_results.json', JSON.stringify(findings, null, 2));
