// Every outside read goes through here: one request at a time per host with a
// gap between them (a source built for crowds may have more lanes), a time limit, only the hosts a source names, and a clear
// state instead of a thrown error. A refusal ends that source's run: nothing
// here retries round a block, changes who it says it is, or solves a challenge.

export const AGENT = 'BiteMenuBot/0.1';

export type State = 'ok' | 'missing' | 'blocked' | 'rate-limited' | 'failed';
export interface Answer {
  state: State;
  status: number;
  body: string;
  url: string;
}
export interface HttpOptions {
  hosts: string[];
  gapMs?: number;
  /** How many requests at once; 1 unless the source says otherwise. */
  lanes?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// A page that answers 200 but is a bot check, not the page asked for.
const CHALLENGE = /Access to this page has been denied|px-captcha|cf-challenge|Just a moment\.\.\.|\/challenge\?from_service=/i;

export function stateOf(status: number, body: string): State {
  if (status === 429) return 'rate-limited';
  if (status === 401 || status === 403 || status === 405) return 'blocked';
  if (status === 404 || status === 410) return 'missing';
  if (status < 200 || status >= 300) return 'failed';
  return body.length < 20_000 && CHALLENGE.test(body) ? 'blocked' : 'ok';
}

export function httpFor(o: HttpOptions) {
  const get = o.fetch ?? fetch;
  const sleep = o.sleep ?? wait;
  const lanes: Promise<unknown>[] = Array.from({ length: o.lanes ?? 1 }, () => Promise.resolve());
  let turn = 0;
  let stopped: State | null = null;

  const once = async (url: string, init: RequestInit): Promise<Answer> => {
    let at = url;
    for (let hop = 0; hop < 4; hop++) {
      if (!o.hosts.includes(new URL(at).hostname)) return { state: 'blocked', status: 0, body: '', url: at };
      const r = await get(at, { ...init, redirect: 'manual', signal: AbortSignal.timeout(o.timeoutMs ?? 25_000) });
      const to = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && to) {
        at = new URL(to, at).href;
        continue;
      }
      const body = await r.text();
      return { state: stateOf(r.status, body), status: r.status, body, url: at };
    }
    return { state: 'failed', status: 0, body: '', url: at };
  };

  async function run(url: string, init: RequestInit = {}): Promise<Answer> {
    if (stopped) return { state: stopped, status: 0, body: '', url };
    const headers = { 'user-agent': AGENT, 'accept-language': 'zh-TW,zh;q=0.9', ...(init.headers as Record<string, string>) };
    let a: Answer = { state: 'failed', status: 0, body: '', url };
    // A dropped connection or a server error is asked once more; a refusal never is.
    for (let go = 0; go < 2; go++) {
      try {
        a = await once(url, { ...init, headers });
      } catch {
        a = { state: 'failed', status: 0, body: '', url };
      }
      await sleep(a.state === 'failed' ? 3_000 : (o.gapMs ?? 1_000));
      if (a.state !== 'failed') break;
    }
    if (a.state === 'blocked' || a.state === 'rate-limited') stopped = a.state;
    return a;
  }

  return {
    get stopped() {
      return stopped;
    },
    ask(url: string, init?: RequestInit): Promise<Answer> {
      const lane = turn++ % lanes.length;
      const next = lanes[lane].then(() => run(url, init));
      lanes[lane] = next.catch(() => {});
      return next;
    }
  };
}
export type Http = ReturnType<typeof httpFor>;
