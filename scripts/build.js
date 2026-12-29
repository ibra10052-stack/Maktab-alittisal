// dist/ للنشر على GitHub Pages، وsupabase/functions/api/index.js لنشره على Supabase
import fs from 'node:fs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
export function fill(html, { base, supabase, region = 'eu-central-1' }) {
  const u = new URL(supabase);
  return html.replaceAll('%BASE%', base).replaceAll('%REGION%', region).replaceAll('%ORIGIN%', u.origin).replaceAll('%WS%', u.origin.replace(/^http/, 'ws')).replaceAll('%API%', u.origin + '/functions/v1/api');
}
if (import.meta.main) {
  fs.rmSync('dist', { recursive: true, force: true });
  fs.cpSync('public', 'dist', { recursive: true });
  const r = await build({
    entryPoints: { app: 'web/src/main.jsx', style: 'web/src/style.css' }, bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari16'],
    outdir: 'dist/assets', entryNames: '[name]-[hash]', jsx: 'automatic', jsxImportSource: 'preact', external: ['../zain.ttf'], metafile: true, legalComments: 'none', charset: 'utf8',
  });
  const out = Object.keys(r.metafile.outputs), find = (x) => '%BASE%' + out.find((o) => o.endsWith(x)).replace(/^dist\//, '');
  const page = fs.readFileSync('public/index.html', 'utf8').replace('%CSS%', find('.css')).replace('%JS%', find('.js'));
  fs.mkdirSync('build', { recursive: true }); fs.writeFileSync('build/page.html', page); // قالب الاختبارات
  const html = fill(page, { ...JSON.parse(fs.readFileSync('site.config.json', 'utf8')), ...(process.env.SITE_BASE ? { base: process.env.SITE_BASE } : {}) }); // المسار حساس لحالة الأحرف، فيؤخذ من اسم المستودع عند النشر
  fs.writeFileSync('dist/index.html', html);
  fs.writeFileSync('dist/404.html', html); // Pages يعيده لكل مسار داخلي، فتفتح الروابط المباشرة
  fs.writeFileSync('dist/.nojekyll', '');
  const pg = createRequire(import.meta.url)('pg/package.json').version;
  await build({ entryPoints: ['server/index.js'], bundle: true, format: 'esm', platform: 'node', target: 'es2022', charset: 'utf8', outfile: 'supabase/functions/api/index.js',
    plugins: [{ name: 'npm', setup: (b) => b.onResolve({ filter: /^pg$/ }, () => ({ path: `npm:pg@${pg}`, external: true })) }] });
}
