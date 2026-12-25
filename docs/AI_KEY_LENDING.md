# Show AI keys (AI key lending)

The host, co-hosts and room/panel admins can lend their **own AI keys** to a show, in 📡 → **🧠 Show AI keys**:

| Key | Powers in the show |
|---|---|
| OpenRouter | AURA: the talking AI co-host and its chat lines |
| OpenAI | Live captions when the show comes from broadcast software (OBS) |
| ElevenLabs | AI voices, where the show uses them |

Same rules as show channels (`docs/CHANNEL_LENDING.md`, `server/lib/aiKeyLend.js`):

- **Checked and sealed:** the key is checked against that service's key format, then sealed in the lender's own encrypted vault (`aikey:<service>`). A loan stores only lender, service and room.
- **What the crew sees:** "Cora's OpenRouter 🔒 · IN USE · used 12×". Never the key.
- **The lender** sees their own loans in the room or from anywhere (`GET` / `DELETE /api/ai-key-loans`), and can take any back at once.
- **Which key a room uses:** the first lent key that still works. If none is lent, the server's own key, if the server has one.
- **A key the AI service rejects** (401/403) is marked NOT WORKING and isn't used again.
- **A loan ends** with the show, when it's taken back, when the saved key is deleted, or on account deletion.
- **No key, no request:** AURA can't be turned on without a key, and nothing calls an AI service without one.
- **Viewer-join greetings, hype and shout-outs** run on the server's own key only. Running them on a lent key would spend the lender's credit on every visitor.
- **Privacy:** the rule that people's speech never goes to free AI models applies to lent keys too.
