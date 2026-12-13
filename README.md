# TELETEXT FC

The cover pairs the bouncing tile title and Colour 21 television with the stadium weather strip and club carousel. From club selection onward the game uses the original full-size teletext set, paper posters and eight office shortcuts.

## Getting started

Select Play now or pick a club on the TV or in Club line-up. The club's country and division open on page 200. Choose the club and confirm the job to enter the office. Type a three-digit page number or use the buttons on the screen and the posters. Save & exit or the Colour 21 name brings you back to the cover. Continue reopens your office.

The opening exhibition is a looping preview. It never records a match result or changes a career. The tuning sequence lasts under a second. Press a key or tap to skip it. The site follows the device's reduced motion setting.

## Inside the game

- Edit the nickname on your Manager ID. The record shows games played and win rate this season. Select a club in the small table to see its squad or open page 301 for all 20 places.
- Use the weekly checklist to plan training on page 110, reply to news on 120, confirm the starting eleven on 310 and set tactics on 330. Select the yellow ticket to open the match on 302. The ticket shows the live score during play.
- Select News or the live score on the ticker to pause and scroll through headlines. Match reports, standings and transfers come from the saved game. The weather headline uses the match weather report when available. No other scores from the current round appear until full time.
- The numbers above the portraits are collector card numbers. Goals, wins and league titles get their own pixel graphics. On a narrow screen, scroll below the TV for the panels.

The browser stores one career locally. Confirming a new career replaces that save. The optional nickname stays on this device and can be reset by clearing the field. Different websites and standalone files may keep separate browser storage.

## Running the source

Serve this directory using a local HTTP server. With Python 3, run the following command from the folder containing index.html.

    python3 -m http.server 8000 --bind 127.0.0.1

Visit http://localhost:8000/ in your browser. For a static host such as GitHub Pages, keep index.html and the css, data, fonts, img and js directories together at the publishing root. The tools directory contains optional data preparation scripts. The source loads JSON via fetch and uses native JavaScript modules. The separate HTML preview bundles these resources for direct opening.

## Credits

The original game, simulation, bouncing title and teletext elements come from Evan Xia's TELETEXT FC project. AI assistance was used to adapt the interface, integrate the two versions and test the interactions. The cover uses HTML, CSS and the game's SVG match animation.

Club crests and player portraits come from TheSportsDB. Live stadium weather uses CSE 2004 APIs with fallback services. Remote images and live data need an internet connection. See page 101, subpage 2 for further sources and the fonts directory for typeface credits.
