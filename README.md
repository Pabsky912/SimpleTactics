# SimpleTactics

A fast, chess-like WW2 tactics game for Android phones. Two made-up nations,
**Valdoria** (blue) and **Kessmark** (red), fight over a map of the Ardennes.
There are no dice: every fight is decided by numbers you can see.

## How a match works

1. **Deploy (30 s):** both players get the same army and place it in secret in
   their two edge columns. Then both armies are revealed.
2. **Battle:** players take turns. Each turn gives **3 orders** (the first
   player gets 2 on the very first turn). Each unit can act once per turn.
3. **Clock:** choose the time per player on the main menu: 1 min, 1:30
   (default), 3 min, 5 min, or **No limit**. It only runs on your turn, like
   chess blitz. Run out and you lose. With no limit, deployment is untimed too.
4. **Win** by capturing the enemy **Flag**. After 20 turns each, the side with
   more strength left wins.

| Unit | Count | Moves | ATK | DEF | Cost |
|---|---|---|---|---|---|
| Flag | 1 | 1 tile any direction (chess king); cannot attack | 0 | 1 | 1 |
| Infantry | 4 | 1 tile straight; +1 DEF in forest or town; can wade rivers | 2 | 2 | 1 |
| Tank | 2 | Up to 3 straight; stops in forest; −1 ATK into forest/town | 3 | 2 | 2 |
| Cavalry | 2 | L-shaped jump (chess knight) | 2 | 1 | 1 |
| Artillery | 1 | Moves 1, or fires 2–3 tiles away in a straight/diagonal line | 3 | 1 | 2 |

**Combat:** attack beats defense only if it is strictly higher.
+1 attack for every other friendly unit touching the target (support).
−1 defense if the target is touched on 2+ straight sides (flanking).

Modes: two players on one phone, or against the computer (Easy, Normal, Hard).

**Tutorial:** six short hands-on lessons, one per unit plus rivers and
bridges. Each lesson is a small position with one goal, a hint, and a restart.

## Install on your phone

Every push builds an APK on GitHub (see `.github/workflows/android.yml`).
Open this repository's **Releases** page on your phone, download
`SimpleTactics.apk` from the newest pre-release, open it, and allow your browser
to install unknown apps when Android asks.

## Project layout

- `www/`: the game (plain HTML/CSS/JavaScript, no dependencies)
  - `rules.js`: rules engine, pure logic
  - `ai.js`: computer opponent (beam search over whole turns)
  - `tutorial.js`: tutorial lessons (positions, goals, and a tested solution each)
  - `game.js`: screens, touch input, animations, sound, clocks
- `android/`: a small Android app that shows `www/` fullscreen in landscape
- `tests/rules.test.js`: rules and AI tests (`node tests/rules.test.js`)

## Develop

- Play in a desktop browser: open `www/index.html` and use a landscape window.
- Build the APK locally (needs the Android SDK and JDK 17+):
  `cd android && ./gradlew assembleRelease`

The APK is signed with a shared test key (`android/debug.keystore`, password
`android`) so new builds install over old ones. Publishing on Google Play
needs your own private release key instead.
