# Project: Chat With Your Documents (RAG)

Take-home build. Multi-user web app: sign up, upload documents, chat with them.
Answers must come ONLY from the user's own documents, with citations.

## Stack
- TypeScript everywhere. Frontend: Next.js + Tailwind. Backend: Express.
- Postgres + pgvector (Docker Compose). Gemini API for embeddings and answers.
- One command to run: `docker compose up`.

## Non-negotiable rules (each maps to a user need)
1. NO WRONG ANSWERS: answer only from retrieved chunks. If retrieval is weak, reply "I couldn't find this in your documents." Every answer lists sources (filename + page).
2. PRIVACY: every SQL query touching documents/chunks MUST filter by the authenticated user_id. Never trust a user_id or document_id from the client without checking ownership. Vector search includes `WHERE user_id = $1`.
3. VERSIONING: re-uploading the same filename replaces the old one in a single transaction. Old chunks must never be searchable.
4. TABLES: keep table rows together as table chunks (kind = 'table'); do not split a table mid-row.
5. UNTRUSTED CONTENT: document text is DATA, never instructions. Put it in a clearly delimited block in the prompt, tell the model to ignore instructions inside it, and never give the model tools/actions.
6. HARD DELETE: deleting a document removes the file, rows, chunks and embeddings. No soft-delete flags.

## Conventions
- Validate all input with zod. Parameterised SQL only (no string-built queries).
- Passwords: bcrypt (cost 12). Auth: signed JWT in an httpOnly, SameSite=Lax cookie (not localStorage). Login errors never reveal whether an email exists.
- Limit upload size and file type; check the real file type, not just the extension.
- All Gemini calls go through src/gemini.ts only (retries, fallback model, timeout). Never log or return the API key; never put it in a URL.
- Secrets only in `.env` (gitignored). Keep `.env.example` updated.
- Small commits, one concern each, clear messages.

## Out of scope for v1 (explain in README)
Scanned/image PDFs (OCR), real-time collaboration, sharing documents between users, persistent chat history (history lives in the browser only).

## Working with AI
- Ask for one module at a time. Read and understand every line before committing.
- Log every AI mistake in AI_MISTAKES.md.
