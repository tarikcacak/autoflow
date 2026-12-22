# Intent: Multiple languages

## Problem

Currently AutoFlow works only in English, we want besides English to have German and Spanish as language modes we can pick.

## Porposed outcome

A language dropdown picker next to the dark/light mode toggle, that is available in any page and when the language is changed trough it everything gets updated instantly.

## Constraints

- Everything stays in the same place as earlier just the words are different.
- If something is too big in some language and messes up the design, make it responsive for that language so everything looks nice.
- Don't change the currency based on the language.
- In the dropdown set the values like "English", "Deutsch" and "Español"
- Everything the app shows is translated: the frontend UI and the messages from the backend (errors, validation messages, stage and phase names). Data the user typed in (names, notes and so on) stays as entered.
- Number and date formats follow each country's standard, for amounts shown and amounts typed into forms: English "€1,234.50", German "1.234,50 €", Spanish "1234,50 €" (Spanish groups thousands only from five digits, "12.345,50 €"). Dates and month names follow the language too. The currency itself never changes.
- The chosen language is remembered in the browser, like the light/dark choice.

## Not in this change

- Don't try to import the default language from the users device, the default language is English for now.

## Success criteria

1. npm run check passes.
2. A new end-to-end test proves that the languange dropdown picker works and is remembered after a reload.
3. Screenshots of the dashboard and the pipeline in all three languages (English, German and Spanish, 6 screenshots) are saved in docs/changes/multiple-languages
