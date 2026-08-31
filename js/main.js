(function (global) {
  'use strict';

  const REPOSITORIES_PER_PAGE = 10;
  const API_REPOSITORY_BATCH_SIZE = 100;
  const api = global.GitHuntApi.createClient();
  const ui = global.GitHuntUI;
  const utils = global.GitHuntUtils;
  const state = {
    user: null,
    username: '',
    page: 1,
    pageCount: 1,
    searchController: null,
    repositoryController: null,
    searchOperation: 0,
    repositoryOperation: 0
  };

  function updateAddress(username) {
    const hash = utils.usernameToHash(username);
    if (global.location.hash !== hash) global.history.replaceState(null, '', hash);
  }

  async function getRepositoryView(username, page, signal) {
    const batch = utils.repositoryBatchForPage(page, REPOSITORIES_PER_PAGE, API_REPOSITORY_BATCH_SIZE);
    const result = await api.getRepositories(username, {
      page: batch.batchPage,
      perPage: API_REPOSITORY_BATCH_SIZE,
      sort: ui.elements.sort.value
    }, signal);
    return {
      data: result.data.slice(batch.offset, batch.offset + batch.limit),
      meta: result.meta
    };
  }

  async function search(usernameInput) {
    const validation = utils.validateUsername(usernameInput);
    if (!validation.valid) {
      ui.hideResults();
      ui.showStatus(validation.message, 'error');
      ui.elements.input.focus();
      return;
    }

    state.searchOperation += 1;
    const operation = state.searchOperation;
    state.searchController?.abort();
    state.repositoryController?.abort();
    state.searchController = new AbortController();
    ui.setSearchLoading(true);
    ui.hideResults();
    ui.showStatus(`Looking for @${validation.username}…`, 'loading');

    try {
      const profileResult = await api.getUser(validation.username, state.searchController.signal);
      if (operation !== state.searchOperation) return;
      ui.updateRateLimit(profileResult.meta);
      ui.showStatus(`Found @${profileResult.data.login}. Loading repositories…`, 'loading');

      const user = profileResult.data;
      const repositoryResult = await getRepositoryView(user.login, 1, state.searchController.signal);
      if (operation !== state.searchOperation) return;

      state.user = user;
      state.username = user.login;
      state.page = 1;
      state.pageCount = utils.calculatePageCount(user.public_repos, REPOSITORIES_PER_PAGE);
      ui.elements.input.value = user.login;
      ui.renderProfile(user);
      ui.renderRepositories(repositoryResult.data, user.public_repos);
      ui.renderPagination(state.page, state.pageCount, changePage);
      ui.updateRateLimit(repositoryResult.meta);
      ui.hideStatus();
      ui.showResults();
      updateAddress(user.login);
      document.title = `${user.name || user.login} — GitHunt`;
    } catch (error) {
      if (error?.name !== 'AbortError' && operation === state.searchOperation) {
        ui.hideResults();
        ui.showStatus(error.message || 'Something unexpected happened. Please try again.', 'error');
      }
    } finally {
      if (operation === state.searchOperation) ui.setSearchLoading(false);
    }
  }

  async function loadRepositoryPage(page) {
    if (!state.user || page < 1 || page > state.pageCount) return;
    state.repositoryOperation += 1;
    const operation = state.repositoryOperation;
    state.repositoryController?.abort();
    state.repositoryController = new AbortController();
    ui.clearRepositoryError();
    ui.setRepositoryLoading(true, `Loading repository page ${page}…`);

    try {
      const result = await getRepositoryView(state.username, page, state.repositoryController.signal);
      if (operation !== state.repositoryOperation) return;
      state.page = page;
      ui.renderRepositories(result.data, state.user.public_repos);
      ui.renderPagination(state.page, state.pageCount, changePage);
      ui.updateRateLimit(result.meta);
      ui.setRepositoryLoading(false);
      document.querySelector('.repositories').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      if (error?.name !== 'AbortError' && operation === state.repositoryOperation) {
        ui.setRepositoryLoading(false);
        ui.showRepositoryError(error.message || 'Unable to load this repository page.', () => loadRepositoryPage(page));
      }
    }
  }

  function changePage(page) {
    if (page === state.page) return;
    loadRepositoryPage(page);
  }

  ui.elements.form.addEventListener('submit', event => {
    event.preventDefault();
    search(ui.elements.input.value);
  });

  ui.elements.sort.addEventListener('change', () => {
    if (state.user) loadRepositoryPage(1);
  });

  document.querySelectorAll('.example-user').forEach(button => {
    button.addEventListener('click', () => {
      ui.elements.input.value = button.dataset.username;
      search(button.dataset.username);
    });
  });

  document.getElementById('year').textContent = new Date().getFullYear();

  const sharedUsername = utils.usernameFromHash(global.location.hash);
  if (sharedUsername) {
    ui.elements.input.value = sharedUsername;
    search(sharedUsername);
  } else {
    ui.elements.input.focus();
  }
}(window));
