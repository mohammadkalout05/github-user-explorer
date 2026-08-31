(function (global) {
  'use strict';

  const API_ROOT = 'https://api.github.com';
  const CACHE_KEY = 'githunt-public-api-cache-v1';
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 80;

  class GitHubApiError extends Error {
    constructor(code, message, status) {
      super(message);
      this.name = 'GitHubApiError';
      this.code = code;
      this.status = status || 0;
    }
  }

  function createMemoryStorage() {
    const values = new Map();
    return {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { values.set(key, value); },
      removeItem(key) { values.delete(key); }
    };
  }

  function createClient(options) {
    const settings = options || {};
    const fetchRequest = settings.fetch || global.fetch.bind(global);
    const storage = settings.storage || safeStorage();
    const now = settings.now || (() => Date.now());

    function safeStorage() {
      try {
        const testKey = '__githunt_storage_test__';
        global.localStorage.setItem(testKey, '1');
        global.localStorage.removeItem(testKey);
        return global.localStorage;
      } catch (error) {
        return createMemoryStorage();
      }
    }

    function readCache() {
      try {
        return JSON.parse(storage.getItem(CACHE_KEY) || '{}');
      } catch (error) {
        storage.removeItem(CACHE_KEY);
        return {};
      }
    }

    function writeCache(cache) {
      try {
        const entries = Object.entries(cache)
          .sort((left, right) => (right[1].savedAt || 0) - (left[1].savedAt || 0))
          .slice(0, MAX_CACHE_ENTRIES);
        storage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
      } catch (error) {
        // A full or unavailable cache must never prevent a GitHub search.
      }
    }

    function getRate(response, fallback) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      const limit = response.headers.get('x-ratelimit-limit');
      const reset = response.headers.get('x-ratelimit-reset');
      return {
        remaining: remaining === null ? fallback?.remaining ?? null : Number(remaining),
        limit: limit === null ? fallback?.limit ?? null : Number(limit),
        reset: reset === null ? fallback?.reset ?? null : Number(reset)
      };
    }

    async function request(path, signal, selectData) {
      const url = `${API_ROOT}${path}`;
      const cache = readCache();
      const cached = cache[url];

      if (cached && cached.expiresAt > now()) {
        return { data: cached.data, meta: { cached: true, revalidated: false, rate: cached.rate } };
      }

      const headers = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      };
      if (cached?.etag) headers['If-None-Match'] = cached.etag;

      let response;
      try {
        response = await fetchRequest(url, { signal, headers });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (cached) {
          return { data: cached.data, meta: { cached: true, stale: true, revalidated: false, rate: cached.rate } };
        }
        throw new GitHubApiError('network', 'Unable to connect to GitHub. Check your internet connection and try again.');
      }

      const rate = getRate(response, cached?.rate);

      if (response.status === 304 && cached) {
        cache[url] = { ...cached, expiresAt: now() + CACHE_TTL_MS, savedAt: now(), rate };
        writeCache(cache);
        return { data: cached.data, meta: { cached: true, revalidated: true, rate } };
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw new GitHubApiError('not_found', 'We could not find that GitHub username. Check the spelling and try again.', 404);
        }
        if (response.status === 403 || response.status === 429) {
          if (cached) {
            cache[url] = { ...cached, expiresAt: now() + CACHE_TTL_MS, savedAt: now(), rate };
            writeCache(cache);
            return { data: cached.data, meta: { cached: true, stale: true, rateLimited: true, revalidated: false, rate } };
          }
          const resetText = rate.reset
            ? ` Requests should be available again around ${new Date(rate.reset * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
            : '';
          throw new GitHubApiError('rate_limit', `GitHub's public request limit has been reached.${resetText}`, response.status);
        }
        if (response.status >= 500) {
          throw new GitHubApiError('github_unavailable', 'GitHub is temporarily unavailable. Please try again in a few minutes.', response.status);
        }
        throw new GitHubApiError('request_failed', `GitHub could not complete this request (status ${response.status}).`, response.status);
      }

      let data;
      try {
        const responseData = await response.json();
        data = selectData ? selectData(responseData) : responseData;
      } catch (error) {
        throw new GitHubApiError('invalid_response', 'GitHub returned an unreadable response. Please try again.');
      }

      cache[url] = {
        data,
        etag: response.headers.get('etag'),
        expiresAt: now() + CACHE_TTL_MS,
        savedAt: now(),
        rate
      };
      writeCache(cache);
      return { data, meta: { cached: false, revalidated: false, rate } };
    }

    async function getUser(username, signal) {
      return request(`/users/${encodeURIComponent(username)}`, signal, user => ({
        login: user.login,
        name: user.name,
        avatar_url: user.avatar_url,
        bio: user.bio,
        followers: user.followers,
        following: user.following,
        public_repos: user.public_repos,
        location: user.location,
        company: user.company,
        created_at: user.created_at,
        html_url: user.html_url
      }));
    }

    async function getRepositories(username, options, signal) {
      const page = Math.max(1, Number(options.page) || 1);
      const perPage = Math.min(100, Math.max(1, Number(options.perPage) || 6));
      const parsed = global.GitHuntUtils.parseSortValue(options.sort);
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(perPage),
        sort: parsed.sort,
        direction: parsed.direction,
        type: 'owner'
      });
      return request(`/users/${encodeURIComponent(username)}/repos?${params.toString()}`, signal, repositories =>
        repositories.map(repository => ({
          name: repository.name,
          description: repository.description,
          language: repository.language,
          stargazers_count: repository.stargazers_count,
          updated_at: repository.updated_at,
          html_url: repository.html_url
        }))
      );
    }

    function clearCache() {
      storage.removeItem(CACHE_KEY);
    }

    return Object.freeze({ getUser, getRepositories, clearCache });
  }

  global.GitHuntApi = Object.freeze({ createClient, GitHubApiError, createMemoryStorage });
}(window));
