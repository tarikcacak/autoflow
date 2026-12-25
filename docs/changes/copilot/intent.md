# Intent: Copilot chat

## Problem

People using AutoFlow have to know where to look to get an answer. To find out which stage a car is in, or some other detail about it, they have to search for it and open its page. When they don't know how to do something in the app, there is nowhere in the app to ask.

## Proposed outcome

AutoFlow has a copilot: a chat that answers questions, typed in plain language, about:

- **Using the app**, such as how to do something or where to find it
- **The data in the app**, such as which stage a car is in, or other information about it

A button in the top right corner of the header, next to the profile icon, opens the chat. Clicking anywhere outside the chat closes it.

Opening the chat again shows the same conversation, with a button to start a new one. Reloading the page or signing out clears it.

## Constraints

- The chat is reached from the header button, next to the profile icon.
- The copilot answers questions. It doesn't add, change or delete records.
- The answers come from an AI model through OpenRouter. Its API key is a backend setting, in `.env` and on Render, and never reaches the browser.
- The copilot can use cars, stages, costs, profit, shipments, deals, and the names of customers and suppliers. Customers' and suppliers' contact details, such as phone numbers, emails and addresses, are never looked up for it or sent to OpenRouter from AutoFlow's records.
- AutoFlow doesn't store conversations.
- Only signed-in people can use it, like the rest of the app.
- The chat's labels and messages are available in English, German and Spanish, as everywhere in AutoFlow.
- The tests run without an internet connection, so they don't call a real AI service.

## Not in this change

- Saving conversations, and searching through old ones. This may be added later.
- Answering questions about contact details.
- Changing records or carrying out actions from the chat.

## Success criteria

- The copilot button is in the header next to the profile icon, and clicking it opens the chat.
- Clicking anywhere outside the chat closes it, and clicking inside it doesn't.
- Asked which stage a car is in, the copilot gives the stage AutoFlow shows for that car.
- Asked for other information about a car, the copilot's answer matches the car's record.
- Asked how to do something in the app, the copilot describes steps that match how the app works.
- Closing and reopening the chat keeps the conversation. Starting a new one, reloading the page or signing out clears it.
- No contact details from customer or supplier records are in what AutoFlow sends to OpenRouter.
- When the data doesn't hold the answer, the copilot says so and doesn't make one up.
- `npm run check` passes.
