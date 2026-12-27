# Credits

Everything in the game that somebody else made, and what its licence asks for.

| What                                                                    | Source                                                                                                              | Licence                                                   | What it asks for                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Streets, buildings, squares, parks, coast, trees, traffic lights        | [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)                                               | ODbL                                                      | The credit line in the game (`client/src/hud/Credits.tsx`). Do not remove it.         |
| Ground, wall, roof and bark photographs in `client/src/assets/textures` | [Poly Haven](https://polyhaven.com)                                                                                 | CC0                                                       | Nothing                                                                               |
| Horn in `client/public/sounds/scooter-horn.wav`                         | [MZ ETZ250 motorcycle horn](https://freesound.org/people/Silbad/sounds/414264/) by Silbad, Freesound                | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Name, link, licence and a note that it was cut, here and in the game (`Credits.tsx`). |
| Riding engine in `client/public/sounds/engine-run.wav`                  | [Mofa - Schwalbe, Motorenlaufen](https://freesound.org/people/BockelSound/sounds/488695/) by BockelSound, Freesound | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Name, link, licence and a note that it was cut, here and in the game (`Credits.tsx`). |
| Idling engine in `client/public/sounds/engine-idle.wav`                 | [moped-start-go-return-stop](https://freesound.org/people/ahnoj/sounds/127592/) by ahnoj, Freesound                 | CC0                                                       | Nothing                                                                               |

Poly Haven originals: `asphalt_04`, `square_concrete_pavers` (sidewalk), `granite_tile_04` (pedestrian),
`marble_01` (plaza), `painted_plaster_wall` (plaster), `clay_roof_tiles_02` (roof-tiles),
`concrete_floor_worn_001` (concrete), `bark_platanus` (bark), `palm_tree_bark` (palm-bark), `leafy_grass`
(grass), `gravel_ground_01` (earth) and `old_stone_wall` (stone-wall), all at 1K.

Phones with low graphics get a copy of each at half the width and height. After changing a photograph, make its copy
again: `cwebp -m 6 -sharp_yuv -q 85 -resize 512 0 color.jpg -o color-small.webp`.

The horn is one honk of the recording's preview file (MP3, 22 kHz), shortened to 0.24 s by leaving out the middle
of the long tone, and levelled.

The engine sounds come from the preview files too (MP3, reduced to 22 kHz mono). Riding is 2.5 s from 0:52 and idling
1.9 s from 0:51, without the rumble below 45 Hz. The end of each is blended into its start, so that they can repeat.

Buildings, balconies, trees, vehicles, landmarks and signs are drawn by the code in this repository.

## Adding vehicle models

Models under CC-BY need the author's name, a link and the licence, here and somewhere players can read it. Put
the originals in `assets/raw/` (ignored by git) and commit only the reduced copies in `client/public/models`.
