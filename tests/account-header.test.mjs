/* Dependency-free regression scenarios. All cookies, HTTP and browser effects
 * are mocked; no WordPress, Redis, real account or environment file is used.
 * Run: node --test tests/account-header.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { NextRequest } from 'next/server.js';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const loadDependency = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compiled = new Map();
function loader(mocks = {}, globals = {}) {
  const cache = new Map();
  const load = (file) => {
    if (Object.hasOwn(mocks, file)) return mocks[file];
    if (!file.startsWith('@/') && !file.startsWith('./')) return loadDependency(file);
    const relative = file.replace(/^@\//, '').replace(/^\.\//, '');
    const filename = ['.ts', '.tsx', ''].map(ext => path.join(root, relative + ext)).find(fs.existsSync);
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    const source = compiled.get(filename) ?? ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    compiled.set(filename, source);
    vm.runInNewContext('(function(require, module, exports) {' + source + '\n})', {
      Buffer, URL, AbortSignal, AbortController, console: { warn() {}, error() {} },
      process: { env: { WORDPRESS_GRAPHQL_URL: 'https://wordpress.example/graphql' } },
      ...globals,
    }, { filename })(load, loadedModule, loadedModule.exports);
    return loadedModule.exports;
  };
  return load;
}
const expiry = Math.floor(Date.now() / 1000) + 3600;
const token = (exp) => 'test.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.signature';
const access = token(expiry);
const expired = token(1);
const viewer = (roles = ['subscriber']) => ({
  data: { viewer: { firstName: 'Ada', lastName: 'Lovelace', username: 'ada', email: 'private@example.test', roles: { nodes: roles.map(name => ({ name })) } } },
});
function server(cookie = '', replies = []) {
  let request = new NextRequest('http://localhost/', { headers: { cookie } });
  const calls = [];
  const load = loader({
    'server-only': {},
    'next/server': { ...loadDependency('next/server'), connection: async () => {} },
    'next/headers': { cookies: async () => request.cookies },
  }, {
    fetch: async (url, init) => {
      calls.push({ url, ...init });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      assert.ok(reply, 'Unexpected upstream request');
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    },
  });
  return {
    load, calls,
    session: () => load('@/lib/account-session').getAccountSession(),
    navigate: async () => {
      const response = await load('@/proxy').proxy(request);
      const forwarded = response.headers.get('x-middleware-request-cookie');
      if (forwarded !== null) request = new NextRequest('http://localhost/', { headers: { cookie: forwarded } });
      return response;
    },
  };
}

test('Guest does not contact WordPress, and Home is in the Proxy matcher', async () => {
  const env = server();
  await env.navigate();
  assert.equal((await env.session()).status, 'guest');
  assert.equal(env.calls.length, 0);
  assert.ok(env.load('@/proxy').config.matcher.includes('/'));
});
for (const [role, membership] of [['subscriber', 'free'], ['um_vip', 'vip'], ['VIP', 'vip'], ['administrator', 'free'], ['editor', 'free']]) {
  test('Verified role ' + role + ' uses established display membership', async () => {
    const env = server('authToken=' + access, [{ body: viewer([role]) }]);
    await env.navigate();
    const result = await env.session();
    assert.equal(result.status, 'authenticated');
    assert.equal(result.membership, membership);
    assert.equal(result.user.username, 'ada');
    assert.equal(result.canRefresh, false);
    assert.equal(env.calls.length, 1);
    assert.equal(env.calls[0].cache, 'no-store');
    assert.equal(env.calls[0].headers.Authorization, 'Bearer ' + access);
    assert.ok(env.calls[0].signal);
  });
}
for (const cookie of ['authToken=' + expired + '; refreshToken=renew', 'refreshToken=renew']) {
  test('Navigation renews missing/expired access before verified viewer lookup: ' + cookie.slice(0, 12), async () => {
    const env = server(cookie, [{ body: { data: { refreshJwtAuthToken: { authToken: access } } } }, { body: viewer(['vip']) }]);
    const response = await env.navigate();
    assert.equal(response.cookies.get('authToken').value, access);
    assert.equal((await env.session()).membership, 'vip');
    assert.equal(env.calls.length, 2);
    assert.equal(env.calls[1].headers.Authorization, 'Bearer ' + access);
    assert.equal(response.cookies.get('refreshToken'), undefined, 'No refresh rotation');
  });
}
test('Rejected refresh clears both cookies and yields Guest', async () => {
  const env = server('authToken=' + expired + '; refreshToken=invalid', [{ body: { data: { refreshJwtAuthToken: null }, errors: [{ message: 'Rejected' }] } }]);
  const response = await env.navigate();
  assert.equal(response.cookies.get('authToken').maxAge, 0);
  assert.equal(response.cookies.get('refreshToken').maxAge, 0);
  assert.equal((await env.session()).status, 'guest');
});
for (const cookie of ['refreshToken=renew', 'authToken=' + expired + '; refreshToken=renew']) {
  test('Refresh outage preserves cookies and shows unavailable: ' + cookie.slice(0, 12), async () => {
    const env = server(cookie, [new Error('Network unavailable')]);
    const response = await env.navigate();
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal((await env.session()).status, 'unavailable');
    assert.equal(env.calls.length, 1);
  });
}
test('Backend rejection of access-only session yields Guest', async () => {
  const env = server('authToken=' + expired, [{ body: { data: { viewer: null } } }]);
  await env.navigate();
  assert.equal((await env.session()).status, 'guest');
});
for (const reply of [new Error('offline'), { status: 503, body: {} }, { body: { data: { viewer: null }, errors: [{ message: 'Resolver unavailable' }] } }, { body: { data: { viewer: { username: 'ada' } } } }]) {
  test('Viewer outages and incomplete data do not masquerade as Guest/Free', async () => {
    assert.equal((await server('authToken=' + access, [reply]).session()).status, 'unavailable');
  });
}
test('Home and Profile share identity; Home client props exclude email and tokens', async () => {
  const env = server('authToken=' + access, [{ body: viewer(['vip']) }]);
  // Intercept client modules so the server page can be inspected without a DOM.
  const load = loader({
    '@/lib/account-session': { getAccountSession: env.session },
    '@/components/HomeForm': 'HomeForm', '@/components/HomeHeader': 'HomeHeader', '@/components/SiteHeader': 'SiteHeader',
  });
  const page = load('@/app/page').default();
  const resolved = await page.props.header.props.children.type();
  assert.equal(resolved.props.state.user.name, 'Ada Lovelace');
  assert.equal(resolved.props.state.user.membership, 'vip');
  assert.equal(JSON.stringify(resolved.props).includes('private@example.test'), false);
  assert.equal(JSON.stringify(resolved.props).includes(access), false);
  const presentation = load('@/lib/account-presentation');
  assert.equal(presentation.getHeaderUser({ firstName: 'Updated', lastName: '', username: 'ada' }, 'vip').name, 'Updated');
});

// Minimal hook runner for request handlers and scheduling; not a browser renderer.
function hooks() {
  const slots = []; let cursor = 0;
  const effects = [];
  return {
    reset: () => { cursor = 0; }, effects,
    react: {
      useState: (initial) => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; },
      useRef: (initial) => { const i = cursor++; return slots[i] ??= { current: initial }; },
      useCallback: fn => fn,
      useEffect: fn => effects.push(fn),
    },
  };
}
function client(fetch) {
  const h = hooks(); const navigation = []; let refreshes = 0;
  const router = { refresh: () => { refreshes++; } };
  const load = loader({ react: h.react, 'next/navigation': { useRouter: () => router }, '@/components/SiteHeader': 'SiteHeader', '@/components/SessionKeeper': 'SessionKeeper' }, {
    fetch, window: { location: { replace: url => navigation.push(url) } },
  });
  const state = { status: 'authenticated', user: { name: 'Ada', membership: 'vip' } };
  const Component = load('@/components/HomeHeader').default;
  const render = () => { h.reset(); return Component({ state, expiresAt: expiry, canRefresh: true }); };
  return { render, navigation, refreshes: () => refreshes };
}
for (const failure of [false, true]) {
  test('Logout ' + (failure ? 'network' : 'HTTP') + ' failure retains identity and permits retry', async () => {
    const env = client(async () => { if (failure) throw new Error('offline'); return { ok: false }; });
    await env.render().props.children[0].props.onLogout();
    const next = env.render();
    assert.equal(next.props.children[0].props.state.status, 'authenticated');
    assert.equal(next.props.children[0].props.loggingOut, false);
    assert.equal(next.props.children[1].props.role, 'alert');
    assert.equal(env.navigation.length, 0);
  });
}
test('Successful logout navigates Home only after HTTP success; duplicate requests blocked', async () => {
  let resolve; let calls = 0;
  const env = client((url, init) => { calls++; assert.equal(url, '/api/auth/logout'); assert.equal(init.method, 'POST'); return new Promise(done => { resolve = done; }); });
  const logout = env.render().props.children[0].props.onLogout;
  const pending = logout(); await logout();
  assert.equal(calls, 1); assert.equal(env.navigation.length, 0);
  assert.equal(env.render().props.children[2], false, 'Keeper paused during logout');
  resolve({ ok: true }); await pending;
  assert.deepEqual(env.navigation, ['/']);
});
test('Public renewal outage hides identity and recovery requests fresh verification', () => {
  const env = client(() => {});
  const keeper = env.render().props.children[2];
  keeper.props.onUnavailable();
  assert.equal(env.render().props.children[0].props.state.status, 'unavailable');
  keeper.props.onRenewed();
  assert.equal(env.refreshes(), 1);
  keeper.props.onSessionExpired();
  assert.deepEqual(env.navigation, ['/']);
});
test('Access-only keeper waits until expiry without calling refresh endpoint', () => {
  const h = hooks(); const timers = []; let expiredCount = 0;
  const now = Date.now();
  const load = loader({ react: h.react }, {
    fetch: () => { throw new Error('Must not refresh access-only session'); },
    Date: class extends Date { static now() { return now; } },
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {},
    document: { addEventListener() {}, removeEventListener() {} },
  });
  load('@/components/SessionKeeper').default({ expiresAt: now / 1000 + 120, canRefresh: false, onSessionExpired: () => { expiredCount++; } });
  const cleanup = h.effects[0]();
  assert.equal(timers[0].delay, 120000);
  timers[0].fn(); assert.equal(expiredCount, 1); cleanup();
});

test('Profile protection and Home presentation use the same session result', async () => {
  let result = { status: 'guest' };
  const load = loader({
    '@/lib/account-session': { getAccountSession: async () => result },
    'next/navigation': { redirect: url => { throw new Error('redirect:' + url); } },
    'next/link': 'Link', '@/components/ProfileForm': 'ProfileForm', '@/components/SessionKeeper': 'SessionKeeper',
  });
  const page = load('@/app/profile/page').default;
  await assert.rejects(page, /redirect:\/login/);
  result = { status: 'unavailable' };
  assert.equal((await page()).type, 'main', 'Service failure remains a retry view');
  result = await server('authToken=' + access, [{ body: viewer(['vip']) }]).session();
  const profile = await page();
  assert.equal(profile.props.children[1].props.initialUser.username, 'ada');
  assert.equal(profile.props.children[1].props.membership, 'vip');
  assert.equal(profile.props.children[0].props.canRefresh, false);
});

for (const publicPage of [false, true]) {
  test('Keeper 401 uses ' + (publicPage ? 'public expiration callback' : 'protected Login redirect'), async () => {
    const h = hooks(); const timers = []; const navigation = [];
    const load = loader({ react: h.react }, {
      fetch: async () => ({ status: 401 }),
      setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {},
      document: { addEventListener() {}, removeEventListener() {} },
      window: { location: { replace: url => navigation.push(url) } },
    });
    load('@/components/SessionKeeper').default({ expiresAt: expiry, ...(publicPage ? { onSessionExpired: () => navigation.push('/') } : {}) });
    const cleanup = h.effects[0](); timers[0].fn();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(navigation, [publicPage ? '/' : '/login']);
    cleanup();
  });
}

test('Keeper retries service failures without logout, then schedules successful renewal', async () => {
  const h = hooks(); const timers = []; let attempts = 0; let unavailable = 0; let renewed = 0;
  const load = loader({ react: h.react }, {
    fetch: async () => ++attempts === 1 ? { status: 502, ok: false } : { status: 200, ok: true, json: async () => ({ expiresIn: 300 }) },
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {},
    document: { addEventListener() {}, removeEventListener() {} },
    window: { location: { replace: () => assert.fail('Outage must not log out') } },
  });
  load('@/components/SessionKeeper').default({ expiresAt: expiry, onUnavailable: () => { unavailable++; }, onRenewed: () => { renewed++; } });
  const cleanup = h.effects[0](); timers[0].fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(unavailable, 1); assert.equal(timers[1].delay, 30000);
  timers[1].fn(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(renewed, 1); assert.equal(timers[2].delay, 240000);
  cleanup();
});


test('Rendered header distinguishes pending, unavailable, Guest, Free and VIP', () => {
  const load = loader({
    'next/navigation': { usePathname: () => '/' },
    'next/link': ({ children, ...props }) => createElement('a', props, children),
  });
  const Header = load('@/components/SiteHeader').default;
  const html = state => renderToStaticMarkup(createElement(Header, { state, onLogout() {}, onRetry() {} }));
  const guest = html({ status: 'guest' });
  assert.match(guest, /href="\/login"/); assert.match(guest, /href="\/register"/);
  const pending = html({ status: 'loading' });
  assert.match(pending, /Loading account/); assert.doesNotMatch(pending, /href="\/login"/);
  const unavailable = html({ status: 'unavailable' });
  assert.match(unavailable, /Account unavailable/); assert.match(unavailable, /Retry/);
  assert.doesNotMatch(unavailable, /href="\/login"/);
  const free = html({ status: 'authenticated', user: { name: 'Ada', membership: 'free' } });
  assert.match(free, /Ada/); assert.doesNotMatch(free, />VIP</);
  const vip = html({ status: 'authenticated', user: { name: 'Ada', membership: 'vip' } });
  assert.match(vip, />VIP</); assert.doesNotMatch(vip, /href="\/login"/);
});


test('Session waits for connection before cookies, expiry checks or viewer requests', async () => {
  let releaseRequest;
  const connected = new Promise(resolve => { releaseRequest = resolve; });
  const calls = [];
  const load = loader({
    'server-only': {},
    'next/server': { connection: () => { calls.push('connection'); return connected; } },
    'next/headers': { cookies: async () => {
      calls.push('cookies');
      return new NextRequest('http://localhost/', { headers: { cookie: 'authToken=' + access + '; refreshToken=renew' } }).cookies;
    } },
  }, {
    Date: class extends Date { static now() { calls.push('clock'); return Date.now(); } },
    fetch: async () => { calls.push('viewer'); return new Response(JSON.stringify(viewer(['vip']))); },
  });
  const pending = load('@/lib/account-session').getAccountSession();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['connection'], 'Prerender must stop before session-dependent work');
  releaseRequest();
  assert.equal((await pending).membership, 'vip');
  assert.deepEqual(calls, ['connection', 'cookies', 'clock', 'viewer']);
});

test('Home retains a synchronous public shell and a shared neutral header fallback', () => {
  let sessionReads = 0;
  const load = loader({
    '@/lib/account-session': { getAccountSession: () => { sessionReads++; throw new Error('Must remain behind Suspense'); } },
    'next/navigation': { usePathname: () => '/' },
    'next/link': ({ children, ...props }) => createElement('a', props, children),
  });
  const page = load('@/app/page').default();
  assert.equal(typeof page.then, 'undefined', 'The whole page must not await connection/session');
  const boundary = page.props.header;
  assert.equal(boundary.type, Symbol.for('react.suspense'));
  assert.equal(boundary.props.fallback.type, load('@/components/SiteHeader').default);
  const [heading, summaries] = page.props.children;
  assert.equal(summaries.type, Symbol.for('react.suspense'));
  const shell = renderToStaticMarkup(createElement(page.type, { header: boundary.props.fallback }, heading, summaries.props.fallback));
  assert.match(shell, /Latest summaries/);
  assert.match(shell, /Loading summaries/);
  assert.match(shell, /DEVE/);
  assert.match(shell, /href="\/about"/);
  assert.match(shell, /Loading account/);
  assert.doesNotMatch(shell, /href="\/login"/);
  assert.equal(sessionReads, 0);
});
test('Public summaries render individual images and plain text and distinguish failures from empty results', async () => {
  const endpoint = 'https://wordpress.example/graphql';
  const render = async (status, body) => {
    const load = loader({
      '@/lib/auth-server': {
        getGraphqlUrl: () => endpoint,
        wpGraphQL: async (...args) => {
          assert.equal(args.length, 2);
          return { status, body };
        },
      },
    });
    return renderToStaticMarkup(await load('@/components/SummaryGrid').default());
  };
  const nodes = ['Free', 'VIP'].map((title, index) => ({
    databaseId: index + 1, title: title + ' &#x2014; <em>News</em>',
    excerpt: '<p>Research &amp; <b>analysis</b></p><p>&lt;detail&gt;&hellip; &#99999999;</p>',
    featuredImage: { node: { sourceUrl: 'https://wordpress.example/wp-content/uploads/' + title + '.jpg', altText: '' } },
  }));
  const html = await render(200, { data: { posts: { nodes } } });
  assert.equal((html.match(/<article /g) ?? []).length, 2);
  for (const post of nodes) assert.ok(html.includes(post.featuredImage.node.sourceUrl));
  assert.match(html, /Free — News/);
  assert.match(html, /VIP — News/);
  assert.match(html, /Research &amp; analysis &lt;detail&gt;… �/);
  assert.match(await render(200, { data: { posts: { nodes: [] } } }), /No summaries/);
  for (const [status, body] of [[503, null], [200, { errors: [{}] }], [200, { data: { posts: { nodes: [{}] } } }]]) {
    assert.match(await render(status, body), /temporarily unavailable/);
  }
});
