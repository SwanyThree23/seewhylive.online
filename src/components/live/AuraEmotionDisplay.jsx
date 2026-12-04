import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { Heart, Zap, TrendingUp } from 'lucide-react';
var G = '#FFB800';
export default function AuraEmotionDisplay({
  roomId,
  sessionId,
  auraPersona = 'hype'
}) {
  var [emotion, setEmotion] = useState(null);
  var [energy, setEnergy] = useState(0.5);
  var [lastUpdated, setLastUpdated] = useState(null);
  useEffect(function () {
    var detectEmotion = async function () {
      try {
        var msgs = await base44.entities.Message.filter({
          room_id: roomId
        }, '-created_date', 20).catch(function () {
          return [];
        });
        if (!msgs.length) return;
        var msgText = msgs.map(function (m) {
          return m.content;
        }).join('\n');
        var result = await base44.integrations.Core.InvokeLLM({
          prompt: `Analyze the crowd energy of these live stream chat messages for a "${auraPersona}" persona. Return JSON: { "detected_emotion": "high" or "medium" or "low", "energy_level": 0.0-1.0 }\n\n${msgText}`,
          response_json_schema: {
            type: 'object',
            properties: {
              detected_emotion: {
                type: 'string'
              },
              energy_level: {
                type: 'number'
              }
            }
          }
        });
        if (result) {
          setEmotion(result.detected_emotion);
          setEnergy(result.energy_level != null ? result.energy_level : 0.5);
          setLastUpdated(new Date());
        }
      } catch (error) {}
    };
    var interval = setInterval(detectEmotion, 30000);
    detectEmotion();
    return function () {
      return clearInterval(interval);
    };
  }, [roomId, sessionId, auraPersona]);
  var emotionConfig = {
    high: {
      color: '#FF2040',
      icon: Heart,
      label: 'Peak Energy'
    },
    medium: {
      color: '#FFB800',
      icon: Zap,
      label: 'Moderate'
    },
    low: {
      color: '#FFB800',
      icon: TrendingUp,
      label: 'Growing'
    }
  };
  var config = emotionConfig[emotion] || emotionConfig.medium;
  var Icon = config.icon;
  return <motion.div className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-bold" style={{
    background: `${config.color}15`,
    border: `1px solid ${config.color}30`
  }}>
      <motion.div animate={{
      scale: [1, 1.15, 1]
    }} transition={{
      duration: 0.8,
      repeat: Infinity
    }}>
        <Icon className="w-3.5 h-3.5" style={{
        color: config.color
      }} />
      </motion.div>
      <span style={{
      color: config.color
    }}>{config.label}</span>
      <div className="flex flex-col items-end gap-0.5">
        <motion.div className="w-12 h-1.5 bg-white/20 rounded-full overflow-hidden">
          <motion.div className="h-full rounded-full" animate={{
          width: `${energy * 100}%`
        }} transition={{
          duration: 1
        }} style={{
          background: config.color
        }} />
        </motion.div>
        <span className="text-[9px] font-mono" style={{
        color: `${config.color}80`
      }}>
          {Math.round(energy * 100)}%{lastUpdated ? ` · ${lastUpdated.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit'
        })}` : ''}
        </span>
      </div>
    </motion.div>;
}