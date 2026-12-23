// Envoi des messages en attente (table notifications_outbox) :
//  · SMS et WhatsApp par Twilio  — secrets TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et
//    TWILIO_MESSAGING_SERVICE_SID (recommandé) ou TWILIO_FROM (numéro +1…/+242…) ;
//    TWILIO_WHATSAPP_FROM (ex. whatsapp:+14155238886) pour WhatsApp.
//  · E-mails par Mailchimp Transactional (Mandrill) — secrets MANDRILL_API_KEY et MAIL_FROM.
// Appelée chaque minute par la base (pg_cron + pg_net). Sans secrets : rien n'est envoyé,
// les messages restent en attente. Les identifiants ne sont jamais écrits dans le code.
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), tok = Deno.env.get('TWILIO_AUTH_TOKEN');
  const svc = Deno.env.get('TWILIO_MESSAGING_SERVICE_SID'), from = Deno.env.get('TWILIO_FROM'), wa = Deno.env.get('TWILIO_WHATSAPP_FROM');
  const mkey = Deno.env.get('MANDRILL_API_KEY'), mfrom = Deno.env.get('MAIL_FROM');
  const ready = { sms: !!(sid && tok && (svc || from)), whatsapp: !!(sid && tok && wa), email: !!(mkey && mfrom) };
  const channels = Object.entries(ready).filter(([, v]) => v).map(([k]) => k);
  if (!channels.length) return json({ configured: ready, sent: 0, message: 'Aucun canal configuré : ajoutez les secrets Twilio et/ou Mandrill.' });

  const { data: rows } = await db.from('notifications_outbox').select('*').eq('status', 'pending').in('channel', channels)
    .lt('attempts', 5).order('created_at').limit(50);
  let sent = 0;
  for (const m of rows ?? []) {
    try {
      let ref: string | null = null;
      if (m.channel === 'email') {
        const r = await fetch('https://mandrillapp.com/api/1.0/messages/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: mkey, message: { from_email: mfrom, from_name: 'RIDE Mobility', to: [{ email: m.to_address }], subject: m.subject ?? 'RIDE Mobility', text: m.body } }) });
        const b = await r.json().catch(() => []);
        if (!r.ok || ['rejected', 'invalid'].includes(b?.[0]?.status)) throw new Error(b?.[0]?.reject_reason ?? b?.message ?? `HTTP ${r.status}`);
        ref = b?.[0]?._id ?? null;
      } else {
        const form = new URLSearchParams({ To: m.channel === 'whatsapp' ? `whatsapp:${m.to_address}` : m.to_address, Body: m.body });
        if (m.channel === 'whatsapp') form.set('From', wa!); else if (svc) form.set('MessagingServiceSid', svc); else form.set('From', from!);
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST',
          headers: { Authorization: 'Basic ' + btoa(`${sid}:${tok}`), 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(b?.message ?? `HTTP ${r.status}`);
        ref = b?.sid ?? null;
      }
      await db.rpc('mark_notification', { p_id: m.id, p_status: 'sent', p_ref: ref });
      sent++;
    } catch (e) {
      await db.rpc('mark_notification', { p_id: m.id, p_status: m.attempts >= 4 ? 'failed' : 'pending', p_error: String(e).slice(0, 300) });
    }
  }
  return json({ configured: ready, sent, checked: rows?.length ?? 0 });
});

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
