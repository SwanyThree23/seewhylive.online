# Email: sign-in codes, invites and receipts

Two different things send email:

| Email | Sent by | Needs |
|---|---|---|
| Sign-in links and codes, password resets | **Supabase Auth** | Custom SMTP (below) |
| Go-live alerts, invites, receipts | **The server** (`notifications.js`) | `RESEND_API_KEY` (Admin → Server keys) |

Supabase's built-in email is for testing: it sends only a few emails an hour.
On launch day most new people would never get their sign-in email.
Point it at Resend instead, so both kinds go through the same verified domain.

## 1. Verify the domain in Resend
1. resend.com → **Domains → Add domain** → `seewhylive.online`.
2. hPanel → **Domains → seewhylive.online → DNS / Nameservers → DNS records**:
   add each record exactly as Resend lists it.
3. Back in Resend, tap **Verify**. It can take up to an hour.

## 2. Supabase sends through Resend
Supabase dashboard → your project → **Authentication → Emails → SMTP Settings**
→ turn on **Enable custom SMTP**:

| Field | Value |
|---|---|
| Sender email | `no-reply@seewhylive.online` |
| Sender name | `SeeWhy LIVE` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | a Resend API key (Resend → API Keys → Create, "Sending access") |

Save. Then **Authentication → Rate limits**: raise "emails sent per hour"
(for example to 100), because the default stays low.

## 3. Codes as well as links
The sign-in sheet accepts the 6-digit code or the link. For the code to
appear in the email, **Authentication → Emails → Templates → Magic Link**
must include `{{ .Token }}`, for example:

```
<h2>Your SeeWhy LIVE sign-in</h2>
<p>Your code: <strong>{{ .Token }}</strong></p>
<p>Or tap: <a href="{{ .ConfirmationURL }}">Sign in</a></p>
```

## 4. Check
Sign out, then sign in with an email you can read. The email should arrive
within a minute, from no-reply@seewhylive.online. Then tick
"Sign-in emails sent through your own email service" in Admin → Launch checklist.

## Receiving mail
The legal page lists support@, privacy@, safety@ and copyright@seewhylive.online.
Sending doesn't make them receive. In hPanel → **Emails**, create
support@seewhylive.online and forward the other three to it.
