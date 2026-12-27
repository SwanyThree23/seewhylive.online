import { useState } from "react";
var C = {
  bg: "#0D0D0D",
  card: "#1A1A1A",
  surface: "#161616",
  burgundy: "#FF1564",
  gold: "#FFB800",
  volt: "#FFB800",
  white: "#FFF",
  gray: "#888",
  dim: "#444",
  green: "#00FF88",
  fOrb: "'Orbitron',sans-serif",
  fRaj: "'Rajdhani',sans-serif",
  fMon: "'Share Tech Mono',monospace"
};
var RTMP_BASE = "rtmp://ingest.seewhylive.online/live";
export default function ZEGOSettingsDrawer({
  roomId,
  streamKey,
  onClose
}) {
  var [noiseCancel, setNoiseCancel] = useState(function () {
    try {
      return localStorage.getItem('zego_noise_cancel') !== 'false';
    } catch {
      return true;
    }
  });
  var [echoCancel, setEchoCancel] = useState(function () {
    try {
      return localStorage.getItem('zego_echo_cancel') !== 'false';
    } catch {
      return true;
    }
  });
  var [gain, setGain] = useState(function () {
    try {
      var s = localStorage.getItem('zego_gain');
      return s ? Number(s) : 100;
    } catch {
      return 100;
    }
  });
  var [blur, setBlur] = useState(function () {
    try {
      return localStorage.getItem('zego_blur') === 'true';
    } catch {
      return false;
    }
  });
  var [brightness, setBrightness] = useState(function () {
    try {
      var s = localStorage.getItem('zego_brightness');
      return s ? Number(s) : 50;
    } catch {
      return 50;
    }
  });
  var [bitrate, setBitrate] = useState(function () {
    try {
      var s = localStorage.getItem('zego_bitrate');
      return s ? Number(s) : 3000;
    } catch {
      return 3000;
    }
  });
  var [resolution, setResolution] = useState(function () {
    try {
      return localStorage.getItem('zego_resolution') || '1080p';
    } catch {
      return '1080p';
    }
  });
  var [fps, setFps] = useState(function () {
    try {
      var s = localStorage.getItem('zego_fps');
      return s ? Number(s) : 30;
    } catch {
      return 30;
    }
  });
  var [latencyMode, setLatencyMode] = useState(function () {
    try {
      return localStorage.getItem('zego_latency_mode') || 'Low';
    } catch {
      return 'Low';
    }
  });
  var [maxGuests, setMaxGuests] = useState(function () {
    try {
      var s = localStorage.getItem('zego_max_guests');
      return s ? Number(s) : 10;
    } catch {
      return 10;
    }
  });
  var [requireGreenroom, setRequireGreenroom] = useState(function () {
    try {
      return localStorage.getItem('zego_require_greenroom') !== 'false';
    } catch {
      return true;
    }
  });
  var [section, setSection] = useState(function () {
    try {
      return localStorage.getItem('zego_section') || 'camera';
    } catch {
      return 'camera';
    }
  });
  var [copied, setCopied] = useState("");
  var ingestUrl = RTMP_BASE + "/" + (streamKey || roomId || "your-stream-key");
  var panelUrl = window.location.origin + "/SeeWhyLIVEv17?roomID=" + roomId + "&role=panelist";
  var audienceUrl = window.location.origin + "/SeeWhyLIVEv17?roomID=" + roomId + "&role=audience";
  function copy(text, label) {
    navigator.clipboard && navigator.clipboard.writeText(text).then(function () {
      setCopied(label);
      setTimeout(function () {
        return setCopied("");
      }, 2000);
    });
  }
  var Toggle = function ({
    on,
    onToggle,
    label
  }) {
    return <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12
    }}>
      <span style={{
        fontFamily: C.fRaj,
        fontSize: 13,
        color: C.white
      }}>{label}</span>
      <button onClick={onToggle} style={{
        width: 42,
        height: 24,
        borderRadius: 12,
        border: "none",
        cursor: "pointer",
        background: on ? C.gold : "#333",
        position: "relative",
        transition: "background .2s"
      }}>
        <div style={{
          position: "absolute",
          top: 3,
          left: on ? 21 : 3,
          width: 18,
          height: 18,
          borderRadius: "50%",
          background: C.white,
          transition: "left .2s"
        }} />
      </button>
    </div>;
  };
  var sections = ["camera", "audio", "encoding", "network", "room", "links"];
  return <div style={{
    position: "fixed",
    inset: 0,
    zIndex: 9800,
    background: "rgba(0,0,0,0.8)",
    display: "flex",
    alignItems: "flex-end"
  }} onClick={onClose}>
      <div onClick={function (e) {
      return e.stopPropagation();
    }} style={{
      width: "100%",
      background: C.card,
      borderRadius: "16px 16px 0 0",
      border: "1px solid " + C.burgundy,
      maxHeight: "85vh",
      display: "flex",
      flexDirection: "column"
    }}>
        <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "14px 16px",
        borderBottom: "1px solid #2a2a2a"
      }}>
          <span style={{
          fontFamily: C.fOrb,
          fontSize: 11,
          color: C.gold,
          letterSpacing: 2
        }}>⚙️ STREAM SETTINGS</span>
          <button onClick={onClose} style={{
          background: "none",
          border: "none",
          color: C.gray,
          cursor: "pointer",
          fontSize: 18
        }}>✕</button>
        </div>

        {/* Section tabs */}
        <div style={{
        display: "flex",
        overflowX: "auto",
        borderBottom: "1px solid #2a2a2a"
      }}>
          {sections.map(function (s) {
          return <button key={s} onClick={function () {
            setSection(s);
            try {
              localStorage.setItem('zego_section', s);
            } catch {}
          }} style={{
            padding: "8px 14px",
            background: "none",
            border: "none",
            borderBottom: "2px solid " + (section === s ? C.gold : "transparent"),
            cursor: "pointer",
            fontFamily: C.fMon,
            fontSize: 11,
            letterSpacing: 1,
            color: section === s ? C.gold : C.gray,
            whiteSpace: "nowrap"
          }}>{s.toUpperCase()}</button>;
        })}
        </div>

        <div style={{
        flex: 1,
        overflowY: "auto",
        padding: "16px"
      }}>
          {section === "camera" && <div>
              <Toggle on={blur} onToggle={function () {
            var n = !blur;
            setBlur(n);
            try {
              localStorage.setItem('zego_blur', String(n));
            } catch {}
          }} label="Virtual Background Blur" />
              <div style={{
            marginBottom: 16
          }}>
                <span style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1
            }}>BRIGHTNESS {brightness}%</span>
                <input type="range" min={0} max={100} value={brightness} onChange={function (e) {
              var v = +e.target.value;
              setBrightness(v);
              try {
                localStorage.setItem('zego_brightness', String(v));
              } catch {}
            }} style={{
              width: "100%",
              accentColor: C.gold,
              marginTop: 8
            }} />
              </div>
            </div>}
          {section === "audio" && <div>
              <Toggle on={noiseCancel} onToggle={function () {
            var n = !noiseCancel;
            setNoiseCancel(n);
            try {
              localStorage.setItem('zego_noise_cancel', String(n));
            } catch {}
          }} label="Noise Cancellation" />
              <Toggle on={echoCancel} onToggle={function () {
            var n = !echoCancel;
            setEchoCancel(n);
            try {
              localStorage.setItem('zego_echo_cancel', String(n));
            } catch {}
          }} label="Echo Cancellation" />
              <div style={{
            marginBottom: 16
          }}>
                <span style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1
            }}>MIC GAIN {gain}%</span>
                <input type="range" min={0} max={200} value={gain} onChange={function (e) {
              var v = +e.target.value;
              setGain(v);
              try {
                localStorage.setItem('zego_gain', String(v));
              } catch {}
            }} style={{
              width: "100%",
              accentColor: C.gold,
              marginTop: 8
            }} />
              </div>
            </div>}
          {section === "encoding" && <div>
              <div style={{
            marginBottom: 16
          }}>
                <div style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1,
              marginBottom: 8
            }}>BITRATE</div>
                <div style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6
            }}>
                  {[1000, 2000, 3000, 4500, 8000].map(function (b) {
                return <button key={b} onClick={function () {
                  setBitrate(b);
                  try {
                    localStorage.setItem('zego_bitrate', String(b));
                  } catch {}
                }} style={{
                  padding: "5px 10px",
                  borderRadius: 6,
                  border: "1px solid " + (bitrate === b ? C.gold : "#333"),
                  background: bitrate === b ? "rgba(255,184,0,0.1)" : C.surface,
                  cursor: "pointer",
                  fontFamily: C.fMon,
                  fontSize: 11,
                  color: bitrate === b ? C.gold : C.gray
                }}>{b}k</button>;
              })}
                </div>
              </div>
              <div style={{
            marginBottom: 16
          }}>
                <div style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1,
              marginBottom: 8
            }}>RESOLUTION</div>
                <div style={{
              display: "flex",
              gap: 6
            }}>
                  {["720p", "1080p"].map(function (r) {
                return <button key={r} onClick={function () {
                  setResolution(r);
                  try {
                    localStorage.setItem('zego_resolution', r);
                  } catch {}
                }} style={{
                  flex: 1,
                  padding: "6px",
                  borderRadius: 6,
                  border: "1px solid " + (resolution === r ? C.gold : "#333"),
                  background: resolution === r ? "rgba(255,184,0,0.1)" : C.surface,
                  cursor: "pointer",
                  fontFamily: C.fMon,
                  fontSize: 10,
                  color: resolution === r ? C.gold : C.gray
                }}>{r}</button>;
              })}
                </div>
              </div>
              <div>
                <div style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1,
              marginBottom: 8
            }}>FPS</div>
                <div style={{
              display: "flex",
              gap: 6
            }}>
                  {[24, 30, 60].map(function (f) {
                return <button key={f} onClick={function () {
                  setFps(f);
                  try {
                    localStorage.setItem('zego_fps', String(f));
                  } catch {}
                }} style={{
                  flex: 1,
                  padding: "6px",
                  borderRadius: 6,
                  border: "1px solid " + (fps === f ? C.volt : "#333"),
                  background: fps === f ? "rgba(255,184,0,0.08)" : C.surface,
                  cursor: "pointer",
                  fontFamily: C.fMon,
                  fontSize: 10,
                  color: fps === f ? C.volt : C.gray
                }}>{f}</button>;
              })}
                </div>
              </div>
            </div>}
          {section === "network" && <div>
              <div style={{
            fontFamily: C.fMon,
            fontSize: 11,
            color: C.dim,
            letterSpacing: 1,
            marginBottom: 8
          }}>LATENCY MODE</div>
              <div style={{
            display: "flex",
            gap: 6,
            marginBottom: 16
          }}>
                {["Ultra-Low", "Low", "Standard"].map(function (m) {
              return <button key={m} onClick={function () {
                setLatencyMode(m);
                try {
                  localStorage.setItem('zego_latency_mode', m);
                } catch {}
              }} style={{
                flex: 1,
                padding: "8px 4px",
                borderRadius: 6,
                border: "1px solid " + (latencyMode === m ? C.volt : "#333"),
                background: latencyMode === m ? "rgba(255,184,0,0.08)" : C.surface,
                cursor: "pointer",
                fontFamily: C.fMon,
                fontSize: 11,
                color: latencyMode === m ? C.volt : C.gray
              }}>{m}</button>;
            })}
              </div>
            </div>}
          {section === "room" && <div>
              <div style={{
            marginBottom: 16
          }}>
                <span style={{
              fontFamily: C.fMon,
              fontSize: 11,
              color: C.dim,
              letterSpacing: 1
            }}>MAX GUESTS: {maxGuests}</span>
                <input type="range" min={1} max={20} value={maxGuests} onChange={function (e) {
              var v = +e.target.value;
              setMaxGuests(v);
              try {
                localStorage.setItem('zego_max_guests', String(v));
              } catch {}
            }} style={{
              width: "100%",
              accentColor: C.gold,
              marginTop: 8
            }} />
              </div>
              <Toggle on={requireGreenroom} onToggle={function () {
            var n = !requireGreenroom;
            setRequireGreenroom(n);
            try {
              localStorage.setItem('zego_require_greenroom', String(n));
            } catch {}
          }} label="Require Greenroom Approval" />
            </div>}
          {section === "links" && <div style={{
          display: "flex",
          flexDirection: "column",
          gap: 12
        }}>
              {[{
            label: "RTMP INGEST URL",
            value: ingestUrl
          }, {
            label: "INVITE PANELIST",
            value: panelUrl
          }, {
            label: "AUDIENCE LINK",
            value: audienceUrl
          }].map(function ({
            label,
            value
          }) {
            return <div key={label}>
                  <div style={{
                fontFamily: C.fMon,
                fontSize: 11,
                color: C.dim,
                letterSpacing: 1,
                marginBottom: 6
              }}>{label}</div>
                  <div style={{
                display: "flex",
                gap: 6
              }}>
                    <div style={{
                  flex: 1,
                  background: "#111",
                  border: "1px solid #333",
                  borderRadius: 6,
                  padding: "8px 10px",
                  fontFamily: C.fMon,
                  fontSize: 11,
                  color: C.gray,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}>{value}</div>
                    <button onClick={function () {
                  return copy(value, label);
                }} style={{
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: "1px solid " + (copied === label ? C.green : C.gold),
                  background: copied === label ? "rgba(48,209,88,0.15)" : "rgba(255,184,0,0.1)",
                  cursor: "pointer",
                  fontFamily: C.fMon,
                  fontSize: 11,
                  color: copied === label ? C.green : C.gold
                }}>
                      {copied === label ? "✓" : "COPY"}
                    </button>
                  </div>
                </div>;
          })}
            </div>}
        </div>
      </div>
    </div>;
}

// Stream health HUD bar
export function StreamHealthHUD({
  sessionId,
  onClick
}) {
  var dests = [{
    name: "SeeWhy",
    status: "healthy"
  }, {
    name: "YouTube",
    status: "healthy"
  }, {
    name: "TikTok",
    status: "degraded"
  }];
  var statusColor = {
    healthy: "#00FF88",
    degraded: "#FF8C00",
    error: "#FF3B30"
  };
  return <div onClick={onClick} style={{
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    background: "rgba(13,13,13,0.95)",
    borderBottom: "1px solid #2a2a2a",
    cursor: "pointer"
  }}>
      <span style={{
      fontFamily: C.fMon,
      fontSize: 11,
      color: C.dim,
      letterSpacing: 1
    }}>HEALTH</span>
      {dests.map(function (d) {
      return <span key={d.name} style={{
        padding: "2px 7px",
        borderRadius: 10,
        fontFamily: C.fMon,
        fontSize: 11,
        background: statusColor[d.status] + "22",
        border: "1px solid " + statusColor[d.status] + "66",
        color: statusColor[d.status]
      }}>{d.name}</span>;
    })}
    </div>;
}