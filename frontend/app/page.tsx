"use client";

import { FormEvent, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const FALLBACK = "I couldn't find this in your documents.";

type DocumentRow = { id: string; filename: string; version: number; status: string; page_count: number | null };
type Source = { filename: string; pageStart: number; pageEnd: number };
type Message = { role: "user" | "assistant"; text: string; sources?: Source[] };

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`${API}${path}`, { ...init, credentials: "include" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Something went wrong");
  return body;
}

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadDocuments() {
    const body = await api("/documents");
    setDocuments(body.documents);
  }

  useEffect(() => {
    api("/auth/me").then(() => { setSignedIn(true); return loadDocuments(); }).catch(() => setSignedIn(false));
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await api("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      setSignedIn(true); setPassword(""); await loadDocuments();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to sign in"); }
    finally { setBusy(false); }
  }

  async function signUp() {
    setBusy(true); setError("");
    try {
      await api("/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      setSignedIn(true); setPassword(""); await loadDocuments();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to create account"); }
    finally { setBusy(false); }
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError("");
    try {
      const form = new FormData(); form.append("file", file);
      await api("/documents/upload", { method: "POST", body: form });
      await loadDocuments();
    } catch (err) { setError(err instanceof Error ? err.message : "Upload failed"); }
    finally { setBusy(false); event.target.value = ""; }
  }

  async function remove(id: string) {
    setBusy(true); setError("");
    try { await api(`/documents/${id}`, { method: "DELETE" }); await loadDocuments(); }
    catch (err) { setError(err instanceof Error ? err.message : "Delete failed"); }
    finally { setBusy(false); }
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    const trimmed = question.trim(); if (!trimmed || chatBusy) return;
    setQuestion(""); setMessages((current) => [...current, { role: "user", text: trimmed }]); setChatBusy(true); setError("");
    try {
      const body = await api("/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: trimmed }) });
      setMessages((current) => [...current, { role: "assistant", text: body.answer || FALLBACK, sources: body.sources }]);
    } catch (err) { setError(err instanceof Error ? err.message : "Chat failed"); }
    finally { setChatBusy(false); }
  }

  if (!signedIn) return (
    <main className="min-h-screen px-6 py-12 md:px-12">
      <div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-[1.1fr_.9fr] md:items-center">
        <section><p className="mb-6 text-sm font-bold uppercase tracking-[.25em] text-coral">Papertrail / private RAG</p><h1 className="max-w-xl text-6xl leading-[.95] tracking-[-.05em] md:text-8xl">Answers with a paper trail.</h1><p className="mt-8 max-w-lg text-xl leading-relaxed text-ink/65">Upload your documents, ask plain-language questions, and get answers grounded in your own files.</p></section>
        <form onSubmit={signIn} className="rounded-3xl bg-white p-8 shadow-soft"><p className="mb-1 text-2xl">Welcome back</p><p className="mb-7 text-sm text-ink/55">Use a test account or create a new one.</p><label className="mb-4 block text-sm">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-ink/15 bg-paper px-4 py-3 outline-none focus:border-coral" placeholder="you@example.test" /></label><label className="mb-5 block text-sm">Password<input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-ink/15 bg-paper px-4 py-3 outline-none focus:border-coral" placeholder="At least 8 characters" /></label>{error && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-ink px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "Working..." : "Sign in"}</button><button type="button" disabled={busy} onClick={signUp} className="mt-3 w-full rounded-xl border border-ink/20 px-4 py-3 font-bold disabled:opacity-50">Create account</button></form>
      </div>
    </main>
  );

  return <main className="min-h-screen overflow-x-hidden px-4 py-5 md:px-8"><header className="mx-auto flex max-w-7xl items-center justify-between border-b border-ink/10 pb-5"><div><p className="text-sm font-bold uppercase tracking-[.25em] text-coral">Papertrail</p><p className="text-sm text-ink/50">Your documents, clearly answered.</p></div><button onClick={async () => { await api("/auth/logout", { method: "POST" }); setSignedIn(false); }} className="rounded-full border border-ink/15 px-4 py-2 text-sm">Sign out</button></header><div className="mx-auto grid max-w-7xl gap-6 py-8 lg:grid-cols-[300px_minmax(0,1fr)]"><aside className="min-w-0 rounded-3xl bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><h2 className="text-xl">Documents</h2><label className="cursor-pointer rounded-full bg-coral px-3 py-2 text-xs font-bold text-white">Upload<input type="file" accept="application/pdf" onChange={upload} className="hidden" /></label></div><p className="mt-2 text-sm leading-relaxed text-ink/55">Text-based PDFs only. Scanned PDFs are not supported yet.</p><div className="mt-6 space-y-3">{documents.length === 0 ? <p className="rounded-2xl bg-paper p-4 text-sm text-ink/50">No documents yet.</p> : documents.map((doc) => <div key={doc.id} className="rounded-2xl border border-ink/10 p-3"><div className="flex items-start justify-between gap-2"><p className="break-all text-sm font-bold">{doc.filename}</p><button onClick={() => remove(doc.id)} className="shrink-0 text-xs text-coral">Delete</button></div><p className="mt-2 text-xs text-ink/50">v{doc.version} · {doc.page_count ?? "?"} pages · {doc.status}</p></div>)}</div></aside><section className="flex min-h-[70vh] min-w-0 flex-col overflow-hidden rounded-3xl bg-white p-5 shadow-soft md:p-8"><div className="mb-6"><p className="text-sm font-bold uppercase tracking-[.2em] text-moss">Document chat</p><h1 className="mt-2 text-4xl tracking-[-.04em]">What do you want to find?</h1></div><div className="flex-1 space-y-5">{messages.length === 0 && <div className="rounded-2xl bg-paper p-6 text-ink/65"><p className="font-bold text-ink">Start with a question about your files.</p><p className="mt-2 text-sm">Answers include citations, and unsupported questions are left unanswered.</p></div>}{messages.map((message, index) => <div key={`${message.role}-${index}`} className={message.role === "user" ? "ml-auto max-w-2xl break-words rounded-2xl rounded-br-sm bg-ink p-4 text-white" : "max-w-3xl break-words rounded-2xl rounded-bl-sm bg-paper p-4"}><p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>{message.sources && message.sources.length > 0 && <div className="mt-4 border-t border-ink/10 pt-3 text-xs text-ink/55"><p className="font-bold text-ink/70">Sources</p>{message.sources.map((source, sourceIndex) => <p key={`${source.filename}-${source.pageStart}-${sourceIndex}`} className="break-all">{source.filename} · p. {source.pageStart === source.pageEnd ? source.pageStart : `${source.pageStart}-${source.pageEnd}`}</p>)}</div>}</div>)}{chatBusy && <div className="max-w-3xl rounded-2xl rounded-bl-sm bg-paper p-4 text-sm text-ink/60" aria-live="polite"><span>Thinking</span><span className="ml-1 inline-flex gap-1 align-middle"><span className="animate-pulse">·</span><span className="animate-pulse [animation-delay:150ms]">·</span><span className="animate-pulse [animation-delay:300ms]">·</span></span></div>}</div>{error && <p className="my-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}<form onSubmit={ask} className="mt-8 flex gap-3 border-t border-ink/10 pt-5"><textarea disabled={chatBusy} value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} className="min-w-0 flex-1 resize-none rounded-2xl border border-ink/15 bg-paper px-4 py-3 outline-none focus:border-coral disabled:opacity-60" placeholder="Ask about your documents..." /><button disabled={chatBusy || busy || !question.trim()} className="self-end rounded-2xl bg-ink px-5 py-3 font-bold text-white disabled:opacity-40">{chatBusy ? "Thinking…" : "Ask"}</button></form></section></div></main>;
}
