---
packages: [client]
type: feat
---

# Faster loading that no longer gets stuck, and full graphics on phones

## Loading

- **Riders got stuck at 70%.** There the page waited for the last of 7 MB of photographs. When one stopped halfway, it
  waited for ever.
- **Smaller photographs** for phones with low graphics: 1.3 MB instead of 7.2 MB.
- **Starts again by itself** when a photograph fails, or when nothing at all has arrived for 10 seconds. After four
  attempts it says so and offers a button.
- **Kept for the next visit.** Browsers used to ask for all 28 photographs again every time. They now have names that
  change with the file, so nobody gets an old one.
- The bar moves with every photograph instead of every group of three.

| Emulated phone, from opening the page to 100% | Before | First visit | Next visit |
| --------------------------------------------- | -----: | ----------: | ---------: |
| Slow line, 1.6 Mbit/s                         | 48.6 s |      17.9 s |      3.0 s |
| Good line, 9 Mbit/s, processor 4 times slower | 12.7 s |       6.6 s |      4.4 s |

## Graphics on phones

- "Υψηλά" gives a phone the same picture as a computer, with the full photographs. When it is chosen in the form, they
  replace the small ones as they arrive.
- Phones still start on "Χαμηλά". The choice is remembered.

## During the ride

- Pictures per second and the delay to the server are on the screen. The one that spoils the ride turns red. They are
  hidden on phones and in windows that are too narrow for them.

## Watch

- The photographs moved from `client/public/textures` to `client/src/assets/textures`. Commit both folders.
- With "Υψηλά" a phone downloads the 7.2 MB, once.
- Only the photographs start again by themselves. The city file, the sounds and the code of the game do not yet.
- At 75% the device builds the city and the bar stands still, for about 3 seconds on a slow phone.
- "Before" was measured on Vercel and "after" on a local copy with the same headers and the same emulated line.
- The server did not change, so Render does not restart.
