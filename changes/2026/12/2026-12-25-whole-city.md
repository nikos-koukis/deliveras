---
packages: [shared, server, client, scripts]
type: feat
---

# Realistic Patras: the whole city

Everything between the port and Psila Alonia now looks as good as Plateia Georgiou did in the first sample.

- **Port and coast:** the real shoreline, moles, quays, railway, lighthouse and a ferry at its berth.
- **Green and open ground:** parks, wild ground, excavations and car parks with marked bays.
- **Landmarks:** churches, the Roman Odeon, ruins and the castle on its hill, built from their real outlines
  and floodlit at night.
- **Unnamed streets** are on the map and can be ridden.
- **City edge:** plain buildings, fields and hills instead of a grey void.
- **Traffic signs:** about 1,500, derived from the map: STOP, no entry, one-way, forbidden turns, no parking,
  pedestrian street and car park.
- **Day or night:** the start screen lets every rider keep the day, the night, or the changing sky of the city clock.
  It is remembered, and changes nothing for others.
- **Engine sound:** recordings of two real mopeds, one idling and one riding. The revs climb and drop through four
  gears, and fall when you let go of the gas. Up to four other riders are heard within 60 m.
- **Mute:** a button at the top left, or `M`. It silences the whole game and is remembered.
- **Loading screen:** shows in percent how much of the city has arrived and been drawn. When a download fails, it
  says so and offers another try.
- **Night:** lamps in narrow streets and car parks, lights on the ferry, and a flashing lighthouse.

## Changes to existing behaviour

- Riders start at the kerb of Korinthou, beside Plateia Georgiou, looking the way the traffic goes. Before, they stood
  on the paving of the square. Everyone gets the first of seven places that is free, 8 m apart, so that nobody blocks
  the view of the rider in front.
- The start form comes up only when the game can be played: everything is downloaded and the picture runs smoothly.
  Before, it was there at once, while the city was still arriving and the picture froze. The map and the photographs
  no longer wait for each other. The sound is opened then too, so pressing start no longer makes the picture stop.
- Every street is named once per junction, usually with both names on one post. Before, two to four posts repeated
  them. The plates no longer stand in walls or behind balconies, and hang where riders can read them on the way.
- Parked cars look the way the traffic goes. All of them stood the wrong way round, and some stood across another
  street. They now also show which way a one-way street runs.
- The scooter now steers under power even when something holds it still, so gas and steering get it past a car
  it met head-on in 2 to 4 seconds. Before, it took 7 to 11.
- A scooter fits past a standing car nearly everywhere. Lanes keep clear of the walls, and what closed a narrow
  street was left out: about 300 parked cars, a few trees and lamps. No cars go into the narrowest alleys, such as
  Artemidos and Sifnou. Before, 5% of the lanes were closed, for up to 26 m; now it is two spots of 2 m.
- Cars turn like cars. The front wheels steer and the rear ones follow, the body leans a little, and the wheels
  roll. Before, a car spun round its middle in jerks of 7 degrees. Tighter bends are taken slower.
- Turning cars stay on the road. They used to drive over the pavement at one turn in four, and through a wall, a
  lamp or a sign at some corners. The driver now looks out for riders on the inside of the turn as well.
- The horn is a recording of a real motorbike horn. Its licence asks for the author's name, which now stands next to
  the map credit at the bottom of the screen.
- The horn is short, and can sound again after 0.35 s instead of 0.7, so a quick double honk works. The others hear
  exactly as many honks as the rider gave.
- Drivers see which way a rider goes. They used to take one who came straight at them for one who drove off, and
  braked 4 m before the crash instead of 11.
- Many streets are narrower, because their mapped width did not fit between the houses. Cars drive slower on
  streets under 7.5 m and 6 m.
- Cars halt at STOP signs and let the wider street go first. A car waiting at a red light or for a full street no
  longer blocks the junction for everyone else.
- The Apollon theatre moved 15 m back to its real place. The doors of Korinthou 64 and 133 moved by 21 to 25 m.
- An invisible rail keeps riders from falling off the quay.
- `npm run world:build` needs a GeoJSON file from the new query in the README. It fails without a coastline,
  when an address is in the sea, or when a crossing has no street sign. It takes about 40 seconds.
- The page downloads about 1.3 MB more: three textures and a larger city file.

## Watch

- "High" runs at 74 fps on the development Mac, better than the sample. It has not been measured on a weaker
  machine.
- At 12 of 822 approaches the name of the cross street cannot be read before the corner. Most are crooked lanes, two
  are on the wide Trion Navarchon.
- At ten turns, a corner of the car still passes over the edge of the pavement.
- The recorded horn has only been measured, not judged by ear against a scooter in the street.
- STOP signs follow street width, because the map does not say where the real ones are.
