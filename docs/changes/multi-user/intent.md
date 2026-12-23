# Intent: sign-in, search and a user menu

## Problem

AutoFlow runs on one computer for one person. A team can't share it, nobody signs in, and there's no quick way to find a record.

## Proposed outcome

A small team shares one AutoFlow on the web. Everyone signs in and works on the same cars and shipments, and each record shows who added it. The search in the page header finds any car, shipment, customer, supplier or lead. A menu under your initials holds the theme, light, dark or system, and signing out.

## Constraints

- The data lives in Postgres on Supabase, still through SQLAlchemy Core. The tests keep their own SQLite databases.
- Uploaded photos and documents live in a private Supabase Storage bucket, because Render's free plan wipes its disk. They are reached only through the backend. The tests keep using a temporary folder. The plan settles how the backend gets access, and any extra setting it needs.
- Sign-in uses Supabase Auth with an email and password. The browser holds only the publishable key. The backend checks the token on every request and takes the user from it, never from the request.
- There's no sign-up page. People are added in Supabase's dashboard.
- The settings live in .env as DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.
- Every record people add stores and shows who added it and who last changed it: cars, shipments, activities (a car's timeline events), costs, sales, documents, customers, suppliers and leads. Sample data shows as added by "Sample data".
- The end-to-end tests and ui-check sign in without anyone's real password and never touch Supabase. CI needs no secrets.
- The header search covers cars, shipments, customers, suppliers and leads, with the results grouped by type. Picking a result opens it. The lists keep their own searches.
- Search ignores case and works the same on SQLite and Postgres.
- The theme moves from the dark mode button into the menu. System follows the device's setting.
- AutoFlow now needs an internet connection, for Supabase. The tests still run without one.
- The app deploys to Render's free plan as one web service: FastAPI serves the built frontend and the API, migrations run when it starts, and it answers at its onrender.com address. A render.yaml describes it, with the Supabase settings entered in Render, not written in the file.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Roles and permissions: everyone can do everything.
- Moving the data in the local SQLite file to Supabase. Supabase starts with the sample data.
- Signing in with Google, magic links or a password reset.

## Success criteria

1. npm run check passes and never touches Supabase, with or without the settings in .env.
2. Signed out, every page shows the sign-in screen and every API route refuses. Signed in, everything works as before.
3. Every record and activity shows who added it and who last changed it.
4. The menu's theme choice is remembered, and System follows the device's setting.
5. The built app runs on this computer the way Render runs it, signed in against Supabase.
6. From any page, the header search finds a car, shipment, customer, supplier or lead, whatever the case typed, and opens it.
7. An uploaded file still opens after the hosted app restarts.
