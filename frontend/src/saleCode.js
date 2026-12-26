// "Have a code?" on the replay and song sale pages: a creator's discount code
// (server: POST <base>/quote, lib/fanCodes.js). Shows the lower price on the
// Buy button and sends the code with checkout. A link can carry ?code=FRIDAY20.

function dollars(c) { return '$' + (c / 100).toFixed(2); }

// opts: { base, buy (button), label(priceText) }. Returns { code(), setPrice(cents) }.
export function attachCode(opts) {
  var buy = opts.buy;
  var applied = null;
  var fullCents = 0;
  var wrap = document.createElement('div');
  wrap.className = 'code';
  wrap.setAttribute('data-testid', 'sale-code');
  wrap.innerHTML =
    '<button type="button" class="code-open" data-testid="sale-code-open">Have a code?</button>' +
    '<form class="code-form" hidden data-testid="sale-code-form">' +
    '<label class="code-label" for="sale-code-input">Discount code</label>' +
    '<div class="code-row"><input id="sale-code-input" data-testid="sale-code-input" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="e.g. FRIDAY20">' +
    '<button type="submit" data-testid="sale-code-apply">Apply</button></div>' +
    '<div class="code-msg" role="status" data-testid="sale-code-msg"></div></form>';
  wrap.hidden = true; // shown once a price is set (not for free or already-bought pages)
  buy.insertAdjacentElement('afterend', wrap);
  var open = wrap.querySelector('.code-open');
  var form = wrap.querySelector('.code-form');
  var input = wrap.querySelector('input');
  var msg = wrap.querySelector('.code-msg');
  var css = document.createElement('style');
  css.textContent = '.code{margin-top:10px;font-size:14px}.code-open{background:none;border:0;color:inherit;opacity:.8;text-decoration:underline;cursor:pointer;min-height:44px;padding:0;font:inherit}' +
    '.code-label{display:block;font-size:13px;opacity:.75;margin-bottom:4px}.code-row{display:flex;gap:8px}.code-row input{flex:1;min-width:0;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(127,127,127,.4);font:inherit;text-transform:uppercase;background:transparent;color:inherit}' +
    '.code-row button{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;font:inherit;cursor:pointer}.code-msg{min-height:20px;margin-top:6px;font-size:13px}' +
    '.was{text-decoration:line-through;opacity:.65;margin-left:6px;font-weight:400}';
  document.head.appendChild(css);

  function paint() {
    if (!fullCents) return;
    buy.innerHTML = '';
    buy.appendChild(document.createTextNode(opts.label(dollars(applied ? applied.priceCents : fullCents))));
    if (applied) { var s = document.createElement('span'); s.className = 'was'; s.textContent = dollars(fullCents); buy.appendChild(s); }
  }
  function apply(code) {
    code = String(code || '').trim();
    if (!code) { applied = null; msg.textContent = ''; paint(); return; }
    msg.textContent = 'Checking…';
    fetch(opts.base + '/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code }) })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'That code doesn’t work.'); return j; }); })
      .then(function(j) { applied = j; msg.textContent = '✓ ' + j.code + ': ' + j.percentOff + '% off'; paint(); })
      .catch(function(e) { applied = null; msg.textContent = e.message; paint(); });
  }
  open.addEventListener('click', function() { open.hidden = true; form.hidden = false; input.focus(); });
  form.addEventListener('submit', function(e) { e.preventDefault(); apply(input.value); });
  var fromLink = new URLSearchParams(window.location.search).get('code');
  return {
    code: function() { return applied ? applied.code : null; },
    setPrice: function(cents) {
      fullCents = cents; wrap.hidden = false; paint();
      if (fromLink && !applied) { open.hidden = true; form.hidden = false; input.value = fromLink.slice(0, 24); apply(fromLink); fromLink = null; }
    },
    hide: function() { wrap.hidden = true; }
  };
}

// "More from <creator>" after a purchase: plain links to their other sales.
// Only https links on this site are shown.
export function showMore(after, creatorName, items) {
  items = (items || []).filter(function(x) { return x && /^\/(song|replay)\.html\?id=[A-Za-z0-9_-]{12}$/.test(String(x.url || '').replace(/^https?:\/\/[^/]+/, '')); });
  if (!items.length || !after) return;
  var box = document.createElement('div');
  box.className = 'card more';
  box.setAttribute('data-testid', 'sale-more');
  var h = document.createElement('strong');
  h.textContent = 'More from ' + (creatorName || 'this creator');
  box.appendChild(h);
  items.forEach(function(x) {
    var a = document.createElement('a');
    a.href = String(x.url).replace(/^https?:\/\/[^/]+/, '');
    a.className = 'more-item';
    var t = document.createElement('span'); t.textContent = x.title;
    var p = document.createElement('span'); p.className = 'more-price'; p.textContent = x.priceCents ? dollars(x.priceCents) : 'Free';
    a.appendChild(t); a.appendChild(p);
    box.appendChild(a);
  });
  var css = document.createElement('style');
  css.textContent = '.more{display:flex;flex-direction:column;gap:6px;margin-top:12px}.more-item{display:flex;justify-content:space-between;gap:10px;align-items:center;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(127,127,127,.3);color:inherit;text-decoration:none}.more-item span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.more-price{opacity:.75;flex:0 0 auto}';
  document.head.appendChild(css);
  after.insertAdjacentElement('afterend', box);
}
