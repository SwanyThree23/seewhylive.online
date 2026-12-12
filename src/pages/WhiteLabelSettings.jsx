import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Globe, Palette, Image, Crown, ExternalLink, Check, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() { return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || ''; }

var BG    = '#080B18';
var GOLD  = '#C9A84C';
var CREAM = '#F0E8D4';
var RED   = '#FF1A3C';
var MUTED = 'rgba(240,232,212,0.45)';
var BDR   = 'rgba(201,168,76,0.18)';
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO  = { fontFamily: 'DM Mono, monospace' };

var DEFAULT_THEME = {
  primary_color: '#C9A84C',
  secondary_color: '#FF1A3C',
  background_color: '#080B18',
  text_color: '#F0E8D4',
  logo_url: '',
  brand_name: '',
  custom_domain: '',
  hide_seewhy_branding: false,
};

var PLAN_LABELS = { starter: 'Starter', pro: 'Creator Pro', enterprise: 'Agency / White-Label' };
var PLAN_COLORS = { starter: '#6DBF7E', pro: GOLD, enterprise: '#C0392B' };

function Section({ icon, title, children }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
        <span style={{ color: GOLD }}>{icon}</span>
        <h2 style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: CREAM, ...T }}>{title}</h2>
      </div>
      <div style={{ padding: 20, borderRadius: 16, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.025)' }}>
        {children}
      </div>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, ...T }}>{label}</label>
      {children}
      {hint ? <p style={{ margin: '4px 0 0', fontSize: 10, color: MUTED, ...T }}>{hint}</p> : null}
    </div>
  );
}

function TextInput({ value, onChange, placeholder, type }) {
  return (
    <input
      type={type || 'text'}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.04)', color: CREAM, fontSize: 12, outline: 'none', boxSizing: 'border-box', ...T }}
    />
  );
}

function ColorSwatch({ value, onChange, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 36, height: 36, borderRadius: 8, border: '2px solid ' + BDR, overflow: 'hidden', flexShrink: 0 }}>
        <input type="color" value={value} onChange={onChange} style={{ width: 48, height: 48, border: 'none', cursor: 'pointer', marginLeft: -6, marginTop: -6 }} />
      </div>
      <span style={{ fontSize: 12, color: CREAM, ...MONO }}>{value}</span>
      <span style={{ fontSize: 11, color: MUTED, ...T }}>{label}</span>
    </div>
  );
}

export default function WhiteLabelSettings() {
  var qc = useQueryClient();

  var tenantQ = useQuery({
    queryKey: ['wl-tenant-me'],
    queryFn: function() {
      return fetch(API_BASE + '/tenant/me', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
  });

  var tenant = tenantQ.data || {};
  var theme = Object.assign({}, DEFAULT_THEME, tenant.theme_config || {});
  var plan = tenant.plan_tier || 'starter';
  var isEnterprise = plan === 'enterprise';

  var [form, setForm] = useState(null);
  var localTheme = form !== null ? form : theme;

  function update(key, value) {
    var base = form !== null ? form : theme;
    setForm(Object.assign({}, base, { [key]: value }));
  }

  var saveMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/tenant/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ theme_config: localTheme, name: localTheme.brand_name || tenant.name }),
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('save failed')); });
    },
    onSuccess: function() {
      toast.success('Branding saved');
      setForm(null);
      qc.invalidateQueries({ queryKey: ['wl-tenant-me'] });
    },
    onError: function() { toast.error('Could not save — please try again'); },
  });

  var billingMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/tenant/billing-portal', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('portal error')); });
    },
    onSuccess: function(d) { if (d.url) window.open(d.url, '_blank'); },
    onError: function() { toast.error('Could not open billing portal'); },
  });

  var isDirty = form !== null;
  var loading = tenantQ.isLoading;

  return (
    <div style={{ maxWidth: 740, margin: '0 auto', padding: '24px 16px 80px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: CREAM, ...T }}>White-Label Settings</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED, ...T }}>Customize how your platform looks to creators and viewers</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ padding: '4px 12px', borderRadius: 99, border: '1px solid ' + (PLAN_COLORS[plan] || BDR), background: 'rgba(255,255,255,0.03)' }}>
            <Crown size={10} style={{ marginRight: 5, color: PLAN_COLORS[plan] || GOLD }} />
            <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: PLAN_COLORS[plan] || GOLD, ...T }}>
              {PLAN_LABELS[plan] || plan}
            </span>
          </div>
          <button
            onClick={function() { billingMutation.mutate(); }}
            style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid ' + BDR, background: 'transparent', color: CREAM, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, ...T }}
          >
            <ExternalLink size={11} />
            Manage Plan
          </button>
        </div>
      </div>

      {!isEnterprise ? (
        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(201,168,76,0.08)', border: '1px solid rgba(201,168,76,0.25)', marginBottom: 24, display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertCircle size={14} color={GOLD} />
          <span style={{ fontSize: 11, color: CREAM, ...T }}>
            Custom domain and branding removal require the <strong style={{ color: GOLD }}>Agency / White-Label</strong> plan.{' '}
            <a href="/Pricing" style={{ color: GOLD, textDecoration: 'underline' }}>Upgrade</a>
          </span>
        </div>
      ) : null}

      {loading ? <p style={{ color: MUTED, fontSize: 12, ...T }}>Loading…</p> : (
        <>
          {/* Brand identity */}
          <Section icon={<Image size={16} />} title="Brand Identity">
            <Field label="Brand Name" hint="Shown in the browser tab and email footers — replaces 'SeeWhy LIVE'">
              <TextInput value={localTheme.brand_name} onChange={function(e) { update('brand_name', e.target.value); }} placeholder="e.g. StreamHQ" />
            </Field>
            <Field label="Logo URL" hint="A square PNG or SVG, min 128×128px. Hosted anywhere public (Cloudinary, S3, etc.)">
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <TextInput value={localTheme.logo_url} onChange={function(e) { update('logo_url', e.target.value); }} placeholder="https://cdn.example.com/logo.png" />
                </div>
                {localTheme.logo_url ? (
                  <img src={localTheme.logo_url} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'contain', background: 'rgba(255,255,255,0.05)', border: '1px solid ' + BDR, flexShrink: 0 }} />
                ) : null}
              </div>
            </Field>
          </Section>

          {/* Colors */}
          <Section icon={<Palette size={16} />} title="Brand Colors">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <Field label="Primary (accent)">
                <ColorSwatch value={localTheme.primary_color} onChange={function(e) { update('primary_color', e.target.value); }} label="Buttons, highlights" />
              </Field>
              <Field label="Secondary">
                <ColorSwatch value={localTheme.secondary_color} onChange={function(e) { update('secondary_color', e.target.value); }} label="Live indicator, alerts" />
              </Field>
              <Field label="Background">
                <ColorSwatch value={localTheme.background_color} onChange={function(e) { update('background_color', e.target.value); }} label="Room background" />
              </Field>
              <Field label="Text / Light">
                <ColorSwatch value={localTheme.text_color} onChange={function(e) { update('text_color', e.target.value); }} label="Body text" />
              </Field>
            </div>

            {/* Live preview bar */}
            <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: localTheme.background_color, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {localTheme.logo_url ? (
                    <img src={localTheme.logo_url} alt="" style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'contain' }} />
                  ) : (
                    <div style={{ width: 24, height: 24, borderRadius: 4, background: localTheme.primary_color }} />
                  )}
                  <span style={{ fontSize: 13, fontWeight: 900, color: localTheme.text_color, fontFamily: 'Barlow Condensed, sans-serif' }}>
                    {localTheme.brand_name || 'Your Brand'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: localTheme.secondary_color }} />
                  <span style={{ fontSize: 10, fontWeight: 900, color: localTheme.secondary_color, fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em' }}>LIVE</span>
                </div>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 10, color: 'rgba(240,232,212,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>Preview of your brand bar</p>
            </div>
          </Section>

          {/* Domain */}
          <Section icon={<Globe size={16} />} title="Custom Domain">
            <Field
              label="Custom Domain"
              hint={isEnterprise
                ? 'Point a CNAME from stream.yourdomain.com → app.seewhylive.online, then enter it here.'
                : 'Upgrade to Agency / White-Label to use a custom domain.'}
            >
              <TextInput
                value={localTheme.custom_domain}
                onChange={function(e) { update('custom_domain', e.target.value.toLowerCase().replace(/[^a-z0-9.\-]/g, '')); }}
                placeholder="stream.yourdomain.com"
              />
            </Field>

            {!isEnterprise ? null : (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid ' + BDR }}>
                <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: GOLD, marginBottom: 6, ...T }}>DNS Setup Instructions</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {[
                    { type: 'CNAME', host: 'stream', value: 'app.seewhylive.online' },
                  ].map(function(r) {
                    return (
                      <div key={r.type} style={{ display: 'flex', gap: 10, fontSize: 11, ...MONO }}>
                        <span style={{ color: GOLD, minWidth: 60 }}>{r.type}</span>
                        <span style={{ color: MUTED, minWidth: 80 }}>{r.host}</span>
                        <span style={{ color: CREAM }}>{r.value}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: isEnterprise ? 'pointer' : 'not-allowed', opacity: isEnterprise ? 1 : 0.4 }}>
                <div
                  onClick={function() { if (isEnterprise) update('hide_seewhy_branding', !localTheme.hide_seewhy_branding); }}
                  style={{
                    width: 18, height: 18, borderRadius: 5, border: '2px solid ' + (localTheme.hide_seewhy_branding ? GOLD : BDR),
                    background: localTheme.hide_seewhy_branding ? GOLD : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}
                >
                  {localTheme.hide_seewhy_branding ? <Check size={12} color={BG} /> : null}
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 12, color: CREAM, fontWeight: 700, ...T }}>Remove "Powered by SeeWhy LIVE"</p>
                  <p style={{ margin: '2px 0 0', fontSize: 10, color: MUTED, ...T }}>Hides the footer attribution on all public-facing pages</p>
                </div>
              </label>
            </div>
          </Section>

          {/* Save */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            {isDirty ? (
              <button
                onClick={function() { setForm(null); }}
                style={{ padding: '10px 20px', borderRadius: 10, border: '1px solid ' + BDR, background: 'transparent', color: CREAM, fontSize: 12, cursor: 'pointer', ...T }}
              >
                Discard
              </button>
            ) : null}
            <button
              onClick={function() { saveMutation.mutate(); }}
              disabled={!isDirty || saveMutation.isPending}
              style={{
                padding: '10px 24px', borderRadius: 10, border: 'none',
                background: (isDirty && !saveMutation.isPending) ? GOLD : 'rgba(255,255,255,0.08)',
                color: (isDirty && !saveMutation.isPending) ? BG : MUTED,
                fontSize: 12, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase',
                cursor: (isDirty && !saveMutation.isPending) ? 'pointer' : 'not-allowed',
                ...T,
              }}
            >
              {saveMutation.isPending ? 'Saving…' : 'Save Branding'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
