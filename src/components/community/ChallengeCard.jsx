import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Trophy, Target, Calendar, Users, Award, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

var GOLD = '#D4AF37';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function ChallengeCard({ challenge, userParticipation, userId }) {
  var queryClient = useQueryClient();
  var [joining, setJoining] = useState(false);
  // Optimistic local state: flips true immediately on join click, rolls back on error
  var [optimisticJoined, setOptimisticJoined] = useState(false);

  var joinChallengeMutation = useMutation({
    mutationFn: async function() {
      return await base44.entities.ChallengeParticipant.create({
        challenge_id: challenge.id,
        user_id: userId,
        progress: 0,
        score: 0,
      });
    },
    onMutate: async function() {
      setOptimisticJoined(true);
      // Also cancel + snapshot any in-flight participation queries
      await queryClient.cancelQueries({ queryKey: ['challengeParticipation'] });
      var prevData = queryClient.getQueryData(['challengeParticipation']);
      return { prevData };
    },
    onSuccess: function() {
      setJoining(false);
      queryClient.invalidateQueries({ queryKey: ['challenges'] });
      queryClient.invalidateQueries({ queryKey: ['challengeParticipation'] });
      toast.success('Joined challenge successfully!');
      if (userId) {
        base44.entities.Activity.create({
          user_id: userId,
          type: 'challenge_joined',
          title: 'Joined challenge: ' + ((challenge && challenge.title) || 'Challenge'),
        }).catch(function() {});
      }
    },
    onError: function(err, vars, context) {
      setOptimisticJoined(false);
      setJoining(false);
      if (context && context.prevData !== undefined) {
        queryClient.setQueryData(['challengeParticipation'], context.prevData);
      }
      toast.error('Action failed.');
    },
  });

  var isParticipating = !!userParticipation || optimisticJoined;
  var progress = userParticipation ? (userParticipation.progress / challenge.goal_value) * 100 : 0;
  var isCompleted = userParticipation && userParticipation.completed;

  var statusBadgeStyle = {
    upcoming: { background: 'rgba(212,175,55,0.2)', color: '#D4AF37' },
    active:   { background: 'rgba(109,191,126,0.2)',  color: '#6DBF7E' },
    completed:{ background: 'rgba(156,163,175,0.2)', color: '#9ca3af' },
  };

  var typeIcons = {
    attendance: Calendar,
    engagement: Users,
    content: Trophy,
    referral: Award,
    custom: Target,
  };

  var Icon = typeIcons[challenge.type] || Target;

  var btnBase = {
    width: '100%', padding: '10px 0', borderRadius: 8, fontWeight: 700, fontSize: 13,
    cursor: 'pointer', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    ...T,
  };

  return (
    <div style={{
      background: isCompleted ? 'rgba(212,175,55,0.07)' : 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: 12,
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{ padding: '16px 16px 0' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'rgba(212,175,55,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon className="w-6 h-6" style={{ color: '#7B5DA6' }} />
            </div>
            <div>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: '#fff', margin: '0 0 2px', ...T }}>{challenge.title}</h3>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0, ...T }}>{challenge.description}</p>
            </div>
          </div>
          <span style={{
            fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99,
            ...(statusBadgeStyle[challenge.status] || statusBadgeStyle.completed),
            flexShrink: 0, ...T,
          }}>
            {challenge.status}
          </span>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Challenge Details */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'rgba(255,255,255,0.5)' }}>
            <Calendar className="w-4 h-4" />
            <span>
              {format(new Date(challenge.start_date), 'MMM d')} - {format(new Date(challenge.end_date), 'MMM d')}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'rgba(255,255,255,0.5)' }}>
            <Users className="w-4 h-4" />
            <span>{challenge.participant_count} participants</span>
          </div>
        </div>

        {/* Goal */}
        <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#fff', ...T }}>Goal</span>
            <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', ...T }}>
              {challenge.goal_value} {challenge.goal_type}
            </span>
          </div>
          {isParticipating && (
            <>
              <div style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.08)', marginBottom: 6 }}>
                <div style={{ height: '100%', width: `${progress}%`, background: GOLD, borderRadius: 4 }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>
                <span>{userParticipation.progress} / {challenge.goal_value}</span>
                <span>{Math.round(progress)}%</span>
              </div>
            </>
          )}
        </div>

        {/* Reward */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(212,175,55,0.08)', borderRadius: 8, padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Trophy className="w-4 h-4" style={{ color: '#7B5DA6' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#fff', ...T }}>Reward</span>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#7B5DA6', ...T }}>{challenge.reward_value}</span>
        </div>

        {/* Action Button */}
        {challenge.status === 'active' && (
          <>
            {!isParticipating ? (
              <button onClick={function() { setJoining(true); joinChallengeMutation.mutate(); }} disabled={joining} style={{ ...btnBase, background: '#800020', color: '#fff', opacity: joining ? 0.7 : 1 }}>
                {joining ? <><Loader2 className="w-4 h-4 animate-spin" /> Joining…</> : 'Join Challenge'}
              </button>
            ) : isCompleted ? (
              <button disabled style={{ ...btnBase, background: '#4A9B5E', color: '#fff', cursor: 'default' }}>
                <Trophy className="w-4 h-4" /> Completed!
              </button>
            ) : (
              <button style={{ ...btnBase, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.7)' }}>
                View Progress
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}