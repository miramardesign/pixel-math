# Pixel Math

A math game for kids on a Divoom Pixoo 64, with an Android phone as the answer
pad. Built the same way as [pixoo-elevator](../pixoo-elevator): React + Vite,
wrapped into an Android app with Capacitor.

## How it plays

- **The phone starts on the menu:** four big buttons, **+ −** on top and
  **× ÷** below.
- **Tap one to start a round of 20 problems** of that kind. The Pixoo shows the
  problem, like `5×3 = ?`, and the phone shows a number pad. Typed digits show up
  on the Pixoo in place of the `?`. Tap **✓** to answer.
- **Right:** a big green check mark on the Pixoo and the phone.
- **Wrong:** a red cross, and the Pixoo shows the problem with the right answer
  for a moment.
- **After 20 problems:** the score (like 17 / 20) and up to five stars, then
  back to the menu after 8 seconds, or straight away with **OK**.

Each round starts easy and gets harder, up to early middle school:

| | First problems | Last problems |
|---|---|---|
| **+** | like 3 + 8 | up to 120 + 120 |
| **−** | like 9 − 4 | up to 120 − 119 (never below zero) |
| **×** | 2s and 3s | up to the 12 times table |
| **÷** | like 6 ÷ 2 | up to 144 ÷ 12 (always comes out even) |

Small problems show on one line on the Pixoo. Ones too wide for it (like
120 + 115) are stacked, like in a school notebook.

**Hold to stop** (2 seconds) ends a round early. **Hold for settings** has the
Pixoo's address and a button to put the Pixoo back on its clock. After 20
minutes with no taps the Pixoo goes back to its clock by itself; the next tap
brings the game back.

## Where things are

- `src/math.ts`: the problems, and how hard they get.
- `src/frame.ts`: what the Pixoo shows, drawn as 64x64 pixels.
- `src/App.tsx`: the phone screens and the game.
- `src/sound.ts`: the sounds (made on the phone, no sound files).
- `src/pixoo.ts`, `src/divoom.ts`: finding and talking to the Pixoo (same as
  pixoo-elevator).
- `src/font.ts`: the tiny pixel fonts.

## Try it in a browser

```
npm install
npm run dev
```

A copy of the Pixoo screen shows next to the number pad, and the real Pixoo
follows along if it's on the same Wi-Fi.

## Put it on the phone

Needs Android Studio, Java 21 and the Android SDK, set up as for
pixoo-elevator. With the phone plugged in (USB debugging on):

```
npm run build
npx cap sync android
cd android
gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Or `npm run android` to open it in Android Studio and press Run.

The app finds the Pixoo with Divoom's lookup service. If that fails, it asks
for the address, with directions for finding it in the Divoom app. It keeps
its own saved address, separate from pixoo-elevator's.
