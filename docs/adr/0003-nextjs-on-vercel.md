# One Next.js app in TypeScript, hosted on Vercel

KhuenJai is built as a single Next.js (App Router) app in TypeScript. The pages, the API routes, the streaming **Assistant** replies and shared logic such as FSRS scheduling and `.apkg` parsing all live in one codebase, and it is deployed on Vercel with functions in Singapore, close to our Thai **Users**. We are a team of one or two, so one language and one deploy matter more than anything a split frontend and backend could give us. Next.js has the largest pool of examples and developers, and Vercel gives push-to-deploy and preview links for free at our size. The price is some coupling to Vercel (function time and 4.5 MB request limits, and its Hobby plan is for non-commercial use). We work around the request limit by sending big files straight to storage and parsing **Deck Packages** in the browser. If Vercel stops fitting, the same Next.js app can run on a Node server (Railway, Render, or a VPS) with small changes. Changing the framework later would mean a rewrite, which is why this is recorded.

## Considered Options

- **React SPA + separate Python (FastAPI) backend**: good AI libraries, but two languages, two deploys, and scheduling code written twice.
- **SvelteKit or React Router (Remix)**: good frameworks, but smaller ecosystems and fewer examples for AI streaming.
- **Cloudflare Workers / Pages**: cheaper at large scale, but Node libraries (SQLite in WebAssembly, Postgres drivers) need extra care, and we are not at large scale.
- **Railway, Render or a VPS**: more control and no function time limits, but more setup and no free preview links for every branch.
