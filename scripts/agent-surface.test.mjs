import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL(`../dist/${file}`, import.meta.url), 'utf8');
const root = 'https://bdbrown4.github.io/bens-blog/';
const catalog = JSON.parse(read('.well-known/ai-catalog.json'));
const articles = catalog.entries.filter((entry) => entry.type === 'text/html');
const script = read('webmcp.js');

test('the project catalog advertises real static files and published HTML posts', () => {
  assert.ok(read('robots.txt').includes(`Agentmap: ${root}.well-known/ai-catalog.json`));
  const html = read('index.html');
  for (const path of ['.well-known/ai-catalog.json', 'llms.txt', 'webmcp.js']) {
    assert.ok(html.includes(`"/bens-blog/${path}"`), path);
  }
  for (const { url } of catalog.entries) {
    assert.ok(url.startsWith(root), url);
    const file = url.slice(root.length);
    assert.ok(read(file.endsWith('/') ? file + 'index.html' : file).length, url);
  }
  const index = read('llms.txt');
  const rss = read('rss.xml');
  assert.ok(articles.length > 0);
  assert.equal(articles.length, rss.match(/<item>/g)?.length);
  for (const { url } of articles) {
    assert.ok(index.includes(url) && rss.includes(url), url);
  }
});

for (const api of ['window', 'document', 'navigator']) {
  test(`read-only post tools work locally via ${api}`, async () => {
    const tools = new Map();
    const manager = { registerTool: (tool) => tools.set(tool.name, tool) };
    const browser = { window: {}, document: {}, navigator: {} };
    browser[api][api === 'window' ? 'toolManager' : 'modelContext'] = manager;
    runInNewContext(script, browser);
    assert.deepEqual([...tools.keys()].sort(), ['get_post', 'list_tags', 'search_posts']);
    for (const tool of tools.values()) {
      assert.equal(tool.annotations.readOnlyHint, true);
      if (api === 'window') assert.ok(tool.naturalLanguageProperties.inputSchema);
    }
    const call = async (name, args) => JSON.parse((await tools.get(name).execute(args)).content[0].text);
    const { url, displayName } = articles[0];
    const slug = url.split('/').at(-2);
    assert.equal((await call('get_post', { slug })).title, displayName);
    assert.ok((await call('search_posts', { query: displayName })).some((post) => post.url === url));
    assert.ok(Object.keys(await call('list_tags')).length > 0);
  });
}

test('browsers without WebMCP can load the script', () => {
  runInNewContext(script, { window: {}, document: {}, navigator: {} });
});
