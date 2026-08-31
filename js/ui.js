(function (global) {
  'use strict';

  const languageColors = Object.freeze({
    JavaScript: '#f1e05a', TypeScript: '#3178c6', HTML: '#e34c26', CSS: '#563d7c',
    Python: '#3572a5', Java: '#b07219', PHP: '#4f5d95', Ruby: '#701516',
    'C++': '#f34b7d', C: '#8a8a8a', 'C#': '#178600', Go: '#00add8', Rust: '#dea584',
    Swift: '#f05138', Kotlin: '#a97bff', Dart: '#00b4ab', Vue: '#41b883', Shell: '#89e051'
  });

  const elements = {
    form: document.getElementById('searchForm'),
    input: document.getElementById('username'),
    button: document.getElementById('searchButton'),
    status: document.getElementById('status'),
    results: document.getElementById('results'),
    welcome: document.getElementById('welcome'),
    profile: document.getElementById('profileCard'),
    repoStatus: document.getElementById('repoStatus'),
    repoGrid: document.getElementById('repoGrid'),
    repoCount: document.getElementById('repoCount'),
    pagination: document.getElementById('pagination'),
    sort: document.getElementById('sortRepos'),
    rateLimit: document.getElementById('rateLimit')
  };

  function appendChildren(parent, children) {
    children.flat(Infinity).forEach(child => {
      if (child === null || child === undefined || child === false) return;
      parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return parent;
  }

  function createElement(tag, options, children) {
    const node = document.createElement(tag);
    const settings = options || {};
    if (settings.className) node.className = settings.className;
    if (settings.text !== undefined) node.textContent = settings.text;
    if (settings.id) node.id = settings.id;
    if (settings.attributes) {
      Object.entries(settings.attributes).forEach(([name, value]) => {
        if (value !== null && value !== undefined) node.setAttribute(name, String(value));
      });
    }
    if (settings.dataset) Object.assign(node.dataset, settings.dataset);
    if (settings.style) Object.entries(settings.style).forEach(([name, value]) => node.style.setProperty(name, value));
    if (settings.onClick) node.addEventListener('click', settings.onClick);
    return appendChildren(node, children || []);
  }

  function createSvg(name, className) {
    const shapes = {
      location: [['path', { d: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z' }], ['circle', { cx: '12', cy: '10', r: '2.5' }]],
      company: [['path', { d: 'M3 21h18M6 21V5h9v16M15 9h3v12M9 9h3M9 13h3M9 17h3' }]],
      calendar: [['rect', { x: '3', y: '5', width: '18', height: '16', rx: '2' }], ['path', { d: 'M16 3v4M8 3v4M3 10h18' }]],
      book: [['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }], ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z' }]],
      arrow: [['path', { d: 'M7 17 17 7M7 7h10v10' }]]
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);
    (shapes[name] || []).forEach(([tag, attributes]) => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.entries(attributes).forEach(([attribute, value]) => shape.setAttribute(attribute, value));
      svg.append(shape);
    });
    return svg;
  }

  function safeGitHubUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && (url.hostname === 'github.com' || url.hostname.endsWith('.github.com'))
        ? url.href
        : 'https://github.com/';
    } catch (error) {
      return 'https://github.com/';
    }
  }

  function safeAvatarUrl(value) {
    try {
      const url = new URL(value);
      const trustedHost = url.hostname === 'avatars.githubusercontent.com' || url.hostname === 'github.com';
      return url.protocol === 'https:' && trustedHost ? url.href : '';
    } catch (error) {
      return '';
    }
  }

  function showStatus(message, type) {
    const icon = createElement('span', {
      className: 'status-icon',
      text: type === 'loading' ? '' : '!',
      attributes: { 'aria-hidden': 'true' }
    });
    if (type === 'loading') icon.append(createElement('span', { className: 'spinner', attributes: { 'aria-hidden': 'true' } }));
    elements.status.className = `status show${type === 'error' ? ' error' : ''}`;
    elements.status.replaceChildren(icon, createElement('span', { text: message }));
  }

  function hideStatus() {
    elements.status.className = 'status';
    elements.status.replaceChildren();
  }

  function updateRateLimit(meta) {
    if (!meta) return;
    const parts = [];
    if (meta.cached) {
      parts.push(meta.rateLimited ? 'Cached while rate-limited' : meta.stale ? 'Offline cache' : 'Cached');
    }
    if (meta.rate?.remaining !== null && meta.rate?.remaining !== undefined && meta.rate?.limit) {
      parts.push(`${meta.rate.remaining} of ${meta.rate.limit} API requests left`);
    }
    elements.rateLimit.textContent = parts.join(' · ') || 'GitHub public API';
  }

  function setSearchLoading(loading) {
    elements.button.disabled = loading;
    elements.button.setAttribute('aria-busy', String(loading));
    const label = elements.button.querySelector('span');
    if (label) label.textContent = loading ? 'Searching…' : 'Explore';
  }

  function setRepositoryLoading(loading, message) {
    elements.results.setAttribute('aria-busy', String(loading));
    elements.sort.disabled = loading;
    elements.pagination.querySelectorAll('button').forEach(button => { button.disabled = loading; });
    elements.repoStatus.replaceChildren();
    if (loading) {
      elements.repoStatus.append(
        createElement('span', { className: 'small-spinner', attributes: { 'aria-hidden': 'true' } }),
        createElement('span', { text: message || 'Loading repositories…' })
      );
    }
  }

  function showResults() {
    elements.results.hidden = false;
    elements.results.classList.add('show');
    elements.welcome.hidden = true;
  }

  function hideResults() {
    elements.results.hidden = true;
    elements.results.classList.remove('show');
    elements.welcome.hidden = false;
  }

  function makeMetaItem(iconName, text) {
    return createElement('li', {}, [createSvg(iconName), createElement('span', { text })]);
  }

  function renderProfile(user) {
    const displayName = user.name || user.login;
    const avatar = createElement('img', {
      className: 'avatar',
      attributes: {
        src: safeAvatarUrl(user.avatar_url),
        alt: `${displayName}'s GitHub avatar`,
        width: '240',
        height: '240',
        loading: 'eager',
        referrerpolicy: 'no-referrer'
      }
    });
    const avatarWrap = createElement('div', { className: 'avatar-wrap' }, [
      avatar,
      createElement('span', { className: 'avatar-badge', text: '✓', attributes: { 'aria-hidden': 'true' } })
    ]);

    const title = createElement('h2', { className: 'profile-name', text: displayName });
    const login = createElement('p', { className: 'profile-login', text: `@${user.login}` });
    const profileLink = createElement('a', {
      className: 'github-link',
      attributes: { href: safeGitHubUrl(user.html_url), target: '_blank', rel: 'noopener noreferrer' }
    }, [createElement('span', { text: 'View GitHub' }), createSvg('arrow')]);

    const top = createElement('div', { className: 'profile-top' }, [
      createElement('div', {}, [title, login]),
      profileLink
    ]);

    const metadata = createElement('ul', { className: 'meta-list' });
    if (user.location) metadata.append(makeMetaItem('location', user.location));
    if (user.company) metadata.append(makeMetaItem('company', user.company));
    metadata.append(makeMetaItem('calendar', `Joined ${global.GitHuntUtils.formatDate(user.created_at)}`));

    const statData = [
      [user.followers, 'Followers'],
      [user.following, 'Following'],
      [user.public_repos, 'Repositories']
    ];
    const stats = createElement('div', { className: 'stats' }, statData.map(([value, label]) =>
      createElement('div', { className: 'stat' }, [
        createElement('strong', { text: global.GitHuntUtils.formatNumber(value) }),
        createElement('span', { text: label })
      ])
    ));

    const main = createElement('div', { className: 'profile-main' }, [
      top,
      createElement('p', { className: 'bio', text: user.bio || 'This developer has not added a bio yet.' }),
      metadata,
      stats
    ]);
    elements.profile.replaceChildren(avatarWrap, main);
  }

  function createRepoCard(repo) {
    const language = repo.language || 'Other';
    const color = languageColors[language] || '#c7f464';
    const card = createElement('a', {
      className: 'repo-card',
      attributes: { href: safeGitHubUrl(repo.html_url), target: '_blank', rel: 'noopener noreferrer' },
      style: { '--repo-color': color }
    });
    const top = createElement('div', { className: 'repo-top' }, [
      createElement('span', { className: 'repo-icon', attributes: { 'aria-hidden': 'true' } }, [createSvg('book')]),
      createSvg('arrow', 'repo-arrow')
    ]);
    const metadata = createElement('div', { className: 'repo-meta' }, [
      createElement('span', {}, [createElement('i', { className: 'language-dot' }), language]),
      createElement('span', { text: `☆ ${global.GitHuntUtils.formatNumber(repo.stargazers_count)}`, attributes: { 'aria-label': `${repo.stargazers_count} stars` } }),
      createElement('span', { text: `Updated ${global.GitHuntUtils.formatDate(repo.updated_at)}` })
    ]);
    appendChildren(card, [
      top,
      createElement('h3', { className: 'repo-name', text: repo.name }),
      createElement('p', { className: 'repo-description', text: repo.description || 'No description provided for this repository.' }),
      metadata
    ]);
    return card;
  }

  function renderRepositories(repositories, total) {
    elements.repoCount.textContent = global.GitHuntUtils.formatNumber(total);
    elements.repoCount.setAttribute('aria-label', `${total} public repositories`);
    if (!repositories.length) {
      elements.repoGrid.replaceChildren(createElement('div', { className: 'empty-repos' }, [
        createElement('strong', { text: 'No public repositories yet.' }),
        createElement('span', { text: 'This profile is a quiet corner of GitHub—for now.' })
      ]));
      return;
    }
    elements.repoGrid.replaceChildren(...repositories.map(createRepoCard));
  }

  function renderPagination(currentPage, pageCount, onPageChange) {
    elements.pagination.replaceChildren();
    if (pageCount <= 1) return;

    const previous = createElement('button', {
      className: 'page-button page-direction',
      text: '← Previous',
      attributes: { type: 'button', 'aria-label': 'Previous repository page' },
      onClick: () => onPageChange(currentPage - 1)
    });
    previous.disabled = currentPage === 1;
    elements.pagination.append(previous);

    global.GitHuntUtils.buildPageWindow(currentPage, pageCount, 1).forEach(page => {
      if (page === null) {
        elements.pagination.append(createElement('span', { className: 'page-gap', text: '…', attributes: { 'aria-hidden': 'true' } }));
        return;
      }
      const button = createElement('button', {
        className: `page-number${page === currentPage ? ' active' : ''}`,
        text: String(page),
        attributes: {
          type: 'button',
          'aria-label': `Repository page ${page}`,
          'aria-current': page === currentPage ? 'page' : null
        },
        onClick: () => onPageChange(page)
      });
      elements.pagination.append(button);
    });

    const next = createElement('button', {
      className: 'page-button page-direction',
      text: 'Next →',
      attributes: { type: 'button', 'aria-label': 'Next repository page' },
      onClick: () => onPageChange(currentPage + 1)
    });
    next.disabled = currentPage === pageCount;
    elements.pagination.append(next);
  }

  function showRepositoryError(message, retry) {
    const retryButton = createElement('button', { className: 'inline-button', text: 'Try again', attributes: { type: 'button' }, onClick: retry });
    elements.repoStatus.replaceChildren(createElement('span', { text: message }), retryButton);
    elements.repoStatus.classList.add('error');
  }

  function clearRepositoryError() {
    elements.repoStatus.classList.remove('error');
  }

  global.GitHuntUI = Object.freeze({
    elements,
    showStatus,
    hideStatus,
    updateRateLimit,
    setSearchLoading,
    setRepositoryLoading,
    showResults,
    hideResults,
    renderProfile,
    renderRepositories,
    renderPagination,
    showRepositoryError,
    clearRepositoryError
  });
}(window));
