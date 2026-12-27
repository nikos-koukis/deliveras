---
packages: [client]
type: fix
---

# Sound on iPhones without opening the microphone

- **Fixed: no sound in silent mode.** An iPhone in silent mode mutes the sound of web games until a microphone opens.
  The game now says that it plays sound of its own (`navigator.audioSession`, iOS 17 and later).
- **Fixed: the sound fell asleep and did not come back**, for example after a phone call or a locked screen. Only the
  microphone button woke it up. Now every touch and every key does.
- A phone that shows something else, or is locked, makes no more sound. It comes back with the page.

## Watch

- Music from another app probably stops when a shift starts on an iPhone.
- Safari refuses the microphone while a page only says that it plays sound. So the game says something else for as long
  as the microphone is open.
- Tested in Safari's engine on a computer, which has no silent mode. Nobody has tried it on a real iPhone yet.
