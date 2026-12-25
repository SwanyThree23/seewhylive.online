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

## Your own AI keys (bring your own key)

Each creator can save their own keys in **Settings → AI KEYS** (`/api/me/ai-keys`). The AI they use is then billed to their own account with that service, not to the platform.

- **What runs on it:**
  - **Your shows:** AURA and OBS captions. Order: a key the crew lent for this show, then the host's own key, then the server's key.
  - **Your AI tools:** Remix Studio and notebooks. Your own key is used first. With your own key, the daily limit rises from 30 to 300; the 300 only guards against runaway use.
- **Write-only:** the app shows only *SAVED* or *NOT SET*. The key is sealed in your vault, the same entry you lend from in 📡 → Show AI keys.
- **Delete** removes it and ends any loans of it at once.
- **Clear messages** when the service refuses your key, or when your account is out of credit.
- **Without a key:** if neither you nor the server has one, AI tools say "Add your OpenRouter key in Settings → AI keys".
- **Private content is still protected:** it goes only to paid models, even on your own key.
