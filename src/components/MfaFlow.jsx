import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import MfaMethodSetup from "@/components/MfaMethodSetup";
import { CodeField, MfaHeader, MfaNotice, RememberDevice, ResendLine, useAppInfo, useCooldown } from "@/components/MfaParts";
import { finishSignIn, mfaSession } from "@/lib/authMfaFlow";

var SMS_RESEND_SECONDS = 60;

// The second sign-in step, for a sign-in that returned mfa_required. It is card content: a page
// shows it with `return <MfaScreen><MfaFlow ... /></MfaScreen>` in place of its own layout.
// session-record-block keeps the QR code, setup key and codes out of session recordings.
// onManage(session) is called instead of finishing when the sign-in was for managing factors.
export default function MfaFlow({ challenge, returnTo, onManage }) {
  var session = useMemo(function() { return mfaSession(challenge); }, [challenge]);
  var finish = function(result) {
    if (result.mfa_management_token && onManage) { onManage(session); } else { finishSignIn(result.access_token, returnTo); }
  };
  return (
    <div className="session-record-block">
      {challenge.next_step === "enroll"
        ? <Enroll session={session} onDone={finish} />
        : <Verify session={session} challenge={challenge} returnTo={returnTo} onDone={finish} />}
    </div>
  );
}

function Enroll({ session, onDone }) {
  var [method, setMethod] = useState(null);
  var info = useAppInfo();
  return (
    <>
      <MfaHeader
        title={info && ((info.name || "This app") + " requires multi-factor authentication")}
        description={method ? null : "Add a second sign-in step to keep your account secure. Choose how you want to get your codes."}
      />
      {method ? (
        <MfaMethodSetup session={session} method={method} onDone={onDone} onBack={function() { setMethod(null); }} />
      ) : (
        <div className="space-y-3">
          <Button className="w-full h-12 font-medium" onClick={function() { setMethod("totp"); }}>Set up your authenticator app</Button>
          <Button variant="outline" className="w-full h-12 font-medium" onClick={function() { setMethod("sms"); }}>Enter your phone number</Button>
        </div>
      )}
    </>
  );
}

function Verify({ session, challenge, returnTo, onDone }) {
  var methods = challenge.mfa_methods;
  var [method, setMethod] = useState(methods.includes("totp") ? "totp" : "sms");
  var [code, setCode] = useState("");
  var [remember, setRemember] = useState(true);
  var [error, setError] = useState(null);
  var [busy, setBusy] = useState(false);
  var [sending, setSending] = useState(false);
  var [cooldown, setCooldown] = useCooldown();
  var sent = useRef(false);
  var phone = challenge.phone_hint || "your phone";

  var sendCode = async function() {
    setError(null);
    setSending(true);
    try {
      await session.sendSignInCode();
      setCooldown(SMS_RESEND_SECONDS);
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  useEffect(function() {
    // Text the code once when SMS is the method in use; resending is the user's call.
    if (method !== "sms" || sent.current) return;
    sent.current = true;
    sendCode();
  }, [method]);

  var verify = async function(value) {
    if (value === undefined) value = code;
    if (busy || value.length < 6) return;
    setError(null);
    setBusy(true);
    try {
      onDone(await session.verify(value, method, remember));
    } catch (err) {
      setError(err);
      setCode("");
      setBusy(false);
    }
  };

  var other = methods.find(function(value) { return value !== method; });
  return (
    <>
      <MfaHeader title="Verify your identity" />
      <div className="space-y-4">
        <MfaNotice error={error} />
        <p className="text-sm text-muted-foreground text-center">
          {method === "totp" ? "Enter the code from your authenticator app"
            : sending && !cooldown ? "Sending code to " + phone + "…" : "Enter the code sent to " + phone}
        </p>
        <CodeField id="mfa-code" value={code} onChange={setCode} onComplete={verify} />
        <RememberDevice checked={remember} onChange={setRemember} />
        <Button className="w-full h-12 font-medium" disabled={busy || code.length < 6} onClick={function() { verify(); }}>
          {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {busy ? "Verifying..." : "Verify"}
        </Button>
        {method === "sms" && <ResendLine cooldown={cooldown} disabled={sending} onResend={sendCode} />}
        {other && (
          <Button variant="outline" className="w-full" onClick={function() { setMethod(other); setCode(""); setError(null); }}>
            {other === "sms" ? "Verify via Text Message" : "Verify via Authenticator App"}
          </Button>
        )}
        <div className="text-center">
          <a href={returnTo && returnTo !== "/" ? "/login?returnTo=" + encodeURIComponent(returnTo) : "/login"} className="text-sm text-muted-foreground hover:underline">Back to Login</a>
        </div>
      </div>
    </>
  );
}
