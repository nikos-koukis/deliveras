---
packages: [client]
type: fix
---

# Loading starts again by itself, whatever gets stuck

- The city file, the sounds, the letters of the signs and the code of the game now do what the photographs already did:
  they start again when they fail, or when nothing at all has arrived for 10 seconds. After four attempts the page
  says so and offers a button. Only a missing sound is left out, and the game starts without it.
- Tested by cutting off one file of each kind halfway: the game was ready after 14 to 18 seconds instead of never.
  Nothing is downloaded twice, and loading takes as long as before.

## Watch

- The build writes the names of the files with the game code into the page (`<meta name="scene-file">`, from
  `client/vite.config.ts`). `App.tsx` downloads them before it runs them, because a browser never repeats an `import`
  that got stuck.
- The start page itself, which is what shows the loading bar, cannot start again by itself.
