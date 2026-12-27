# Unsere Freundschaft

Eine private Erinnerungswebsite im Black-Gold-Design.

## Lokal starten
```bash
npm install
npm run dev
```

## Vercel
Das Repository mit Vercel importieren. Framework: Vite. Build Command: `npm run build`; Output Directory: `dist`.

## Supabase
In Vercel folgende Environment Variables setzen:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_ADMIN_EMAIL`

Die Datenbank- und Storage-Policies werden im Einrichtungsschritt ergänzt. Niemals einen Service-Role-Key im Browser hinterlegen.
