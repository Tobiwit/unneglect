# unneglect.

Your people, occasionally. A small app that reminds you to stay in touch.

## Run it

```
npm install
npm run dev
```

No setup needed: the dev server includes an embedded Postgres and its own push keys (both in `.data/`), and checks for due reminders every minute.

`npm test` covers the schedule, the API and the reminder rules.

## Deploy to Vercel

1. Push this repository and import it in Vercel.
2. In the project, open **Storage** and add a Postgres database (Neon). It sets `DATABASE_URL`.
3. Run `npm run keys` and add both lines as environment variables. Keep them: changing them signs every device out of notifications.
4. Deploy. The build creates the tables.

The schedule in `vercel.json` calls `api/remind` every 15 minutes, which works on the free plan. It uses [Vercel Schedules](https://vercel.com/docs/schedules), currently in beta. The function is private and has no public URL.

### On an iPhone

Needs iOS 16.4 or later. Open the site in Safari, tap Share, then **Add to Home Screen**. Open it from there, add someone and turn on nudges. **Settings → Send a test nudge** confirms it works.

## How reminders behave

- A reminder is due when the last contact plus the interval has passed. Snoozing can only push it later.
- It arrives in the chosen hour of the device's timezone. A failed or late run is retried for up to three hours, then waits for the next day. Midnight means the very start of the day, so an event on the 14th is announced at 0:00 on the 14th.
- At most one notification a day. Several due people share one.
- Events are announced once, on their day, at the same hour. The regular nudge then waits until the next day. Pausing a friend doesn't silence their events.
- Someone still waiting is mentioned again after a week, not daily.
- Subscriptions that the push service reports as gone are deleted. The app registers again the next time it's opened.

## Accounts

There are none. The first person you add creates a list with a random key, kept in an HttpOnly cookie and stored only as a hash. The key in Settings opens the same list on another device. Without it, a lost device means a lost list.

## Where things are

| | |
|---|---|
| `shared/schedule.ts` | All date rules, used by both client and server |
| `server/` | API, reminders, push, database schema |
| `api/` | The two Vercel functions |
| `src/stage/` | The mosaic: `pack` lays tiles out, `scenes` composes each screen, `engine` animates and draws |
| `src/screens/` | Overview, friend, form, settings |
| `public/sw.js` | Offline shell and notifications |
