# Dashboard

Part of the [AutoFlow spec](../spec.md).

## API

| Area | Endpoints |
|------|-----------|
| Dashboard | `GET /dashboard`: counts per stage and per phase (with stuck counts), money tied up, profit this month, cars sold per month for the last 12 months, stuck cars (top 20 by overdue days), follow-ups due (most overdue first) |

## Screen

The title is a greeting ("Good morning", "Guten Morgen", "Buenos días") with the date and the number of cars in the pipeline beneath it. The greeting follows the time on the person's own device. Every other date on the page follows the company's timezone.

- **Where the cars are:** one panel with five phase blocks side by side (Buying, Shipping, Clearing, Preparing, Selling). Each block is tinted in its phase colour and shows:
  - the phase name;
  - the number of cars, large;
  - a Raspberry "N stuck" badge when any car in the phase is stuck;
  - the count for each of its stages.

  Each block's width follows how many stages it has. Clicking a block opens the Pipeline on that phase.
- **Three stat panels:**
  - **Money tied up (EUR)**, with how many cars it covers.
  - **Profit this month (EUR)**, with the number sold and the average margin.
  - **Sold per month**: a small bar chart of the last 12 months, 36 px tall, with the current month highlighted.
- **Stuck cars:** a two-column grid of cards sorted by most overdue. Each card shows the car, its days over the limit ("+11 d"), the stage badge, "days of limit" and the location, with the badge and the days on one line. Clicking a card opens the car.
- **Follow-ups due:** leads with `follow_up_on` today or earlier, most overdue first. Each shows the customer, the car (or the lead's note when it has no car), a note and when it was due, with overdue items in Raspberry.

## Acceptance criteria

- (Criterion 3) The dashboard shows stock count, money tied up, profit this month and stuck cars without any extra navigation.
