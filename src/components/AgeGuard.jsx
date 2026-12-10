import React, { useState } from 'react';
import AgeGate from '@/components/AgeGate';
import { getStoredAge } from '@/lib/ageVerification';

/**
 * Age policy for SeeWhy LIVE:
 *   18+ may watch streams and join as an audience member.
 *   21+ may host or co-host a room or panel.
 *
 * Wrap a hosting surface in <AgeGuard minAge={21}> and a viewing surface in
 * <AgeGuard minAge={18}>. Anyone who already verified passes straight through.
 */
export default function AgeGuard({ minAge = 18, feature = 'continue', children }) {
  var [allowed, setAllowed] = useState(function() {
    var age = getStoredAge();
    return age !== null && age >= minAge;
  });

  if (allowed) return children;

  return (
    <AgeGate
      minAge={minAge}
      feature={feature}
      onPass={function() { setAllowed(true); }}
    />
  );
}