# Plan: Copilot chat

The requirements are in `intent.md` and `docs/specs/copilot.md`. The approach:

- The backend asks OpenRouter's chat API and gives the model a few read-only lookups, such as "find cars" and "one car". The model picks the lookups, the backend runs them, and the model writes the answer from the results.
- Each lookup builds its result from an explicit list of allowed fields, so a field added to a record later stays out until someone adds it to the list.
- Suggested model: `anthropic/claude-sonnet-5.6`, at $2 per million tokens in and $10 out. OpenRouter lists two providers that offer it with tool use and no data retention. `anthropic/claude-haiku-5.5` has the same and costs a twentieth as much, so try it on the question list too. The model is a setting, so changing it needs no code.
- Two new frontend libraries: `@radix-ui/react-popover` for the panel and `react-markdown` for lists and bold. The backend needs none, because `httpx2` is already there.

## Files that change

**Backend (`backend/`)**

- `app/config.py`: `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`, both optional, with the key hidden when settings are printed
- New `app/openrouter.py`: sends one request, always with the rules against storing and training (`data_collection: deny`, `zdr: true`), and turns every failure into one error that never holds the key
- New `app/services/copilot_lookups.py`: the lookups for cars, one car, shipments, customers, suppliers, leads and the dashboard. Totals come from the existing services. People are matched by name only
- New `app/services/copilot.py`: the instructions to the model and the loop of lookups, with at most 6 rounds and 60 seconds in all
- New `app/copilot_guide/en.md`, `de.md` and `es.md`: how to use AutoFlow, with buttons named as each language shows them
- New `app/routes/copilot.py`: `POST /copilot`
- `app/schemas.py`, `app/messages.py`, `app/main.py`: message limits, error texts, the route, the two `503` errors, and a replaceable model client like the file store
- `tests/conftest.py`, `tests/e2e_server.py`, and new `tests/copilot_stand_in.py`: a model with set answers that runs the real lookups

**Frontend (`frontend/`)**

- New `src/lib/copilot.tsx`: holds the conversation above the pages, so it survives moving between them and goes when the person is signed out
- New `src/components/Copilot.tsx`: the button and the chat
- `src/components/Layout.tsx`, `src/components/GlobalSearch.tsx`, `src/index.css`: the button's place, the chat's look, and a header that fits on one row at 1280 px
- `src/components/Icon.tsx`, `src/lib/api.ts` (requests that can be cancelled), `src/lib/types.ts`, `src/i18n/en.ts`, `de.ts`, `es.ts`, `package.json`

**Root and docs**

- `render.yaml`, `.env.example`, `package-lock.json`, `README.md`, `docs/TECH_STACK.md`, `docs/STATUS.md`
- `AGENTS.md`: one line saying that a change to how the app works also updates the copilot's guide
- `docs/specs/`: only what the build proves wrong
- New `docs/changes/copilot/questions.md`: about 20 questions on the sample data, in three languages, for checking the real model by hand
- The test files named under Proof

No database migration is needed, because nothing is stored.

## Order of work

Each step writes its own tests and runs them before the next one starts.

1. **You, any time before trying the real model:** create an OpenRouter key with a spending limit, turn on "ZDR only" in its privacy settings, and put both settings in `.env`. The build and the tests don't need them.
2. **Settings and OpenRouter client.** AutoFlow still starts without the two settings.
3. **Lookups**, with the test that no contact detail or free text gets out. This comes before anything can send data.
4. **Question loop and route.** Each lookup opens its own short transaction, rolls it back and returns the connection before the backend waits for the model again.
5. **Guide**, written from the area specs, in three languages.
6. **Chat in the browser:** conversation state first, then the button and panel, then the phone layout and all three languages.
7. **Header:** let the search box shrink so that the header fits at 1280 px in every language.
8. **Stand-in and end-to-end tests.** `npm run dev:stand-in` then has a working copilot with set answers.
9. **Docs:** the files listed above, plus the question list.
10. **Finish the build:** `npm run build` and `npm run check` both pass. The plan ends here.

## Risks

- **Customer data leaks through a lookup.** The existing services return notes, phone numbers and emails, and the existing customer search matches on them. The lookups never pass a service's result on whole, and use their own name-only matching.
- **The no-storing rule depends on OpenRouter.** Tests prove that we send it, not that providers keep to it. OpenRouter's docs say `zdr` alone can still allow some safety retention unless the account is also set to "ZDR only", hence step 1.
- **The model gives a wrong answer.** It gets finished totals and is told not to calculate, but no automatic test proves what the real model says. The question list covers that, and needs your key.
- **Text in a record tries to steer the model**, for example in a supplier's name. The lookups can't write, and answers show no links or images, so the worst case is a wrong answer.
- **Slow answers block other people.** The wait is asynchronous and holds no database connection. A test sends many questions at once with a small pool.
- **An answer arrives too late**, after New chat or signing out. The browser cancels its request and drops a late answer. The backend still finishes the question, so its model calls are paid for.
- **Cost.** Anyone signed in can ask without a limit in AutoFlow. The spending limit on the key is the cap. When it is reached, the chat only says that the copilot can't be reached.
- **The guide goes out of date.** A test checks that every button it names exists in that language's texts. It can't check that the steps are right.
- **The chat on phones.** The popover library positions its own wrapper, so filling the screen needs a style override. An end-to-end test checks it at phone size.
- **Render** may not ask for settings added to an existing service, so enter both by hand on its Environment page.

## Proof

**Backend unit tests (pytest)**

- New `test_openrouter.py`, on a fake transport: every request carries both data rules, the model and the key. A refusal, no matching provider, a timeout and an unreadable reply all give the same error, without the key in it.
- New `test_copilot_lookups.py`: stage, days, stuck, landed cost, profit and dashboard totals equal what the screens' services return, and stage names follow the language. A phone number, email or note finds nobody.
- New `test_copilot_privacy.py`: every contact and free-text field in the database gets a marker, every lookup runs, and no marker is in anything sent to the model. No table changes.
- New `test_copilot.py`:
  - An answer that needs one lookup, several, or none. Unknown lookups and bad arguments are handled.
  - The round and time limits hold.
  - More than 20 messages, a question over 2,000 characters, or a last message that isn't a question gives `422`.
  - Missing settings and an unreachable OpenRouter give `503` with different codes, in three languages.
  - No connection is held while waiting, and many questions at once all succeed.
- `test_config.py`: the app starts without the new settings, and `/config.json` still holds only its two values.
- `test_auth.py`: its check of every route covers the new one.

**Frontend unit tests (Vitest)**

- New `copilot.test.tsx`: the conversation survives a page change, New chat clears it, at most 20 messages are sent, and a late answer is dropped.
- New `Copilot.test.tsx`: opening, all the ways to close, Enter and Shift+Enter, the 2,000 character limit, waiting, both errors, Try again, focus, and no links or images in answers.
- New `copilot-guide.test.ts`: every button named in each guide exists in that language's texts.
- `Layout.test.tsx`, `contrast.test.ts`, `api.test.ts`: the button's place, the colours of the messages, and cancelling a request. The existing `i18n.test.ts` covers the new texts.

**End-to-end tests (Playwright)**

- New `copilot.spec.ts`:
  - Ask for a car's stage and get the one its page shows. Move the car, ask again and get the new one.
  - A click inside keeps the chat open and a click outside closes it. Reopening it, also on another page, shows the same conversation.
  - New chat, a reload and signing out each empty it.
  - When the stand-in fails, the message shows, the question stays and Try again works.
  - On a phone the chat fills the screen and its close button works.
  - The chat is in German and Spanish when those are picked.
- `design.spec.ts`: the header stays on one row at 1280 px on every main page, in all three languages.
