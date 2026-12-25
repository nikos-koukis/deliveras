# MVP plan

Status: built on 2026-12-25. Open items are in [TODO.md](../../TODO.md). The generated grid and the look were
replaced the same day; see [realistic-city-plan.md](realistic-city-plan.md).

## Goal

One playable shift, alone or with others: join, take an order, find the shop and the house without a map, get
paid.

## Decisions

| Topic       | Decision                                                    | Why                                                                |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| World data  | Ship a generated grid; import OpenStreetMap on request      | Works with no download, and no ODbL data in the repo               |
| Coordinates | Metres from Plateia Georgiou, sea at -z, castle at +z       | The grid is straightened, so the compass, signs and streets agree  |
| Authority   | Server owns orders, wallet, chat range and movement limits  | A modified client cannot pay itself or teleport to the door        |
| Physics     | Rapier in the browser, poses sent at 15 Hz                  | Riding feels instant. The cost: crashes are reported by the client |
| Rendering   | Merged chunks, texture atlases, instancing                  | About 1,700 buildings at 60 fps                                    |
| Look        | Enamel street signs, receipt paper, golden hour             | The signs are how you navigate, so the interface is made from them |
| Closed tab  | Removed at once; a dropped connection has 20 s to come back | No ghost scooters, and a network hiccup does not cost the wallet   |

## Done when

| Check                                                      | Result (2026-12-25)                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run build`, `typecheck` and `lint` pass               | Pass                                                           |
| `npm test` passes                                          | 77 tests                                                       |
| A full delivery works in a real browser with key presses   | Pass: offer, pickup, delivery, base pay plus tip in the wallet |
| Two browsers see each other, chat, shout and honk          | Pass                                                           |
| 60 fps                                                     | 60 fps at 1440×900 on an Apple M4, with up to 6 riders         |
| The importer builds a playable city from a real OSM export | Pass on data checks; not yet ridden in the browser             |
