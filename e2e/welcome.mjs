// A fresh install opens the welcome page (on the Tidings site) once.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2];
const want = fs.readFileSync(new URL('../entrypoints/background.ts', import.meta.url), 'utf8').match(/WELCOME_URL = '([^']+)'/)[1];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
// The real site lives in its own repo; a stub stands in for it here.
await ctx.route(new URL(want).origin + '/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>welcome stub</title>' }));
const find = () => ctx.pages().find((p) => p.url().startsWith(want));
let page = find();
for (let i = 0; !page && i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); page = find(); }
console.log('welcome tab', page ? page.url() : null);
if (!page) console.log('FAIL no welcome tab after install');
await ctx.close();
