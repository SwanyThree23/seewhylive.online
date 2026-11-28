import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Smartphone, MessageSquare } from "lucide-react";
import MfaMethodSetup from "@/components/MfaMethodSetup";
import { CodeField, MfaHeader, MfaNotice, ResendLine, useCooldown } from "@/components/MfaParts";

var METHODS = [
  { id: "totp", name: "Authenticator app", icon: Smartphone,
    description: "Use an app like Google Authenticator or Duo to generate secure sign-in codes." },
  { id: "sms", name: "Text messages", icon: MessageSquare, description: "Get sign-in codes sent to your phone by text message." },
];
var SMS_RESEND_SECONDS = 30;

// Two-factor authentication settings: enable, replace or disable a method. Card content, shown
// with <MfaScreen>. session is the mfaSession that just verified a management sign-in; its grant
// lasts a few minutes, so an expired one sends the user back through /mfa.
export default function MfaManage({ session, returnTo }) {
  var [status, setStatus] = useState(null);
  var [view, setView] = useState({ name: "list" });
  var [error, setError] = useState(null);

  var load = async function() {
    setError(null);
    try {
      setStatus(await session.status());
    } catch (err) {
      setError(err);
    }
  };
  useEffect(function() { load(); }, [session]);

  var back = function() { setView({ name: "list" }); load(); };

  return (
    <div className="session-record-block">
      <MfaHeader title="Two-factor authentication"
        description="Add an extra layer of protection when signing in. You'll be asked for a code each time you sign in." />
      {view.name === "setup" && <MfaMethodSetup session={session} method={view.method} signInPath="/mfa" onDone={back} onBack={function() { setView({ name: "list" }); }} />}
      {view.name === "disable" && <Disable session={session} method={view.method} onDone={back} onBack={function() { setView({ name: "list" }); }} />}
      {view.name === "list" && (
        <div className="space-y-4">
          <MfaNotice error={error} signInPath="/mfa" />
          {!status && !error && <Loader2 className="mx-auto w-6 h-6 animate-spin text-muted-foreground" />}
          {status && METHODS.map(function({ id, name, icon: Icon, description }) {
            var enrolled = status.methods.includes(id);
            return (
              <div key={id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-4">
                <Icon className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-[10rem]">
                  <p className="font-medium">{name}</p>
                  <p className="text-sm text-muted-foreground">
                    {enrolled ? (id === "sms" && status.phone_hint ? "Enabled · " + status.phone_hint : "Enabled") : description}
                  </p>
                </div>
                <div className="flex gap-2 ml-auto">
                  <Button size="sm" variant="outline" onClick={function() { setView({ name: "setup", method: id }); }}>
                    {enrolled ? "Replace" : "Enable"}
                  </Button>
                  {enrolled && (
                    <Button size="sm" variant="ghost" onClick={function() { setView({ name: "disable", method: id }); }}>
                      Disable
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          <Button className="w-full h-12 font-medium" onClick={function() { window.location.href = returnTo; }}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

function Disable({ session, method, onDone, onBack }) {
  var [code, setCode] = useState("");
  var [codeSent, setCodeSent] = useState(method === "totp");
  var [error, setError] = useState(null);
  var [busy, setBusy] = useState(false);
  var [cooldown, setCooldown] = useCooldown();

  var run = async function(task) {
    setError(null);
    setBusy(true);
    try {
      return await task();
    } catch (err) {
      setError(err);
      return null;
    } finally {
      setBusy(false);
    }
  };

  var sendCode = async function() {
    if (await run(function() { return session.sendProofCode(); })) {
      setCodeSent(true);
      setCooldown(SMS_RESEND_SECONDS);
    }
  };

  var confirm = async function(value) {
    if (value === undefined) value = code;
    if (busy || value.length < 6) return;
    if (await run(function() { return session.removeMethod(method, value, method); })) onDone();
    else setCode("");
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-center">
        {method === "totp" ? "Enter a code from your authenticator app" : "Verify with a code sent to your phone"}
      </h2>
      <MfaNotice error={error} signInPath="/mfa" />
      {codeSent ? (
        <>
          <CodeField id="mfa-disable-code" value={code} onChange={setCode} onComplete={confirm} />
          {method === "sms" && <ResendLine cooldown={cooldown} disabled={busy} onResend={sendCode} />}
        </>
      ) : (
        <Button className="w-full h-11" disabled={busy} onClick={sendCode}>
          {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Send Code
        </Button>
      )}
      <div className="grid grid-cols-2 gap-3 pt-2">
        <Button variant="outline" className="h-11" disabled={busy} onClick={onBack}>Cancel</Button>
        <Button className="h-11" disabled={busy || !codeSent || code.length < 6} onClick={function() { confirm(); }}>
          {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Verify & Disable
        </Button>
      </div>
    </div>
  );
}
