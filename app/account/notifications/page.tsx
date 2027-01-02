"use client";

import { useEffect, useState } from "react";

type Preferences = {
  opportunity_alerts_enabled: boolean;
  monthly_summary_enabled: boolean;
  source_disconnect_alerts_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  timezone: string;
  reminder_cooldown_hours: number;
};
const defaults: Preferences = {
  opportunity_alerts_enabled: true,
  monthly_summary_enabled: true,
  source_disconnect_alerts_enabled: true,
  quiet_hours_start: null,
  quiet_hours_end: null,
  timezone: "America/Vancouver",
  reminder_cooldown_hours: 72
};

export default function NotificationSettingsPage() {
  const [preferences, setPreferences] = useState<Preferences>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/workspace/notification-preferences", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Notification settings are unavailable.");
        if (active) setPreferences({ ...defaults, ...data.preferences });
      })
      .catch(error => { if (active) setMessage(error instanceof Error ? error.message : "Unable to load notification settings."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPreferences(current => ({ ...current, [key]: value }));
  }
  async function save() {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/workspace/notification-preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(preferences)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Notification settings could not be saved.");
      setPreferences({ ...defaults, ...data.preferences });
      setMessage("Your notification preferences have been saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Notification settings could not be saved.");
    } finally { setSaving(false); }
  }
  return <main className="tool-page">
    <section className="auth-card" style={{ maxWidth: 760 }}>
      <a className="brand" href="/dashboard/command-center"><img src="/run-logo.jpg" width="44" height="44" alt="Run Audit"/><span>Run Audit 7.0</span></a>
      <p className="eyebrow">CUSTOMER COMMUNICATIONS</p>
      <h1>Notification preferences</h1>
      <p>Choose which optional updates are useful to your team. RunAudit applies duplicate prevention and reminder cooldowns to optional notifications.</p>
      {loading ? <p>Loading preferences…</p> : <>
        <label style={{ display:"flex", gap:12, alignItems:"center", margin:"16px 0" }}><input type="checkbox" checked={preferences.opportunity_alerts_enabled} onChange={e=>update("opportunity_alerts_enabled",e.target.checked)}/> Important new opportunity alerts</label>
        <label style={{ display:"flex", gap:12, alignItems:"center", margin:"16px 0" }}><input type="checkbox" checked={preferences.monthly_summary_enabled} onChange={e=>update("monthly_summary_enabled",e.target.checked)}/> Monthly executive summary</label>
        <label style={{ display:"flex", gap:12, alignItems:"center", margin:"16px 0" }}><input type="checkbox" checked={preferences.source_disconnect_alerts_enabled} onChange={e=>update("source_disconnect_alerts_enabled",e.target.checked)}/> Connected data source alerts</label>
        <h2>Quiet hours</h2>
        <p style={{ color:"#68778a", fontSize:13 }}>Quiet hours apply to optional alerts only. Choose both times or leave both blank.</p>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))", gap:12 }}>
          <label>Start <input type="time" value={preferences.quiet_hours_start||""} onChange={e=>update("quiet_hours_start",e.target.value||null)}/></label>
          <label>End <input type="time" value={preferences.quiet_hours_end||""} onChange={e=>update("quiet_hours_end",e.target.value||null)}/></label>
          <label>Timezone <input value={preferences.timezone} onChange={e=>update("timezone",e.target.value)} placeholder="America/Vancouver"/></label>
          <label>Reminder cooldown (hours) <input type="number" min="24" max="168" step="24" value={preferences.reminder_cooldown_hours} onChange={e=>update("reminder_cooldown_hours",Number(e.target.value))}/></label>
        </div>
        <p style={{ color:"#68778a", fontSize:13 }}>Payment failure, account security and first-report-ready messages are transactional and remain enabled. They are not controlled by optional notification preferences.</p>
        <button className="button button-primary" disabled={saving} onClick={save}>{saving?"Saving…":"Save preferences"}</button>
      </>}
      {message && <p role="status" className="auth-message">{message}</p>}
      <p><a href="/dashboard/command-center">Return to Command Centre</a></p>
    </section>
  </main>;
}
