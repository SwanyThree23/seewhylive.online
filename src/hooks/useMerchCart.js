import { useEffect, useState } from 'react';

var STORAGE_KEY = 'seewhy_merch_cart';

function readCart() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    var parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export function useMerchCart() {
  var [lines, setLines] = useState(readCart);

  useEffect(function () {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch (e) {
      // storage unavailable — cart stays in memory
    }
  }, [lines]);

  function add(item, qty) {
    var amount = qty || 1;
    setLines(function (prev) {
      var found = false;
      var next = prev.map(function (line) {
        if (line.item.id === item.id) {
          found = true;
          return { item: line.item, qty: line.qty + amount };
        }
        return line;
      });
      if (!found) next = next.concat([{ item: item, qty: amount }]);
      return next;
    });
  }

  function remove(itemId) {
    setLines(function (prev) {
      return prev.filter(function (line) {
        return line.item.id !== itemId;
      });
    });
  }

  function setQty(itemId, qty) {
    if (qty <= 0) {
      remove(itemId);
      return;
    }
    setLines(function (prev) {
      return prev.map(function (line) {
        return line.item.id === itemId ? { item: line.item, qty: qty } : line;
      });
    });
  }

  function clear() {
    setLines([]);
  }

  var count = lines.reduce(function (sum, line) {
    return sum + line.qty;
  }, 0);
  var total = lines.reduce(function (sum, line) {
    return sum + (line.item.price_usd || 0) * line.qty;
  }, 0);

  return {
    lines: lines,
    add: add,
    remove: remove,
    setQty: setQty,
    clear: clear,
    count: count,
    total: Math.round(total * 100) / 100,
  };
}