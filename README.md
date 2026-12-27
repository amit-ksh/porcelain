# Porcelain

**Heads-up poker against a man who can see your pulse.**

[![Watch the demo: Ambrose leans in and says, Your eyes haven't moved once since that ace fell](docs/demo.jpg)](https://cdn.jsdelivr.net/gh/amit-ksh/porcelain@main/docs/demo.mp4)

[Watch the demo](https://cdn.jsdelivr.net/gh/amit-ksh/porcelain@main/docs/demo.mp4) (1:45, with sound). It uses recorded test footage as the webcam, with real Presage readings and real AI decisions.

Ambrose plays no-limit hold'em from behind a porcelain mask. Through your webcam, the [Presage SmartSpectra SDK](https://presagetech.com/docs/smartspectra-sdk) reads your real pulse, breathing, expression, blinks and stillness. A [Fireworks AI](https://fireworks.ai) reasoning model weighs those signals against the betting and decides what he does. You win by keeping your face, or by teaching him the wrong lesson about it.

## Try it online

**[porcelain.amit-ksh.workers.dev](https://porcelain.amit-ksh.workers.dev)** is the table without the camera: no install, no key. Ambrose can't see you there, so he plays the cards and your betting. To let him read your pulse, run the game on your own computer.

## Play it

You need Node 20.12 or newer, Chrome or Edge, a webcam, and two keys: [Presage](https://physiology.presagetech.com/auth/register) (free) and [Fireworks](https://app.fireworks.ai).

```bash
npm install
cp .env.example .env     # then paste in both keys
npm start
```

Open **http://localhost:4646**. On the first start his voice model downloads in the background (about 250 MB, once). Until it is ready, the browser's own speech engine speaks for him.

Sit back so your shoulders and upper chest are in the picture, with light on your face. The SDK needs to see your chest before it will report a pulse.

It is a web app. The small local server exists because SmartSpectra has no plain-browser SDK, and it keeps your video on your own machine. The SDK supports Windows x64, macOS on Apple Silicon and Linux (glibc 2.35 or newer). This game has only been run on Windows 11.

**No camera or no key?** "Play without a camera" is the same game with the candles out: he plays the cards and the betting only.

## How an evening goes

1. **Consent**, in plain words, before the camera opens.
2. **Sit for your mask.** For about 22 seconds your live face fills with porcelain while the game learns your resting pulse, breath, blinks and expression.
3. **Play.** Every tell cracks your mask, and he sees it.
4. **The stare.** Bet big and he leans in, asks you something, and watches how you take it for several seconds before he decides.
5. **After each hand**, you see what he saw: your pulse through the hand, each tell, what he made of it, his full reasoning, and what he wrote in his notebook.
6. **Someone's mask breaks.** He leaves you a page on how you play and what gives you away.

You also have two candles. Snuff one and he cannot see you until the next card. If he folds, you can show him your cards. A bluff shown at the right moment rattles him, and he plays worse for a while.

| Key | Does |
| --- | --- |
| `F` `C` `R` | Fold, check or call, bet or raise |
| `←` `→` | Bet size |
| `S` | Snuff a candle |
| `X` | His view: live signals and reasoning. Spoils the game, good for demos |
| `Space` `Esc` `M` | Next hand, menu, sound |

## How he decides

```
webcam ─► worker (NV12, 960x540) ─► ws://localhost ─► SmartSpectra SDK
                                                          │
                       resting baseline, 18 tells ◄───────┘
                                  │
table maths ──► Fireworks reasoning model ◄── his notebook on you
                                  │
               action, size, words, mood, gesture
```

- **The signals pick the world, the maths prices it.** Code works out his winning chance if you are strong and if you are weak. The model decides which world he is in, from your body and your betting, and then acts.
- **He reads timing.** Every signal is tied to a moment: a pulse that jumps when the king lands means something different from one that jumps when you bet.
- **He learns you.** At showdown, each tell is filed under what you really had. If you freeze with great hands, he stops believing the textbook. That is also how you set him up.
- **He is human about it.** Hard decisions take longer, losing to a bluff irritates him, and he remembers what he has already said.
- **He never cheats.** Your cards are in no prompt until they are face up. Each deck is sealed with a SHA-256 fingerprint before the deal and opened afterwards, with a button to check it.
- **Code checks legality only**, with one exception: it stops him folding a hand that wins even against your good ones. If Fireworks is unreachable, a simple rule-based player takes over so the table never freezes.

### SmartSpectra signals used

| Signal | In the game |
| --- | --- |
| `PULSE_RATE` | Jumps against your resting rate, and the pulse graph after each hand |
| `ARTERIAL_PRESSURE_TRACE` | Single heartbeats: the thump you hear and the light in the room are your own heart |
| `HRV` | Change in rhythm, once a full minute has been measured |
| `CHEST_BREATHING`, `BREATHING_RATE` | Held breath, quick breath |
| `EDA_TRACE` | Rising skin response |
| `EXPRESSIONS` | Smiles, smirks, grimaces, flashes of fear, above your resting face |
| `BLINKING`, `TALKING` | Rapid blinking, no blinking, talking |
| `FACE_LANDMARKS` | Your live porcelain mask, freezing, fidgeting, pressed lips, looking away, and the view shifting as you move your head |

### Worth knowing if you build on SmartSpectra

- **Resolution decides whether you get a pulse.** On the same clip, at 640x360 the SDK reported "chest not visible" and withheld every vital. At 960x540 all ten metrics ran in one session.
- **It shares your GPU.** On an integrated GPU the SDK used 60 to 80% of it. The room is capped at 30 fps with a painted backdrop while the camera is on, which kept the SDK fed at 28 to 30 fps.
- **`start()` blocks for a couple of seconds.** Drop the frames that queued up behind it, or the SDK sees a gap and refuses everything after.
- **Confidence matters.** Pulse under 40 is ignored. A lost face pauses judgement and is never treated as a tell.

## Consent and data handling

| Data | What happens |
| --- | --- |
| Camera video | Goes from the page to the local server on `127.0.0.1`, is measured in memory and dropped. Never saved, never uploaded by the game. |
| Signals | Held in memory for up to two minutes, plus the current hand's graph. Gone when you leave. |
| Fireworks AI | Receives text: signal numbers and tells, the table state, his notes, and what he has said. No video, image or name. Your cards are included only after a showdown, or if you choose to show them. Fireworks handles requests under [its own policy](https://fireworks.ai/privacy-policy). |
| Presage | Contacted to authenticate the API key and fetch models. |
| SDK telemetry | **Off** unless you tick the box. If on, Presage receives device and session performance details, without video or readings. They can be linked to the API key's account, and Presage documents [no automatic expiry](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy). |
| Hugging Face | The voice model is downloaded once. His lines are spoken on your computer. |
| Microphone | Never used. |
| Browser storage | Two settings: sound and voice. |

The local server accepts connections from this computer only, and API keys never reach the page. The camera is released when the match ends.

**The online table** has no camera and measures nothing about you. It runs on Cloudflare, and Fireworks AI receives the cards and the betting. To limit AI use, it counts calls per visitor under a scrambled code made from the IP address. The counts are wiped when a new day's play begins.

This is a game. It is not a lie detector or a medical device, and a raised pulse proves nothing about anyone. Only play with people who have agreed to be on camera.

## What was tested, and what wasn't

Tested on one laptop (Core i5-13420H, Intel UHD graphics, Windows 11), with recorded footage as the webcam running through the real SDK and real Fireworks calls:

- All ten metrics arrived together. Face signals took about 30 ms, the pressure wave about 1.2 s and the pulse rate about 1.4 s.
- Decisions took about 1 to 2 seconds, reasoning included. A spoken line took about 1.3 s, mostly hidden inside his thinking time.
- With the same cards and the same bet, 12 runs each on hand-written readings, his median estimate that the player was weak was 42% for a calm body, 72% for a tense one, and 48% for the same tense body after four showdowns where it had meant a strong hand (`tools/reads.mjs`).
- 16 automated tests cover the rules, the tells and whole matches played without a network.

Not yet proven: a full match by a live person, a range of faces, glasses, beards and rooms, and whether these tells beat chance for any given player. Tell thresholds were set by judgement, not by a study.

## Development

```bash
npm test
node tools/shots.mjs 1440x810          # walk the game in Chrome and save screenshots (silent)
node tools/bot.mjs 4                   # play four hands from the terminal
node tools/reads.mjs                   # same cards, same bet, different body: does his mind change?
```

The online table lives in `cloud/`. To put up your own, run `npx wrangler deploy` in that folder, then `npx wrangler secret put FIREWORKS_API_KEY`.

`tools/probe.mjs`, `record.mjs`, `feed.mjs` and `load.mjs` run the SDK against your own footage in `captures/`, which is not included.

## Credits

Code is [MIT](LICENSE). The room, cards, chips, sounds and Ambrose are generated by code in this repository. Both masks use the [MediaPipe canonical face model](https://github.com/google-ai-edge/mediapipe) (Google, Apache-2.0). Also used: [three.js](https://threejs.org) (MIT), [ws](https://github.com/websockets/ws) (MIT), [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0), the [Supertonic](https://huggingface.co/onnx-community/Supertonic-TTS-ONNX) voice model (OpenRAIL), and the Bodoni Moda and Hanken Grotesk typefaces (SIL OFL, licences in `public/fonts`). The SmartSpectra SDK is proprietary, under Presage's own terms. Built with Claude Code.
