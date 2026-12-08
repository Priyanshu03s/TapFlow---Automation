import fs from 'node:fs';

const blog = JSON.parse(fs.readFileSync('superprofile-analysis/raw/blog_crawl_report.json', 'utf8'));
const rem = blog.filter(b => !b.canonicals?.length || !b.metaDescription);
console.log('Enriching', rem.length, 'blog records...');

for (const b of rem) {
  await new Promise(r => setTimeout(r, 700));
  const res = await fetch(b.url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' } });
  if (res.status === 200) {
    const html = await res.text();
    const head = html.slice(0, html.indexOf('</head>')).replace(/<script[\s\S]*?<\/script>/gi, '');
    const m1 = head.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i);
    const m2 = head.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
    b.metaDescription = (m1 ? m1[1] : (m2 ? m2[1] : '')).trim();
    b.metaDescriptionLen = b.metaDescription.length;
    const c1 = head.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i);
    b.canonicals = c1 ? [c1[1]] : [];
    b.jsonLdTypes = html.includes('BlogPosting') ? ['BlogPosting'] : [];
    const bodyOnly = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    b.h1 = [...bodyOnly.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    b.h2Count = [...bodyOnly.matchAll(/<h2\b[^>]*>/gi)].length;
    b.stack = html.includes('webflow') ? 'Webflow' : 'Unknown';
    console.log('OK:', b.url, 'canon=', b.canonicals[0], 'descLen=', b.metaDescriptionLen);
  }
}

fs.writeFileSync('superprofile-analysis/raw/blog_crawl_report.json', JSON.stringify(blog, null, 2));
