# Language

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 11) **The language is a choice made in each browser, and it changes only words and formats.** It is kept in the browser's localStorage, not in the database, so two people on different browsers can each use their own language. Changing it never changes stored data, the currency of any amount, or where anything sits on the page.

## Language picker and what it changes

- **Language picker:** a dropdown in the page header, just before the user menu, on every page. On the sign-in screen it is in the top right corner. It lists each language in its own words: **English**, **Deutsch** and **Español**. It has the same 38 px height as the other header controls and shows the current language. On phones it stays beside the user menu in the page header.
- **Instant change:** picking a language updates every word on the page at once, without a reload, and keeps the page, its filters, open dialogs and anything typed into a form. Data already loaded from the server, such as error messages and stage labels, is fetched again in the new language.
- **Remembered:** the choice is saved in localStorage and used again after a reload. With nothing saved, the app is in English. It does not read the device or browser language.
- **What changes:** every label, button, heading, placeholder, empty state, tooltip, error and confirmation, the stage, phase, cost category, fuel, lead status and shipment mode names, the sign-in screen, the user menu, the copilot's own labels and messages, the page titles and the browser tab title. Dates, month names and numbers follow the language (for example `22 Dec 2026` / `22. Dez. 2026` / `22 dic 2026`). The page's `lang` attribute follows the language, so screen readers read it correctly.
- **What stays:** people's names and email addresses, data people typed in, including the notes they type on a move, the questions and answers already in the copilot, VINs, references, tracking numbers, the currency of every amount and the product name AutoFlow.
- **Layout:** every element stays where it is in English. Where a German or Spanish text is longer, the element makes room for it: it wraps onto a second line or the control grows, and text never overflows, overlaps or is cut off at 1280 px or on a phone.

## Acceptance criteria

- (Criterion 7) From any page, switching between English, German and Spanish takes one pick in the header dropdown. Every word on the page changes at once, nothing moves or overflows, and the choice survives a reload.
