import React from 'react';

var G = '#FFB800';

// PPV gate disabled for open access — all content is free during launch
export default function PayPerViewGate({ onPurchase }) {
  React.useEffect(function() { onPurchase && onPurchase(); }, []);
  return null;
}