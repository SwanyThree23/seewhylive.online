import React, { useEffect, useState } from 'react';
import { api, money, ui, copy } from './api.js';

export default function AffiliatesTab(props) {
  var addToast = props.addToast;
  var [me, setMe] = useState(null);
  var [links, setLinks] = useState([]);
  var [rate, setRate] = useState(10);
  var [terms, setTerms] = useState('');
  var [platformLink, setPlatformLink] = useState('');
  var [myLink, setMyLink] = useState('');
  var [form, setForm] = useState({ title: '', url: '', merchant: '', priceText: '' });

  function load() {
    api('/affiliates/me').then(function (r) {
      setMe(r);
      if (r.myProgram && r.myProgram.program) { setRate(r.myProgram.program.ratePct); setTerms(r.myProgram.program.terms || ''); }
    }).catch(function () {});
    api('/content-links/mine').then(function (r) { setLinks(r.links); }).catch(function () {});
  }
  useEffect(load, []);

  function joinPlatform() {
    api('/affiliates/join', { method: 'POST', body: { scope: 'platform' } })
      .then(function (r) { setPlatformLink(r.affiliate.link); load(); }).catch(function (e) { addToast && addToast(e.message, 'error'); });
  }
  function saveProgram(active) {
    api('/affiliates/program', { method: 'PUT', body: { ratePct: Number(rate), terms: terms, active: active } })
      .then(function () { addToast && addToast(active ? 'Affiliate program saved' : 'Affiliate program paused', 'success'); load(); })
      .catch(function (e) { addToast && addToast(e.message, 'error'); });
  }
  function myProgramLink() {
    // the creator's own share link that fans can use to join the program
    var u = new URL(window.location.origin);
    u.searchParams.set('tab', 'affiliates');
    u.searchParams.set('join', props.userId || '');
    setMyLink(u.toString());
  }
  function addLink(e) {
    e.preventDefault();
    api('/content-links', { method: 'POST', body: Object.assign({}, form, { roomId: '' }) })
      .then(function () { setForm({ title: '', url: '', merchant: '', priceText: '' }); load(); addToast && addToast('Link added to your room', 'success'); })
      .catch(function (er) { addToast && addToast(er.message, 'error'); });
  }
  function patch(id, body) { api('/content-links/' + id, { method: 'PATCH', body: body }).then(load).catch(function () {}); }

  // ?join=<creatorId>: a fan arriving from a creator's "become an affiliate" link
  var joinCreator = new URLSearchParams(window.location.search).get('join');
  var [joinResult, setJoinResult] = useState(null);
  function joinCreatorProgram() {
    api('/affiliates/join', { method: 'POST', body: { scope: 'creator', creatorId: joinCreator } })
      .then(function (r) { setJoinResult(r.affiliate); load(); }).catch(function (e) { addToast && addToast(e.message, 'error'); });
  }

  if (!me) return <div style={ui.page}><div style={ui.sub}>Loading…</div></div>;
  var t = me.totals;
  var platformAcct = me.accounts.filter(function (a) { return a.scope === 'platform'; })[0];
  var creatorAccts = me.accounts.filter(function (a) { return a.scope === 'creator'; });
  var prog = me.myProgram;

  return (
    <div style={ui.page} data-testid="affiliates-tab">
      <div>
        <h1 style={ui.h1}>Affiliates</h1>
        <p style={ui.sub}>Three ways to earn by sharing: bring creators to SeeWhy LIVE, promote creators you love, and pin product links to your own shows.</p>
      </div>

      {joinCreator && (
        <div style={Object.assign({}, ui.card, { borderColor: 'var(--gold)' })}>
          <h2 style={ui.h2}>Join this creator's affiliate program</h2>
          {joinResult
            ? <div><div style={ui.note}>Your link. Anyone who buys through it within the window earns you the creator's rate.</div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><input readOnly style={ui.input} value={joinResult.link} /><button style={ui.btn} onClick={function () { copy(joinResult.link, addToast); }}>Copy</button></div></div>
            : <button style={ui.btn} onClick={joinCreatorProgram}>Get my link</button>}
        </div>
      )}

      <div style={ui.grid(140)}>
        {[['On hold', t.pendingCents, 'Held ' + t.holdDays + ' days for refunds'], ['Ready to pay', t.approvedCents, 'Paid out at ' + money(t.minPayoutCents) + '+'], ['Paid to you', t.paidCents, t.sales + ' sales'], ['Reversed', t.reversedCents, 'Refunded sales']].map(function (s) {
          return <div key={s[0]} style={ui.card}><div style={ui.label}>{s[0].toUpperCase()}</div><div style={ui.stat}>{money(s[1])}</div><div style={ui.note}>{s[2]}</div></div>;
        })}
      </div>
      {!me.payoutReady && <div style={ui.note}>To get paid, connect your payout account in Settings → Payouts.</div>}

      <div style={ui.card} data-testid="aff-platform">
        <h2 style={ui.h2}>1. Platform affiliate: bring creators</h2>
        <p style={ui.note}>Earn <b>{me.platform.ratePct}%</b> of every plan payment from creators you bring to SeeWhy LIVE, for their first <b>{me.platform.months} months</b>.</p>
        {platformAcct || platformLink
          ? <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input readOnly style={ui.input} value={platformLink || (window.location.origin + '/?aff=' + platformAcct.code)} />
              <button style={ui.btn} onClick={function () { copy(platformLink || (window.location.origin + '/?aff=' + platformAcct.code), addToast); }}>Copy link</button>
            </div>
          : <button style={Object.assign({}, ui.btn, { marginTop: 8 })} onClick={joinPlatform} data-testid="join-platform">Get my affiliate link</button>}
      </div>

      <div style={ui.card} data-testid="aff-creator">
        <h2 style={ui.h2}>2. Creator affiliate program: let fans promote you</h2>
        <p style={ui.note}>Fans and promoters share your link. When someone they send buys from you (PPV, gifts, tips), they earn the rate you set. It comes out of your 90%; the platform's 10% doesn't change. You only pay on real sales.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 10 }}>
          <label style={{ flex: '0 0 160px' }}><span style={ui.label}>COMMISSION ({rate}%)</span>
            <input type="range" min="5" max="30" step="1" value={rate} onChange={function (e) { setRate(e.target.value); }} style={{ width: '100%' }} aria-label="Commission percent" /></label>
          <label style={{ flex: '1 1 260px' }}><span style={ui.label}>TERMS (OPTIONAL)</span>
            <input style={ui.input} value={terms} maxLength={500} onChange={function (e) { setTerms(e.target.value); }} placeholder="e.g. No spam, no paid ads on my name" /></label>
          <button style={ui.btn} onClick={function () { saveProgram(true); }} data-testid="save-program">{prog.program ? 'Save' : 'Open my program'}</button>
          {prog.program && prog.program.active && <button style={ui.ghost} onClick={function () { saveProgram(false); }}>Pause</button>}
        </div>
        {prog.program && (
          <div style={Object.assign({}, ui.grid(150), { marginTop: 12 })}>
            <div><div style={ui.label}>AFFILIATES</div><div style={ui.stat}>{prog.affiliates}</div></div>
            <div><div style={ui.label}>SALES DRIVEN</div><div style={ui.stat}>{money(prog.salesCents)}</div></div>
            <div><div style={ui.label}>COMMISSION PAID</div><div style={ui.stat}>{money(prog.commissionCents)}</div></div>
          </div>
        )}
        {prog.program && prog.program.active && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {myLink ? <><input readOnly style={ui.input} value={myLink} /><button style={ui.btn} onClick={function () { copy(myLink, addToast); }}>Copy</button></>
              : <button style={ui.ghost} onClick={myProgramLink}>Get the "become my affiliate" link</button>}
          </div>
        )}
        {creatorAccts.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={ui.label}>PROGRAMS YOU PROMOTE</div>
            {creatorAccts.map(function (a) {
              var link = window.location.origin + '/?aff=' + a.code;
              return <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}>
                <span style={{ fontWeight: 600 }}>{a.program ? a.program.ratePct + '%' : ''}</span>
                <span style={{ flex: 1, fontSize: 12, color: 'var(--muted)' }}>{link}</span>
                <button style={Object.assign({}, ui.ghost, { minHeight: 36, padding: '6px 10px' })} onClick={function () { copy(link, addToast); }}>Copy</button>
              </div>;
            })}
          </div>
        )}
      </div>

      <div style={ui.card} data-testid="aff-content">
        <h2 style={ui.h2}>3. Content affiliate links: shop your show</h2>
        <p style={ui.note}>Pin your own affiliate or product links (gear, merch, sponsors) to your room and replays. Viewers see them as a "Shop" shelf. The merchant pays you directly; we count the clicks. Links are always labelled as affiliate links.</p>
        <form onSubmit={addLink} style={Object.assign({}, ui.grid(180), { marginTop: 10, alignItems: 'end' })}>
          <label><span style={ui.label}>TITLE</span><input required style={ui.input} value={form.title} onChange={function (e) { setForm(Object.assign({}, form, { title: e.target.value })); }} placeholder="My streaming mic" /></label>
          <label><span style={ui.label}>LINK (HTTPS)</span><input required type="url" style={ui.input} value={form.url} onChange={function (e) { setForm(Object.assign({}, form, { url: e.target.value })); }} placeholder="https://" /></label>
          <label><span style={ui.label}>STORE</span><input style={ui.input} value={form.merchant} onChange={function (e) { setForm(Object.assign({}, form, { merchant: e.target.value })); }} placeholder="Amazon" /></label>
          <label><span style={ui.label}>PRICE</span><input style={ui.input} value={form.priceText} onChange={function (e) { setForm(Object.assign({}, form, { priceText: e.target.value })); }} placeholder="$129" /></label>
          <button type="submit" style={ui.btn} data-testid="add-link">Add link</button>
        </form>
        {links.length > 0 && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {links.map(function (l) {
              return <div key={l.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.1)', opacity: l.active ? 1 : .55 }}>
                <span style={{ fontWeight: 700 }}>{l.pinned ? '📌 ' : ''}{l.title}</span>
                <span style={ui.note}>{l.merchant} {l.priceText}</span>
                <span style={Object.assign({}, ui.note, { marginLeft: 'auto' })}>{l.clicks} clicks</span>
                <button style={Object.assign({}, ui.ghost, { minHeight: 34, padding: '4px 10px' })} onClick={function () { patch(l.id, { pinned: !l.pinned }); }}>{l.pinned ? 'Unpin' : 'Pin'}</button>
                <button style={Object.assign({}, ui.ghost, { minHeight: 34, padding: '4px 10px' })} onClick={function () { patch(l.id, { active: !l.active }); }}>{l.active ? 'Hide' : 'Show'}</button>
              </div>;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
