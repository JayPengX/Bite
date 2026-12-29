import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpFor, stateOf } from '../scrape/http.ts';

const say = (status: number, body = '', headers: Record<string, string> = {}) => new Response(body, { status, headers });
const rig = (answers: Response[]) => {
  const asked: string[] = [];
  let busy = 0, most = 0;
  const h = httpFor({
    hosts: ['menu.example.com'], gapMs: 1, sleep: async () => {},
    fetch: (async (u: string) => {
      asked.push(String(u));
      most = Math.max(most, ++busy);
      await new Promise(r => setTimeout(r, 1));
      busy--;
      return answers.shift() ?? say(200, 'ok');
    }) as typeof fetch
  });
  return { h, asked, most: () => most };
};

test('a refusal, a challenge page and a rate limit each have their own state', () => {
  assert.equal(stateOf(403, ''), 'blocked');
  assert.equal(stateOf(200, '<title>Access to this page has been denied</title>'), 'blocked');
  assert.equal(stateOf(429, ''), 'rate-limited');
  assert.equal(stateOf(404, ''), 'missing');
  assert.equal(stateOf(502, ''), 'failed');
  assert.equal(stateOf(200, '<h1>菜單</h1>'), 'ok');
});

test('a block ends the source: nothing more is asked', async () => {
  const { h, asked } = rig([say(200, 'ok'), say(403)]);
  await h.ask('https://menu.example.com/1');
  assert.equal((await h.ask('https://menu.example.com/2')).state, 'blocked');
  assert.equal((await h.ask('https://menu.example.com/3')).state, 'blocked');
  assert.equal(asked.length, 2);
  assert.equal(h.stopped, 'blocked');
});

test('one request at a time, and a server error is asked once more only', async () => {
  const { h, asked, most } = rig([say(500), say(500)]);
  const [a, b] = await Promise.all([h.ask('https://menu.example.com/1'), h.ask('https://menu.example.com/2')]);
  assert.equal(a.state, 'failed');
  assert.equal(b.state, 'ok');
  assert.equal(asked.length, 3);
  assert.equal(most(), 1);
});

test('a redirect to a host the source did not name is not followed', async () => {
  const { h, asked } = rig([say(302, '', { location: 'https://challenge.example.org/' })]);
  assert.equal((await h.ask('https://menu.example.com/1')).state, 'blocked');
  assert.equal(asked.length, 1);
});
