---
packages: [client, server, shared]
type: feat
---

# Play on a phone, and see who is playing

- **Touch controls:** arrows under the left thumb, gas and brake under the right one, a horn, and one green button for
  the next step of an order. A thumb can slide from one button to the next. They only show on touch screens.
- **Order, compass and wallet** are smaller on touch screens and leave the road free. The chat folds into a button
  with a dot for news, and also holds the three shoutouts.
- **Upright phones** see a wider piece of the street. Before, only a slit of 29 degrees fit across.
- **Sharper on phones:** up to two dots per CSS pixel on both graphics settings, so that signs can be read. When
  frames come late it drops back to one by itself.
- **Players right now:** the start form says how many people play, and refreshes every 20 seconds. During the ride the
  number is on phones too. On a computer "Στον δρόμο" is now called "Παίζουν τώρα".
- The server answers `GET /players` with that number. Asking it also wakes a sleeping server, which used to be a
  request to the health check.

## Watch

- Deploy the server together with the page. With an older server the start form just does not show the number.
- A rider who loses the connection counts for up to 20 more seconds, for as long as their place is kept.
- Tested with emulated phones and two fingers in Chromium. Nobody has held a real one yet, and Safari on an iPhone
  has not been tried.
