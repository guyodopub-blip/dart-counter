# Oche — UX spec: language selection & celebration animations

Status: **implemented** (v1.1.0). Code references are given for each section.

---

## 1. Language selection

### 1.1 Principles
| Principle | Decision |
|---|---|
| French is the default | The app always starts in French on first launch, whatever the browser/OS language (`DEFAULT_LANG = 'fr'`, `<html lang="fr">`, French manifest). |
| Always reachable | The selector is **never more than one tap away**, on every screen, including during a game. |
| Self-describing indicator | A **globe + language code pill** (`🌐 FR`) in the top bar, with a brass outline so it stands apart from other buttons. |
| Native names | Languages are listed in their own language (Français, English, Español, Deutsch) so users can find theirs even if they don't read the current one. |
| Instant, reversible | Selecting a language re-renders immediately, with no reload and no loss of the game in progress. A toast confirms it ("Language: English"). |

**Why a code badge rather than flags:** a flag stands for a country, not a language (French is also spoken in Belgium, Switzerland and Québec; Spanish in Mexico). Flag emoji also show up as plain letters on Windows. The `FR / EN / ES / DE` badge reads the same on every platform and is accessible.

### 1.2 Placement
| Location | Element | Purpose |
|---|---|---|
| Top bar (all screens) | `🌐 FR` pill → bottom-sheet dialog | Main entry point, always visible. Its `aria-label` is "Langue : Français. Changer de langue". |
| Home, first launch only | Welcome card: "L'application est en français… bouton **FR** en haut de l'écran" + **Continuer en français** / **🌐 Changer de langue** | Makes the default explicit and shows where the control lives. |
| Settings (⚙ in top bar) | Full radio list with ✓ on the current language + hint "La langue par défaut est le français." | Place where people look for settings. |
| In-game menu (⋯) | "🌐 Langue (FR)" entry | Change language mid-game without leaving the match. |

### 1.3 User journey
1. **First launch.** The UI is in French. A brass-bordered welcome card at the top of the home screen says the app is in French and points to the FR pill, which has the same brass style.
2. **Option A: keep French.** "Continuer en français" hides the card for good (`prefs.langChosen = true`).
3. **Option B: change.** "Changer de langue" (or the pill) opens the dialog. Each language is a 52 px row with a code badge, its native name, and ✓ on the current one. One tap applies it, closes the dialog and shows a toast. The welcome card disappears because the choice has been made.
4. **Later visits.** The saved language is applied before the first render. The pill always shows the active code.
5. **During a game.** Use the pill in the game top bar or ⋯ → Langue. Scores, undo history and the game state are untouched.
6. **Reset.** "Erase all data" goes back to French and shows the welcome card again, like a fresh install.

### 1.4 Rules & edge cases
- Unknown or missing language codes fall back to French. A key missing from a translation falls back to the French string (`t()` in `js/i18n.js`). A test checks that every language has every key.
- Player names are never translated. Dates use the language's locale (`toLocaleString(locale())`).
- Game descriptions in the history are rebuilt from the game config at display time, so past games show in the current language.
- Adding a language means adding one entry to `LANGS` and one dictionary to `DICTS`.

---

## 2. Celebration animations for big shots

### 2.1 Principles
1. **One celebration per dart.** If several triggers apply, only the highest tier plays, and a turn-level event beats a dart-level one. For example, the third T20 of a 180 plays "180", not "T20".
2. **Never block scoring** except for the winning shot. Effects sit on a layer that ignores taps, so a fast scorer can keep entering darts. A new celebration replaces the banner still on screen.
3. **Rarity scales with intensity.** Common events (a T20 for a good player) get a short, quiet effect. Rare events get screen-wide effects.
4. **The winning shot is in its own class.** It is longer, it takes over the screen, it is the only one that briefly locks input, and it ends on the result screen.
5. **Negative events are not celebrated.** A bust gets a low "buzz" sound, a red toast and a long vibration, and nothing celebratory.
6. **Everything can be switched off.** Animations and sounds are separate settings. `prefs-reduced-motion` is respected automatically.

### 2.2 Tiers
| Tier | Name | Duration | Visual | Sound | Haptics (Android) |
|---|---|---|---|---|---|
| 1 | **Shot** (one remarkable dart) | 1.0 s | The dart's slot pulses brass, ~15–20 sparks burst from it, small pill banner ("TRIPLE 20 !") | Short bright "ting" (or "thunk + chime" for the bullseye) | 15 ms |
| 2 | **Big turn** | 1.6 s | Big pop-in banner in brass with the number (e.g. "140 !") and a line with the player's name; 45–70 sparks; light colour flash | Rising 3–4 note arpeggio, faint crowd | 30-40-30 ms |
| 3 | **Huge** (exceptional) | 2.8 s | **Stamp**: gold gradient title drops in from 3× scale, tilted −6°, with a blur that clears; screen-wide confetti rain (140–220 pieces); 2–4 fireworks; colour flash; **screen shake** (0.55 s) | Brass fanfare (G-C-E-G) + crowd roar swell | 60-50-60-50-140 ms |
| 4 | **Winning shot** | 3.6 s, can be skipped with a tap after 1.2 s, then the result dialog | See §2.4 | Long fanfare ending on a held chord + low boom + crowd (3.4 s) + firework pops | 100-60-100-60-320 ms |

### 2.3 Triggers per game mode

#### X01 (301 / 501 / custom)
| Event | Trigger condition | Tier | Banner (FR / EN) |
|---|---|---|---|
| Treble 20 | Dart T20 that scores (player is "in", not a bust) | 1 | TRIPLE 20 ! / TREBLE 20! |
| Bullseye | Dart 50 that scores | 1 + **ripple** (red/green rings from the slot) | PLEIN CENTRE ! / BULLSEYE! |
| Ton | Turn total 100–139 | 2 | « 108 ! » + "Belle volée, {name}" |
| Ton-40 | Turn total 140–179 | 2 (stronger flash, more sparks) | « 140 ! » + "Énorme volée !" |
| **180** | Turn total 180 | 3 | 180 ! + "Le maximum, {name} !" |
| Leg won | Checkout < 100 that does not end the match | 2 (green) | MANCHE ! + "{name} finit à {value}" |
| Big checkout | Checkout ≥ 100 that does not end the match | 3 (green/brass) | FINISH 121 ! |
| **Nine-darter** | Leg won in 9 darts from 501 | 3 (white/gold, 4 fireworks, densest confetti) | MANCHE EN 9 FLÉCHETTES ! |
| Winning shot | Checkout that wins the match | 4 | {NAME} remporte la partie ! + green badge "Finish à 121" or "Manche en 9 fléchettes !" |
| *(no celebration)* | Bust; T20 thrown before being "in" under double/master/bull-in | – | Bust: red toast + buzz |

#### Cricket
| Event | Trigger condition | Tier | Banner |
|---|---|---|---|
| Triple | A treble on 15–20 that adds marks (target still live for you or open for an opponent) | 1 (T20 uses the "Triple 20" variant) | TRIPLE 18 ! |
| Bullseye | Double bull that adds marks | 1 + ripple | PLEIN CENTRE ! |
| Target closed | A dart reaches 3 marks on a number | 1 (green sparks, soft "tick") | 17 FERMÉ |
| 6+ marks | Turn with 6–8 marks | 2 | 6 MARQUES ! |
| Hat-trick | 3 darts on the bull in one turn, ≥ 3 marks | 2 (red flash) | HAT-TRICK ! |
| **White Horse** | 3 trebles on 3 **different** numbers in one turn, 9 marks | 3 (white/cream/gold) | CHEVAL BLANC ! + "3 triples différents" |
| 9 marks | 9-mark turn that is not a White Horse (e.g. T20 ×3 scoring) | 3 | 9 MARQUES ! |
| Winning shot | The dart that closes everything with the best score, or the end of the round limit | 4 | {NAME} remporte la partie ! (+ "Cheval blanc !" etc. if the winning turn qualifies) |

#### Around the World
| Event | Trigger condition | Tier | Banner |
|---|---|---|---|
| Skip | Double or treble on the target when "skip 2/3" is on | 1 (brass sparks, "whoosh") | +2 CASES ! / +3 CASES ! |
| Treble 20 / Bullseye | Hit on target 20 with a treble, or on the bull target with a 50 | 1 | as in X01 |
| Hat-trick | 3 hits out of 3 darts in a turn | 2 | HAT-TRICK ! |
| Winning shot | Hit on the last target | 4 | {NAME} remporte la partie ! |

### 2.4 Big shot vs winning shot
| | Big shot (tiers 1–3) | Winning shot (tier 4) |
|---|---|---|
| Screen | Game stays fully visible and usable | **Dims and freezes** behind a radial vignette, so the game is literally over |
| Input | Never blocked | Darts and undo are ignored until the sequence ends or the user taps (allowed after 1.2 s). This stops a stray tap from scoring after the game is over. |
| Headline | The shot ("180 !", "CHEVAL BLANC !") | **The winner's name**, white with a gold glow, zooming in from 0.2× with a blur that clears and an overshoot. Bouncing 🏆 above it, "remporte la partie !" below. |
| Context | – | Green badge recalling *how* the game was won (finish value, nine-darter, White Horse…) |
| Particles | Sparks from the dart, or a single confetti rain (tier 3) | A **volley of 7 fireworks** over 2.6 s, alternating board colours and gold, + 220 confetti + white flash + shake |
| Sound | ≤ 1.5 s jingle / fanfare | Fanfare that **resolves** on a held tonic chord + low boom + 3.4 s crowd + firework pops: an ending, not a highlight |
| Ending | Fades out by itself | Hands over to the result dialog ("Annuler la dernière fléchette" / "Voir les statistiques"), then the stats screen |

### 2.5 Accessibility & settings
- **Settings → Célébrations**: Animations on/off, Sound effects on/off, plus **Preview** buttons (T20, 140, 180, White Horse, 🏆).
- **Reduced motion** (OS setting): no particles, no shake, no pulse, no flash. Banners only fade in and out. Settings shows a note explaining this.
- **Screen readers**: every celebration is announced in an `aria-live="polite"` region ("180 ! Le maximum, Alice !"). The effects layer is `aria-hidden`.
- **Photosensitivity**: flashes are single and short (0.5 s, ≤ 55 % opacity, screen blend), never repeated strobes.
- **Sound**: generated with WebAudio when needed (no files, works offline), master volume 0.35, only after a user tap (the dart key), as browsers require.

### 2.6 Implementation map
| Concern | File |
|---|---|
| Trigger detection (pure, unit-tested) | `public/js/celebrate.js`, `tests/celebrate.test.mjs` |
| Recipes, particles, banners, sounds, haptics | `public/js/fx.js` |
| Keyframes & tier styles | `public/css/app.css` → "Celebrations" |
| Hook into scoring (`throwDart`), settings UI, previews | `public/js/app.js` |
| Translations of banners | `public/js/i18n.js` → `fx.*` keys |
