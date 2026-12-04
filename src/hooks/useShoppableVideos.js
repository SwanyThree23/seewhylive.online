import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

export function queryFor(item) {
  var tags = item.tags || [];
  if (tags.length > 0 && tags[0]) return String(tags[0]);
  var name = String(item.name || '').trim();
  if (!name) return String(item.category || 'product');
  var words = name.split(' ');
  return words.slice(0, 3).join(' ');
}

export function resolveVideo(item, videos) {
  if (item.video_url) {
    return { url: item.video_url, poster: item.video_thumbnail_url || item.image_url || '' };
  }
  var found = videos[queryFor(item).toLowerCase()];
  if (found && found.url) return found;
  return null;
}

export function useShoppableVideos(items) {
  var [videos, setVideos] = useState({});
  var [vendorConnected, setVendorConnected] = useState(null);

  var pending = [];
  var seen = {};
  var list = items || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].video_url) continue;
    var q = queryFor(list[i]);
    var key = q.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      pending.push(q);
    }
  }
  var signature = pending.join('|');

  useEffect(function () {
    if (!signature) return;
    var cancelled = false;
    var queries = signature.split('|').slice(0, 8);
    base44.functions
      .invoke('getProductVideos', { queries: queries })
      .then(function (res) {
        if (cancelled) return;
        var data = (res && res.data) || {};
        setVideos(data.videos || {});
        setVendorConnected(data.vendor_connected === true);
      })
      .catch(function () {
        if (!cancelled) setVendorConnected(false);
      });
    return function () {
      cancelled = true;
    };
  }, [signature]);

  return { videos: videos, vendorConnected: vendorConnected };
}