import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Camera, Clock3, Heart, ImagePlus, LockKeyhole, LogOut, ShieldCheck, Sparkles, Upload, X } from "lucide-react";

const START = new Date("2024-08-21T08:30:00+02:00");
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

function getDuration(now) {
  let cursor = new Date(START);
  let years = 0, months = 0;
  while (new Date(cursor).setFullYear(cursor.getFullYear() + 1) <= now) {
    cursor.setFullYear(cursor.getFullYear() + 1);
    years++;
  }
  while (new Date(cursor).setMonth(cursor.getMonth() + 1) <= now) {
    cursor.setMonth(cursor.getMonth() + 1);
    months++;
  }
  const remaining = Math.max(0, now - cursor);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return [
    [years, "Jahre"], [months, "Monate"], [days, "Tage"],
    [hours, "Stunden"], [minutes, "Minuten"], [seconds, "Sekunden"]
  ];
}

export default function App() {
  const [now, setNow] = useState(Date.now());
  const [session, setSession] = useState(null);
  const [moments, setMoments] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const duration = useMemo(() => getDuration(new Date(now)), [now]);
  const isAdmin = session?.user?.email === import.meta.env.VITE_ADMIN_EMAIL;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase) return;
    // Private Erinnerungen erst abrufen, wenn jemand angemeldet ist.
    // Ohne Sitzung wird die leere Ansicht angezeigt, statt eine RLS-Fehlermeldung auszulösen.
    if (!session) {
      setMoments([]);
      return;
    }
    loadMoments();
  }, [session]);

  async function loadMoments() {
    const { data, error } = await supabase.from("friendship_moments").select("*").order("created_at", { ascending: false });
    if (error) {
      setNotice("Erinnerungen konnten gerade nicht geladen werden.");
      return;
    }
    const withUrls = await Promise.all((data || []).map(async (moment) => {
      const { data: signed } = await supabase.storage.from("friendship-moments").createSignedUrl(moment.storage_path, 3600);
      return { ...moment, media_url: signed?.signedUrl || "" };
    }));
    setMoments(withUrls);
  }

  async function signIn(event) {
    event.preventDefault();
    if (!supabase) return setNotice("Die Verbindung zur Datenbank wird noch eingerichtet.");
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setNotice(error ? "Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen." : "Du bist angemeldet.");
  }

  async function signUp(event) {
    event.preventDefault();
    if (!supabase) return setNotice("Die Verbindung zur Datenbank wird noch eingerichtet.");
    if (password.length < 8) return setNotice("Bitte verwende mindestens 8 Zeichen als Passwort.");
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) setNotice("Registrierung fehlgeschlagen. Bitte Eingaben prüfen.");
    else if (data.session) {
      setNotice("Dein Konto wurde erstellt und du bist angemeldet.");
      setIsRegistering(false);
    } else {
      setNotice("Konto erstellt. Bitte bestätige deine E-Mail-Adresse über den zugesendeten Link.");
      setIsRegistering(false);
    }
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setNotice("Du wurdest abgemeldet.");
  }

  async function uploadMoment(event) {
    const file = event.target.files?.[0];
    if (!file || !supabase || !isAdmin) return;
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
      setNotice("Bitte ein Bild oder Video auswählen.");
      return;
    }
    setBusy(true);
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("friendship-moments").upload(path, file);
    if (uploadError) {
      setNotice("Upload fehlgeschlagen. Bitte Storage-Einstellungen prüfen.");
      setBusy(false);
      return;
    }
    const { error } = await supabase.from("friendship_moments").insert({
      title: file.name.replace(/\.[^.]+$/, ""),
      media_url: null,
      media_type: file.type.startsWith("video/") ? "video" : "image",
      storage_path: path
    });
    setBusy(false);
    if (error) setNotice("Datei gespeichert, aber der Eintrag konnte nicht angelegt werden.");
    else {
      setNotice("Erinnerung wurde hinzugefügt.");
      loadMoments();
    }
    event.target.value = "";
  }

  function startEditing(moment) {
    setEditingId(moment.id);
    setEditTitle(moment.title || "");
    setEditDescription(moment.description || "");
  }

  async function saveMoment(moment) {
    if (!supabase || !isAdmin) return;
    setBusy(true);
    const { error } = await supabase.from("friendship_moments").update({
      title: editTitle.trim(),
      description: editDescription.trim()
    }).eq("id", moment.id);
    setBusy(false);
    if (error) {
      setNotice("Änderungen konnten nicht gespeichert werden.");
      return;
    }
    setMoments(current => current.map(item => item.id === moment.id
      ? { ...item, title: editTitle.trim(), description: editDescription.trim() }
      : item));
    setEditingId(null);
    setNotice("Änderungen wurden gespeichert.");
  }

  async function deleteMoment(moment) {
    if (!supabase || !isAdmin || !confirm("Diese Erinnerung wirklich löschen?")) return;
    await supabase.storage.from("friendship-moments").remove([moment.storage_path]);
    const { error } = await supabase.from("friendship_moments").delete().eq("id", moment.id);
    if (error) setNotice("Löschen fehlgeschlagen.");
    else {
      setNotice("Erinnerung gelöscht.");
      loadMoments();
    }
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#start"><span className="brand-mark"><Heart size={17} /></span> UNSERE FREUNDSCHAFT</a>
        <nav><a href="#zeit">Unsere Zeit</a><a href="#momente">Erinnerungen</a></nav>
        <a className="nav-cta" href="#momente">Momente ansehen <span>↗</span></a>
      </header>

      <section className="hero" id="start">
        <div className="hero-glow" />
        <div className="eyebrow"><span /> EINE VERBINDUNG, DIE ZEIT ÜBERDAUERT <span /></div>
        <h1>Zusammen ist<br />jeder Moment <em>besonders.</em></h1>
        <p className="hero-copy">Manche Menschen machen das Leben ein Stück schöner.<br className="desktop-break" /> Hier sammeln wir die Zeit und Erinnerungen, die uns verbinden.</p>
        <a className="gold-button" href="#zeit">Unsere gemeinsame Zeit <span>↓</span></a>
        <div className="hero-bottom"><span>SEIT DEM 21. AUGUST 2024</span><span className="scroll-hint">SCROLLEN, UM ZU ENTDECKEN ↓</span><span>MIT HERZ GESTALTET <Heart size={12} /></span></div>
      </section>

      <section className="time-section section-wrap" id="zeit">
        <div className="section-kicker"><Clock3 size={15} /> UNSERE GESCHICHTE IN ZAHLEN</div>
        <h2>Gemeinsam durch <em>die Zeit.</em></h2>
        <p className="section-copy">Seit diesem einen Tag wächst unsere gemeinsame Geschichte – Sekunde für Sekunde.</p>
        <div className="counter-grid">
          {duration.map(([value, label]) => <div className="counter-card" key={label}><strong>{String(value).padStart(2, "0")}</strong><span>{label}</span></div>)}
        </div>
        <div className="since-line"><span /> SEIT 21.08.2024 · 08:30 UHR <span /></div>
      </section>

      <section className="moments-section" id="momente">
        <div className="section-wrap">
          <div className="moments-heading">
            <div><div className="section-kicker"><Sparkles size={15} /> UNSERE ERINNERUNGEN</div><h2>Momente, die <em>bleiben.</em></h2><p className="section-copy">Kleine Augenblicke, große Geschichten – festgehalten für später.</p></div>
            {isAdmin && <label className="gold-button upload-button"><Upload size={16} /> {busy ? "Wird hochgeladen…" : "Moment hinzufügen"}<input type="file" accept="image/*,video/*" onChange={uploadMoment} disabled={busy} /></label>}
          </div>
          {!session && <div className="private-note"><LockKeyhole size={17} /><span>Dieser Bereich ist für angemeldete Freunde bestimmt.</span></div>}
          {session && moments.length === 0 && <div className="empty-state"><Camera size={28} /><h3>Hier entstehen eure Erinnerungen.</h3><p>Sobald gemeinsame Bilder oder Videos hinzugefügt werden, erscheinen sie an diesem Ort.</p></div>}
          {session && moments.length > 0 && <div className="moments-grid">{moments.map(moment => <article className="moment-card" key={moment.id}>
              {moment.media_type === "video" ? <video src={moment.media_url} controls /> : <img src={moment.media_url} alt={moment.title || "Gemeinsamer Moment"} />}
              {isAdmin && editingId === moment.id ? <div className="moment-edit">
                <label>Titel<input value={editTitle} onChange={e => setEditTitle(e.target.value)} maxLength={120} /></label>
                <label>Beschreibung<textarea value={editDescription} onChange={e => setEditDescription(e.target.value)} rows={3} maxLength={1000} placeholder="Was ist auf diesem Moment zu sehen?" /></label>
                <div className="moment-edit-actions">
                  <button className="moment-save" onClick={() => saveMoment(moment)} disabled={busy}>{busy ? "Speichert…" : "Speichern"}</button>
                  <button className="moment-cancel" onClick={() => setEditingId(null)} disabled={busy}>Abbrechen</button>
                </div>
              </div> : <div className="moment-caption">
                <div className="moment-caption-text"><strong>{moment.title || "Ohne Titel"}</strong>{moment.description && <p>{moment.description}</p>}</div>
                {isAdmin && <div className="moment-actions">
                  <button onClick={() => startEditing(moment)} aria-label="Erinnerung bearbeiten" title="Bearbeiten">Bearbeiten</button>
                  <button onClick={() => deleteMoment(moment)} aria-label="Erinnerung löschen" title="Löschen"><X size={16} /></button>
                </div>}
              </div>}
            </article>)}</div>}
        </div>
      </section>

      <footer>
        <div className="footer-main"><a className="brand" href="#start"><span className="brand-mark"><Heart size={17} /></span> UNSERE FREUNDSCHAFT</a><p>Eine gemeinsame Geschichte. Unzählige Erinnerungen.</p><button className="login-trigger" onClick={() => setLoginOpen(true)}><LockKeyhole size={13} /> {session ? "Konto & Verwaltung" : "Privater Login"}</button></div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Unsere Freundschaft</span><span>MIT LIEBE ERSTELLT <Heart size={11} /></span></div>
      </footer>

      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
      {loginOpen && <div className="modal-backdrop" onClick={() => setLoginOpen(false)}><div className="login-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setLoginOpen(false)}><X size={18} /></button><div className="modal-icon"><ShieldCheck size={23} /></div><div className="section-kicker">GESCHÜTZTER BEREICH</div><h2>{session ? "Willkommen zurück." : isRegistering ? "Konto erstellen." : "Schön, dass du da bist."}</h2>{session ? <><p>Du bist angemeldet. {isAdmin ? "Du kannst Erinnerungen verwalten." : "Du kannst eure Erinnerungen ansehen."}</p><button className="gold-button full-button" onClick={signOut}><LogOut size={16} /> Abmelden</button></> : <form onSubmit={isRegistering ? signUp : signIn}><p>{isRegistering ? "Erstelle ein Konto, um eure privaten Erinnerungen zu sehen." : "Melde dich an, um eure privaten Erinnerungen zu sehen."}</p><label>E-Mail-Adresse<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="name@beispiel.de" /></label><label>Passwort<input type="password" autoComplete={isRegistering ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} required minLength={isRegistering ? 8 : undefined} placeholder={isRegistering ? "Mindestens 8 Zeichen" : "Dein Passwort"} /></label><button className="gold-button full-button" disabled={busy}>{busy ? "Bitte warten…" : isRegistering ? "Konto erstellen" : "Anmelden"} <span>→</span></button><button type="button" className="login-trigger" onClick={() => setIsRegistering(!isRegistering)}>{isRegistering ? "Du hast schon ein Konto? Anmelden" : "Noch kein Konto? Registrieren"}</button></form>}</div></div>}
    </main>
  );
}