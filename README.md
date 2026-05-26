# Video Evaluation Review App (Production Demo)

## Quick start

```bash
npm install
npm run dev
```

## Deploy to Vercel

1. Push this repo to GitHub
2. Import into Vercel
3. Deploy

## API routes

The app calls:
- `/api/cases/:id/transcription/start`
- `/api/cases/:id/transcription/status`
- `/api/cases/:id/transcription/result`

Mock implementations are included under `/api/cases/[id]/transcription/`.
Replace them with your real backend later.
