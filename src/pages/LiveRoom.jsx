import React from 'react';
import RoomPage from './Room';

/**
 * The live room. Every entry point that says "Live Room" (Home rails, Discover
 * cards, share links) lands here, and it renders the real room: the room's own
 * name, everyone in it as they join from any device, and the live stage.
 *
 * The previous version of this page talked to a separate media server that
 * isn't part of this app, so it showed a demo stage and a generic "Live Room"
 * title. The room now comes from the Room + Participant records, which update
 * in real time for everybody.
 */
export default function LiveRoom() {
  return <RoomPage />;
}