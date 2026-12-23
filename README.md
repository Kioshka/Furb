# Furby Connect+

Talk to a 2016 **Furby Connect** and control everything it can do, straight from your phone's browser. There is no app to install and no server to run.

Hasbro's official Furby Connect World app is no longer available. Furby Connect+ brings the toy back to life over Bluetooth.

### [Open Furby Connect+](https://kioshka.github.io/Furb/)

![Chat, chaos mode, action catalogue and device controls](screenshots.png)

## What you need

- A **Furby Connect from 2016**, the one with LCD eyes. Other Furbies use different technology and will not work.
- **Chrome on Android**. Chrome on a computer with Bluetooth may work too. Safari and Firefox do not support Web Bluetooth.

## Getting started

1. Wake Furby up.
2. Open [the page](https://kioshka.github.io/Furb/) and tap **Connect**, then choose **Furby**.
3. Tap the yellow microphone, allow access, and say **"Hey Furby, dance!"**

If Furby does not show up, close other pages or apps that are connected to it, then turn the phone's Bluetooth off and on.

## Features

### Chat

- **Voice commands** in English, or type instead.
- **Reaction panel** with sounds, moves and antenna colours.
- **Chaos mode**: random lines, eye animations and colours until you press **STOP**. **Turbo** makes it faster.
- **Christmas mode**: Furby sings Jingle Bells note by note, says "Ho Ho", shivers and glows red, green and white. In December the chat gets snow, a Santa hat and a countdown.
- **Optional AI chat**: add your own Claude API key in the settings and Furby answers any question, picking a matching reaction. API use is billed by Anthropic.

| Say | Furby will |
|---|---|
| Dance, sing, beatbox | Perform |
| Tell me a joke | Laugh |
| Meow, burp, hiccup, sneeze, snore, fart | Make that sound |
| I love you, are you hungry, I am sad, boo | React |
| Turn red, yellow, green, blue, purple, white, off | Change its antenna |
| What time is it | Think while the phone tells the time |
| Good morning, good night | Greet you or go to sleep |
| Go crazy | Start chaos mode |
| Merry Christmas | Start Christmas mode |

### Control Lab

Tap the sliders icon at the top of the chat.

| Tab | What it does |
|---|---|
| Actions | Search and play more than 1,400 built-in actions, or play one by number |
| Sequence | Line up actions and play them one after another |
| Music | MIDI player: Furby sings the melody, bass, chords and drums. Also a sound scanner and a piano |
| Mood | Set how excited, displeased, tired, full and well Furby is |
| Device | Any antenna colour, eyes on or off, debug screens, 129 names, device information, known Furbies |
| Sensors | Live antenna, touch, tail, tongue and position readings |
| DLC | Upload, load, activate, deactivate and delete content files |
| Log | Raw messages from Furby |

### MIDI player

A map of about 150 sounds measured on a real Furby Connect is built in: around 100 sung sounds on 22 notes, and a drum kit led by Furby's beatboxing. To add more, run **Quick scan** (about 5 minutes) or **Full scan** (about 40 minutes) in the Music tab. Furby plays its sounds one by one while the phone's microphone measures how each one begins:

- **Pitch** decides which note it can play.
- **Short sounds** stand in for a piano, **long ones** for an organ and **low ones** for a bass.
- **Noises** become a drum kit: dark ones are kicks, bright ones hi-hats, the rest snares.

The player reads the instruments from the MIDI file and picks matching sounds. Furby has one voice, so the melody goes first and the other tracks fill the gaps. Each track can be sung by Furby, played by the phone or switched off. Files and sound measurements stay in your browser. **Save sound map** lets you share the scan or move it to another phone.

### Stopping Furby mid-sentence

While Furby is talking or singing it refuses new actions. On a real Furby Connect we found a way around this:

| Message | Meaning |
|---|---|
| `20 0b` sent to Furby | Stops the current action |
| `20 0d` from Furby | Stopped |
| `20 0c` from Furby | New action accepted |
| `20 07` from Furby | Busy talking, new action refused |

Do not send `20 0b` twice in a row: in our tests Furby then skipped the next action. Its Do Re Mi (input 71) is a G major scale.

In our log every action sent right after `20 0b` was accepted within about 0.1 seconds. Furby Connect+ uses this for music, **STOP** and voice commands.

## Compared with PyFluff

The Control Lab covers the toy controls of [PyFluff](https://github.com/martinwoodward/pyfluff). Some things cannot work in a web page:

- The REST API, command line and MCP server need a computer. Use PyFluff for those.
- Browsers hide Bluetooth MAC addresses and serial numbers, so you pick Furby from a list instead.

## Please be careful

- **DLC uploads can break the toy.** This feature has only been tested against a simulated Furby. Use it at your own risk.
- **Do not guess action numbers.** Some freeze Furby until the batteries are taken out. The known crashing range is blocked.
- Furby Connect has no Bluetooth pairing protection, so anyone nearby can connect to it.

## Privacy

- The page has no server and no analytics. Settings such as sequences and known Furbies stay in your browser.
- Speech recognition is done by the browser. Chrome may send the audio to Google.
- A Claude API key is kept only until you close the page. The key and your messages are sent only to Anthropic. Never put a key in these files.

## Run your own copy

Fork this repository, then turn on **Settings > Pages** for the `main` branch. The page must be served over `https`; opening the file directly will not give it access to the microphone.

| File | Contents |
|---|---|
| `index.html` | Chat, voice commands, chaos mode and Bluetooth connection |
| `lab.js` | Control Lab |
| `actions.js` | Action catalogue |
| `xmas.js` | Christmas mode |
| `music.js` | MIDI player, sound scanner and piano |
| `sounds.js` | Measured sounds: pitch, delay, brightness, attack and sustain |

## Credits

This project builds on work by people who took the protocol apart:

- [bluefluff](https://github.com/Jeija/bluefluff) by Florian Euchner (Jeija) and contributors: the original reverse engineering and action list
- [PyFluff](https://github.com/martinwoodward/pyfluff) by Martin Woodward: the modern Python version and searchable catalogue
- [furby-web-bluetooth](https://github.com/pdjstone/furby-web-bluetooth): proof that it works in a browser

Their licence notices are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

Furby Connect+ is an unofficial fan project. It is not affiliated with or endorsed by Hasbro. Furby is a trademark of Hasbro.
