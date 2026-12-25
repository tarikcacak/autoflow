# Copilot

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 14) **The copilot answers questions and changes nothing.** It is a chat about how to use AutoFlow and about the records in it.
   - The answers come from an AI model through OpenRouter, an outside service. Only the backend talks to it, and the key never reaches the browser.
   - Every request tells OpenRouter to use only providers that don't store what they are sent or train on it. If no such provider offers the model, the question fails and is never sent to another kind of provider.
   - It can only read. It has no way to add, change, move or delete a record.
   - Contact details and free text from the records are never sent to OpenRouter (see What it can use below).
   - AutoFlow doesn't store conversations, in the database, in the browser's storage or in its logs.

## The button and the chat

- A round button with a chat bubble icon sits in the page header on every page, between the user menu and **Add car**. It is 38 px high like the other header controls, in the panel colour with an ink icon, so **Add car** stays the only Sea Green button in the header. On phones it stays beside the user menu.
- It opens the chat in a panel under the button, aligned to its right edge. The panel is about 400 px wide, never taller than the window, and looks like the app's other menus: 12 px radius, and no single-edge borders or gradients. The page behind it stays visible and is not dimmed. On phones the chat fills the screen.
- **From the top, the panel has:**
  - the title **Copilot**, with **New chat** and a close button;
  - the conversation, which scrolls by itself, with the newest message in view. The person's messages are on the right with a tint, and the copilot's are on the left with none;
  - a text box and a Sea Green **Send** button.
- With no messages yet, the chat shows one line in Instrument Serif saying what it can be asked.
- **Closing:** clicking anywhere outside the chat closes it, and so do Escape, the header button and the close button. Clicking inside it doesn't. A click outside also does what it normally would, such as opening a link.
- **Sending:** Enter sends the question and Shift+Enter starts a new line. A question can have up to 2,000 characters. While an answer is on its way the chat says so, and another question can't be sent. If the chat is closed meanwhile, the answer is there when it opens again.
- **Keyboard and screen readers:** opening the chat puts the cursor in the text box, and closing it with the keyboard returns to the header button. New answers are read out by screen readers.
- Answers are shown as text with simple formatting, such as lists and bold. They never load images or show links.

## The conversation

- It stays while the page is loaded: closing and reopening the chat, or going to another page in AutoFlow, keeps it, along with any question typed and not yet sent.
- **New chat** clears it at once. So do reloading the page and being signed out, whether the person chose to or the backend refused the sign-in.
- Follow-up questions work ("And what did it cost?"), because the browser sends the latest 20 messages of the conversation with each question.

## Answers

- **About using AutoFlow:** the copilot answers from a short guide to the app that is kept with the code. A change to how AutoFlow works updates the guide too.
- **About the records:** the copilot looks the records up again for every question, so an answer reflects the data at that moment. Stages, days in stage, stuck cars, landed cost, profit and every other total come from the same rules as the screens. The model does not work them out.
- If a question matches several cars, the copilot asks which one is meant, or lists them with what tells them apart, such as the year and the end of the VIN.
- If the records or the guide don't hold the answer, it says so and does not guess. It also says so when asked about contact details or notes, and points to the page that shows them.
- If asked to change something, it says that it can't and explains how to do it in the app.
- It answers in the language the question is written in, or in the picked language when that isn't clear. Stage names and buttons are named as the screen shows them in the picked language. Money always has its currency.
- The tone follows [design.md](design.md).

## What it can use

What the copilot looks up is sent to OpenRouter, which passes it to the company running the model. Only the fields in this table are ever looked up for it, along with the internal numbers of cars and customers, which let the copilot look the same record up again.

| Records | Used | Never used |
|---------|------|------------|
| Cars | VIN, make, model, year, mileage, fuel, colour, location, asking price, stage, days in stage, stuck, active or dropped, supplier's name | notes, drop reason |
| Stage events | time, stages, kind | notes |
| Costs and profit | category, amount, currency, rate, date, whether VAT is reclaimable, landed cost, net sale, profit, margin | descriptions |
| Shipments | reference, mode, carrier, tracking number, origin, destination, dates, stage, its cars | notes |
| Reservations and sales | customer's name, car, status, deposit and its outcome, price, VAT, dates | notes |
| Leads | customer's name, car, status, follow-up date | notes |
| Customers | name | phone, email, city, notes |
| Suppliers | name, kind, country | contact name, phone, email, notes |
| Dashboard | its counts and totals | the notes on follow-ups |

- Free text is left out because people can type a phone number or an address into it.
- Documents, photos and their file names, the people who use AutoFlow, and who added or changed a record are not used either.
- Looking something up never matches on a field in the last column, so the copilot can't confirm whose phone number or email something is.
- What a person types in the chat is sent as they typed it.

## When it can't answer

- If OpenRouter can't be reached, refuses the request, has no provider that meets the data rule in decision 14 or takes longer than 60 seconds, the chat shows a message and keeps the question, with **Try again**. The rest of AutoFlow is not affected.
- The same message shows when the database fails while the copilot looks something up. What was being looked up is never written to the logs.
- If the OpenRouter settings are missing, AutoFlow still starts and the button is still there. Asking a question shows that the copilot is not set up.

| English | German | Spanish |
|---------|--------|---------|
| Copilot (the title, and the button's name for screen readers) | Copilot | Copilot |
| New chat | Neuer Chat | Nuevo chat |
| Close | Schließen | Cerrar |
| Ask about a car, a deal or how to do something. | Fragen Sie nach einem Auto, einem Geschäft oder wie etwas geht. | Pregunte por un coche, una venta o cómo hacer algo. |
| Your question | Ihre Frage | Su pregunta |
| Send | Senden | Enviar |
| Looking for the answer… | Antwort wird gesucht… | Buscando la respuesta… |
| Try again | Erneut versuchen | Reintentar |
| The copilot can't be reached. Try again in a moment. | Der Copilot ist nicht erreichbar. Versuchen Sie es gleich noch einmal. | No se puede conectar con el copilot. Inténtelo de nuevo en un momento. |
| The copilot isn't set up. Ask the person who manages AutoFlow. | Der Copilot ist nicht eingerichtet. Wenden Sie sich an die Person, die AutoFlow verwaltet. | El copilot no está configurado. Consulte a la persona que administra AutoFlow. |

## API

| Area | Endpoints |
|------|-----------|
| Copilot | `POST /copilot` `{messages}`: the conversation so far, ending with the new question. Returns `{answer}`. At most 20 messages, and at most 2,000 characters in a question |

- It needs a signed-in person, like every route. It answers `503` when OpenRouter can't be reached, a lookup fails in the database or OpenRouter isn't set up, with one error `code` when it isn't set up and another for the rest.
- The database connection is given back before the backend waits for OpenRouter, so a slow answer holds up nobody else.
- The settings are in [platform.md](platform.md).

## Acceptance criteria

- (Criterion 15) From any page, one click opens the copilot. Clicking outside closes it, and opening it again shows the same conversation until **New chat**, a reload or signing out.
- (Criterion 16) Asked about a car's stage, costs or profit, the copilot gives what the car's page shows. Asked how to do something, it gives steps that match the app. When it can't find the answer, it says so.
- (Criterion 17) Nothing AutoFlow looks up and sends to OpenRouter holds a contact detail or free text from a record, and no question can change a record. Every request to OpenRouter carries the rule against storing and training.
