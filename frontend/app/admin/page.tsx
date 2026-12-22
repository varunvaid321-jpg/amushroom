"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { AudiencePanel } from "./audience";
import { Container } from "@/components/layout/container";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, AlertTriangle, CheckCheck, Ban, MessageSquare, Users, Camera, Mail } from "lucide-react";
import Link from "next/link";

// ── Types ──────────────────────────────────────────────────────────────────────

interface UserScanStat {
  id: number; email: string; name: string; tier: string;
  totalScans: number; lastScanAt: string | null; signedUpAt: string;
  country: string | null;
}

interface NewsletterSub {
  id: number; email: string; name: string | null;
  country: string | null; subscribed_at: string; unsubscribed_at: string | null;
}

interface FeedbackRow {
  id: number; user_id: number | null; email: string | null;
  name: string | null; user_email: string | null; user_name: string | null;
  message: string; also_email: number; ip: string | null; created_at: string;
}

interface AbuseFlag {
  id: number; user_id: number | null; user_email: string | null;
  ip: string | null; reason: string; metadata: string | null;
  resolved: number; resolved_by: number | null; created_at: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const CARD_BG = "#1a2a1a";

async function adminFetch<T>(endpoint: string): Promise<T> {
  const res = await fetch(`/api/admin/${endpoint}`, { credentials: "include" });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Section({ title, children, subtitle }: { title: string; children: React.ReactNode; subtitle?: string }) {
  return (
    <Card className="border-border/40 bg-card">
      <CardContent className="p-5">
        <div className="mb-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[11px] text-muted-foreground/60">{subtitle}</p>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function AdminPage() {
  const { user, isAdmin, loading: authLoading } = useAuth();

  const [userScanStats, setUserScanStats] = useState<UserScanStat[]>([]);
  const [abuseFlags, setAbuseFlags] = useState<AbuseFlag[]>([]);
  const [unresolvedAbuseCount, setUnresolvedAbuseCount] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [newsletterSubs, setNewsletterSubs] = useState<NewsletterSub[]>([]);
  const [newsletterCount, setNewsletterCount] = useState(0);
  const [credits, setCredits] = useState<{ anonDailyCap: number; tiers: { tier: string; callsToday: number; scansToday: number; callsMonth: number; scansMonth: number }[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [healthBanner, setHealthBanner] = useState<{ uptime: number; dbReady: boolean; dbError: string | null } | null>(null);
  const [healthDismissed, setHealthDismissed] = useState(false);

  useEffect(() => {
    if (authLoading || !isAdmin) return;
    setLoading(true);
    Promise.all([
      adminFetch<{ users: UserScanStat[] }>("user-scan-stats").then((r) => setUserScanStats(r.users)).catch(() => {}),
      adminFetch<{ feedback: FeedbackRow[] }>("feedback").then((r) => setFeedback(r.feedback)).catch(() => {}),
      adminFetch<{ subscribers: NewsletterSub[]; activeSubscribers: number }>("newsletter").then((r) => { setNewsletterSubs(r.subscribers); setNewsletterCount(r.activeSubscribers); }).catch(() => {}),
      adminFetch<{ anonDailyCap: number; tiers: { tier: string; callsToday: number; scansToday: number; callsMonth: number; scansMonth: number }[] }>("scan-credits").then(setCredits).catch(() => {}),
      fetch("/api/ping").then(r => r.json()).then((d: { ok: boolean; dbReady: boolean; dbError: string | null; uptime: number }) => {
        if (!d.ok || !d.dbReady || d.uptime < 3600) setHealthBanner({ uptime: d.uptime, dbReady: d.dbReady, dbError: d.dbError });
      }).catch(() => setHealthBanner({ uptime: 0, dbReady: false, dbError: "Backend unreachable" })),
      adminFetch<{ flags: AbuseFlag[]; unresolvedCount: number }>("abuse-flags").then((r) => {
        setAbuseFlags(r.flags);
        setUnresolvedAbuseCount(r.unresolvedCount);
      }),
    ])
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [authLoading, isAdmin]);

  if (authLoading) return <Spinner />;
  if (!user || !isAdmin) {
    if (typeof window !== "undefined") window.location.href = "/";
    return <Spinner />;
  }
  if (loading) return <Spinner />;

  // ── Derived analytics ──────────────────────────────────────────────────────

  const totalUsers = userScanStats.length;
  const tierCounts = userScanStats.reduce<Record<string, number>>((acc, u) => { acc[u.tier] = (acc[u.tier] || 0) + 1; return acc; }, {});

  return (
    <div className="min-h-screen py-8">
      <Container className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="font-[family-name:var(--font-heading)] text-3xl font-bold text-foreground">Admin</h1>
            <Link href="/admin/scans" className="inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors">
              <Camera className="h-3.5 w-3.5" />
              Scan Gallery
            </Link>
            <TestEmailButton />
          </div>
          <p className="text-sm text-muted-foreground">
            {totalUsers} user{totalUsers !== 1 ? "s" : ""}
            {Object.entries(tierCounts).map(([tier, count]) => (
              <span key={tier} className="ml-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tier === "pro" ? "bg-primary/15 text-primary" : tier === "lifetime" ? "bg-purple-500/15 text-purple-300" : "bg-zinc-500/15 text-zinc-300"}`}>
                  {count} {tier}
                </span>
              </span>
            ))}
          </p>
        </div>

        {/* Health banner */}
        {healthBanner && !healthDismissed && (
          <div className={`flex items-center justify-between rounded-lg border px-4 py-3 ${healthBanner.dbReady ? "border-yellow-500/40 bg-yellow-500/10" : "border-red-500/40 bg-red-500/10"}`}>
            <div className="flex items-center gap-3">
              <AlertTriangle className={`h-5 w-5 shrink-0 ${healthBanner.dbReady ? "text-yellow-400" : "text-red-400"}`} />
              <p className={`text-sm font-medium ${healthBanner.dbReady ? "text-yellow-300" : "text-red-300"}`}>
                {!healthBanner.dbReady
                  ? `Backend database error: ${healthBanner.dbError || "unreachable"}`
                  : `Backend restarted ${Math.round(healthBanner.uptime / 60)} min ago (uptime: ${Math.round(healthBanner.uptime / 60)}m)`}
              </p>
            </div>
            <button onClick={() => setHealthDismissed(true)} className="text-xs text-muted-foreground hover:text-foreground ml-4 shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* Abuse alert */}
        {unresolvedAbuseCount > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400" />
            <p className="text-sm font-medium text-red-300">
              {unresolvedAbuseCount} unresolved abuse flag{unresolvedAbuseCount !== 1 ? "s" : ""}
            </p>
          </div>
        )}

        <AudiencePanel>
          {/* Paid identification usage */}
          <Section title="Scan Credits" subtitle="Paid identification calls (Kindwise), by who scanned">
            {credits && credits.tiers.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2 font-medium">Who</th>
                    <th className="pb-2 font-medium text-right">Calls today</th>
                    <th className="pb-2 font-medium text-right">Calls this month</th>
                  </tr>
                </thead>
                <tbody>
                  {["anonymous", "free", "pro"].map((t) => {
                    const row = credits.tiers.find((x) => x.tier === t);
                    return (
                      <tr key={t} className="border-t border-border/30">
                        <td className="py-1.5 text-foreground">{t === "anonymous" ? "Not signed up" : t === "free" ? "Free accounts" : "Pro"}</td>
                        <td className="py-1.5 text-right tabular-nums">{row?.callsToday ?? 0}</td>
                        <td className="py-1.5 text-right tabular-nums">{row?.callsMonth ?? 0}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t border-border/50 font-semibold">
                    <td className="py-1.5">Total</td>
                    <td className="py-1.5 text-right tabular-nums">{credits.tiers.reduce((a, x) => a + x.callsToday, 0)}</td>
                    <td className="py-1.5 text-right tabular-nums">{credits.tiers.reduce((a, x) => a + x.callsMonth, 0)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">No paid calls recorded yet (counting starts with this release).</p>
            )}
            {credits && (
              <p className="mt-3 text-[11px] text-muted-foreground/70">
                Not-signed-up scans today: {credits.tiers.find((x) => x.tier === "anonymous")?.scansToday ?? 0} of {credits.anonDailyCap} daily cap
              </p>
            )}
          </Section>

        {/* Registered Users table */}
        <Section title={`Registered Users`} subtitle={`${totalUsers} total accounts`}>
          {userScanStats.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No users yet</p>
          ) : (
            <div className="max-h-[400px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0" style={{ background: CARD_BG }}>
                  <tr className="border-b border-border/50 text-left text-muted-foreground">
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Tier</th>
                    <th className="hidden sm:table-cell px-3 py-2">Country</th>
                    <th className="px-3 py-2 text-right">Scans</th>
                    <th className="px-3 py-2 text-right">Signed Up</th>
                  </tr>
                </thead>
                <tbody>
                  {userScanStats.map((u) => (
                    <tr key={u.id} className="border-b border-border/20 hover:bg-muted/10">
                      <td className="px-3 py-2 text-foreground">{u.name || "\u2014"}</td>
                      <td className="px-3 py-2 text-foreground/70">{u.email}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.tier === "pro" ? "bg-primary/15 text-primary" : u.tier === "lifetime" ? "bg-purple-500/15 text-purple-300" : "bg-zinc-500/15 text-zinc-300"}`}>
                          {u.tier}
                        </span>
                      </td>
                      <td className="hidden sm:table-cell px-3 py-2 text-xs text-foreground/50">{u.country || "\u2014"}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium text-foreground">{u.totalScans}</td>
                      <td className="px-3 py-2 text-right text-xs text-muted-foreground">
                        {new Date(u.signedUpAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        {/* User Feedback */}
        <Section title={`User Feedback`} subtitle={`${feedback.length} messages`}>
          {feedback.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <MessageSquare className="mb-2 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm">No feedback yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {feedback.map((f) => {
                const from = f.user_name || f.user_email || f.name || f.email || (f.user_id ? `User #${f.user_id}` : "Anonymous");
                const contact = f.email || f.user_email || null;
                return (
                  <div key={f.id} className="rounded-lg border border-border/30 bg-muted/10 p-4">
                    <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                      <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                        <span className="font-medium text-foreground">{from}</span>
                        {contact && contact !== from && <span className="ml-2 text-xs text-muted-foreground">{contact}</span>}
                        {f.also_email === 1 && (
                          <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">wants reply</span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground sm:shrink-0">
                        {new Date(f.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{f.message}</p>
                  </div>
                );
              })}
            </div>
          )}
        </Section>

        {/* Newsletter */}
        <Section title={`Newsletter`} subtitle={`${newsletterCount} active subscribers`}>
          {newsletterSubs.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <Users className="mb-2 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm">No subscribers yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {newsletterSubs.map((s) => (
                <div key={s.id} className={`flex items-center justify-between gap-3 rounded-lg border border-border/20 px-4 py-3 ${s.unsubscribed_at ? "opacity-50" : ""}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="truncate text-sm font-medium text-foreground">{s.email}</span>
                    {s.name && <span className="hidden sm:block text-xs text-muted-foreground">{s.name}</span>}
                    {s.country && <span className="hidden sm:block rounded-full bg-muted/30 px-2 py-0.5 text-[10px] text-muted-foreground">{s.country}</span>}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{new Date(s.subscribed_at).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* Abuse Flags */}
        <Section title={`Security — Abuse Flags`} subtitle={`${abuseFlags.length} total, ${unresolvedAbuseCount} unresolved`}>
          {abuseFlags.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <CheckCheck className="mb-2 h-8 w-8 text-green-400/40" />
              <p className="text-sm">No abuse flags. All clear.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {abuseFlags.map((f) => (
                <div key={f.id} className={`flex items-center justify-between gap-3 rounded-lg border border-border/20 px-4 py-3 ${f.resolved ? "opacity-50" : ""}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300">{f.reason}</span>
                    <span className="truncate text-sm text-foreground/70">{f.user_email || "\u2014"}</span>
                    <span className="hidden sm:block text-xs text-muted-foreground">{new Date(f.created_at).toLocaleDateString()}</span>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {!f.resolved && (
                      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs"
                        onClick={async () => {
                          await fetch(`/api/admin/abuse-flags/${f.id}/resolve`, { method: "POST", credentials: "include" });
                          setAbuseFlags((prev) => prev.map((x) => x.id === f.id ? { ...x, resolved: 1 } : x));
                          setUnresolvedAbuseCount((c) => Math.max(0, c - 1));
                        }}
                      >
                        <CheckCheck className="h-3 w-3" /> Resolve
                      </Button>
                    )}
                    {f.user_id && (
                      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs text-red-400 hover:text-red-300"
                        onClick={async () => {
                          await fetch(`/api/admin/users/${f.user_id}/suspend`, { method: "POST", credentials: "include" });
                        }}
                      >
                        <Ban className="h-3 w-3" /> Suspend
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
        </AudiencePanel>
      </Container>
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

function TestEmailButton() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const send = async () => {
    setStatus("sending");
    try {
      const res = await fetch("/api/admin/test-email", { credentials: "include" });
      if (!res.ok) throw new Error();
      setStatus("sent");
      setTimeout(() => setStatus("idle"), 3000);
    } catch {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 3000);
    }
  };

  return (
    <button
      onClick={send}
      disabled={status === "sending"}
      className="inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors disabled:opacity-50"
    >
      {status === "sending" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
      {status === "idle" && "Send Test Email"}
      {status === "sending" && "Sending…"}
      {status === "sent" && "Sent ✓"}
      {status === "error" && "Failed"}
    </button>
  );
}
