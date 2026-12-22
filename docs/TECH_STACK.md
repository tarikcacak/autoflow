This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in a local SQLite database file, using SQLAlchemy Core with no raw SQL, and fills it with the sample data when the database is new.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

For now it runs locally. Later, Supabase will provide sign-in and the database, and the app will be deployed to Render.

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together
- `npm test` runs all the tests and fails if any test fails or unit test coverage is below 80%
- `npm run check` runs the formatters, linters, type checkers, gitleaks and `npm test`; `npm run check:quick` skips the end-to-end tests
- `npm run format` fixes the formatting
- `npm run seed` resets the database to the sample data

`docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

Code checks use Prettier, ESLint (typescript-eslint, React Hooks, jsx-a11y) and tsc for the frontend, ruff and ty for the backend, and gitleaks for secrets. ESLint lives in its own npm project in `tools/lint/`, installed by `npm install`, because typescript-eslint needs TypeScript 6 while the frontend builds with TypeScript 7.

GitHub Actions (`.github/workflows/ci.yml`) runs gitleaks and then `npm run check:quick` on every push to any branch, so CI leaves out the end-to-end tests. Run `npm run check` locally to include them.

Hooks: lefthook (`lefthook.yml`, installed by `npm install`) runs a pre-commit hook that formats the staged files with Prettier and ruff format, then runs ESLint, tsc, ruff check, ty and gitleaks over the staged changes. It skips the tests. Claude Code hooks are in `.claude/settings.json` and `.claude/hooks/`: when the agent finishes a turn, `npm run check:quick` runs and any failure is sent back once to be fixed, and edits to `.env` are blocked.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. They start the app themselves, so `npm test` needs nothing else running.

The tests use a database of their own, so running them never changes your data.
