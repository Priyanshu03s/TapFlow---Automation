import fs from 'node:fs';

const res = await fetch('https://superprofile.bio/in', { headers: { 'User-Agent': 'Mozilla/5.0' } });
const html = await res.text();
const headEnd = html.indexOf('</head>');
const head = html.slice(0, headEnd);
const body = html.slice(headEnd);

console.log('=== HEAD SCRIPTS (non-ld+json) ===');
for (const m of head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const attrs = m[1].trim();
  const content = m[2].trim();
  if (attrs.includes('ld+json')) continue;
  console.log('SCRIPT attrs:', attrs, '| len:', content.length);
  if (content) console.log(content.slice(0, 600));
}

console.log('\n=== BODY CUSTOM SCRIPTS ===');
for (const m of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const attrs = m[1].trim();
  const content = m[2].trim();
  if (!content && attrs) {
    if (!attrs.includes('framerusercontent')) console.log('EXT SCRIPT:', attrs);
    continue;
  }
  if (
    content.includes('superprofile') ||
    content.includes('fbq') ||
    content.includes('gtag') ||
    content.includes('noindex') ||
    content.includes('redirect') ||
    content.includes('clarity') ||
    content.includes('posthog') ||
    content.includes('mixpanel')
  ) {
    console.log('--- BODY SCRIPT (len=' + content.length + ') ---');
    console.log(content.slice(0, 1500));
  }
}
