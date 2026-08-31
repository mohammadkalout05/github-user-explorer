# GitHunt — GitHub User Explorer

GitHunt is a read-only Vanilla JavaScript application for exploring existing public GitHub profiles and repositories. It never requests authentication and cannot access private information.

## Run the application

Open `index.html` in a modern browser. No installation, build command, or GitHub account is required.

### VS Code Live Server

Open `github-user-explorer/index.html`, then select **Go Live** or **Open with Live Server**. The workspace configuration sets this project as Live Server's root and exposes it on the local network at port 5500.

On a phone connected to the same Wi-Fi as the computer, open `http://192.168.0.105:5500/`. Do not use `127.0.0.1` or `localhost` on the phone because those addresses refer to the phone itself.

Live Server can use HTTPS only when supplied with a certificate and matching private key. A self-signed local certificate is not automatically trusted by iPhone or Android browsers. For a normal trusted HTTPS address, deploy the complete `github-user-explorer` folder to a static host such as Netlify Drop; the host supplies the public HTTPS certificate.

Enter an exact GitHub username, then press Enter or select **Explore**. A username is searched only after an explicit submission; typing alone does not make requests.

## Project structure

```text
github-user-explorer/
├── index.html          Page structure and accessible controls
├── css/
│   └── styles.css      Responsive presentation
├── js/
│   ├── utils.js        Validation, formatting, sorting, and pagination helpers
│   ├── api.js          Public GitHub API client and local response cache
│   ├── ui.js           DOM-safe rendering
│   └── main.js         Application state and event flow
├── tests/
│   ├── test.html       Browser test runner
│   └── test.js         Unit and mocked integration tests
└── README.md
```

## Public API behavior

- Profile endpoint: `GET /users/{username}`
- Repository endpoint: `GET /users/{username}/repos`
- GitHub repository data is requested in batches of 100. Each cached batch powers ten visible pages of ten cards, so accounts with more than 100 repositories remain browsable without spending one request per page.
- Repository sorting is performed by GitHub using supported `sort` and `direction` parameters.
- Successful responses are cached in `localStorage` for 24 hours.
- Expired cached responses are revalidated with ETags when GitHub supplies one.
- A cached response may be used as an offline fallback when the network fails or GitHub temporarily reports a rate limit.

GitHub limits unauthenticated public API requests. A static public application cannot safely include a secret access token. GitHunt reduces request usage through explicit submission, 100-item repository batches, 24-hour caching, request cancellation, and ETag revalidation, then reports the remaining allowance from GitHub's response headers.

## Shareable searches

After a successful search, the canonical GitHub username is added to the URL hash. A URL such as `index.html#octocat` restores that search after it is opened or refreshed. Opening plain `index.html` always starts with an empty search field.

## Tests

Open `tests/test.html` in a browser. The suite uses mocked API responses and therefore consumes no GitHub requests. It covers username validation, server-side sort parameters, pagination, caching, ETag revalidation, friendly errors, and injection-safe rendering.
