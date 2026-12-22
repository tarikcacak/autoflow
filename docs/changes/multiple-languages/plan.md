# Plan: Multiple languages

## Files that change

- New `frontend/src/i18n/` with `en.ts`, `de.ts`, `es.ts` (one key per text) and `index.ts` (react-i18next setup, saved choice in localStorage `autoflow-language`, English default, sets `<html lang>`)
- New `frontend/src/lib/format.ts`: money, number and date formatting per language with `Intl` (Spanish grouping from five digits). Replaces the `en-US`/`en-GB` calls in `money.ts`, `Dashboard.tsx`, `Settings.tsx`, `CarDetail.tsx`
- `frontend/src/lib/money.ts`: `parseAmount` reads amounts by the picked language's standard (the dot only groups thousands in German and Spanish)
- `frontend/src/lib/api.ts`: sends `Accept-Language` with every request
- `frontend/src/lib/stages.ts`, `validation.ts`, `forms.ts`: labels and Zod messages come from translation keys
- `frontend/src/components/Layout.tsx`: new `LanguagePicker` (Radix dropdown) before the theme toggle, desktop and phone top bar
- Every page and component with visible text: `pages/*.tsx`, `AddCarDialog`, `MoveController`, `RecordForm`, `SimpleList`, `States`, `Toast`, `Field`, `MoneyInput`, `Badge`
- `frontend/src/index.css`: wrapping and growing rules where German or Spanish text is longer (board lanes, phase blocks, tabs, buttons)
- New `backend/app/i18n.py`: message catalogs for en/de/es, a request language set by middleware from `Accept-Language` (English fallback), `t(key, **values)` and translated stage and phase labels
- `backend/app/main.py` (middleware, Pydantic validation messages), `errors.py`, `stages.py`, every service that raises errors or returns `stage_label`/`label`
- `backend/app/services/pipeline.py`: timeline turns the app's own "Moved with shipment" note into the picked language, including old English notes (matched by the event's `shipment_id`)
- `frontend/package.json`: add `i18next` and `react-i18next`
- Docs: `docs/STATUS.md`, `docs/spec.md` (final check), screenshots in `docs/changes/multiple-languages/`

## Order of work

1. Phase 1, base: add i18next, `i18n/` with English only, `format.ts`, the picker and `Accept-Language`. The app looks the same as today
2. Phase 2, frontend text: move every visible string into `en.ts`, page by page, then add `de.ts` and `es.ts`
3. Phase 3, backend: `i18n.py`, middleware, translate every error, field message, stage and phase label, and the shipment note
4. Phase 4, layout: check every page in German and Spanish at 1280 px and on a phone, fix overflow with CSS
5. Phase 5, tests and proof: unit and end-to-end tests, screenshots, `npm run check`, update STATUS and spec

## Risks

- Missing or stale keys: a test fails when a key is missing in any language
- Text left hard-coded: grep for English strings in JSX after phase 2, and the e2e test checks pages in German
- Longer text breaks the layout or `e2e/design.spec.ts`: those measurements stay in English, and phase 4 checks the other languages by eye
- `parseAmount` change: "1.234" now means 1234 in German/Spanish, covered by tests for each language
- Old shipment notes: only notes matching the app's exact English pattern with a `shipment_id` are translated, so notes people typed are never touched
- Re-fetching on language change could drop form input: change only the query keys, never remount forms
- My translations are unchecked: you review them in the app

## Proof

- Backend unit (pytest): messages in each language, English fallback for missing or unknown header, every catalog key present in all three, stage and phase labels, shipment note translated for old and new events
- Frontend unit (Vitest): money, number and date formatting per language (including Spanish `1234,50 €` and `12.345,50 €`), `parseAmount` per language, picker saves and restores the choice, English default, every key present in all languages, Zod messages translated
- End-to-end (Playwright, new `e2e/language.spec.ts`): English by default, pick Deutsch and the page changes at once without a reload, reload keeps German, Español works too, a server error shows in the picked language
- Screenshots: dashboard and pipeline in English, German and Spanish, dark mode, 1280 px
- `npm run check` passes
