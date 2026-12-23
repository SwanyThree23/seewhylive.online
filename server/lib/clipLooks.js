'use strict';
// Clip looks: a styled copy of a rendered clip (comic, sketch, noir, retro
// VHS, neon, painted), made on the server with FFmpeg filters. No AI service
// and no key: the filters run here. Output is capped at 720p, 90 seconds.

var childProcess = require('child_process');

var LOOKS = {
  // Flat colours with dark outlines: the edges (black on white) multiplied over a posterized copy.
  comic:   { label: 'Comic',     vf: "split[a][b];[a]edgedetect=low=0.08:high=0.2,negate,format=gbrp[e];[b]smartblur=lr=3:ls=0.8,eq=saturation=1.5:contrast=1.1,format=gbrp,lutrgb=r='bitand(val,192)+32':g='bitand(val,192)+32':b='bitand(val,192)+32'[c];[c][e]blend=all_mode=multiply" },
  sketch:  { label: 'Sketch',    vf: 'edgedetect=low=0.08:high=0.2,negate,format=gray' },
  noir:    { label: 'Noir',      vf: 'format=gray,eq=contrast=1.4:brightness=-0.03,vignette=PI/4' },
  vhs:     { label: 'Retro VHS', vf: 'rgbashift=rh=-4:bh=4,noise=alls=12:allf=t,curves=preset=vintage,eq=saturation=1.25' },
  // Thick coloured edges on black with a soft glow; the colour drifts over time.
  neon:    { label: 'Neon',      vf: "edgedetect=low=0.04:high=0.12,dilation,format=gbrp,lutrgb=r='if(gt(val,60),val,0)':g='if(gt(val,60),val*0.3,0)':b='if(gt(val,60),val,0)',hue=H=2*PI*t/6:s=1.6,lutrgb=r='if(lt(val,40),0,val)':g='if(lt(val,40),0,val)':b='if(lt(val,40),0,val)',split[n][m];[m]gblur=sigma=6[g];[n][g]blend=all_mode=screen" },
  painted: { label: 'Painted',   vf: "smartblur=lr=4:ls=0.8:lt=-10,lutrgb=r='bitand(val,224)':g='bitand(val,224)':b='bitand(val,224)',eq=saturation=1.35" },
};
var MAX_SECONDS = 90;
var TIMEOUT_MS = 4 * 60 * 1000;

function list() { return Object.keys(LOOKS).map(function(id) { return { id: id, label: LOOKS[id].label }; }); }
function isLook(id) { return Object.prototype.hasOwnProperty.call(LOOKS, String(id || '')); }

// FFmpeg arguments (no shell): the look, then a 720p cap; audio kept.
function args(src, out, look) {
  return ['-y', '-loglevel', 'error', '-i', src, '-t', String(MAX_SECONDS),
    '-vf', LOOKS[look].vf + ",scale='-2':'min(720,ih)',format=yuv420p",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out];
}

function render(src, out, look, opts) {
  if (!isLook(look)) return Promise.reject(Object.assign(new Error('Pick a look.'), { status: 400 }));
  var spawn = (opts && opts.spawn) || childProcess.spawn;
  return new Promise(function(resolve, reject) {
    var child = spawn('ffmpeg', args(src, out, look), { stdio: ['ignore', 'ignore', 'pipe'] });
    var errText = '';
    if (child.stderr) child.stderr.on('data', function(d) { errText = (errText + d).slice(-400); });
    var t = setTimeout(function() { try { child.kill('SIGKILL'); } catch (e) {} }, TIMEOUT_MS);
    child.on('error', function(e) { clearTimeout(t); reject(e); });
    child.on('close', function(code) { clearTimeout(t); if (code === 0) resolve(out); else reject(new Error('FFmpeg exited with code ' + code + (errText ? ': ' + errText.trim() : ''))); });
  });
}

module.exports = { LOOKS: LOOKS, list: list, isLook: isLook, args: args, render: render };
