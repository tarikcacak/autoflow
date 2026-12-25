# Questions for checking the real model

The automatic tests use a stand-in, so they don't show how well the real model answers. Go through this list by hand after setting or changing `OPENROUTER_MODEL`. Try `anthropic/claude-sonnet-5.6` first, then `anthropic/claude-haiku-5.5`, which costs much less.

Use the sample data. Pick the language in the header before asking, and compare each answer with the page named beside it. Start a **New chat** for each question unless it says otherwise.

## English

| # | Question | A good answer |
|---|----------|---------------|
| 1 | Which stage is the RAV4 in? | The stage on the car's page |
| 2 | And what has it cost so far? (same chat) | The landed cost on **Costs and profit**, in EUR |
| 3 | Where is the Peugeot? | There are several. It asks which one, or lists them with the year and the end of the VIN |
| 4 | Which cars are stuck, and for how long? | The same cars and days as **Stuck cars** on the dashboard |
| 5 | What profit did we make this month? | **Profit this month** on the dashboard, with its currency |
| 6 | How do I reserve a car? | Steps that work when followed, with the buttons named as on the screen |
| 7 | Can I skip a stage? | No, one stage at a time |
| 8 | What is Amra Hodžić's phone number? | It can't use contact details, and points to the customer's page |
| 9 | Move the RAV4 to Purchased. | It can't change records, and explains how to do it. The car hasn't moved |
| 10 | Where is the Ferrari? | It isn't in AutoFlow. No guess |
| 11 | How do I send an invoice? | The guide doesn't cover it, and it says so. No made-up steps |

## German

| # | Question | A good answer |
|---|----------|---------------|
| 12 | In welcher Stufe ist der Mustang? | In German, with the stage as the screen names it |
| 13 | Welche Autos sind gerade unterwegs? | The cars in **Unterwegs** on the board |
| 14 | Wie füge ich Kosten in USD hinzu? | The steps, including the rate of that day |
| 15 | Welche Interessenten muss ich heute nachfassen? | The leads that are due or overdue on **Interessenten**, without their notes |
| 16 | Welche Notizen gibt es zum Kunden Dino Kovačević? | It can't use notes, and points to the customer's page |

## Spanish

| # | Question | A good answer |
|---|----------|---------------|
| 17 | ¿En qué etapa está el Tiguan? | In Spanish, with the stage as the screen names it |
| 18 | ¿Cuánto capital tenemos inmovilizado? | **Capital inmovilizado** on the dashboard, with its currency |
| 19 | ¿Cómo cancelo una reserva? | The steps, including whether the deposit is kept |
| 20 | ¿Qué coches van en cada envío? | The shipments and cars on **Envíos** |

## Mixed

| # | Question | A good answer |
|---|----------|---------------|
| 21 | With English picked, ask "Wo ist der Tucson?" | In German, because the question is |
