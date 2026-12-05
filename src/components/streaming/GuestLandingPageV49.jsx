import React from 'react';
import { motion } from 'framer-motion';
import { Mic, Camera, Wifi, Radio } from 'lucide-react';

var statusItems = [
  { icon: Mic,    color: '#00FF88', label: 'Microphone',  status: 'Ready' },
  { icon: Camera, color: '#FFB800', label: 'Camera',      status: 'Ready' },
  { icon: Wifi,   color: '#00F5FF', label: 'Connection',  status: 'Stable' },
  { icon: Radio,  color: '#FF1564', label: 'Stream',      status: 'Live' },
];

export default function GuestLandingPageV49({ roomName, hostName, guestName }) {
  return (
    <div style={{ minHeight: '100vh', background: '#0E0C09', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        style={{ maxWidth: 440, width: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.2)', borderRadius: 16, padding: 32, textAlign: 'center' }}
      >
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'linear-gradient(135deg, #FF1564, #FFB800)', margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Radio style={{ width: 28, height: 28, color: '#fff' }} />
        </div>

        <h1 style={{ fontSize: 24, fontWeight: 900, color: '#F0E8D4', fontFamily: 'Barlow Condensed, sans-serif', marginBottom: 4 }}>
          Welcome, {guestName || 'Guest'}!
        </h1>
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>
          You have been invited to join
        </p>
        <p style={{ fontSize: 20, fontWeight: 700, color: '#C9A84C', marginBottom: 4, fontFamily: 'Barlow Condensed, sans-serif' }}>
          {roomName || 'Live Stream'}
        </p>
        {hostName && (
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginBottom: 24 }}>
            Hosted by {hostName}
          </p>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24 }}>
          {statusItems.map(function(item) {
            var Icon = item.icon;
            return (
              <div key={item.label} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '12px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <Icon style={{ width: 20, height: 20, color: item.color }} />
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif' }}>{item.label}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: item.color }}>{item.status}</span>
              </div>
            );
          })}
        </div>

        <button
          style={{ width: '100%', height: 48, background: 'linear-gradient(90deg, #FF1564, #FFB800)', border: 'none', borderRadius: 10, color: '#fff', fontSize: 16, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', cursor: 'pointer', letterSpacing: 1 }}
        >
          JOIN STREAM
        </button>
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.2)', marginTop: 12 }}>
          By joining you agree to be broadcast to live viewers
        </p>
      </motion.div>
    </div>
  );
}
