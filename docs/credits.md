# Credits

Everything in the game that somebody else made, and what its licence asks for.

| What                                                                | Source                                                                                               | Licence                                                   | What it asks for                                                                      |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Streets, buildings, squares, parks, coast, trees, traffic lights    | [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)                                | ODbL                                                      | The credit line in the game (`client/src/hud/Credits.tsx`). Do not remove it.         |
| Ground, wall, roof and bark photographs in `client/public/textures` | [Poly Haven](https://polyhaven.com)                                                                  | CC0                                                       | Nothing                                                                               |
| Horn in `client/public/sounds/scooter-horn.wav`                     | [MZ ETZ250 motorcycle horn](https://freesound.org/people/Silbad/sounds/414264/) by Silbad, Freesound | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Name, link, licence and a note that it was cut, here and in the game (`Credits.tsx`). |

Poly Haven originals: `asphalt_04`, `square_concrete_pavers` (sidewalk), `granite_tile_04` (pedestrian),
`marble_01` (plaza), `painted_plaster_wall` (plaster), `clay_roof_tiles_02` (roof-tiles),
`concrete_floor_worn_001` (concrete), `bark_platanus` (bark), `palm_tree_bark` (palm-bark), `leafy_grass`
(grass), `gravel_ground_01` (earth) and `old_stone_wall` (stone-wall), all at 1K.

The horn is one honk of the recording's preview file (MP3, 22 kHz), shortened to 0.6 s by leaving out the middle
of the long tone, and levelled.

Buildings, balconies, trees, vehicles, landmarks and signs are drawn by the code in this repository.

## Adding vehicle models

Models under CC-BY need the author's name, a link and the licence, here and somewhere players can read it. Put
the originals in `assets/raw/` (ignored by git) and commit only the reduced copies in `client/public/models`.
