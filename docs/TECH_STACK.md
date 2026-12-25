This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in Postgres on Supabase, using SQLAlchemy Core with no raw SQL, and fills it with the sample data when the database is new. Uploaded files are in a private Supabase Storage bucket.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

Supabase provides sign-in, the database and the file storage, and the app is hosted on Render. It runs on a computer too, with the settings from `.env`. The libraries for this are:

- `psycopg`: the Postgres driver SQLAlchemy uses
- `pyjwt`: checks the signature on each sign-in token
- `httpx2`: calls Supabase Storage and OpenRouter
- `python-dotenv`: reads `.env`
- `tzdata`: the company's timezone on Windows
- `@supabase/auth-js`: sign-in, saved sessions and renewal in the browser

The copilot's answers come from an AI model through OpenRouter's chat API. Only the backend calls it, and `OPENROUTER_MODEL` picks the model. In the browser it uses:

- `@radix-ui/react-popover`: the chat's panel
- `react-markdown`: lists and bold in the answers

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together, on the Supabase settings in `.env`
- `npm run dev:stand-in` starts them on a temporary database with made-up people, for checking the app in a browser without Supabase
- `npm test` runs all the tests and fails if any test fails or unit test coverage is below 80%
- `npm run check` runs the formatters, linters, type checkers, gitleaks and `npm test`; `npm run check:quick` skips the end-to-end tests
- `npm run format` fixes the formatting
- `npm run seed` resets the database to the sample data

`docs/STATUS.md` says how to run the app. `README.md` introduces the app, with screenshots from `docs/screenshots/`.

Code checks use Prettier, ESLint (typescript-eslint, React Hooks, jsx-a11y) and tsc for the frontend, ruff and ty for the backend, and gitleaks for secrets. ESLint lives in its own npm project in `tools/lint/`, installed by `npm install`, because typescript-eslint needs TypeScript 6 while the frontend builds with TypeScript 7.

GitHub Actions (`.github/workflows/ci.yml`) runs gitleaks and then `npm run check` on every push to any branch.

Hooks: lefthook (`lefthook.yml`, installed by `npm install`) runs a pre-commit hook that formats the staged files with Prettier and ruff format, then runs ESLint, tsc, ruff check, ty and gitleaks over the staged changes. It skips the tests. Claude Code hooks are in `.claude/settings.json` and `.claude/hooks/`: when the agent finishes a turn, `npm run check:quick` runs and any failure is sent back once to be fixed, and edits to `.env` are blocked.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. They start the app themselves, along with a stand-in for Supabase Auth, so `npm test` needs nothing else running.

The tests use SQLite databases and folders of their own and never contact Supabase or OpenRouter, so running them never changes your data. `AUTOFLOW_TEST_POSTGRES` runs the backend tests on a throwaway Postgres instead (see `docs/specs/testing.md`).
