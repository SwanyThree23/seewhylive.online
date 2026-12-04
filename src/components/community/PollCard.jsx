import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, BarChart3 } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import moment from 'moment';

export default function PollCard({ poll }) {
  var [selectedOptions, setSelectedOptions] = useState([]);
  var [submitting, setSubmitting] = useState(false);
  var queryClient = useQueryClient();

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me(); },
  });

  var { data: userVote } = useQuery({
    queryKey: ['poll-vote', poll && poll.id, user && user.id],
    queryFn: async function() {
      var votes = await base44.entities.PollVote.filter({
        poll_id: poll && poll.id,
        user_id: user.id,
      });
      return votes[0];
    },
    enabled: !!user,
  });

  var voteMutation = useMutation({
    mutationFn: async function() {
      if (!user || !user.id) throw new Error('Not authenticated');
      // Create vote record
      await base44.entities.PollVote.create({
        poll_id: poll.id,
        user_id: user.id,
        option_ids: selectedOptions,
      });

      // Update poll with new vote counts
      var updatedOptions = poll.options.map(opt => ({
        ...opt,
        votes: selectedOptions.includes(opt.id) ? opt.votes + 1 : opt.votes,
      }));

      await base44.entities.Poll.update(poll.id, {
        options: updatedOptions,
        total_votes: poll.total_votes + 1,
      });
    },
    onError: function() { setSubmitting(false); toast.error('Failed to submit vote. Please try again.'); },
    onSuccess: function() {
      setSubmitting(false);
      queryClient.invalidateQueries({ queryKey: ['polls'] });
      queryClient.invalidateQueries({ queryKey: ['poll-vote'] });
      toast.success('Vote submitted!');
      if (user && user.id) {
        base44.entities.Activity.create({
          user_id: user.id,
          type: 'milestone',
          title: 'Voted on community poll: ' + ((poll && (poll.question || poll.title)) || 'Poll'),
        }).catch(function() {});
      }
    },
  });

  var handleVote = function() {
    if (selectedOptions.length === 0) return;
    setSubmitting(true);
    voteMutation.mutate();
  };

  if (!poll) return null;

  var hasVoted = !!userVote;
  var isEnded = poll.status === 'ended' || (poll.ends_at && new Date(poll.ends_at) < new Date());

  // Optimistic: reflect the user's selection instantly before the server confirms
  var optimisticVoted = submitting || hasVoted;
  var displayOptions = submitting
    ? poll.options.map(opt => ({ ...opt, votes: selectedOptions.includes(opt.id) ? opt.votes + 1 : opt.votes }))
    : poll.options;
  var displayTotal = submitting ? poll.total_votes + 1 : poll.total_votes;

  var toggleOption = function(optionId) {
    if (hasVoted || isEnded) return;
    
    if (poll.allow_multiple) {
      setSelectedOptions(prev =>
        prev.includes(optionId)
          ? prev.filter(id => id !== optionId)
          : [...prev, optionId]
      );
    } else {
      setSelectedOptions([optionId]);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <CardTitle className="text-lg">{poll.question}</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              by {poll.creator_name} • {poll.total_votes} votes
            </p>
          </div>
          <BarChart3 className="w-5 h-5 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {displayOptions.map(function(option) {
          var percentage = displayTotal > 0
            ? Math.round((option.votes / displayTotal) * 100)
            : 0;
          var isSelected = selectedOptions.includes(option.id);
          var hasUserVoted = (userVote && userVote.option_ids && userVote.option_ids.includes(option.id)) || (submitting && isSelected);

          return (
            <motion.div
              key={option.id}
              whileHover={!hasVoted && !isEnded ? { scale: 1.02 } : {}}
              className="relative"
            >
              <Button
                variant={isSelected ? "default" : "outline"}
                className="w-full justify-start relative overflow-hidden"
                onClick={() => toggleOption(option.id)}
                disabled={optimisticVoted || isEnded}
              >
                {/* Progress bar background */}
                {optimisticVoted && (
                  <div
                    className="absolute inset-0 bg-primary/10"
                    style={{ width: `${percentage}%` }}
                  />
                )}
                
                <div className="relative flex items-center justify-between w-full">
                  <div className="flex items-center gap-2">
                    {hasUserVoted && <CheckCircle2 className="w-4 h-4" />}
                    <span>{option.text}</span>
                  </div>
                  {optimisticVoted && (
                    <span className="font-semibold">{percentage}%</span>
                  )}
                </div>
              </Button>
            </motion.div>
          );
        })}

        {!optimisticVoted && !isEnded && (
          <Button
            onClick={handleVote}
            disabled={selectedOptions.length === 0 || submitting}
            className="w-full"
          >
            {submitting ? 'Submitting…' : 'Submit Vote'}
          </Button>
        )}

        {isEnded && (
          <p className="text-sm text-center text-muted-foreground">
            Poll ended {moment(poll.ends_at).fromNow()}
          </p>
        )}

        {!isEnded && poll.ends_at && (
          <p className="text-sm text-center text-muted-foreground">
            Ends {moment(poll.ends_at).fromNow()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}