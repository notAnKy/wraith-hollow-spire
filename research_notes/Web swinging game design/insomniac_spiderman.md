# Insomniac's Web-Swinging Design: Marvel's Spider-Man (2018), Miles Morales (2020), Spider-Man 2 (2023)

Source quality note: the best primary sources are developer interviews in The Ringer (Ryan Smith, 2018), Game Developer (Ryan Smith, 2018; Doug Sheehan/Sheahan, GDC 2024), Game Informer (Sheahan, 2023) and the GDC Vault session listings. The GDC 2019 talk "Concrete Jungle Gym" (Doug Sheahan) and the GDC 2024 talk "Higher, Faster, Farther" are the deepest technical sources, but their slides and transcripts could not be reached (Vault video only). Their content here comes from session descriptions and secondary write-ups. Several pages returned HTTP 403 (NME, Stevivor, GameSpot, Destructoid, the New Frame Plus transcript), so some claims rest on search snippets and are marked as such. The developer's name appears as both "Sheahan" (GDC Vault) and "Sheehan" (Game Developer).

## 1. How the swing physics work, and how they are "cheated" for fun

### Takeaway
The swing is a real pendulum with webs that attach to actual building geometry; there is no sky anchor. Insomniac then layers several invisible assists on top: a best-attach-point picker, arc straightening when the player gives no input, an outward push from walls, web shortening near the ground, tuck-and-dive to reach attach height, auto wall-run on impact, and narrowed streets. Each assist is designed to keep the flow going and to make players "feel like they're better at the game than they are."

### Cited Findings
- **(2018) Physics plus building attachment were non-negotiable from day one.** Swinging was "one of our first or literally the first thing we actually worked on," per game director Ryan Smith. The team's rule was that swinging must be physics-based and webs must attach to buildings, but fun beats realism. — [The Ringer, Sept 2018](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) No preset anchor points.** A web can attach anywhere on a building face, usually near the top, and the exact attach spot sets the trajectory. Smith says the engine "maps the whole building in an optimized way," and gameplay code then picks the best attach point from the player's destination, steering input and the surrounding buildings. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Pendulum first, sideways force was the hard part.** The team started from textbook pendulum motion, and Smith named the sideways (lateral) force as the biggest problem. This comes from a search snippet of a Popular Science article; the page itself would not load. — [Popular Science (snippet)](https://www.popsci.com/marvels-spider-man-ps4-playstation-swinging-physics/)
- **(2018) Core loop.** Holding R2 makes Spider-Man find a nearby object, fire a web at it, swing down, then swing up to keep moving forward. The pendulum movement came first, and other systems were built around it. — [Game Developer, Ryan Smith interview, Oct 2018](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)
- **(2018) Physics only for collision; "custom hero states" drive the movement.** Smith: physics handles collision tests, but custom hero states drive swinging and movement, built on hand-crafted interactions in the Insomniac Engine. — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)
- **(2018) The list of "fudges", all from Smith in The Ringer:** — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
  - Streets are slightly narrower than real scale, because attaching higher gives more forward control and a steeper swing angle.
  - An outward force from buildings gently repels Spider-Man, so it is easier to swing down the middle of a street.
  - When he is slightly above an approaching building, a tuck-and-dive animation drops him to an attachable height.
  - Awnings, fire escapes and water towers have special handling so he clambers over or through them quickly.
  - Hitting a wall transitions into a wall run with little speed loss. Clipping a building corner pushes him off the façade and keeps his momentum. Smith: "You don't slam into a wall and just stop, because you're Spider-Man, you've been doing this for eight years."
  - Extra junctions were added to major avenues, so players navigate around obstacles instead of swinging through open space.
- **(2018) Arc straightening.** If you swing without holding a direction, the game adjusts the arc to keep you moving as straight as possible, where real physics would make you drift side to side. Analog input steers in any direction, and steering directly against your current motion costs momentum. This is secondary analysis by Stanislav Costiuc. — [Game Developer design analysis, Oct 2018](https://gamedeveloper.com/design/marvel-s-spider-man-design-analysis)
- **(2018) Ground rescue.** The web shortens when you get very close to the ground, so the swing doesn't break your flow. This is secondary analysis. — [Game Developer design analysis](https://gamedeveloper.com/design/marvel-s-spider-man-design-analysis); also reported in a Popular Science snippet.
- **(2018) Hard cases: Central Park.** The auto-swing needs nearby buildings, so Central Park is the hard case. Trees and lamp posts were placed as swing opportunities, and Smith said Central Park "defines the overall size of the island." — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can); [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) District design varies the swing.** The Financial District has very tall skyscrapers, which make wide swings easier. Hell's Kitchen has lower buildings and a tighter grid, so players follow the grid or cut over rooftops. Smith warned that if "I can just press one button and just drive through the whole city," engagement drops. — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)
- **(2018) Development time.** By Insomniac's own account, tuning the swing took about 3 years. This is from headlines and snippets; the article bodies did not load. — [GamesRadar](https://www.gamesradar.com/it-took-three-whole-years-for-insomniac-to-get-marvels-spider-mans-web-swinging-just-right); [COGconnected](https://cogconnected.com/2019/06/insomniac-web-swinging-spider-man/)
- **(2023) Stated philosophy.** Doug Sheehan (senior programming director) at GDC 2024 said the team wanted movement that would "feel authentic, but still fantastical." It took "a whole lot of mathematics" to compute speed and trajectory, and the team balanced "natural forces and enhanced physics" against "player control and manipulated forces." His takeaway was to give "players a better sense of control, and making them feel like they're better at the game than they are." His pillars were depth of momentum and action, and pick-up-and-play for all skill levels. — [Game Developer, GDC 2024 coverage](https://www.gamedeveloper.com/programming/how-spider-man-2-s-traversal-physics-sling-a-faster-superhero-fantasy)
- **(2023) What the assists do, from what turning them off reveals.** At low Swing Steering Assist you can web-swing into the ground. You also can't wrap around horizontal obstacles, so swinging under an arch won't launch you skyward. Snippet only. — [Destructoid (snippet)](https://www.destructoid.com/psa-theres-a-swing-steering-assistance-slider-in-spider-man-2/)
- **(Reference, different studio) Treyarch's Spider-Man 2 (2004) as precedent.** That game first put anchor points on building corners, and players were less confused as more anchors were added, eventually extending to all surfaces. Insomniac used it as a reference but considered it clunkier with a higher learning curve. — [Thumbsticks (snippet)](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/); [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success); [GDC Vault, Fristrom postmortem](https://gdcvault.com/play/1025725/Classic-Game-Design-Postmortem-Swinging)

### Inferences
- The recipe is: a real pendulum for the "weight", an attach point picked by scoring candidate points on real geometry for "fairness" and readability, then invisible corrective forces that each target one failure mode. Those failure modes are lateral drift (arc straightening), wall slams (repulsion plus auto wall-run), ground hits (web shortening), and being too high to attach (tuck-and-dive).
- Changing the level geometry, such as narrower streets and extra junctions, is treated as part of the swing design itself. In a procedural city, street width relative to building height directly controls how steep and controllable the swing feels.
- Collisions should be redirected into a traversal state, never stopped. "Never stop the player" is a hard rule.

### Gaps
- No published numbers for rope length, gravity, swing radius, the attach-point scoring weights, or the strength of the wall-repulsion force. These are probably in the GDC 2019/2024 talk videos, which could not be accessed as text.
- The exact way the "sideways force" was solved (constraint projection versus added forces) is not documented in any accessible source.

## 2. How speed is gained, kept and capped

### Takeaway
Speed comes from "trading height for speed" (diving), from releasing at the right point of the arc, and from optional mastery moves: point-launch timing, web zip, corner turns, and slingshot and web wings in Spider-Man 2. Spider-Man 2 is clearly faster than the 2018 game. Assists that prevent stalls are what keep momentum. No hard speed-cap numbers are public.

### Cited Findings
- **(2018) Release point is a deliberate mechanic.** Smith: the team asked "where are those right points to let yourself off the line." Releasing at the end of the swing with jump launches you forward. Releasing earlier sends you down toward street level. — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)
- **(2018) Tester-driven timing.** Release and launch timing were tuned on playtester feedback, to move from "It works for me" to "It works for all these people..." (Smith). — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Fan or guide description of the release sweet spot.** The best boost comes from jumping just as the legs come together and bend up at a right angle to the torso. Jumping earlier costs speed. This is secondary. — [Red Bull guide (snippet)](https://www.redbull.com/za-en/marvel-spiderman-tips-web)
- **(2018) Low skill floor.** Simply pressing and releasing R2 repeatedly, with jump, carries you forward in a straight line. Mastery moves (web zip, point launch, wall-run corner turns) reach "really high speeds." The author judged the skill ceiling "pretty low." This is secondary. — [Game Developer design analysis](https://gamedeveloper.com/design/marvel-s-spider-man-design-analysis)
- **(2018) Speed upgrades in the skill tree.** Midair tricks, double-dash web zips toward buildings or objects, and a timing-based spring after landing. Smith: "start off feeling great and get greater from there." — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success). "Point Launch Boost": press X on contact with the point to greatly boost point-launch distance. This is a guide. — [StrategyWiki / guides (snippet)](https://strategywiki.org/wiki/Marvel%27s_Spider-Man/Skills)
- **(2018) Zip to point rewards timing.** You leap off the perch with more force if the jump is timed to the exact landing moment. This is a guide. — [Red Bull guide (snippet)](https://www.redbull.com/za-en/marvel-spiderman-tips-web)
- **(2018) Pacing context.** Swinging is faster than in Sunset Overdrive, which informed the traversal design. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2023) "Trading height for speed is what swinging does"**, per Sheahan. Web Wings are balanced the same way: diving gains speed but costs height, so gliding far is not always fastest, and players choose between efficiency and speed. Wings deploy with Triangle between swings and last until the next web. Steering uses "standard, inverted flight controls." Players can bank around buildings or dive under tunnels to build momentum for an upward boost. — [Game Informer preview, Sept 2023](https://gameinformer.com/preview/2023/09/15/weaving-a-stronger-web)
- **(2023) Web Wings iteration.** Early playtests led to changes in glide pitch and yaw and in how air momentum works, while keeping a sense of "floatiness." The first input scheme (hold the shoulder buttons and press Triangle) was "an absolute mess" according to playtesters. A single tap of Triangle shipped, and players then used the wings more and enjoyed them more. — [Game Developer, GDC 2024](https://www.gamedeveloper.com/programming/how-spider-man-2-s-traversal-physics-sling-a-faster-superhero-fantasy)
- **(2023) GDC 2024 scope.** The talk covers adding new mechanics such as web wings, and how existing mechanics had to change to handle higher traversal speeds. — [GDC Vault listing](https://gdcvault.com/play/1034327/Higher-Faster-Farther-Evolving-Traversal)
- **(2023) New speed elements.** Wind tunnels that "act as jet streams," and super slingshots. Web Wings are used in low-rise Queens and over the East River. — [PlayStation official "What's new"](https://www.playstation.com/en-gb/games/marvels-spider-man-2/whats-new-in-marvels-spider-man-2/)
- **(2023) Slingshot and corner tether controls, from guides (secondary).** Slingshot Launch (hold L2 + X to charge on the ground, then launch forward), Super Slingshots (fixed orange-lit "runway" launch points), and a "hard corner turn" that tethers a web to a building near a corner to whip left or right (tether: hold L2 + R1 at a tether point). — [Outsider Gaming / guides (snippets)](https://outsidergaming.com/spider-man-2-complete-controls-guide-for-ps5/)
- **(2023) Faster overall.** Side-by-side comparisons show much faster, more streamlined swinging than in the 2018 game. — [GamesRadar](https://gamesradar.com/marvels-spider-man-2-swing-comparison-shows-just-how-much-faster-you-can-travel-through-new-york-city); [Push Square, May 2023 headline](https://pushsquare.com/news/2023/05/marvels-spider-man-2s-ps5-movement-is-much-faster-than-in-previous-games)
- **(2020) Miles Morales.** Venom power lets Miles leap for extra air time during traversal. Jumping at the end of a swing sends him headfirst, often backward, into a reverse swing. This is from a review (secondary). — [TheGamer review (snippet)](https://www.thegamer.com/marvels-spider-man-miles-morales-ps5-review/)

### Inferences
- Momentum is "kept" mainly by removing every way to lose it: wall impacts become wall runs, ground approaches shorten the web, and corners become push-offs. It is "gained" by converting altitude into speed and by timed releases and launches. That makes a skilled player faster without making a novice slow.
- A "timed input on contact" bonus (Point Launch Boost, zip-to-point jump timing) is a cheap, readable skill-expression hook to copy.

### Gaps
- No public numbers for top swing speed, any speed cap, or boost multipliers in any of the three games.
- I found no primary source describing a named "swing boost" mechanic in Spider-Man 2. Guide sources describe the slingshot and the corner tether, but their exact physics (impulse sizes, whether the corner tether keeps speed) are undocumented.
- The "Slow Corner Timescale" setting (see section 5) suggests corner turns can slow time briefly, but I found no developer explanation.

## 3. Skill expression and rewards

### Takeaway
Insomniac deliberately makes the floor very low (hold R2 and it works) and puts depth in optional, rewarded mastery moves: release timing, launch timing, web zip, corner turns and air tricks. Air tricks feed the combat resource (Focus) and XP, so stylish traversal has a mechanical payoff.

### Cited Findings
- **(2018) Air tricks.** Performed mid-air (hold Triangle + Circle and press a direction on the left stick), they earn Focus and XP, and changing tricks mid-fall gives a combo bonus. The skill costs 1 skill point. This is from guides (secondary). — [StrategyWiki / skill guides (snippet)](https://strategywiki.org/wiki/Marvel%27s_Spider-Man/Skills); [Marvel's Spider-Man fandom wiki, controls](https://marvels-spider-man.fandom.com/wiki/Marvel%27s_Spider-Man_controls)
- **(2018) Progression philosophy.** "start off feeling great and get greater from there" (Smith). — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Swing-based collectibles.** Side content built on swinging (backpacks, pigeon chases) was the most enjoyable because it gives detours a purpose. This is secondary. — [Game Developer design analysis](https://gamedeveloper.com/design/marvel-s-spider-man-design-analysis)
- **(2023) "Feel better than you are."** Sheehan's stated lesson is to make players "feel like they're better at the game than they are." — [Game Developer, GDC 2024](https://www.gamedeveloper.com/programming/how-spider-man-2-s-traversal-physics-sling-a-faster-superhero-fantasy)
- **(2023) Low-assist settings for advanced players.** Sheahan said the steering-assist setting lets advanced players turn the help down for more control (see section 5). — [GamesRadar (snippet)](https://www.gamesradar.com/marvels-spider-man-2-has-adjustable-swing-assist-as-well-as-fall-damage-so-you-can-really-put-peter-and-miles-through-their-paces)

### Inferences
- The reward loop is: perform a stylish move, get XP and the combat meter, and the stylish moves are also the fastest. Style and speed are aligned, not traded off.
- A trick system that rewards variety (a combo bonus for changing tricks) discourages spamming one input.

### Gaps
- No primary-source data on trick counts, XP values, or the exact Focus gain per trick. Whether Spider-Man 2 kept trick-for-Focus in the same form was not confirmed in accessible sources.

## 4. Camera

### Takeaway
The 2018 camera was designed to "feel like a superhero movie." Field of view and follow distance both scale with speed, camera pitch follows the tangent of the pendulum arc, the character's screen position moves up and down along the arc, and the camera lags or catches up with speed. Motion blur is used in straight dives, and near-versus-far parallax is used as a speed cue.

### Cited Findings
- **(2018) GDC 2019 talk scope.** Part of Sheahan's talk covers how the camera was designed "to increase the sense of speed, power, and enjoyment." — [GDC Vault, Concrete Jungle Gym](https://gdcvault.com/play/1026422/Concrete-Jungle-Gym-Building-Traversal)
- **(2018) From that talk, via a secondary blog:** the mandate was "Play as a superhero movie feels." Camera pitch follows the tangent of the pendulum arc, the character's screen position shifts up and down along the arc to convey verticality, and FoV and follow distance both increase in real time with speed. Sheahan showed debug footage of this. The blog author adds their own theory that each web shot causes a brief FoV bump acting as a dolly zoom; that part is not from Insomniac. — [J.B. Siraudin blog, "Spider-Man dolly"](https://jbsiraudin.github.io/blog/spiderman-dolly)
- **(2018) Camera lag.** The camera lags behind or catches up depending on swing speed, to convey speed (Smith). — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Speed cues.** Motion blur during a straight dive down, plus distant buildings moving slowly while the player passes nearby foreground objects (Smith). — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)

### Inferences
- A practical camera recipe: FoV(speed) and distance(speed) ramps, pitch aligned to the swing tangent, speed-dependent positional lag, motion blur gated to steep dives, and dense near-field props (lamp posts, signs, AC units) to create parallax.

### Gaps
- No published FoV ranges, follow-distance values, lag constants, or camera-roll behavior. I found no source on camera roll or on speed lines.
- No source compares the camera settings between the 2018 game and Spider-Man 2.

## 5. Animation

### Takeaway
Animation is mostly authored ("custom hero states") with automatic blends. Zip-to-point has distance-based variants and squash-and-stretch posing. Miles got an entirely new swing set designed to show inexperience (flailing). The tuck-and-dive is an animation used as a physics assist.

### Cited Findings
- **(2018) Custom hero states.** Movement is driven by "custom hero states" with hand-crafted interactions, not pure physics (Smith). — [Game Developer](https://gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can)
- **(2018) Tuck-and-dive.** A tuck-and-dive animation triggers to bring Spider-Man down to an attachable height. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Zip to Point, from New Frame Plus analysis (secondary, search snippet).** Insomniac made multiple variants of the anticipation web shot, and the zip-to-point animation varies by distance to target (close targets get a simpler web-assisted hop). The first few frames are an automated blend from the previous animation. He curls up, launches into a stretched-out pose, then bunches up again at the finish to absorb the momentum. — [New Frame Plus transcript (snippet)](https://amara.org/subtitles/969aFDROorFp/en/1/download/Spider-Mans%20Animation%20The%20Zip%20To%20Point.en.txt)
- **(2020) Miles has an all-new swing set.** Game Informer's Andrew Reiner said Miles has "All new animations." The swing was designed to show personality: Peter swings "with the grace and control expected of a seasoned hero," while Miles swings "with youthful excitement," and animators made him flail to show his uncertainty. Miles also has a backward-swing style. — [GamesRadar](https://www.gamesradar.com/spider-man-miles-morales-new-swinging-animations-show-miles-is-still-getting-used-to-this-hero-thing); [Hypebeast](https://hypebeast.com/2020/10/marvels-spider-man-miles-morals-backward-swinging-video)
- **(2023) Animation direction.** Animation director Robert Coddington compared Peter's movement to Tony Hawk skating, using nostalgic poses with style. This is a search snippet. — [Sector.sk interview (snippet)](https://www.sector.sk/game-news/293005/evolution-of-animation-from-knockout-kings-to-marvel-s-spider-man-2-an-interview-with-animation-director-robert-coddington.htm)

### Inferences
- Squash-and-stretch on launches (curl, stretch, bunch), distance-scaled variants, and automatic blend-in are the key techniques. Character personality is conveyed through the swing set itself.

### Gaps
- No published count of swing animations, and no description of how the body is procedurally aligned to the web line (IK on the arm or torso) in any accessible source.

## 6. Audio feedback

### Takeaway
Audio is used as a dynamic speed and effort layer: music and wind swell when you leave a perch, and dialogue switches to a strained read while swinging.

### Cited Findings
- **(2018) Dynamic music and wind** swell when the player leaves a perch and starts swinging. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2018) Context-aware dialogue.** Before each line, the game checks whether Spider-Man is swinging, and if so plays a more strained delivery. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)

### Inferences
- Wind tied to speed and music tied to traversal state are the main feedback layers. The web "thwip" is a short transient, not a sustained sound.

### Gaps
- No primary sources found on the design of the thwip or release sounds, or on how wind volume and pitch map to speed.

## 7. Accessibility and assist options

### Takeaway
The 2018 game has no fall damage and an auto-swing assist. Spider-Man 2 added a 10-level Swing Steering Assist slider (default 10 = previous games' feel), optional fall damage (default off), Webline Bending (default on), and Slow Corner Timescale (default off). There is no evidence of a menu option literally named "Advanced Swing"; "advanced" refers to turning the assist down.

### Cited Findings
- **(2018) Auto-swing and no fall penalty.** Beginners can hold the right shoulder button to auto-swing to the nearest reachable building, and falling carries no penalty. — [The Ringer](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success)
- **(2023) Swing Steering Assist slider.** 10 levels, default 10 (the default from previous games). Insomniac's James Stevenson framed it as letting players reduce help. Sheahan said enabling it makes swinging similar to Spider-Man and Miles Morales, while turning it off gives advanced players more control. These are search snippets. — [GamesRadar](https://www.gamesradar.com/marvels-spider-man-2-has-adjustable-swing-assist-as-well-as-fall-damage-so-you-can-really-put-peter-and-miles-through-their-paces); [KitGuru](https://www.kitguru.net/tech-news/mustafa-mahmoud/spider-man-2-has-10-different-swing-settings/); [Push Square](https://www.pushsquare.com/news/2023/10/spider-man-2-ps5-will-empower-you-to-make-the-swinging-much-tougher)
- **(2023) Effect at low assist.** You can hit the ground, and you can't wrap around horizontal obstacles such as arches. Single-notch changes are subtle. This is a search snippet. — [Destructoid](https://www.destructoid.com/psa-theres-a-swing-steering-assistance-slider-in-spider-man-2/)
- **(2023) Menu location and defaults.** Settings, then Gameplay, then Swing Assists. Options: Swing Steering Assist, Slow Corner Timescale (Off), Webline Bending (On), Fall Damage (Off). — [ProGameGuides](https://progameguides.com/spider-man-2/best-web-swinging-settings-in-spider-man-2/)

### Inferences
- Assists should be a tunable scalar (0 to 10) applied to the same corrective forces described in section 1, with full assist as the default. The Spider-Man 2 settings imply that "webline bending" (the web visibly bending around geometry instead of the attach being rejected) and corner slow-motion exist as separate assists.

### Gaps
- No developer explanation of exactly what Webline Bending and Slow Corner Timescale do, or the fall-damage values.
