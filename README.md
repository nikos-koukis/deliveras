# deliveras.fun

A 3D multiplayer delivery game in the browser. You ride a papaki through central Patras and find the
address from text clues, street signs and house numbers. There is no minimap and no GPS: a compass shows
where the sea (north) and the castle (south) are, and that is all. The streets are the real ones, with traffic,
traffic lights and a day that turns into night. You can also pick day or night before the shift starts.

## Run it

Needs Node 24. The hosts read the same version from `package.json`.

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. Open a second tab to see another rider. `npm run dev` starts three things: a
watcher for the shared types, the game server on port 2567 and the client on port 5173. `Ctrl+C` stops all of
them.

## Controls

| Key             | Action                                    |
| --------------- | ----------------------------------------- |
| `WASD` / arrows | Ride                                      |
| `Space`         | Brake and drift                           |
| `E`             | Accept an order, pick it up, hand it over |
| `H`             | Horn                                      |
| `V`             | Open or close the microphone              |
| `M`             | Mute the game, not the voices             |

On phones and tablets the left thumb steers, honks and opens the microphone, and the right one holds the gas or the
brake. The brake reverses once the scooter stands still. One green button accepts an order, picks it up and hands it
over. The game works upright and on its side; on its side more of the street fits. Drifting needs a keyboard.

On an iPhone the bars of Safari only go away when the game is opened from the Home Screen: share button, then "Add to
Home Screen". The start form remembers the last name and colour.

If the picture stutters, choose "Χαμηλά" under "Γραφικά" on the start screen; on a phone it is under "Ρυθμίσεις".
"Υψηλά" is sharper, with shadows further out and lights that glow. Either way the resolution drops a little by itself when frames come late.
Phones start on "Χαμηλά", which also has smaller photographs of the ground and the walls. "Υψηλά" gives them the same
picture as a computer, and the choice is remembered.

**Does it stutter?** Two numbers show why during the ride: pictures per second ("καρέ") and the milliseconds to the
server and back. The one that is too bad turns red: under 30 "καρέ" it is the device, so try "Χαμηλά"; above 200 ms it
is the connection or the server.

## Find an address

- House numbers rise along every street from its sea end or its east end, odd ones on one side and even ones on the
  other. The blue plates stick out over the shop windows, so you can read them while riding.
- The street signs at a corner also say which numbers come next: `◀ 40-52` to the left, `55-72 ▶` to the right.

## Voice

Riders talk to each other live. Everyone hears the 8 nearest open microphones, however far away they are.

- Microphones start closed. One tap opens yours and the next one closes it. Leaving the page on a phone closes it too.
- The name of whoever speaks turns green above their scooter and shows up above the microphone button.
- A button at the top left silences the others. Nothing is recorded, and nobody moderates.

The sound goes from browser to browser through a relay at Cloudflare, so riders never see each other's address. The
game server only introduces them to each other. `npm run dev` needs no relay: there the browsers connect directly.
Browsers only give a page the microphone over HTTPS or on `localhost`.

## How a delivery works

1. An offer appears on the phone and stays for 25 seconds. `E` accepts it.
2. Ride to the shop. The glowing zone at the door appears only within 15 m, so you have to read the signs.
3. `E` inside the zone picks up the food. The heat timer starts, and crashes damage the food.
4. Find the house and press `E`. You get the base pay plus a tip for hot, intact food.

Timings and money are in `ORDER_TUNING` in [shared/src/order-rules.ts](shared/src/order-rules.ts).

## Scripts

| Command               | What it does                                              |
| --------------------- | --------------------------------------------------------- |
| `npm run dev`         | Server and client with live reload                        |
| `npm run build`       | Type-checks and builds `shared`, `server` and `client`    |
| `npm start`           | Runs the built game server (it does not serve the client) |
| `npm test`            | All tests                                                 |
| `npm run typecheck`   | Type-checks every package                                 |
| `npm run lint`        | ESLint and Prettier                                       |
| `npm run world:build` | Rebuilds the city data                                    |

| Variable                            | Used by          | Default                                    |
| ----------------------------------- | ---------------- | ------------------------------------------ |
| `PORT`                              | Server           | `2567`                                     |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` | Server           | None, which means no voice                 |
| `VITE_SERVER_URL`                   | Client, at build | Port 2567 on the host that serves the page |

## Host it

Vercel serves the page ([vercel.json](vercel.json)) and Render runs the game server ([render.yaml](render.yaml)).
The server cannot run on Vercel: its free plan closes every connection after 5 minutes, and may spread riders over
machines that know nothing of each other.

1. Render: **New > Blueprint**, pick this repository, **Deploy Blueprint**. `<address>/__healthcheck` answers `OK`
   when it is up.
2. Vercel: import the repository, leave the root directory as it is, and set `VITE_SERVER_URL` to the Render address
   with `wss://` in front. The address goes into the page at build time, so redeploy after changing it.
3. Voice: in the Cloudflare dashboard, create a TURN key under **Realtime > TURN Server**. In Render, open the
   service, then **Environment**, and add its ID as `TURN_KEY_ID` and its secret as `TURN_KEY_API_TOKEN`. Cloudflare
   shows the secret only once. Without the two, everything works except the voice.

After that, every push to `main` updates both. Render restarts only when the server or `shared` changed, and that
ends the running shifts.

- The page may only talk to `*.onrender.com`. For a server on another domain, change `connect-src` in `vercel.json`.
- Render's free plan sleeps after 15 minutes without players and needs about a minute to wake. Opening the page wakes
  it, so the next rider waits for what is left of that minute after loading.
- The free plan includes 5 GB of traffic a month, and a rider uses about 60 MB an hour.
- Voices do not pass through Render. Cloudflare relays 1,000 GB a month for free. An hour of non-stop speech is about
  20 MB for each listener, and silence costs almost nothing.
- Anyone who plays receives a password for the relay that lasts a day. If the traffic at Cloudflare ever looks wrong,
  delete the TURN key and create a new one.

## The city

The game reads [shared/data/patras-world.json](shared/data/patras-world.json), built from OpenStreetMap: real
streets, building footprints, squares, parks, coast, railway, churches, car parks, trees and traffic lights.
Traffic signs follow from it too: which streets are one-way, which street is wider at a crossing. Facades,
background shops, parked cars, the people in [shared/data/patras-pois.json](shared/data/patras-pois.json) and all
house numbers are invented. The real map has too few numbers to play by.

You can ride from the port to Psila Alonia. Around that, plain buildings and hills hide the edge of the map.

To rebuild it from fresh map data:

1. Run this query on [Overpass Turbo](https://overpass-turbo.eu) and export it as GeoJSON to
   `scripts/data/patras.geojson` (ignored by git):

   ```text
   [out:json][timeout:90][bbox:38.2350,21.7220,38.2550,21.7480];
   (way["highway"~"^(residential|living_street|unclassified|tertiary|secondary|primary|trunk|service|pedestrian|footway|steps|tertiary_link|secondary_link|primary_link)$"];
    way["building"];
    relation["building"]["type"="multipolygon"];
    way["place"="square"];
    way["leisure"~"^(park|garden|playground|pitch)$"];
    relation["leisure"~"^(park|garden)$"];
    way["landuse"];
    way["natural"~"^(coastline|wood|scrub|grassland|beach|water)$"];
    way["man_made"~"^(pier|breakwater|quay|lighthouse|tower)$"];
    way["historic"]; relation["historic"];
    way["amenity"~"^(fountain|theatre|place_of_worship|parking)$"];
    relation["amenity"="place_of_worship"];
    way["railway"~"^(rail|narrow_gauge)$"];
    node["highway"="traffic_signals"];
    node["natural"="tree"];);
   out geom;
   ```

2. Run `npm run world:build`. It stops with a list of problems if the result could not be played, for example
   because a street in `patras-pois.json` is missing or a crossing has no room for a street sign.

Without the GeoJSON file, `npm run world:build` **replaces the real city** with a small generated grid.

The map data is under the [ODbL](https://www.openstreetmap.org/copyright), so the credit line at the bottom of
the game has to stay. Phones show it while loading and at the end of the start form, not during the ride. All sources are in [docs/credits.md](docs/credits.md).

## Look at a certain hour

In development, `http://localhost:5173/?ora=21.5` freezes your sky at 21:30. Traffic and other riders are not
affected.

## Structure

| Folder    | Contents                                                                          |
| --------- | --------------------------------------------------------------------------------- |
| `shared`  | Types, message names, order rules and the city data                               |
| `server`  | Colyseus room: orders, wallet, movement checks, traffic and voice introductions   |
| `client`  | React, React Three Fiber and Rapier. Every Greek UI string is in `src/i18n/el.ts` |
| `scripts` | City builder: the generated grid and the OpenStreetMap importer                   |

The server decides orders and payment, and it rejects impossible movement. Physics runs in
each browser, so the server has to trust the crashes a client reports.
