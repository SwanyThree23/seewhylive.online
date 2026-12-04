import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';

export default function CreatePollModal({ isOpen, onClose, communityId }) {
  var [question, setQuestion] = useState('');
  var [options, setOptions] = useState(['', '']);
  var [allowMultiple, setAllowMultiple] = useState(false);
  var [duration, setDuration] = useState(24);
  var queryClient = useQueryClient();

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me(); },
  });

  var createPollMutation = useMutation({
    mutationFn: function(pollData) {
      if (!(user && user.id)) throw new Error('Not authenticated');
      return base44.entities.Poll.create(pollData);
    },
    onError: function() { toast.error('Failed to create poll. Please try again.'); },
    onSuccess: function(poll) {
      queryClient.invalidateQueries({ queryKey: ['polls'] });
      toast.success('Poll created!');
      if (user && user.id) {
        base44.entities.Activity.create({
          user_id: user.id,
          type: 'milestone',
          title: 'Created poll: ' + ((poll && poll.question) || 'Community Poll'),
        }).catch(function() {});
      }
      handleClose();
    },
  });

  var handleClose = function() {
    setQuestion('');
    setOptions(['', '']);
    setAllowMultiple(false);
    setDuration(24);
    onClose();
  };

  var addOption = function() {
    if (options.length < 10) {
      setOptions(options.concat(['']));
    }
  };

  var removeOption = function(index) {
    if (options.length > 2) {
      setOptions(options.filter(function(_, i) { return i !== index; }));
    }
  };

  var updateOption = function(index, value) {
    var newOptions = options.slice();
    newOptions[index] = value;
    setOptions(newOptions);
  };

  var handleSubmit = function() {
    var validOptions = options.filter(function(opt) { return opt.trim(); });

    if (!question.trim() || validOptions.length < 2) {
      toast.error('Please enter a question and at least 2 options');
      return;
    }

    var endsAt = new Date();
    endsAt.setHours(endsAt.getHours() + duration);

    createPollMutation.mutate({
      community_id: communityId,
      created_by: user && user.id,
      creator_name: user && user.full_name,
      question: question.trim(),
      options: validOptions.map(function(text, index) { return ({
        id: 'opt_' + Date.now() + '_' + index,
        text: text.trim(),
        votes: 0,
      }); }),
      allow_multiple: allowMultiple,
      ends_at: endsAt.toISOString(),
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create a Poll</DialogTitle>
          <DialogDescription>
            Ask your community a question and gather their opinions
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label>Question</Label>
            <Input
              placeholder="What would you like to know?"
              value={question}
              onChange={function(e) { setQuestion(e.target.value); }}
              className="mt-1"
            />
          </div>

          <div>
            <Label>Options</Label>
            <div className="space-y-2 mt-1">
              {options.map(function(option, index) { return (
                <div key={index} className="flex gap-2">
                  <Input
                    placeholder={'Option ' + (index + 1)}
                    value={option}
                    onChange={function(e) { updateOption(index, e.target.value); }}
                  />
                  {options.length > 2 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={function() { removeOption(index); }}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ); })}
            </div>
            {options.length < 10 && (
              <Button
                variant="outline"
                size="sm"
                onClick={addOption}
                className="mt-2"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Option
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between">
            <Label>Allow Multiple Selections</Label>
            <Switch
              checked={allowMultiple}
              onCheckedChange={setAllowMultiple}
            />
          </div>

          <div>
            <Label>Duration (hours)</Label>
            <Input
              type="number"
              min="1"
              max="168"
              value={duration}
              onChange={function(e) { setDuration(parseInt(e.target.value)); }}
              className="mt-1"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <Button variant="outline" onClick={handleClose} className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={createPollMutation.isPending} className="flex-1">
              Create Poll
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
