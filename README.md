# The Burrow

A personal thinking/journaling app built around capturing raw thoughts, organizing them into folders, and using an LLM (Anthropic Claude or OpenRouter models) to help reflect on them — surfacing patterns, running Socratic dialogue, crystallizing ideas, and following "rabbit holes" into deeper exploration. Includes a calendar-based journal view, a "constellation" view for connecting ideas, and a shelf for saved/favourited entries.

## Tech stack

- **Frontend:** React 19 + Vite, TipTap (rich text editor), react-pageflip
- **Backend:** Express 5, served alongside the built frontend from a single Node process
- **Database:** SQLite (`better-sqlite3`)
- **AI:** Anthropic SDK / OpenRouter, configurable provider
- **Process management:** pm2 (optional, for persistent local hosting)

## Running locally

1. Install dependencies:
   ```
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your own API key(s):
   ```
   cp .env.example .env
   ```
3. Start the dev server (Vite + Express with hot reload):
   ```
   npm run dev
   ```

### Persistent / production-style running

- `npm run build` — builds the frontend into `dist/`, served as static files by `server.cjs` (single process, port 3001).
- `npm run pm2:start` / `pm2:stop` / `pm2:restart` / `pm2:logs` — manage the server as a pm2 daemon via [ecosystem.config.cjs](ecosystem.config.cjs).
- Log rotation isn't configured by default; install `pm2-logrotate` globally if running long-term: `pm2 install pm2-logrotate`.

## Notes

- The SQLite database and any personal journal content are not part of this repo (gitignored) — this is just the application code.
