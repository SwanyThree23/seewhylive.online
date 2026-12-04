import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, Play, Edit, Trash2, Eye, Sparkles, Video, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import AIHighlightGenerator from './AIHighlightGenerator';
import NativeSelect from '@/components/shared/NativeSelect';

export default function RecordingManager({ userId }) {
  var [selectedRecording, setSelectedRecording] = useState(null);
  var [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  var [batchUploadDialogOpen, setBatchUploadDialogOpen] = useState(false);
  var [editDialogOpen, setEditDialogOpen] = useState(false);
  var [highlightDialogOpen, setHighlightDialogOpen] = useState(false);
  var [uploadFile, setUploadFile] = useState(null);
  var [batchFiles, setBatchFiles] = useState([]);
  var [selectedCategory, setSelectedCategory] = useState('all');
  var [formData, setFormData] = useState({
    title: '',
    description: '',
    tags: [],
    category: '',
    is_public: true,
  });
  var queryClient = useQueryClient();

  var categories = ['all', 'gaming', 'music', 'tech', 'education', 'entertainment', 'other'];

  var { data: recordings = [], isLoading } = useQuery({
    queryKey: ['recordings', userId],
    queryFn: function() { return base44.entities.StreamRecording.filter(
      { creator_id: userId },
      '-recorded_at'
    ); },
    enabled: !!userId,
  });

  var uploadMutation = useMutation({
    mutationFn: async function(data) {
      // Upload video file
      var { file_url } = await base44.integrations.Core.UploadFile({ file: uploadFile });
      
      // Generate AI summary
      var aiResult = await base44.integrations.Core.InvokeLLM({
        prompt: `Generate a concise summary and 5 relevant keywords for a stream recording titled "${data.title}" with description: ${data.description}`,
        response_json_schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } }
          }
        }
      });

      return await base44.entities.StreamRecording.create({
        ...data,
        creator_id: userId,
        recording_url: file_url,
        recorded_at: new Date().toISOString(),
        ai_summary: aiResult.summary,
        ai_keywords: aiResult.keywords,
      });
    },
    onSuccess: function(recording) {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      setUploadDialogOpen(false);
      setUploadFile(null);
      setFormData({ title: '', description: '', tags: [], category: '', is_public: true });
      toast.success('Recording uploaded successfully!');
      if (userId) {
        base44.entities.Activity.create({
          user_id: userId,
          type: 'clip_created',
          title: 'Uploaded recording: ' + ((recording && recording.title) || 'New Recording'),
        }).catch(function() {});
      }
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var batchUploadMutation = useMutation({
    mutationFn: async function(files) {
      var results = [];
      for (var file of files) {
        try {
          // Upload file
          var { file_url } = await base44.integrations.Core.UploadFile({ file });
          
          // Auto-generate metadata
          var fileName = file.name.replace(/\.[^/.]+$/, '');
          var aiResult = await base44.integrations.Core.InvokeLLM({
            prompt: `Based on the filename "${fileName}", generate a title, description, category, and 3-5 keywords for this stream recording.`,
            response_json_schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                category: { type: 'string' },
                keywords: { type: 'array', items: { type: 'string' } }
              }
            }
          });

          var recording = await base44.entities.StreamRecording.create({
            creator_id: userId,
            title: aiResult.title,
            description: aiResult.description,
            category: aiResult.category,
            recording_url: file_url,
            recorded_at: new Date().toISOString(),
            ai_summary: aiResult.description,
            ai_keywords: aiResult.keywords,
            is_public: true,
          });
          
          results.push({ success: true, recording });
        } catch (error) {
          results.push({ success: false, error: error.message, fileName: file.name });
        }
      }
      return results;
    },
    onSuccess: function(results) {
      var successful = results.filter(function(r) { return r.success; }).length;
      var failed = results.filter(function(r) { return !r.success; }).length;

      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      setBatchUploadDialogOpen(false);
      setBatchFiles([]);

      if (failed === 0) {
        toast.success(`Successfully uploaded ${successful} recordings!`);
      } else {
        toast.warning(`Uploaded ${successful} recordings, ${failed} failed`);
      }
      if (successful > 0 && userId) {
        base44.entities.Activity.create({
          user_id: userId,
          type: 'clip_created',
          title: `Batch uploaded ${successful} recording${successful !== 1 ? 's' : ''}`,
        }).catch(function() {});
      }
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var updateMutation = useMutation({
    mutationFn: function(args) { var id = args.id; var data = args.data; return base44.entities.StreamRecording.update(id, data); },
    onSuccess: function() {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      setEditDialogOpen(false);
      toast.success('Recording updated!');
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var deleteMutation = useMutation({
    mutationFn: function(id) { return base44.entities.StreamRecording.delete(id); },
    onSuccess: function() {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      toast.success('Recording deleted');
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var handleUpload = function() {
    if (!uploadFile || !formData.title) {
      toast.error('Please select a file and enter a title');
      return;
    }
    uploadMutation.mutate(formData);
  };

  var handleBatchUpload = function() {
    if (batchFiles.length === 0) {
      toast.error('Please select files to upload');
      return;
    }
    batchUploadMutation.mutate(batchFiles);
  };

  var filteredRecordings = selectedCategory === 'all'
    ? recordings
    : recordings.filter(function(r) { return r.category === selectedCategory; });

  var formatDuration = function(seconds) {
    var mins = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Recording Library</h2>
          <p className="text-muted-foreground">
            {recordings.length} recording{recordings.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={function() { setBatchUploadDialogOpen(true); }}>
            <Upload className="w-4 h-4 mr-2" />
            Batch Upload
          </Button>
          <Button onClick={function() { setUploadDialogOpen(true); }}>
            <Upload className="w-4 h-4 mr-2" />
            Upload Recording
          </Button>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {categories.map(function(cat) { return (
          <Button
            key={cat}
            variant={selectedCategory === cat ? "default" : "outline"}
            size="sm"
            onClick={function() { setSelectedCategory(cat); }}
            className="capitalize"
          >
            {cat}
          </Button>
        ); })}
      </div>

      {isLoading ? (
        <div className="text-center py-12">Loading recordings...</div>
      ) : recordings.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <Video className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground">No recordings yet</p>
            <Button className="mt-4" onClick={function() { setUploadDialogOpen(true); }}>
              <Upload className="w-4 h-4 mr-2" />
              Upload Your First Recording
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRecordings.map(function(recording) { return (
            <Card key={recording.id}>
              <CardContent className="p-4 space-y-3">
                {recording.thumbnail_url && (
                  <img 
                    src={recording.thumbnail_url} 
                    alt={recording.title}
                    className="w-full aspect-video object-cover rounded-lg"
                  />
                )}
                
                <div>
                  <h3 className="font-semibold line-clamp-1">{recording.title}</h3>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {recording.description}
                  </p>
                </div>

                {recording.ai_summary && (
                  <div className="bg-[#FF8C00]/10 p-2 rounded text-xs">
                    <div className="flex items-center gap-1 mb-1">
                      <Sparkles className="w-3 h-3 text-[#FF8C00]" />
                      <span className="font-semibold text-[#FF8C00]">AI Summary</span>
                    </div>
                    <p className="text-[#FF8C00] line-clamp-2">{recording.ai_summary}</p>
                  </div>
                )}

                <div className="flex gap-2 flex-wrap">
                  {recording.category && (
                    <Badge variant="default" className="text-xs capitalize">
                      {recording.category}
                    </Badge>
                  )}
                  {recording.ai_keywords && recording.ai_keywords.slice(0, 2).map(function(keyword) { return (
                    <Badge key={keyword} variant="secondary" className="text-xs">
                      {keyword}
                    </Badge>
                  ); })}
                </div>

                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    {recording.views || 0}
                  </div>
                  {recording.duration_seconds && (
                    <span>{formatDuration(recording.duration_seconds)}</span>
                  )}
                </div>

                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1">
                    <Play className="w-3 h-3 mr-1" />
                    Play
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline"
                    onClick={function() {
                      setSelectedRecording(recording);
                      setHighlightDialogOpen(true);
                    }}
                  >
                    <Sparkles className="w-3 h-3" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline"
                    onClick={function() {
                      setSelectedRecording(recording);
                      setFormData(recording);
                      setEditDialogOpen(true);
                    }}
                  >
                    <Edit className="w-3 h-3" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline"
                    onClick={function() { deleteMutation.mutate(recording.id); }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ); })}
        </div>
      )}

      {/* Upload Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Recording</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Video File</label>
              <Input
                type="file"
                accept="video/*"
                onChange={function(e) { setUploadFile(e.target.files[0]); }}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Title</label>
              <Input
                value={formData.title}
                onChange={function(e) { setFormData({ ...formData, title: e.target.value }); }}
                placeholder="Enter title"
              />
            </div>
            <div>
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={formData.description}
                onChange={function(e) { setFormData({ ...formData, description: e.target.value }); }}
                placeholder="Enter description"
              />
            </div>
            <div>
              <label className="text-sm font-medium">Category</label>
              <NativeSelect
                value={formData.category}
                onChange={function(v) { setFormData({ ...formData, category: v }); }}
                placeholder="Select category"
                options={categories.filter(function(c) { return c !== 'all'; }).map(function(cat) { return { value: cat, label: cat.charAt(0).toUpperCase() + cat.slice(1) }; })}
                style={{ width: '100%' }}
              />
            </div>
            <Button 
              onClick={handleUpload} 
              disabled={uploadMutation.isPending}
              className="w-full"
            >
              {uploadMutation.isPending ? 'Uploading...' : 'Upload & Generate AI Summary'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Batch Upload Dialog */}
      <Dialog open={batchUploadDialogOpen} onOpenChange={setBatchUploadDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batch Upload Recordings</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Select Multiple Videos</label>
              <Input
                type="file"
                accept="video/*"
                multiple
                onChange={function(e) { setBatchFiles(Array.from(e.target.files)); }}
              />
              {batchFiles.length > 0 && (
                <p className="text-sm text-muted-foreground mt-2">
                  {batchFiles.length} file{batchFiles.length !== 1 ? 's' : ''} selected
                </p>
              )}
            </div>
            <div className="bg-[#FFB800]/5 p-3 rounded-lg">
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-[#5B7FA6] mt-0.5" />
                <div className="text-sm" style={{ color: '#5B7FA6' }}>
                  <p className="font-medium">AI-Powered Upload</p>
                  <p>Files will be automatically analyzed to generate titles, descriptions, categories, and keywords.</p>
                </div>
              </div>
            </div>
            <Button 
              onClick={handleBatchUpload} 
              disabled={batchUploadMutation.isPending}
              className="w-full"
            >
              {batchUploadMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Uploading {batchFiles.length} files...
                </>
              ) : (
                <>Upload {batchFiles.length} Recording{batchFiles.length !== 1 ? 's' : ''}</>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Highlight Generator Dialog */}
      <Dialog open={highlightDialogOpen} onOpenChange={setHighlightDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Generate Highlights</DialogTitle>
          </DialogHeader>
          {selectedRecording && (
            <AIHighlightGenerator recording={selectedRecording} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}