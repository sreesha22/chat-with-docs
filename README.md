# Chat With Your Documents

A private, multi-user document chat application for the ViralLens Full Stack Engineer take-home assignment. Users can create an account, upload text-based PDFs, and ask questions grounded in their own documents with page-level citations.

## Stack

- Frontend: Next.js, React, TypeScript, Tailwind CSS
- Backend: Express, TypeScript, Zod, JWT/httpOnly cookies
- Data: PostgreSQL with pgvector
- AI: Gemini embeddings and grounded answer generation
- PDF processing: `pdf-parse` with page-aware chunking
- Runtime: Docker Compose

## Run locally

1. Copy the example environment file and fill in the Gemini key and local secrets:

   ```bash
   cp .env.example .env
   ```

   `GEMINI_API_KEY` is required. Keep `.env` private; it is gitignored.

2. Start the complete application with one command:

   ```bash
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000). The API listens on port 4000 and PostgreSQL is exposed on port 5433 for local inspection.

To stop the services:

```bash
docker compose down
```

The database volume is intentionally preserved by that command. To remove local database data as well, use `docker compose down -v`.

## What is implemented

- Signup, login, logout, and session lookup using signed JWTs in an httpOnly, SameSite cookie.
- Per-user document listing and detail routes.
- PDF upload with a 10 MB limit, extension check, PDF magic-byte validation, page extraction, page-aware chunking, and embeddings.
- Table-like page content is kept together as a table chunk rather than split across rows.
- Re-uploading the same filename replaces the previous version transactionally and increments the version number.
- Hard delete removes the stored file, document row, chunks, and embeddings.
- Vector retrieval always scopes documents and chunks to the authenticated user.
- Chat answers use only retrieved excerpts, cite filename and page, and return `I couldn't find this in your documents.` when retrieval is weak or the model cannot ground an answer.
- Document text is delimited as untrusted data in the model prompt; instructions inside a document are explicitly ignored.
- The browser UI supports upload, document management, chat citations, fallback answers, and a visible loading state while a Gemini request is in progress.
- Helmet security headers, CORS restrictions, request rate limiting, parameterized SQL, input validation, and upload error handling are included.

## Tests and builds

The backend integration tests need the Compose database and environment. With the stack running:

```bash
docker compose exec backend npx vitest run
docker compose exec backend npm run build
docker compose exec frontend npm run build
```

The current test suite covers authentication, Gemini retry/fallback behavior, PDF chunking, table handling, grounded prompt construction, not-found source handling, document ownership isolation, and hard-delete/versioning behavior.

## Design decisions and tradeoffs

- Retrieval is intentionally conservative: if similarity is below the configured threshold, the app returns the exact not-found response instead of asking Gemini to guess. This reduces unsupported answers at the cost of occasional false negatives.
- PDF ingestion is synchronous during upload. It keeps the take-home implementation simple and makes the `ready` status truthful, but large files would be better handled by a background job in production.
- Chat history is browser-local only. This keeps the privacy model small and matches the v1 scope; a production product could persist conversations with the same ownership checks as documents.
- Files are stored on the backend filesystem for local development. Production deployment should use private object storage, malware scanning, quotas, and a cleanup/retry workflow.
- The frontend currently waits for the complete model response. It shows a `Thinking…` state so the user has feedback; token streaming could reduce perceived latency in a future iteration.

## Out of scope for v1

- OCR and scanned/image-only PDFs. These are rejected clearly with `Scanned PDFs are not supported; upload a text-based PDF`.
- Real-time collaboration or document sharing.
- Persistent chat history.
- Production object storage, background ingestion workers, and enterprise observability.

## Security and known risks

- Set a strong random `JWT_SECRET` in any non-local deployment and serve the application over HTTPS.
- The default local CORS and cookie settings are intended for the documented localhost setup; deployment domains must be configured explicitly.
- Gemini model names and availability can change. The application supports a configured fallback model, but operators should verify the selected models with their API account.
- Dependency audit warnings may be reported by npm and should be reviewed before production deployment.
- Uploaded PDFs are parsed as untrusted input and never provide tools or actions to the model, but production deployments should also add malware scanning and resource quotas.

## AI-assisted development

The development constraints and non-negotiable behavior are recorded in `CLAUDE.md`. Concrete mistakes found during development and their fixes are recorded in `AI_MISTAKES.md`.

