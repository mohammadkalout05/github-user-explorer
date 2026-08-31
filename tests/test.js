(function (global) {
  'use strict';

  const tests = [];
  const addTest = (name, run) => tests.push({ name, run });
  const assert = (condition, message) => {
    if (!condition) throw new Error(message || 'Assertion failed');
  };
  const equal = (actual, expected, message) => {
    if (actual !== expected) throw new Error(`${message || 'Values differ'}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  };

  function response(status, data, headers) {
    const normalized = Object.fromEntries(Object.entries(headers || {}).map(([key, value]) => [key.toLowerCase(), String(value)]));
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: { get(name) { return normalized[name.toLowerCase()] ?? null; } },
      async json() { return data; }
    };
  }

  addTest('normalizes spaces and an @ prefix', () => {
    equal(global.GitHuntUtils.normalizeUsername('  @octocat  '), 'octocat');
  });

  addTest('validates GitHub username syntax', () => {
    assert(global.GitHuntUtils.validateUsername('octocat').valid, 'A regular username should be valid');
    assert(!global.GitHuntUtils.validateUsername('-octocat').valid, 'A leading hyphen should be invalid');
    assert(!global.GitHuntUtils.validateUsername('octo_cat').valid, 'An underscore should be invalid');
    assert(!global.GitHuntUtils.validateUsername('').valid, 'An empty username should be invalid');
  });

  addTest('parses only supported server-side sorts', () => {
    const parsed = global.GitHuntUtils.parseSortValue('full_name-asc');
    equal(parsed.sort, 'full_name');
    equal(parsed.direction, 'asc');
    equal(global.GitHuntUtils.parseSortValue('unsupported').value, 'updated-desc');
  });

  addTest('calculates repository page counts', () => {
    equal(global.GitHuntUtils.calculatePageCount(0, 6), 1);
    equal(global.GitHuntUtils.calculatePageCount(6, 6), 1);
    equal(global.GitHuntUtils.calculatePageCount(7, 6), 2);
    equal(global.GitHuntUtils.calculatePageCount(101, 6), 17);
  });

  addTest('builds compact pagination without thousands of buttons', () => {
    equal(JSON.stringify(global.GitHuntUtils.buildPageWindow(50, 100, 1)), JSON.stringify([1, null, 49, 50, 51, null, 100]));
  });

  addTest('maps ten visible pages onto one 100-repository API batch', () => {
    const first = global.GitHuntUtils.repositoryBatchForPage(1, 10, 100);
    const tenth = global.GitHuntUtils.repositoryBatchForPage(10, 10, 100);
    const eleventh = global.GitHuntUtils.repositoryBatchForPage(11, 10, 100);
    equal(first.batchPage, 1);
    equal(first.offset, 0);
    equal(tenth.batchPage, 1);
    equal(tenth.offset, 90);
    equal(eleventh.batchPage, 2);
    equal(eleventh.offset, 0);
  });

  addTest('encodes and restores a username in a shareable URL hash', () => {
    equal(global.GitHuntUtils.usernameToHash('octocat'), '#octocat');
    equal(global.GitHuntUtils.usernameFromHash('#octocat'), 'octocat');
    equal(global.GitHuntUtils.usernameFromHash('#bad%encoding'), '');
  });

  addTest('caches a repeated public profile request', async () => {
    let calls = 0;
    const storage = global.GitHuntApi.createMemoryStorage();
    const client = global.GitHuntApi.createClient({
      storage,
      now: () => 1000,
      fetch: async () => {
        calls += 1;
        return response(200, { login: 'octocat' }, { etag: 'abc', 'x-ratelimit-remaining': 59, 'x-ratelimit-limit': 60 });
      }
    });
    const first = await client.getUser('octocat');
    const second = await client.getUser('octocat');
    equal(first.meta.cached, false);
    equal(second.meta.cached, true);
    equal(calls, 1, 'Only one network request should be sent');
  });

  addTest('revalidates expired cache entries with an ETag', async () => {
    let clock = 0;
    let calls = 0;
    let conditionalHeader = '';
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      now: () => clock,
      fetch: async (url, options) => {
        calls += 1;
        conditionalHeader = options.headers['If-None-Match'] || '';
        if (calls === 1) return response(200, { login: 'octocat' }, { etag: 'profile-etag' });
        return response(304, null, {});
      }
    });
    await client.getUser('octocat');
    clock = 90000000;
    const revalidated = await client.getUser('octocat');
    equal(conditionalHeader, 'profile-etag');
    assert(revalidated.meta.revalidated, 'The cached result should be marked as revalidated');
  });

  addTest('uses stale cached public data when the network is unavailable', async () => {
    let clock = 0;
    let calls = 0;
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      now: () => clock,
      fetch: async () => {
        calls += 1;
        if (calls === 1) return response(200, { login: 'octocat' }, {});
        throw new TypeError('Offline');
      }
    });
    await client.getUser('octocat');
    clock = 90000000;
    const fallback = await client.getUser('octocat');
    assert(fallback.meta.cached && fallback.meta.stale, 'The expired cache should be used as an offline fallback');
    equal(fallback.data.login, 'octocat');
  });

  addTest('requests the selected repository page and sort from GitHub', async () => {
    let requestedUrl = '';
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      fetch: async url => {
        requestedUrl = url;
        return response(200, [], {});
      }
    });
    await client.getRepositories('octocat', { page: 7, perPage: 6, sort: 'full_name-asc' });
    const url = new URL(requestedUrl);
    equal(url.searchParams.get('page'), '7');
    equal(url.searchParams.get('per_page'), '6');
    equal(url.searchParams.get('sort'), 'full_name');
    equal(url.searchParams.get('direction'), 'asc');
  });

  addTest('turns network failures into a friendly error', async () => {
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      fetch: async () => { throw new TypeError('Failed to fetch'); }
    });
    try {
      await client.getUser('octocat');
      throw new Error('The request should have failed');
    } catch (error) {
      equal(error.code, 'network');
      assert(error.message.includes('internet connection'), 'The message should be understandable');
    }
  });

  addTest('maps a 404 response to a username-specific message', async () => {
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      fetch: async () => response(404, {}, {})
    });
    try {
      await client.getUser('not-a-real-user');
      throw new Error('The request should have failed');
    } catch (error) {
      equal(error.code, 'not_found');
      assert(error.message.includes('username'));
    }
  });

  addTest('uses an expired cached result when GitHub reports a rate limit', async () => {
    let clock = 0;
    let calls = 0;
    const client = global.GitHuntApi.createClient({
      storage: global.GitHuntApi.createMemoryStorage(),
      now: () => clock,
      fetch: async () => {
        calls += 1;
        if (calls === 1) return response(200, { login: 'octocat' }, {});
        return response(403, {}, { 'x-ratelimit-remaining': 0, 'x-ratelimit-limit': 60 });
      }
    });
    await client.getUser('octocat');
    clock = 90000000;
    const fallback = await client.getUser('octocat');
    assert(fallback.meta.cached && fallback.meta.rateLimited, 'The cached data should be used during a rate limit');
    equal(fallback.data.login, 'octocat');
  });

  addTest('renders API text as text instead of executable HTML', () => {
    global.GitHuntUI.renderProfile({
      login: 'safe-user', name: '<script>bad()</script>', avatar_url: 'https://avatars.githubusercontent.com/u/1',
      html_url: 'https://github.com/safe-user', bio: '<img src=x onerror=bad()>', location: '', company: '',
      created_at: '2020-01-01T00:00:00Z', followers: 1, following: 2, public_repos: 1
    });
    equal(document.querySelector('#profileCard .profile-name').textContent, '<script>bad()</script>');
    equal(document.querySelectorAll('#profileCard script').length, 0);
    equal(document.querySelectorAll('#profileCard img').length, 1, 'Only the real avatar image should exist');
  });

  addTest('renders complete repository descriptions safely', () => {
    const description = 'A long description that remains available in full, including <b>text that looks like HTML</b>.';
    global.GitHuntUI.renderRepositories([{
      name: 'demo', description, language: 'JavaScript', stargazers_count: 3,
      updated_at: '2024-01-01T00:00:00Z', html_url: 'https://github.com/example/demo'
    }], 1);
    equal(document.querySelector('.repo-description').textContent, description);
    equal(document.querySelectorAll('#repoGrid b').length, 0);
  });

  async function runTests() {
    const results = document.getElementById('testResults');
    const summary = document.getElementById('testSummary');
    let passed = 0;
    for (const test of tests) {
      const item = document.createElement('li');
      try {
        await test.run();
        passed += 1;
        item.className = 'pass';
        item.textContent = test.name;
      } catch (error) {
        item.className = 'fail';
        item.textContent = `${test.name} — ${error.message}`;
      }
      results.append(item);
    }
    const failed = tests.length - passed;
    summary.className = `summary ${failed ? 'fail' : 'pass'}`;
    summary.textContent = failed
      ? `${passed} of ${tests.length} tests passed; ${failed} failed.`
      : `All ${tests.length} tests passed.`;
    document.title = failed ? `${failed} tests failed — GitHunt` : 'All tests passed — GitHunt';
  }

  runTests();
}(window));
