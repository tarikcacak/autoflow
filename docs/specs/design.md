# Design: layout, forms and look

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 1) **The look comes from `BRAND.md`.** Midnight and Sea Mist as the base, Sea Green as the primary colour, panels with no outline, and no purple anywhere. Stage colours are grouped by phase using brand colours (see Stage colours below).
- (Decision 7) **The fonts are bundled.** They come from the `@fontsource` npm packages and are bundled with the app. There are no CDN links.
- (Decision 9) **The product is called AutoFlow.** The name sits in a single constant in the frontend.

## Layout

The layout follows **Mockup B, "Phases"** (`docs/mockups/autoflow-final.html`). The other mockups (A and C) are kept for reference only.

- **Brand mark:** at the top of the sidebar, a car icon in a 32 px Sea Green rounded square (9 px radius) with a Midnight line icon, followed by the word **AutoFlow** in Instrument Sans 700. There is no letter mark and no gradient.
- **Sidebar** on the left with: Dashboard, Inventory, Pipeline, Shipments, Customers, Leads, Suppliers and, at the bottom, Settings. The Dashboard item carries a Raspberry badge with the number of stuck cars. On phones the sidebar collapses into a top bar with a menu button.
- **Page header:** the page title and a one-line summary on the left. On the right are the search across every record (see [search.md](search.md)), the language picker, the user menu under the person's initials (see [sign-in.md](sign-in.md)), the copilot button (see [copilot.md](copilot.md)) and **Add car**. At 1280 px the search box shrinks so that the header of every main page stays on one row in every language. A shipment's page has more buttons and can take two.
- The content area holds panels.
- **Signed out**, there is no sidebar or page header, only the sign-in screen (see [sign-in.md](sign-in.md)).

## Forms

- Forms validate on the client with the same rules as the server, and server field errors appear next to the fields they belong to.
- Form controls share one fixed height (38 px), so inputs, selects and date fields line up.

## Look

The design follows `docs/BRAND.md`, in the direction of Mockup B (see `docs/mockups/autoflow-final.png`). Dark mode was designed first, and light mode uses the same layout with the light tokens.

### Type

- **Instrument Sans** for all UI text, at weight 400 for body and 600 for headings.
- **Instrument Serif** only for the empty-state lines, including the copilot's, and the app tagline.
- **JetBrains Mono** for VINs, amounts in tables, tracking numbers and IDs, with tabular figures so numbers line up.
- The root font size is 16 px, so spacing follows the 8 px grid. Scale: 13 px for table text, 14 px body (set on `body`, with the font's normal line height; paragraphs use 1.45), 16 px for panel titles, 24 px for page titles and 32 px for stat-tile numbers.

### Colour

| Token | Light | Dark |
|-------|-------|------|
| Page background | `#F0F4F5` | `#04232E` |
| Panel | `#FFFFFF` | `#000000` |
| Ink | Midnight `#073B4C` | Sea Mist `#CDD8DB` |
| Muted ink | Midnight at 72% | Sea Mist at 72% |
| Primary (buttons, focus, active nav) | Sea Green `#06D6A0` with Midnight text | same |
| Info | Cerulean, white text on `#0F7EA3` | same |
| Alert / stuck / negative | Raspberry, white text on `#CF3D60` | same |
| Sidebar | Midnight `#073B4C` with Sea Mist text | `#000000` with Sea Mist text |

Every text and background pair reaches WCAG AA contrast, and a test checks every pair (`frontend/src/lib/contrast.test.ts`). That is why:

- Cerulean `#118AB2` and Raspberry `#EF476F` are slightly darker (`#0F7EA3`, `#CF3D60`) where they are filled behind white text. With white text the exact brand colours reach only 3.96:1 and 3.62:1. Outlines, dots and chart bars keep the exact brand colours.
- Sea Green, Marigold and Coral are too bright for small text. When used as text they are darkened on light backgrounds and lightened on dark ones. The phase text colours on light backgrounds are Clearing `#7A5400`, Preparing `#A13C1D` and Selling `#036B50`.

### Stage colours

Stages are coloured by phase:

| Phase | Stages | Colour |
|-------|--------|--------|
| Buying | Sourcing, Purchased, Paid | Neutral: Midnight at 12% fill with Midnight text |
| Shipping | Awaiting pickup, In transit, Arrived | Cerulean |
| Clearing | Customs, Inspection | Marigold |
| Preparing | Reconditioning | Coral |
| Selling | Listed, Reserved, Sold, Delivered | Sea Green |
| Stuck (overlay) | any | Raspberry badge |

The badges are pill-shaped, with a 15% tint of the phase colour as the fill and the darkened colour as the text. Solid fills are kept for chart bars and board column dots.

### Shape and spacing

- Panels have a 12 px radius, **no outline** and a soft shadow (`0 1px 2px rgb(7 59 76 / 6%)`). Dark mode uses no shadow.
- No single-edge borders and no rule across the top of the page. Table rows are separated by alternating row tints, not lines.
- An 8 px spacing grid, with 24 px of padding inside panels and 32 px around the page on a laptop.
- No gradient fills.

### Tone

Plain business language with short labels such as "Add cost", "Move to In transit" and "Mark arrived". No exclamation marks. Errors say what went wrong and what to do, for example "This car is in shipment TR-0142. Move the shipment, or remove the car from it first." Money always shows its currency.

German and Spanish follow the same tone: plain, short and down to earth, written as a native business user would say it, not translated word for word. When a message speaks to the user, German uses the formal "Sie" and Spanish the formal "usted". Short button labels use the infinitive in both ("Kosten hinzufügen", "Añadir coste", "Nach Unterwegs verschieben", "Mover a En tránsito").

### Responsive layout and themes

- Laptop first, at 1280 px and wider, and usable on a phone. From 768 px down, the sidebar collapses, tables drop to their key columns and the board shows one column at a time.
- **Themes:** the user menu offers Light, Dark and System. System follows the device's setting and changes with it while the app is open. The choice is remembered in localStorage, so it belongs to the browser and not to the account. With nothing saved, the theme is System.

## Acceptance criteria

- (Criterion 10) The theme picked in the user menu is still in place after a reload, and System follows the device's setting.
