import React, { useState, useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Pencil, Eraser, Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export default function CollaborativeWhiteboard({ roomId }) {
  var canvasRef = useRef(null);
  var [isDrawing, setIsDrawing] = useState(false);
  var [tool, setTool] = useState('pencil');
  var [color, setColor] = useState('#000000');
  var [lineWidth, setLineWidth] = useState(2);
  var [elements, setElements] = useState([]);
  var queryClient = useQueryClient();

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me(); },
  });

  var { data: whiteboardData = [] } = useQuery({
    queryKey: ['whiteboard', roomId],
    queryFn: function() { return base44.entities.WhiteboardData.filter({ room_id: roomId }, 'order'); },
    enabled: !!roomId,
  });

  useEffect(function() {
    if (whiteboardData.length > 0) {
      setElements(whiteboardData.map(function(d) { return d.data; }));
      redrawCanvas();
    }
  }, [whiteboardData]);

  useEffect(function() {
    if (!roomId) return;

    var unsubscribe = base44.entities.WhiteboardData.subscribe(function(event) {
      if (event.data.room_id === roomId) {
        queryClient.invalidateQueries({ queryKey: ['whiteboard', roomId] });
      }
    });

    return unsubscribe;
  }, [roomId]);

  var saveElementMutation = useMutation({
    mutationFn: function(elementData) {
      if (!(user && user.id)) throw new Error('Not authenticated');
      return base44.entities.WhiteboardData.create({
        room_id: roomId,
        user_id: user.id,
        element_type: tool,
        data: elementData,
        order: elements.length,
      });
    },
    onError: function() { toast.error('Failed to save drawing. Please try again.'); },
    onSuccess: function() {
      queryClient.invalidateQueries({ queryKey: ['whiteboard', roomId] });
    },
  });

  var clearBoardMutation = useMutation({
    mutationFn: async function() {
      var items = await base44.entities.WhiteboardData.filter({ room_id: roomId });
      await Promise.all(items.map(function(item) { return base44.entities.WhiteboardData.delete(item.id); }));
    },
    onError: function() { toast.error('Failed to clear whiteboard. Please try again.'); },
    onSuccess: function() {
      setElements([]);
      clearCanvas();
      queryClient.invalidateQueries({ queryKey: ['whiteboard', roomId] });
      toast.success('Whiteboard cleared');
    },
  });

  var startDrawing = function(e) {
    var canvas = canvasRef.current;
    var rect = canvas.getBoundingClientRect();
    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;

    setIsDrawing(true);

    if (tool === 'pencil') {
      var ctx = canvas.getContext('2d');
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
    }
  };

  var draw = function(e) {
    if (!isDrawing) return;

    var canvas = canvasRef.current;
    var rect = canvas.getBoundingClientRect();
    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;

    if (tool === 'pencil') {
      var ctx = canvas.getContext('2d');
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  var stopDrawing = function(e) {
    if (!isDrawing) return;
    setIsDrawing(false);

    var canvas = canvasRef.current;
    var rect = canvas.getBoundingClientRect();
    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;

    var elementData = {
      tool: tool,
      color: color,
      lineWidth: lineWidth,
      points: [{ x: x, y: y }],
    };

    saveElementMutation.mutate(elementData);
  };

  var redrawCanvas = function() {
    var canvas = canvasRef.current;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    elements.forEach(function(element) {
      ctx.strokeStyle = element.color;
      ctx.lineWidth = element.lineWidth;
      ctx.beginPath();
      var pts = (element.points) || [];
      pts.forEach(function(point, i) {
        if (i === 0) {
          ctx.moveTo(point.x, point.y);
        } else {
          ctx.lineTo(point.x, point.y);
        }
      });
      ctx.stroke();
    });
  };

  var clearCanvas = function() {
    var canvas = canvasRef.current;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  var downloadCanvas = function() {
    var canvas = canvasRef.current;
    var url = canvas.toDataURL('image/png');
    var link = document.createElement('a');
    link.download = 'whiteboard-' + Date.now() + '.png';
    link.href = url;
    link.click();
    toast.success('Whiteboard downloaded');
  };

  var colors = ['#000000', '#FF0000', '#00FF00', '#5B7FA6', '#FFFF00', '#FF00FF', '#00FFFF'];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 p-3 bg-muted rounded-lg">
        <Button
          variant={tool === 'pencil' ? 'default' : 'outline'}
          size="sm"
          onClick={function() { setTool('pencil'); }}
        >
          <Pencil className="w-4 h-4" />
        </Button>
        <Button
          variant={tool === 'eraser' ? 'default' : 'outline'}
          size="sm"
          onClick={function() { setTool('eraser'); }}
        >
          <Eraser className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-border mx-2" />

        {colors.map(function(c) {
          return (
            <button
              key={c}
              className={'w-8 h-8 rounded border-2 ' + (color === c ? 'border-primary' : 'border-transparent')}
              style={{ backgroundColor: c }}
              onClick={function() { setColor(c); }}
            />
          );
        })}

        <div className="w-px h-6 bg-border mx-2" />

        <input
          type="range"
          min="1"
          max="10"
          value={lineWidth}
          onChange={function(e) { setLineWidth(parseInt(e.target.value)); }}
          className="w-24"
        />

        <div className="flex-1" />

        <Button variant="outline" size="sm" onClick={downloadCanvas}>
          <Download className="w-4 h-4" />
        </Button>
        <Button variant="outline" size="sm" onClick={function() { clearBoardMutation.mutate(); }}>
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>

      <div className="border rounded-lg bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          width={800}
          height={600}
          className="w-full cursor-crosshair"
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
        />
      </div>

      <p className="text-xs text-muted-foreground text-center">
        Drawing as {user && user.full_name} • Changes sync in real-time
      </p>
    </div>
  );
}
