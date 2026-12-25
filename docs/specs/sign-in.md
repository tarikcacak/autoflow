# Sign-in, people and the user menu

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 3) **Everyone signs in, and nothing works without it.** AutoFlow is on the web, so an account is what keeps the company's data private.
   - Sign-in uses Supabase Auth with an email and password.
   - Signed out, every page shows the sign-in screen and every route under `/api` answers `401`, including the health route and the API documentation.
   - The backend checks the token on every request and takes the person from it. A name or id sent in the request itself is never used to decide who someone is.
   - The browser holds only Supabase's publishable key. That key alone gives no access to records or files (see [platform.md](platform.md)).
   - Everyone who is signed in sees everything and can do everything. There are no roles or permissions.
- (Decision 13) **Every record says who added it and who last changed it.** The backend fills both in from the signed-in person. Nobody can type or edit them.

## People

- There is no sign-up page. People are added in Supabase's dashboard, and public sign-ups are switched off in the Supabase project, so nobody can create an account for themselves.
- A person's name is the display name set in Supabase. Without one, AutoFlow shows their email address.
- Their initials are the first letters of the first and last words of the display name, so Ana Kovač is AK. Without a display name they come from the part of the email before the @, split at dots, dashes and underscores. A single word gives one letter.
- When someone is removed from Supabase they can no longer sign in, and their name stays on the records they added or changed.

## Signing in and out

- **Sign-in screen:** one panel in the middle of the page with the brand mark, an email field, a password field and a Sea Green **Sign in** button. The language picker is in the top right corner. The screen uses the language and theme saved in that browser. It says that accounts are set up by whoever manages AutoFlow, and offers no sign-up or password reset.
- After signing in, the person lands on the page they asked for, or on the Dashboard.
- **Staying signed in:** the sign-in survives a reload and closing the browser, and is renewed by itself until the person signs out.
- If the backend refuses the sign-in while someone is working, the sign-in screen appears with a message. Signing in again returns them to the same page.
- **Signing out** returns to the sign-in screen and clears the data that browser had loaded, including the copilot conversation.

| English | German | Spanish |
|---------|--------|---------|
| Sign in | Anmelden | Iniciar sesión |
| Email | E-Mail | Correo |
| Password | Passwort | Contraseña |
| No account yet? Ask the person who manages AutoFlow. | Noch kein Konto? Wenden Sie sich an die Person, die AutoFlow verwaltet. | ¿Aún no tiene cuenta? Pídasela a la persona que administra AutoFlow. |
| The email or password is wrong. Check both and try again. | E-Mail oder Passwort ist falsch. Prüfen Sie beides und versuchen Sie es erneut. | El correo o la contraseña no son correctos. Revíselos e inténtelo de nuevo. |
| Sign-in can't be reached. Check your internet connection and try again. | Die Anmeldung ist nicht erreichbar. Prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut. | No se puede conectar para iniciar sesión. Compruebe su conexión a internet e inténtelo de nuevo. |
| You were signed out. Sign in to continue. | Sie wurden abgemeldet. Melden Sie sich an, um fortzufahren. | Se ha cerrado su sesión. Inicie sesión para continuar. |

## User menu

- A round button in the page header shows the person's initials, in white on the darker Cerulean (`#0F7EA3`). It sits between the language picker and the copilot button, on every page, and is 38 px high like the other header controls. On phones it stays beside the language picker.
- It opens a menu with, from the top:
  - the person's name, with their email address beneath it when they have a display name;
  - **Theme**, with **Light**, **Dark** and **System** and a check mark on the current choice;
  - **Sign out**.
- If the person's details can't be loaded, the button shows a people icon in place of the initials. The menu then leaves out the name and email, and **Theme** and **Sign out** still work.
- The menu works with the keyboard and closes with Escape. Picking a theme changes the page at once and closes the menu. What each theme does is in [design.md](design.md).

| English | German | Spanish |
|---------|--------|---------|
| Your account (the button's name for screen readers) | Ihr Konto | Su cuenta |
| Theme | Design | Tema |
| Light | Hell | Claro |
| Dark | Dunkel | Oscuro |
| System | System | Sistema |
| Sign out | Abmelden | Cerrar sesión |

## Who added and changed a record

- This covers cars, shipments, stage events, costs, sales, documents, customers, suppliers and leads.
- Adding a record sets both people to whoever added it. Editing it, or moving a car or shipment, sets who last changed it.
- A change counts for the record it changes. Editing a cost changes the cost and not its car. Moving a car changes the car and adds a stage event. Moving a shipment changes the shipment and every car in it. Adding or removing a car changes the shipment.
- Each record shows one muted line: "Added by Ana Kovač, 22 Dec 2026 · Last changed by Marko Ilić, 23 Dec 2026". Dates follow the chosen language.
- A stage event can't be edited, so the person who added it is also the last to change it. The timeline shows that name once, next to the time.
- Sample records show "Sample data" in place of a person until someone changes them. The label is translated ("Beispieldaten", "Datos de ejemplo"). A sample record that is kept as a real one still says it was added by "Sample data".

| English | German | Spanish |
|---------|--------|---------|
| Added by {name}, {date} | Hinzugefügt von {name}, {date} | Añadido por {name}, {date} |
| Last changed by {name}, {date} | Zuletzt geändert von {name}, {date} | Última modificación: {name}, {date} |

## Data model

| Table | Columns |
|-------|---------|
| `users` | auth_id (the person's Supabase id, unique), email, name (nullable) |

A row is added the first time a person uses AutoFlow after signing in, and its email and name are brought up to date from their sign-in. No password is stored in AutoFlow's tables.

Every table for the records listed above also has `created_by` and `updated_by`, both → users. They are empty for sample data.

## API

- Every request carries the sign-in token in the `Authorization` header. A missing, invalid or expired token gets `401` in the usual error format.
- Each record in a response carries `created_by` and `updated_by`, each with the person's id and name, or empty for sample data, along with `created_at` and `updated_at`. Sending either one in a request has no effect.

| Area | Endpoints |
|------|-----------|
| People | `GET /me` (the signed-in person's name, email and initials) |

## Acceptance criteria

- (Criterion 8) Signed out, every page shows the sign-in screen and every API route refuses. Signed in, everything else in this spec works.
- (Criterion 9) Every record and stage event shows who added it and who last changed it.
