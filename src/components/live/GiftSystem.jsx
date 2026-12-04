import { useState, useEffect, useRef } from "react";
import { toast } from 'sonner';
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
var C = {
  bg: "#0D0D0D",
  card: "#1A1A1A",
  burgundy: "#FF1564",
  gold: "#FFB800",
  volt: "#FFB800",
  white: "#FFF",
  gray: "#888",
  dim: "#444",
  purple: "#FF1564",
  cyan: "#00FF88",
  green: "#00FF88",
  fOrb: "'Orbitron',sans-serif",
  fRaj: "'Rajdhani',sans-serif",
  fMon: "'Share Tech Mono',monospace",
  fBeb: "'Bebas Neue',cursive"
};
var RARITY_STYLES = {
  common: {
    color: C.gray,
    border: "#555",
    label: "COMMON"
  },
  rare: {
    color: C.gold,
    border: "#FFB80044",
    label: "RARE"
  },
  epic: {
    color: C.burgundy,
    border: "#FF156444",
    label: "EPIC"
  },
  legendary: {
    color: C.gold,
    border: "#FFB80066",
    label: "LEGENDARY",
    shimmer: true
  }
};
var DEFAULT_GIFTS = [{
  id: "rose",
  name: "Rose",
  emoji: "🌹",
  price: 1,
  rarity: "common",
  times_sent: 0
}, {
  id: "heart",
  name: "Heart",
  emoji: "❤️",
  price: 5,
  rarity: "common",
  times_sent: 0
}, {
  id: "fire",
  name: "Fire",
  emoji: "🔥",
  price: 10,
  rarity: "rare",
  times_sent: 0
}, {
  id: "crown",
  name: "Crown",
  emoji: "👑",
  price: 50,
  rarity: "rare",
  times_sent: 0
}, {
  id: "rocket",
  name: "Rocket",
  emoji: "🚀",
  price: 100,
  rarity: "epic",
  times_sent: 0
}, {
  id: "unicorn",
  name: "Unicorn",
  emoji: "🦄",
  price: 200,
  rarity: "epic",
  times_sent: 0
}, {
  id: "diamond",
  name: "Diamond",
  emoji: "💎",
  price: 500,
  rarity: "legendary",
  times_sent: 0
}, {
  id: "galaxy",
  name: "Galaxy",
  emoji: "🌌",
  price: 1000,
  rarity: "legendary",
  times_sent: 0
}];

// Full-screen gift animation overlay
export function GiftAnimationOverlay({
  queue,
  onDone
}) {
  var [current, setCurrent] = useState(null);
  var [trainCount, setTrainCount] = useState(0);
  var trainRef = useRef(0);
  var trainTimer = useRef(null);
  useEffect(function () {
    if (queue.length > 0 && !current) {
      setCurrent(queue[0]);
      // gift train: increment counter, reset after 4s of quiet
      trainRef.current += 1;
      setTrainCount(trainRef.current);
      clearTimeout(trainTimer.current);
      trainTimer.current = setTimeout(function () {
        trainRef.current = 0;
        setTrainCount(0);
      }, 4000);
      var dur = queue[0].rarity === "legendary" ? 5000 : queue[0].rarity === "epic" ? 4000 : 3000;
      var t = setTimeout(function () {
        setCurrent(null);
        onDone();
      }, dur);
      return function () {
        return clearTimeout(t);
      };
    }
  }, [queue, current]);
  if (!current) return null;
  var rs = RARITY_STYLES[current.rarity] || RARITY_STYLES.common;
  var isLegendary = current.rarity === "legendary";
  var isEpic = current.rarity === "epic";
  return <div style={{
    position: "fixed",
    inset: 0,
    zIndex: 9998,
    background: isLegendary ? "rgba(0,0,0,0.92)" : isEpic ? "rgba(10,0,20,0.92)" : "rgba(0,0,0,0.85)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    animation: "fadeIn .3s ease-out"
  }}>
      {/* Gift train badge */}
      {trainCount >= 2 && <div style={{
      position: "absolute",
      top: 60,
      left: "50%",
      transform: "translateX(-50%)",
      background: "linear-gradient(135deg,#FF1564,#FFB800)",
      borderRadius: 20,
      padding: "6px 18px",
      fontFamily: C.fBeb,
      fontSize: 16,
      color: "#fff",
      letterSpacing: 2,
      boxShadow: "0 0 24px rgba(255,184,0,0.6)",
      animation: "coinSpin .4s ease-out"
    }}>
          🔥 GIFT TRAIN ×{trainCount}!
        </div>}
      {/* Particle burst for legendary */}
      {isLegendary && <div style={{
      position: "absolute",
      inset: 0,
      overflow: "hidden",
      pointerEvents: "none"
    }}>
          {[...Array(20)].map(function (_, i) {
        return <div key={i} style={{
          position: "absolute",
          left: Math.random() * 100 + "%",
          top: Math.random() * 100 + "%",
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: C.gold,
          animation: `giftFloat ${1 + Math.random() * 2}s ease-out forwards`,
          opacity: Math.random()
        }} />;
      })}
        </div>}
      <div style={{
      fontSize: isLegendary ? 120 : isEpic ? 90 : 70,
      filter: "drop-shadow(0 0 30px " + rs.color + ")",
      animation: "coinSpin .6s ease-out",
      marginBottom: 16
    }}>{current.emoji}</div>
      <div style={{
      fontFamily: C.fBeb,
      fontSize: 28,
      color: rs.color,
      letterSpacing: 3,
      textShadow: "0 0 20px " + rs.color
    }}>
        {rs.label} GIFT
      </div>
      <div style={{
      fontFamily: C.fBeb,
      fontSize: 22,
      color: C.white,
      marginTop: 8
    }}>
        {current.sender_name || "Anonymous"}
      </div>
      <div style={{
      fontFamily: C.fMon,
      fontSize: 12,
      color: C.dim,
      marginTop: 6
    }}>
        sent {current.name} · 💎{current.price}
      </div>
      {isLegendary && <div style={{
      marginTop: 16,
      padding: "6px 20px",
      background: "rgba(255,184,0,0.15)",
      border: "1px solid " + C.gold,
      borderRadius: 20,
      fontFamily: C.fOrb,
      fontSize: 10,
      color: C.gold,
      letterSpacing: 3
    }}>
          ⚡ LEGENDARY ⚡
        </div>}
    </div>;
}

// Gift leaderboard strip (host view)
export function GiftLeaderboard({
  roomId
}) {
  var {
    data: transactions = []
  } = useQuery({
    queryKey: ["gift-lb", roomId],
    queryFn: function () {
      return base44.entities.Transaction.filter({
        room_id: roomId
      });
    },
    refetchInterval: 10000,
    enabled: !!roomId
  });
  var leaders = Object.values(transactions.reduce(function (acc, t) {
    if (!acc[t.sender_id]) acc[t.sender_id] = {
      name: t.sender_name || t.sender_id,
      gems: 0
    };
    acc[t.sender_id].gems += (t.creator_payout || 0) + (t.platform_cut || 0);
    return acc;
  }, {})).sort(function (a, b) {
    return b.gems - a.gems;
  }).slice(0, 5);
  if (leaders.length === 0) return null;
  return <div style={{
    background: C.card,
    borderBottom: "1px solid " + C.gold + "33",
    padding: "6px 12px",
    display: "flex",
    gap: 10,
    overflowX: "auto"
  }}>
      <span style={{
      fontFamily: C.fOrb,
      fontSize: 11,
      color: C.gold,
      letterSpacing: 2,
      flexShrink: 0,
      alignSelf: "center"
    }}>🏆 TOP GIFTERS</span>
      {leaders.map(function (l, i) {
      return <div key={i} style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        flexShrink: 0,
        gap: 2
      }}>
          <div style={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          background: "linear-gradient(135deg," + C.burgundy + "," + C.gold + ")",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: C.fBeb,
          fontSize: 11,
          color: C.white
        }}>
            {(l.name || "?")[0].toUpperCase()}
          </div>
          <span style={{
          fontFamily: C.fMon,
          fontSize: 7,
          color: C.gold
        }}>💎{l.gems}</span>
        </div>;
    })}
    </div>;
}

// Gift tray (viewer-facing)
export function GiftTray({
  roomId,
  currentUser,
  hostId,
  onSend
}) {
  var [open, setOpen] = useState(false);
  var qc = useQueryClient();
  var {
    data: dbGifts = []
  } = useQuery({
    queryKey: ["animated-gifts"],
    queryFn: function () {
      return base44.entities.AnimatedGift.filter({
        is_active: true
      });
    }
  });
  var gifts = dbGifts.length > 0 ? dbGifts.map(function (g) {
    return {
      ...g,
      emoji: g.thumbnail_url || "🎁",
      price: g.price || 1
    };
  }) : DEFAULT_GIFTS;
  var sendMutation = useMutation({
    mutationFn: function (gift) {
      return Promise.all([base44.entities.Transaction.create({
        sender_id: currentUser && currentUser.id,
        sender_name: currentUser && currentUser.full_name || "Viewer",
        recipient_id: hostId,
        room_id: roomId,
        amount: Math.floor(gift.price * 0.1),
        platform_cut: Math.floor(gift.price * 0.01),
        creator_payout: Math.floor(gift.price * 0.09),
        transaction_type: "direct_support",
        status: "completed"
      }), base44.entities.TipAlert.create({
        creator_id: hostId,
        room_id: roomId,
        sender_id: currentUser && currentUser.id,
        sender_name: currentUser && currentUser.full_name || "Viewer",
        amount_usd: Math.floor(gift.price * 0.1),
        message: "Sent " + (gift.name || gift.id),
        animation_type: gift.rarity === "legendary" ? "fireworks" : gift.rarity === "epic" ? "confetti" : "slide_in",
        is_displayed: false
      })]);
    },
    onSuccess: function (_, gift) {
      onSend && onSend({
        ...gift,
        sender_name: currentUser && currentUser.full_name || "You"
      });
      qc.invalidateQueries({
        queryKey: ["gift-lb", roomId]
      });
      setOpen(false);
      if (currentUser && currentUser.id) {
        Promise.allSettled([base44.entities.Activity.create({
          user_id: currentUser.id,
          type: 'gift_sent',
          title: `Sent ${gift.name || 'gift'}`,
          amount: gift.price,
          recipient_id: hostId
        }), hostId && base44.entities.Activity.create({
          user_id: hostId,
          type: 'gift_received',
          title: `Received ${gift.name || 'gift'} from ${currentUser.full_name || 'viewer'}`,
          amount: gift.price,
          sender_id: currentUser.id
        })]);
      }
    },
    onError: function () {
      return toast.error('Action failed.');
    }
  });
  return <>
      {/* Floating gift button */}
      <button onClick={function () {
      return setOpen(true);
    }} style={{
      position: "fixed",
      bottom: 90,
      right: 14,
      width: 50,
      height: 50,
      borderRadius: "50%",
      background: "linear-gradient(135deg," + C.burgundy + "," + C.gold + ")",
      border: "none",
      fontSize: 22,
      cursor: "pointer",
      zIndex: 900,
      boxShadow: "0 4px 16px rgba(255,21,100,0.5)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center"
    }}>🎁</button>

      {/* Slide-up tray */}
      {open && <div style={{
      position: "fixed",
      bottom: 0,
      left: 0,
      right: 0,
      zIndex: 9000,
      background: C.card,
      borderTop: "2px solid " + C.burgundy,
      borderRadius: "16px 16px 0 0",
      padding: "0 0 16px",
      maxHeight: "70vh",
      overflowY: "auto",
      animation: "slideUp .3s ease-out"
    }}>
          <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "12px 16px",
        borderBottom: "1px solid #2a2a2a"
      }}>
            <span style={{
          fontFamily: C.fOrb,
          fontSize: 11,
          color: C.gold,
          letterSpacing: 2
        }}>🎁 GIFT SHOP</span>
            <button onClick={function () {
          return setOpen(false);
        }} style={{
          background: "none",
          border: "none",
          color: C.gray,
          cursor: "pointer",
          fontSize: 18
        }}>✕</button>
          </div>
          <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(4,1fr)",
        gap: 8,
        padding: 12
      }}>
            {gifts.map(function (gift) {
          var rs = RARITY_STYLES[gift.rarity] || RARITY_STYLES.common;
          var isSending = sendMutation.isPending;
          return <button key={gift.id || gift.name} onClick={function () {
            return sendMutation.mutate(gift);
          }} disabled={isSending} style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
            padding: "10px 4px",
            borderRadius: 10,
            border: "1px solid " + rs.border,
            background: "rgba(255,255,255,0.03)",
            cursor: isSending ? "not-allowed" : "pointer",
            transition: "all .15s",
            opacity: isSending ? 0.6 : 1
          }}>
                  <span style={{
              fontSize: 28,
              filter: "drop-shadow(0 0 6px " + rs.color + ")"
            }}>
                    {typeof gift.emoji === "string" && gift.emoji.startsWith("http") ? "🎁" : gift.emoji}
                  </span>
                  <span style={{
              fontFamily: C.fMon,
              fontSize: 7,
              color: rs.color
            }}>{rs.label}</span>
                  <span style={{
              fontFamily: C.fRaj,
              fontSize: 10,
              color: C.white
            }}>{gift.name}</span>
                  <span style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.gold
            }}>💎{gift.price}</span>
                  <span style={{
              fontFamily: C.fMon,
              fontSize: 7,
              color: isSending ? C.gold : C.dim
            }}>
                    {isSending ? "Sending…" : (gift.times_sent || 0) + "x sent"}
                  </span>
                </button>;
        })}
          </div>
        </div>}
    </>;
}

// TipAlert overlay with TTS
export function TipAlertOverlay({
  alert,
  onDismiss
}) {
  useEffect(function () {
    if (!alert) return;
    var dur = alert.display_duration_ms || 5000;
    var t = setTimeout(onDismiss, dur);
    // TTS
    if (alert.message && window.speechSynthesis) {
      var utt = new SpeechSynthesisUtterance(alert.sender_name + " says: " + alert.message);
      utt.rate = 1.05;
      utt.pitch = alert.amount_usd >= 50 ? 1.15 : 1.0;
      window.speechSynthesis.speak(utt);
    }
    // Haptic feedback on mobile
    if (navigator.vibrate) {
      if (alert.amount_usd >= 50) navigator.vibrate([80, 40, 80, 40, 200]);else if (alert.amount_usd >= 10) navigator.vibrate([60, 40, 120]);else navigator.vibrate(60);
    }
    return function () {
      clearTimeout(t);
      window.speechSynthesis && window.speechSynthesis.cancel();
    };
  }, [alert]);
  if (!alert) return null;
  var isLegendary = alert.amount_usd >= 50;
  var isGold = alert.amount_usd >= 10;
  var tierEmoji = alert.amount_usd >= 100 ? "👑" : alert.amount_usd >= 50 ? "⚡" : alert.amount_usd >= 10 ? "🌟" : "💰";
  var tierLabel = alert.amount_usd >= 100 ? "LEGENDARY TIP" : alert.amount_usd >= 50 ? "EPIC TIP" : alert.amount_usd >= 10 ? "SUPER TIP" : "TIP";
  return <div style={{
    position: "fixed",
    top: 70,
    right: 12,
    zIndex: 9991,
    maxWidth: 300,
    background: isLegendary ? "linear-gradient(135deg,rgba(20,0,40,0.98),rgba(0,0,0,0.98))" : "rgba(13,13,13,0.97)",
    border: "1px solid " + (isLegendary ? C.gold : isGold ? C.gold + "60" : "#444"),
    borderRadius: 14,
    padding: "12px 16px",
    boxShadow: isLegendary ? "0 0 40px rgba(255,184,0,0.5), 0 8px 32px rgba(0,0,0,0.8)" : "0 4px 24px rgba(0,0,0,0.6)",
    animation: "slideUp .4s ease-out"
  }}>
      {/* Tier label */}
      <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 6
    }}>
        <span style={{
        fontFamily: C.fOrb,
        fontSize: 9,
        color: isLegendary ? C.gold : isGold ? C.gold + "aa" : C.dim,
        letterSpacing: 2,
        textTransform: "uppercase"
      }}>{tierLabel}</span>
        <button onClick={onDismiss} style={{
        background: "none",
        border: "none",
        color: C.dim,
        cursor: "pointer",
        fontSize: 14,
        padding: 0,
        lineHeight: 1
      }}>✕</button>
      </div>
      <div style={{
      display: "flex",
      alignItems: "center",
      gap: 10
    }}>
        <span style={{
        fontSize: 28,
        filter: isLegendary ? "drop-shadow(0 0 8px " + C.gold + ")" : "none"
      }}>{tierEmoji}</span>
        <div style={{
        flex: 1,
        minWidth: 0
      }}>
          <div style={{
          fontFamily: C.fBeb,
          fontSize: 17,
          color: isLegendary ? C.gold : C.white,
          textShadow: isLegendary ? "0 0 12px " + C.gold : "none",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis"
        }}>
            {alert.sender_name}
          </div>
          <div style={{
          fontFamily: C.fOrb,
          fontSize: 13,
          color: isGold ? C.gold : C.cyan,
          marginTop: 1
        }}>
            ${parseFloat(alert.amount_usd).toFixed(2)}
          </div>
          {alert.message && <div style={{
          fontFamily: C.fRaj,
          fontSize: 11,
          color: C.gray,
          marginTop: 3,
          background: "rgba(255,255,255,0.05)",
          borderRadius: 6,
          padding: "3px 6px"
        }}>
              "{alert.message}"
            </div>}
        </div>
      </div>
    </div>;
}