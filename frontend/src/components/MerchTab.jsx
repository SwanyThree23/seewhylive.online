import React, { useState, useEffect, useRef } from 'react';

var GOLD   = 'var(--gold)';
var GOLD_H = 'var(--gold-hi)';
var BURG   = '#800020';
var BURG_H = '#C01838';
var TEAL   = 'var(--gold)';
var TEAL_H = 'var(--gold)';
var LIME   = '#B4E628';
var PURP_H = 'var(--gold)';
var AMBER  = '#F59E0B';
var ORANGE = '#D4854A';
var MUTED  = 'var(--muted)';
var TEXT   = 'var(--text)';
var TEXT_M = 'var(--muted)';
var BG0    = 'var(--bg)';
var BG1    = 'var(--bg)';
var FAINT  = 'var(--surf)';
var BORDER = 'rgba(var(--ink-rgb),.07)';
var GLASS  = 'rgba(var(--bg-rgb),.75)';
var fD = "'Bebas Neue',sans-serif";
var fU = "'Barlow Condensed',sans-serif";
var fM = "'DM Mono',monospace";

var fmtN = function(n) { n = n || 0; if (n >= 1000000) return (n/1000000).toFixed(1)+'M'; if (n >= 1000) return (n/1000).toFixed(1)+'k'; return ''+n; };

var CREATOR = 0.90;

var MERCH_ITEMS = [
  {id:'m1', name:'Washington Classic Hoodie', price:65, stock:12, emoji:'🧥', color:'#C01838', limited:true, sold:0, cat:'apparel'},
  {id:'m2', name:'Domino OG Snapback', price:45, stock:24, emoji:'🧢', color:'var(--gold-hi)', limited:false, sold:0, cat:'apparel'},
  {id:'m3', name:'SeeWhy LIVE Creator Mug', price:25, stock:50, emoji:'☕', color:'#800020', limited:false, sold:0, cat:'accessories'},
  {id:'m4', name:'Techmunity Tee — Black', price:35, stock:6, emoji:'👕', color:'var(--gold-ink)', limited:true, sold:0, cat:'apparel'},
  {id:'m5', name:'Washington Classic 2026 Tee', price:40, stock:20, emoji:'🏆', color:'#FFD700', limited:true, sold:0, cat:'apparel'},
  {id:'m6', name:'Cali Bones Domino Set (Premium)', price:120, stock:5, emoji:'🎲', color:'var(--gold-hi)', limited:true, sold:0, cat:'collectibles'},
  {id:'m7', name:"VibeN'Bones Phone Case", price:30, stock:35, emoji:'📱', color:'#B4E628', limited:false, sold:0, cat:'accessories'},
  {id:'m8', name:'Signed Poster', price:80, stock:3, emoji:'🖼', color:'#D4854A', limited:true, sold:0, cat:'collectibles'},
];

export default function MerchTab({ addToast, isLive, socket, roomId, username }) {
  var [items, setItems] = useState(MERCH_ITEMS);
  var [dropped, setDropped] = useState(null);
  var [cart, setCart] = useState([]);
  var [section, setSection] = useState('shop');
  var [dropCountdown, setDropCountdown] = useState(null);
  var [filterCat, setFilterCat] = useState('all');
  var cdRef              = useRef(null);
  var dropCountdownRef   = useRef(null);

  useEffect(function() {
    return function() { clearInterval(cdRef.current); };
  }, []);

  useEffect(function() {
    if (!username) return;
    fetch('/api/merch/items?creator=' + encodeURIComponent(username))
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && Array.isArray(d.items) && d.items.length > 0) {
          setItems(d.items);
        }
      })
      .catch(function() {});
  }, [username]);

  var cartTotal = cart.reduce(function(s, ci) { return s + ci.price * ci.qty; }, 0);
  var cartCreator = Math.floor(cartTotal * 90) / 100;
  var cartPlatform = Math.floor(cartTotal * 10) / 100;
  var totalSold = items.reduce(function(s, it) { return s + it.sold; }, 0);
  var creatorEarned = Math.floor(totalSold * 45 * 90) / 100;

  var addToCart = function(item) {
    if (item.stock <= 0) {
      addToast('❌ Sold out!', 'error');
      return;
    }
    setItems(function(prev) {
      return prev.map(function(it) {
        if (it.id !== item.id) return it;
        return Object.assign({}, it, {stock: it.stock - 1, sold: it.sold + 1});
      });
    });
    setCart(function(prev) {
      var found = false;
      var next = prev.map(function(ci) {
        if (ci.id !== item.id) return ci;
        found = true;
        return Object.assign({}, ci, {qty: ci.qty + 1});
      });
      if (!found) {
        next = prev.concat([{id: item.id, name: item.name, price: item.price, emoji: item.emoji, color: item.color, qty: 1}]);
      }
      return next;
    });
    addToast(item.emoji + ' ' + item.name + ' added to cart!', 'success');
    if (isLive) {
      addToast('📢 Merch drop live: ' + item.name, 'info');
    }
  }

  var initiateDrop = function(item) {
    setDropped(item);
    dropCountdownRef.current = 30;
    setDropCountdown(30);
    clearInterval(cdRef.current);
    addToast('⚡ LIMITED DROP: ' + item.name + ' — 30s only!', 'error');
    cdRef.current = setInterval(function() {
      dropCountdownRef.current -= 1;
      setDropCountdown(dropCountdownRef.current);
      if (dropCountdownRef.current <= 0) {
        clearInterval(cdRef.current);
        setDropped(null);
        setDropCountdown(null);
        dropCountdownRef.current = null;
      }
    }, 1000);
  }

  var endDrop = function() {
    clearInterval(cdRef.current);
    setDropped(null);
    setDropCountdown(null);
  }

  var placeOrder = function() {
    var totalCents = Math.floor(cartTotal * 100);
    var earned = cartCreator;
    if (socket && roomId && totalCents > 0) {
      var itemName = cart.length === 1 ? cart[0].name : cart.length + ' items';
      socket.emit('merch-order', { roomId: roomId, itemName: itemName, priceCents: totalCents });
    }
    setCart([]);
    addToast('🛒 Opening payment — creator gets $' + earned.toFixed(2) + ' once it goes through', 'info');
  }

  var cats = ['all', 'apparel', 'accessories', 'collectibles'];
  var filteredItems = filterCat === 'all' ? items : items.filter(function(it) { return it.cat === filterCat; });
  var limitedItems = items.filter(function(it) { return it.limited; });

  var tabStyle = function(active) {
    return {
      flex: 1,
      padding: '8px 4px',
      background: active ? BURG : 'transparent',
      border: 'none',
      borderBottom: active ? '2px solid ' + BURG_H : '2px solid transparent',
      color: active ? TEXT : TEXT_M,
      fontFamily: fU,
      fontWeight: 700,
      fontSize: 11,
      letterSpacing: 0.8,
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      textAlign: 'center'
    };
  };

  var catBtnStyle = function(active) {
    return {
      padding: '4px 10px',
      background: active ? 'color-mix(in srgb,' + BURG + ' 20%,transparent)' : 'transparent',
      border: '1px solid ' + (active ? BURG_H : BORDER),
      color: active ? GOLD_H : TEXT_M,
      borderRadius: 5,
      fontSize: 10,
      fontFamily: fU,
      fontWeight: 700,
      cursor: 'pointer',
      letterSpacing: 0.5,
      textTransform: 'capitalize'
    };
  };

  return (
    React.createElement('div', {style:{display:'flex', flexDirection:'column', height:'100%', overflow:'hidden', background:BG0, color:TEXT}},

      /* LIVE DROP BANNER */
      dropped && dropCountdown
        ? React.createElement('div', {style:{
            flexShrink:0,
            background:'linear-gradient(90deg, '+BURG+', #3D000E)',
            borderBottom:'1px solid '+'color-mix(in srgb,' + BURG_H + ' 40%,transparent)',
            padding:'8px 14px',
            display:'flex', alignItems:'center', gap:10
          }},
            React.createElement('div', {style:{fontSize:22, flexShrink:0}}, dropped.emoji),
            React.createElement('div', {style:{flex:1, minWidth:0}},
              React.createElement('div', {style:{fontSize:11, color:TEXT, fontFamily:fU, fontWeight:700, letterSpacing:0.5}}, dropped.name),
              React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, 'LIMITED DROP ACTIVE')
            ),
            React.createElement('div', {style:{
              fontSize:22, fontFamily:fD, color:BURG_H,
              minWidth:30, textAlign:'center', letterSpacing:1
            }}, dropCountdown),
            React.createElement('button', {
              onClick: function() { addToCart(dropped); },
              style:{
                background:GOLD_H, border:'none', color:'var(--on-gold)',
                borderRadius:6, padding:'5px 12px',
                fontSize:11, fontFamily:fU, fontWeight:700,
                cursor:'pointer', letterSpacing:0.5, flexShrink:0
              }
            }, 'BUY NOW')
          )
        : null,

      /* TAB BAR */
      React.createElement('div', {style:{display:'flex', background:BG1, borderBottom:'1px solid '+BORDER, flexShrink:0}},
        React.createElement('button', {style:tabStyle(section==='shop'), onClick:function(){setSection('shop');}}, 'SHOP'),
        React.createElement('button', {style:tabStyle(section==='drops'), onClick:function(){setSection('drops');}}, 'DROPS'),
        React.createElement('button', {
          style:tabStyle(section==='cart'),
          onClick:function(){setSection('cart');}
        },
          'CART' + (cart.length > 0 ? ' (' + cart.length + ')' : '')
        )
      ),

      /* SCROLLABLE BODY */
      React.createElement('div', {style:{flex:1, overflowY:'auto', padding:12, display:'flex', flexDirection:'column', gap:8}},

        /* ===== SHOP SECTION ===== */
        section === 'shop'
          ? React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:8}},

              /* Stats card */
              React.createElement('div', {style:{background:FAINT, border:'1px solid '+BORDER, borderRadius:8, padding:'10px 12px', display:'flex', gap:0}},
                React.createElement('div', {style:{flex:1, textAlign:'center', borderRight:'1px solid '+BORDER}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:TEXT, letterSpacing:1}}, items.length),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'ITEMS')
                ),
                React.createElement('div', {style:{flex:1, textAlign:'center', borderRight:'1px solid '+BORDER}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:'var(--gold-ink)', letterSpacing:1}}, fmtN(totalSold)),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'TOTAL SOLD')
                ),
                React.createElement('div', {style:{flex:1, textAlign:'center'}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:LIME, letterSpacing:1}}, '$' + fmtN(creatorEarned)),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'CREATOR (90%)')
                )
              ),

              /* Category filter */
              React.createElement('div', {style:{display:'flex', gap:6, flexWrap:'wrap'}},
                cats.map(function(c) {
                  return React.createElement('button', {
                    key: c,
                    style: catBtnStyle(filterCat === c),
                    onClick: function() { setFilterCat(c); }
                  }, c);
                })
              ),

              /* Empty state */
              filteredItems.length === 0 && React.createElement('div', {
                style: { background: 'rgba(var(--surf-rgb),.7)', border: '1px dashed rgba(var(--gold-rgb),.15)', borderRadius: 10, padding: '28px 16px', textAlign: 'center' }
              },
                React.createElement('div', { style: { fontSize: 28, marginBottom: 6 } }, '👕'),
                React.createElement('div', { style: { fontFamily: fM, fontSize: 9, color: MUTED } }, 'No merch items yet')
              ),

              /* Item cards */
              filteredItems.map(function(item) {
                var maxSold = 200;
                var soldPct = Math.min(100, Math.floor((item.sold / maxSold) * 100));
                var soldOut = item.stock <= 0;
                return React.createElement('div', {
                  key: item.id,
                  style:{
                    background:FAINT,
                    border:'1px solid ' + (soldOut ? BORDER : 'color-mix(in srgb,' + item.color + ' 20%,transparent)'),
                    borderRadius:10,
                    padding:'10px 12px',
                    opacity: soldOut ? 0.6 : 1
                  }
                },
                  React.createElement('div', {style:{display:'flex', alignItems:'flex-start', gap:10}},
                    /* Emoji icon */
                    React.createElement('div', {style:{
                      width:40, height:40, borderRadius:8, flexShrink:0,
                      background: 'color-mix(in srgb,' + item.color + ' 13%,transparent)',
                      border:'1px solid ' + 'color-mix(in srgb,' + item.color + ' 33%,transparent)',
                      display:'flex', alignItems:'center', justifyContent:'center',
                      fontSize:20
                    }}, item.emoji),

                    /* Info */
                    React.createElement('div', {style:{flex:1, minWidth:0}},
                      React.createElement('div', {style:{display:'flex', alignItems:'center', gap:5, marginBottom:2}},
                        React.createElement('span', {style:{fontSize:12, color:TEXT, fontFamily:fU, fontWeight:700}}, item.name),
                        item.limited
                          ? React.createElement('span', {style:{
                              fontSize:8, color:BURG_H, fontFamily:fM, fontWeight:700,
                              background:'color-mix(in srgb,' + BURG + ' 20%,transparent)', border:'1px solid '+'color-mix(in srgb,' + BURG + ' 40%,transparent)',
                              borderRadius:3, padding:'1px 4px', letterSpacing:0.5
                            }}, 'LIMITED')
                          : null
                      ),
                      React.createElement('div', {style:{fontSize:13, color:GOLD_H, fontFamily:fD, letterSpacing:1, marginBottom:4}},
                        '$' + item.price
                      ),
                      /* Sold progress bar */
                      React.createElement('div', {style:{marginBottom:3}},
                        React.createElement('div', {style:{display:'flex', justifyContent:'space-between', marginBottom:2}},
                          React.createElement('span', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, fmtN(item.sold) + ' sold'),
                          React.createElement('span', {style:{fontSize:9, color:item.stock <= 5 ? BURG_H : TEXT_M, fontFamily:fM}},
                            item.stock > 0 ? item.stock + ' left' : 'SOLD OUT'
                          )
                        ),
                        React.createElement('div', {style:{height:3, background:BG0, borderRadius:2, overflow:'hidden'}},
                          React.createElement('div', {style:{
                            height:'100%',
                            width: soldPct + '%',
                            background: item.color,
                            borderRadius:2
                          }})
                        )
                      )
                    ),

                    /* Buttons */
                    React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:4, flexShrink:0}},
                      React.createElement('button', {
                        onClick: function() { addToCart(item); },
                        disabled: soldOut,
                        style:{
                          background: soldOut ? FAINT : 'color-mix(in srgb,' + item.color + ' 13%,transparent)',
                          border:'1px solid ' + (soldOut ? BORDER : 'color-mix(in srgb,' + item.color + ' 53%,transparent)'),
                          color: soldOut ? MUTED : item.color,
                          borderRadius:5, padding:'4px 10px',
                          fontSize:10, fontFamily:fU, fontWeight:700,
                          cursor: soldOut ? 'not-allowed' : 'pointer',
                          letterSpacing:0.5, whiteSpace:'nowrap'
                        }
                      }, soldOut ? 'SOLD OUT' : '+ ADD'),
                      isLive && item.stock > 0
                        ? React.createElement('button', {
                            onClick: function() { initiateDrop(item); },
                            style:{
                              background:'color-mix(in srgb,' + BURG + ' 13%,transparent)', border:'1px solid '+'color-mix(in srgb,' + BURG_H + ' 40%,transparent)',
                              color:BURG_H, borderRadius:5, padding:'4px 10px',
                              fontSize:10, fontFamily:fU, fontWeight:700,
                              cursor:'pointer', letterSpacing:0.5
                            }
                          }, '⚡ DROP')
                        : null
                    )
                  )
                );
              })
            )
          : null,

        /* ===== DROPS SECTION ===== */
        section === 'drops'
          ? React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:8}},

              /* Explanation card */
              React.createElement('div', {style:{background:'color-mix(in srgb,' + BURG + ' 13%,transparent)', border:'1px solid '+'color-mix(in srgb,' + BURG + ' 33%,transparent)', borderRadius:8, padding:'10px 12px'}},
                React.createElement('div', {style:{fontSize:12, color:BURG_H, fontFamily:fU, fontWeight:700, letterSpacing:0.5, marginBottom:4}},
                  '⚡ LIVE DROP WINDOWS'
                ),
                React.createElement('p', {style:{fontSize:11, color:TEXT_M, fontFamily:fU, margin:0, lineHeight:1.5}},
                  'Trigger a 30-second exclusive drop window during your stream. Viewers see a live banner countdown and can buy directly. Limited stock creates urgency. Drops only available while streaming.'
                )
              ),

              /* Warning if not live */
              !isLive
                ? React.createElement('div', {style:{background:'color-mix(in srgb,' + AMBER + ' 13%,transparent)', border:'1px solid '+'color-mix(in srgb,' + AMBER + ' 33%,transparent)', borderRadius:8, padding:'10px 12px', display:'flex', alignItems:'center', gap:8}},
                    React.createElement('span', {style:{fontSize:16}}, '⚠️'),
                    React.createElement('span', {style:{fontSize:11, color:AMBER, fontFamily:fU, fontWeight:700}}, 'Go LIVE to trigger drops')
                  )
                : null,

              /* Limited items list */
              limitedItems.map(function(item) {
                var isActive = dropped && dropped.id === item.id;
                var soldOut = item.stock <= 0;
                return React.createElement('div', {
                  key: item.id,
                  style:{
                    background:FAINT,
                    border:'1px solid ' + (isActive ? BURG_H : 'color-mix(in srgb,' + item.color + ' 20%,transparent)'),
                    borderRadius:10, padding:'10px 12px',
                    display:'flex', alignItems:'center', gap:10
                  }
                },
                  React.createElement('div', {style:{fontSize:24, flexShrink:0}}, item.emoji),
                  React.createElement('div', {style:{flex:1, minWidth:0}},
                    React.createElement('div', {style:{fontSize:12, color:TEXT, fontFamily:fU, fontWeight:700, marginBottom:2}}, item.name),
                    React.createElement('div', {style:{display:'flex', gap:10}},
                      React.createElement('span', {style:{fontSize:11, color:GOLD_H, fontFamily:fD, letterSpacing:0.5}}, '$' + item.price),
                      React.createElement('span', {style:{fontSize:10, color: item.stock <= 3 ? BURG_H : TEXT_M, fontFamily:fM}},
                        item.stock > 0 ? item.stock + ' left' : 'SOLD OUT'
                      )
                    )
                  ),
                  isActive
                    ? React.createElement('div', {style:{display:'flex', alignItems:'center', gap:8, flexShrink:0}},
                        React.createElement('div', {style:{fontSize:16, fontFamily:fD, color:BURG_H}}, dropCountdown + 's'),
                        React.createElement('button', {
                          onClick: endDrop,
                          style:{
                            background:'color-mix(in srgb,'+MUTED+' 20%,transparent)', border:'1px solid '+MUTED,
                            color:TEXT_M, borderRadius:5, padding:'4px 8px',
                            fontSize:10, fontFamily:fU, fontWeight:700,
                            cursor:'pointer'
                          }
                        }, 'END DROP')
                      )
                    : React.createElement('button', {
                        onClick: function() { if (isLive && !soldOut) initiateDrop(item); },
                        disabled: !isLive || soldOut,
                        style:{
                          background: (!isLive || soldOut) ? FAINT : 'color-mix(in srgb,' + BURG + ' 20%,transparent)',
                          border:'1px solid ' + ((!isLive || soldOut) ? BORDER : 'color-mix(in srgb,' + BURG_H + ' 40%,transparent)'),
                          color: (!isLive || soldOut) ? MUTED : BURG_H,
                          borderRadius:5, padding:'4px 10px',
                          fontSize:10, fontFamily:fU, fontWeight:700,
                          cursor: (!isLive || soldOut) ? 'not-allowed' : 'pointer',
                          letterSpacing:0.5, flexShrink:0
                        }
                      }, soldOut ? 'SOLD OUT' : '⚡ DROP NOW')
                );
              })
            )
          : null,

        /* ===== CART SECTION ===== */
        section === 'cart'
          ? React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:8}},

              cart.length === 0
                ? React.createElement('div', {style:{
                    background:FAINT, border:'1px solid '+BORDER, borderRadius:10,
                    padding:'32px 16px', textAlign:'center'
                  }},
                    React.createElement('div', {style:{fontSize:32, marginBottom:8}}, '🛒'),
                    React.createElement('div', {style:{fontSize:13, color:TEXT_M, fontFamily:fU, letterSpacing:0.5}},
                      'Cart is empty. Add some merch!'
                    )
                  )
                : React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:8}},

                    /* Cart items */
                    cart.map(function(ci) {
                      return React.createElement('div', {
                        key: ci.id,
                        style:{
                          background:FAINT, border:'1px solid '+BORDER, borderRadius:10,
                          padding:'10px 12px', display:'flex', alignItems:'center', gap:10
                        }
                      },
                        React.createElement('div', {style:{fontSize:22, flexShrink:0}}, ci.emoji),
                        React.createElement('div', {style:{flex:1, minWidth:0}},
                          React.createElement('div', {style:{fontSize:12, color:TEXT, fontFamily:fU, fontWeight:700, marginBottom:2}}, ci.name),
                          React.createElement('div', {style:{fontSize:10, color:TEXT_M, fontFamily:fM}},
                            'x' + ci.qty + '  ·  $' + ci.price + ' ea'
                          )
                        ),
                        React.createElement('div', {style:{fontSize:14, color:GOLD_H, fontFamily:fD, letterSpacing:0.5, flexShrink:0}},
                          '$' + (ci.price * ci.qty)
                        ),
                        React.createElement('button', {
                          onClick: function() {
                            setCart(function(prev) {
                              return prev.filter(function(x) { return x.id !== ci.id; });
                            });
                          },
                          style:{
                            background:'transparent', border:'none', color:MUTED,
                            cursor:'pointer', fontSize:14, padding:'0 4px', flexShrink:0
                          }
                        }, '✕')
                      );
                    }),

                    /* Order summary */
                    React.createElement('div', {style:{background:FAINT, border:'1px solid '+'color-mix(in srgb,'+GOLD+' 20%,transparent)', borderRadius:10, padding:'12px 14px'}},
                      React.createElement('div', {style:{fontSize:11, color:'var(--gold-ink)', fontFamily:fU, fontWeight:700, letterSpacing:0.8, marginBottom:8}}, 'ORDER SUMMARY'),
                      React.createElement('div', {style:{display:'flex', justifyContent:'space-between', marginBottom:5}},
                        React.createElement('span', {style:{fontSize:11, color:TEXT_M, fontFamily:fU}}, 'Total'),
                        React.createElement('span', {style:{fontSize:13, color:TEXT, fontFamily:fD, letterSpacing:0.5}}, '$' + cartTotal.toFixed(2))
                      ),
                      React.createElement('div', {style:{display:'flex', justifyContent:'space-between', marginBottom:5}},
                        React.createElement('span', {style:{fontSize:11, color:LIME, fontFamily:fU}}, 'Creator (90%)'),
                        React.createElement('span', {style:{fontSize:11, color:LIME, fontFamily:fM}}, '$' + cartCreator.toFixed(2))
                      ),
                      React.createElement('div', {style:{display:'flex', justifyContent:'space-between', marginBottom:10}},
                        React.createElement('span', {style:{fontSize:11, color:TEXT_M, fontFamily:fU}}, 'Platform (10%)'),
                        React.createElement('span', {style:{fontSize:11, color:TEXT_M, fontFamily:fM}}, '$' + cartPlatform.toFixed(2))
                      ),
                      React.createElement('button', {
                        onClick: placeOrder,
                        style:{
                          width:'100%', padding:'10px 0',
                          background:'linear-gradient(90deg, '+BURG+', '+BURG_H+')',
                          border:'none', borderRadius:7,
                          color:TEXT, fontFamily:fD, fontSize:14,
                          fontWeight:700, letterSpacing:1.5, cursor:'pointer'
                        }
                      }, 'PLACE ORDER')
                    )
                  )
            )
          : null

      )
    )
  );
}
