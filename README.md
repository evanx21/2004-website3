# TELETEXT FC

The cover pairs the bouncing tile title and Colour 21 television with the stadium weather strip and club carousel. From club selection onward the game uses the original full-size teletext set, paper posters and eight office shortcuts.

## Getting started

Select Play now or pick a club on the TV or in Club line-up. The first time you play, enter a manager nickname or choose Use Gaffer. Page 200 opens at your club's country and division. Choose the club and confirm the job to enter the office. Type a three-digit page number or use the buttons on the screen and the posters. Save & exit or the Colour 21 name brings you back to the cover. Continue reopens your office.

The opening exhibition is a looping preview. It never records a match result or changes a career. The tuning sequence lasts under a second. Press a key or tap to skip it. The site follows the device's reduced motion setting.

## Inside the game

- Open About Teletext FC on the cover for Evan Xia’s three-page matchday programme. Turn the pages with the buttons or the left and right arrow keys. Escape returns to the game.
- Before kick-off, the weather strip on page 302 shows the change in expected goals (xG) and energy cost compared with fine weather. Open page 400 to try five weather scenarios without changing the fixture. On page 330, change tempo or pressing to see how the weather affects your tactics. Conditions are fixed at kick-off. Estimates are identified separately from live API readings.
- Goals and substitutions appear on the pitch. The line below it tracks the clock, goals and red cards. At half-time, compare the teams and choose Subs, Tactics or Team talk. At full time, use Player, Stats or Match log to see the top performance, final numbers or every event in reverse order.

- After a dismissal, open Job Centre on page 180. Select a club to see its position, points and record before applying. If all five turn you down, another club offers you a job. A mid-season appointment keeps both leagues' results and fixtures, transfers and player statistics. After the last matchday, the next job starts in the new season with promotion and relegation applied. Club select on page 200 starts over if you confirm.
- A strong run can bring a direct offer while you still have a job. After five games in charge, win four of the last five, or take at least ten points while in the top three or three places above your board target. Interested clubs consider your reputation and their own results. Look for the offer in the office or on page 180. Accept, decline or reply later, before the displayed matchday. Invitations are at least seven rounds apart in a season. Page 150 records a move with an arrow to your new club.
- Edit your name on your Manager ID, the club selection screen or beside Coach on pages 150 and 180. The record shows games played and win rate this season. Select a club in the small table to see its squad or open page 301 for all 20 places.
- Use the weekly checklist to plan training on page 110, reply to news on 120, confirm the starting eleven on 310 and set tactics on 330. Select the yellow ticket to open the match on 302. The ticket shows the live score during play.
- On page 310, press Auto Pick. Strongest XI uses today's ratings, including fatigue. Light, Moderate and Heavy rotation aim to rest 2, 4 and 7 of those starters respectively. The picker favours tired players for rest and looks for healthy cover in the same position with at least 70% fitness. REST shows how many it can rotate. Each choice starts from the strongest XI. Green arrows mark players coming in since your previous selection. FIT is the average fitness of the new team. You can still adjust the lineup by hand before confirming.
- Select News or the live score on the ticker to pause and scroll through headlines. Match reports, standings and transfers come from the saved game. The weather headline uses the match weather report when available. No other scores from the current round appear until full time.
- On page 200, compare home grounds, key players and board targets. Difficulty is an estimate based on the starting XI's rank in its division. The strongest six are Easy, the next eight Medium and the last six Hard. This guide has no effect on the simulation.
- Select a numbered player card to turn it over. The back shows a profile before you take a job and season totals during your career. On a portrait phone, press CARDS on the TV. Scroll below the set for the manager's panels.
- At kick-off the posters give way to match statistics and a running event log. Possession counts simulated minutes with control of the ball. Shots on target count goals and saves. In a match resumed from an older version, possession and ordinary fouls start counting from the upgrade.
- The yellow ticket and the pitch use the match weather. Rain, snow, sunshine and floodlights depend on conditions at kick-off. Page 400 lets you switch to your town. Stadium daylight comes from the weather service when available, otherwise the game uses local stadium time. An offline temperature is marked Est.
- At full time, switch clubs in Ratings to see both teams. Select Paper to read The Teletext Times. Read paper in the office opens the latest issue, with up to eight issues from this season. Use the arrows to turn pages and Escape to close. Trophies or page 150 opens the cabinet for both divisions, drawn from the last 60 career records.
- Press M or the sound button to mute the controls, crowd and final whistle. The browser remembers your choice. Save & exit confirms a successful local save and pauses any live match.

The browser stores one career locally. Confirming a new career replaces that save. The optional nickname stays on this device and can be reset by clearing the field. Different websites and standalone files may keep separate browser storage.

## Running the source

Serve this directory using a local HTTP server. With Python 3, run the following command from the folder containing index.html.

    python3 -m http.server 8000 --bind 127.0.0.1

Visit http://localhost:8000/ in your browser. For a static host such as GitHub Pages, keep index.html and the css, data, fonts, img and js directories together at the publishing root. The tools directory contains optional data preparation scripts. The source loads JSON via fetch and uses native JavaScript modules. The separate HTML preview bundles these resources for direct opening.

## Credits

The original game, simulation, bouncing title and teletext elements come from Evan Xia's TELETEXT FC project. AI assistance was used to adapt the interface, integrate the two versions, implement the match reports, weather effects and sound, and test the interactions. The cover uses HTML, CSS and the game's SVG match animation.

Club crests and player portraits come from TheSportsDB. Live stadium weather uses CSE 2004 APIs with fallback services. Remote images and live data need an internet connection. See page 101, subpage 2 for further sources and the fonts directory for typeface credits.
