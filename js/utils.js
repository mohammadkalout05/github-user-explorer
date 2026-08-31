(function (global) {
  'use strict';

  const USERNAME_PATTERN = /^[A-Za-z0-9-]+$/;
  const ALLOWED_SORTS = new Set(['updated-desc', 'full_name-asc', 'created-desc', 'created-asc']);

  function normalizeUsername(value) {
    return String(value || '').trim().replace(/^@/, '');
  }

  function validateUsername(value) {
    const username = normalizeUsername(value);
    if (!username) return { valid: false, username, message: 'Enter a GitHub username to begin.' };
    if (username.length > 39) return { valid: false, username, message: 'GitHub usernames can contain at most 39 characters.' };
    if (!USERNAME_PATTERN.test(username) || username.startsWith('-') || username.endsWith('-')) {
      return { valid: false, username, message: 'Use only letters, numbers, or hyphens, and do not begin or end with a hyphen.' };
    }
    return { valid: true, username, message: '' };
  }

  function parseSortValue(value) {
    const safeValue = ALLOWED_SORTS.has(value) ? value : 'updated-desc';
    const separator = safeValue.lastIndexOf('-');
    return {
      value: safeValue,
      sort: safeValue.slice(0, separator),
      direction: safeValue.slice(separator + 1)
    };
  }

  function calculatePageCount(total, perPage) {
    const safeTotal = Math.max(0, Number(total) || 0);
    const safePerPage = Math.max(1, Number(perPage) || 1);
    return Math.max(1, Math.ceil(safeTotal / safePerPage));
  }

  function buildPageWindow(current, total, radius) {
    const pageTotal = Math.max(1, Number(total) || 1);
    const selected = Math.min(Math.max(1, Number(current) || 1), pageTotal);
    const spread = Math.max(0, Number(radius) || 1);
    const pages = new Set([1, pageTotal]);
    for (let page = selected - spread; page <= selected + spread; page += 1) {
      if (page >= 1 && page <= pageTotal) pages.add(page);
    }
    const sorted = Array.from(pages).sort((a, b) => a - b);
    const result = [];
    sorted.forEach((page, index) => {
      if (index && page - sorted[index - 1] > 1) result.push(null);
      result.push(page);
    });
    return result;
  }

  function repositoryBatchForPage(page, itemsPerView, batchSize) {
    const selectedPage = Math.max(1, Number(page) || 1);
    const viewSize = Math.max(1, Number(itemsPerView) || 1);
    const apiBatchSize = Math.max(viewSize, Number(batchSize) || viewSize);
    const firstItemIndex = (selectedPage - 1) * viewSize;
    return {
      batchPage: Math.floor(firstItemIndex / apiBatchSize) + 1,
      offset: firstItemIndex % apiBatchSize,
      limit: viewSize
    };
  }

  function formatNumber(value) {
    const number = Number(value) || 0;
    return new Intl.NumberFormat('en', {
      notation: Math.abs(number) >= 1000 ? 'compact' : 'standard',
      maximumFractionDigits: 1
    }).format(number);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Unknown date';
    return new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(date);
  }

  function usernameFromHash(hash) {
    const value = String(hash || '').replace(/^#/, '');
    if (!value) return '';
    try {
      return normalizeUsername(decodeURIComponent(value));
    } catch (error) {
      return '';
    }
  }

  function usernameToHash(username) {
    return `#${encodeURIComponent(normalizeUsername(username))}`;
  }

  global.GitHuntUtils = Object.freeze({
    normalizeUsername,
    validateUsername,
    parseSortValue,
    calculatePageCount,
    buildPageWindow,
    repositoryBatchForPage,
    formatNumber,
    formatDate,
    usernameFromHash,
    usernameToHash
  });
}(window));
