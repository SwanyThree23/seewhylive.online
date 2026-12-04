import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Clapperboard, Loader2, Save, Sparkles } from 'lucide-react';
import StoryboardSetup from '@/components/storyboard/StoryboardSetup';
import StoryboardFrame from '@/components/storyboard/StoryboardFrame';
import SavedStoryboards from '@/components/storyboard/SavedStoryboards';

var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var GOLD = '#FFB800';
var PURPLE = '#8B5CF6';

var STORYBOARD_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    logline: { type: 'string' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          frame: { type: 'number' },
          heading: { type: 'string' },
          visual: { type: 'string' },
          camera: { type: 'string' },
          action: { type: 'string' },
          dialogue: { type: 'string' },
          duration: { type: 'string' },
        },
        required: ['frame', 'heading', 'visual'],
      },
    },
  },
  required: ['title', 'logline', 'scenes'],
};

export default function AIStoryboardAssistant() {
  var [selected, setSelected] = useState([]);
  var [brief, setBrief] = useState('');
  var [tone, setTone] = useState('Cinematic');
  var [frames, setFrames] = useState(6);
  var [aspect, setAspect] = useState('9:16');
  var [result, setResult] = useState(null);
  var [generating, setGenerating] = useState(false);
  var [saving, setSaving] = useState(false);
  var queryClient = useQueryClient();

  var { data: discussions = [] } = useQuery({
    queryKey: ['storyboard-discussions'],
    queryFn: function() { return base44.entities.Discussion.filter({}, { sort: '-created_date', limit: 25 }).then(function(r) { return r.items || []; }); },
  });

  var { data: saved = [] } = useQuery({
    queryKey: ['storyboards'],
    queryFn: function() { return base44.entities.Storyboard.filter({}, { sort: '-created_date', limit: 20 }).then(function(r) { return r.items || []; }); },
  });

  var toggleDiscussion = function(id) {
    setSelected(function(prev) { return prev.includes(id) ? prev.filter(function(x) { return x !== id; }) : prev.concat([id]); });
  };

  var generate = async function() {
    if (!brief.trim() && selected.length === 0) {
      toast.error('Pick a panel discussion or describe your idea first.');
      return;
    }
    setGenerating(true);
    setResult(null);
    try {
      var panel = discussions
        .filter(function(d) { return selected.includes(d.id); })
        .map(function(d) { return '- ' + (d.title || 'Untitled post') + ': ' + d.content; })
        .join('\n');

      var output = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional storyboard artist working for SeeWhy LIVE, a live-streaming platform for creators.\n\nBuild a ${frames}-frame storyboard in a ${tone.toLowerCase()} tone, framed for ${aspect} video.\n\nPANEL DISCUSSION CONTEXT:\n${panel || 'None selected.'}\n\nCREATOR BRIEF:\n${brief || 'None provided.'}\n\nFor every frame return: frame number, a short heading, a concrete visual (subject, setting, lighting, on-screen graphics), the camera move, the on-screen action or text, any spoken line, and an estimated duration. Be specific and shootable, never generic.`,
        response_json_schema: STORYBOARD_SCHEMA,
      });

      setResult(output);
      toast.success('Storyboard generated.');
    } catch (e) {
      toast.error('Generation failed — try again in a moment.');
    } finally {
      setGenerating(false);
    }
  };

  var save = async function() {
    if (!result) return;
    setSaving(true);
    try {
      var me = await base44.auth.me();
      await base44.entities.Storyboard.create({
        creator_id: me.id,
        title: result.title,
        logline: result.logline,
        tone,
        aspect_ratio: aspect,
        frame_count: (result.scenes || []).length || frames,
        source_discussion_ids: selected,
        user_inputs: brief,
        scenes: result.scenes || [],
        status: 'ready',
      });
      queryClient.invalidateQueries({ queryKey: ['storyboards'] });
      toast.success('Storyboard saved.');
    } catch (e) {
      toast.error('Could not save the storyboard.');
    } finally {
      setSaving(false);
    }
  };

  var remove = async function(id) {
    await base44.entities.Storyboard.delete(id);
    queryClient.invalidateQueries({ queryKey: ['storyboards'] });
    toast.success('Storyboard deleted.');
  };

  var openSaved = function(s) {
    setResult({ title: s.title, logline: s.logline, scenes: s.scenes || [] });
    setAspect(s.aspect_ratio || '9:16');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  var scenes = (result && result.scenes) || [];

  return (
    <div className="min-h-screen pb-24">
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-5">

        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{ background: 'linear-gradient(135deg, #B37F00, #FFB800)' }}>
            <Clapperboard className="w-5 h-5 text-black" />
          </div>
          <div>
            <h1 className="text-xl font-black" style={{ fontFamily: 'Syne, sans-serif', color: '#F0F0FF' }}>
              AI Storyboard Assistant
            </h1>
            <p className="text-xs mt-0.5" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
              Turn a panel discussion and your notes into a shot-by-shot storyboard.
            </p>
          </div>
        </div>

        <StoryboardSetup
          discussions={discussions}
          selected={selected}
          onToggle={toggleDiscussion}
          brief={brief}
          setBrief={setBrief}
          tone={tone}
          setTone={setTone}
          frames={frames}
          setFrames={setFrames}
          aspect={aspect}
          setAspect={setAspect}
          onGenerate={generate}
          generating={generating}
        />

        {/* Result */}
        {result && (
          <div className="space-y-3">
            <div className="rounded-2xl p-4"
              style={{ background: 'rgba(11,11,24,0.72)', border: `1px solid ${PURPLE}40` }}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-widest" style={{ ...T, color: PURPLE }}>
                    Storyboard
                  </p>
                  <h2 className="text-base font-black mt-1" style={{ fontFamily: 'Syne, sans-serif', color: '#F0F0FF' }}>
                    {result.title}
                  </h2>
                  <p className="text-xs mt-1" style={{ ...T, color: 'rgba(255,255,255,0.55)' }}>{result.logline}</p>
                </div>
                <button onClick={save} disabled={saving}
                  className="flex items-center gap-1.5 rounded-lg px-3 shrink-0 font-black text-xs active:scale-95 transition-transform"
                  style={{ ...T, minHeight: 40, background: 'rgba(255,184,0,0.14)', border: '1px solid rgba(255,184,0,0.4)', color: GOLD }}>
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save
                </button>
              </div>
            </div>

            <div className={aspect === '16:9' ? 'flex flex-col gap-3' : 'grid grid-cols-2 gap-3'}>
              {scenes.map(function(scene, i) { return (
                <StoryboardFrame key={i} scene={scene} index={i} aspect={aspect} />
              ); })}
            </div>
          </div>
        )}

        {generating && !result && (
          <div className="rounded-2xl p-8 flex flex-col items-center gap-3"
            style={{ background: 'rgba(11,11,24,0.6)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: GOLD }} />
            <p className="text-xs" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
              Writing shots from your panel discussion…
            </p>
          </div>
        )}

        {/* Saved */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" style={{ color: GOLD }} />
            <p className="text-[11px] font-black uppercase tracking-widest" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
              Saved storyboards
            </p>
          </div>
          <SavedStoryboards items={saved} onOpen={openSaved} onDelete={remove} />
        </div>
      </div>
    </div>
  );
}
