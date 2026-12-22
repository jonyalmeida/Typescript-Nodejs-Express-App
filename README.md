# Places API

Search for places by name, and see which ones people look for most. Built with TypeScript, Redis, RabbitMQ and PostgreSQL.

I started this in 2020 while following a Node.js API course. In December 2026 I rebuilt it to fix what the first version got wrong: its cache keys never matched, so every search went to the paid provider, and it skipped database certificate checks. I directed AI coding agents for the rebuild. You can still see [the original](../../tree/a32e566).

## How it works

```
GET /v2/search ──► API ──► Redis (found?) ──► OpenCage geocoder
                    │
                    └──► RabbitMQ ──► worker ──► PostgreSQL ◄── GET /v2/places/popular
```

1. The API looks in Redis first and asks OpenCage only when it has to.
2. It answers after handing the search to RabbitMQ, so counting never touches the database during a search.
3. A separate worker saves the counts to PostgreSQL.

## What happens when things go wrong

| Problem | Result |
|---|---|
| Redis fails during a search | The API asks OpenCage directly |
| Publishing to RabbitMQ fails | People still get results, but that search isn't counted |
| OpenCage is down | Cached searches still work. Others get a clear 502 |
| RabbitMQ delivers an event twice | It's counted once |
| An event can't be saved | It's retried once, then moved to a failed queue |
| Two workers update the same places | Rows are locked in a fixed order, so they can't deadlock |

If the RabbitMQ connection itself drops, the process exits so your process manager can restart it.

## Run it

You need Node.js 22.18 or newer, PostgreSQL, Redis, RabbitMQ and a free [OpenCage key](https://opencagedata.com).

```sh
npm install
cp .env.example .env   # then add your key
node --env-file=.env src/server.ts
node --env-file=.env src/worker.ts   # in another terminal
```

```sh
curl 'http://localhost:3000/v2/search?q=chamonix'
curl 'http://localhost:3000/v2/places/popular?limit=5'
```

## Test it

`npm test` runs the unit tests. To add the PostgreSQL and RabbitMQ tests, set `TEST_DATABASE_URL` and `TEST_AMQP_URL`. They empty the database they use. GitHub Actions runs everything.

The 2020 version also had user accounts. I left them out of the rebuild to keep it focused.

MIT License.
