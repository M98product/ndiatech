// Construit dist/index.html : un seul fichier autonome (JS + CSS + police inline)
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');

(async () => {
  const r = await esbuild.build({
    entryPoints: [path.join(root, 'src/app.js')],
    bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none',
  });
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  for (const f of ['cinzel', 'pixel', 'sans', 'jbmono'])
    html = html.replace('__FONT_' + f.toUpperCase() + '__', fs.readFileSync(path.join(root, 'src/fonts', f + '.woff2')).toString('base64'));
  html = html.split('__APP_JS__').join('\u0000');
  html = html.replace('\u0000', () => js);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist/index.html'), html);
  console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
})();
