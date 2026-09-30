# Postgres on Supabase, accessed through Drizzle

All data lives in one Postgres database hosted by Supabase in Singapore, and only our server talks to it, through the Drizzle ORM. Supabase also gives us auth and file storage for **Media**, so the whole backend is one vendor, one dashboard and one bill. The data model is the hardest thing to change later: **Notes**, **Cards**, the **Review Log**, **Decks** with **Subdecks**, and **Suggestions** are relational data with foreign keys, and features like studying a **Deck** with all its **Subdecks** need recursive queries and transactions. Postgres does all of this well, and because it is plain Postgres we can move to Neon, AWS or any other Postgres host with a normal dump and restore. We turn on Row Level Security with no policies, so the public Supabase key cannot read any table; access rules live in our server code, where every query filters by the **User**. We start on the free plan, which has no backups and pauses after 7 days of no use, so a nightly `pg_dump` runs from day one, and we move to the Pro plan ($25/month) once friends have real study history.

## Considered Options

- **Neon (serverless Postgres)**: also plain Postgres with a good free plan, but auth and file storage would need two more vendors.
- **Firebase Firestore**: easy realtime and auth, but a document database makes the **Deck** tree, **Review Log** queries and `.apkg` import much harder, and moving off it means a rewrite.
- **SQLite / Turso**: cheap and fast, and the same format as Anki, but fewer hosted tools, and one database per **User** adds work we don't need.
- **PlanetScale (MySQL)**: solid, but no free plan and no reason to leave Postgres.
- **Prisma instead of Drizzle**: popular, but heavier and harder to pair with Supabase's connection pooler; Drizzle stays close to plain SQL.
