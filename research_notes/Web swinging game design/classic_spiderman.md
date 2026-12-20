# Classic Spider-Man games: web-swinging design (SM2 2004 to ASM2 2014)

Scope: Spider-Man 2 (2004, Treyarch) = **[SM2]**; Ultimate Spider-Man (2005, Treyarch) = **[USM]**; Spider-Man: Web of Shadows (2008, Shaba/Treyarch) = **[WoS]**; The Amazing Spider-Man (2012, Beenox) = **[ASM]**; The Amazing Spider-Man 2 (2014, Beenox) = **[ASM2]**; Shattered Dimensions (2010) / Edge of Time (2011) (Beenox) = **[SD] / [EoT]**.
Source labels: **PRIMARY** = developer statement or talk coverage quoting the developer; **REVIEW** = critic review of the period; **SECONDARY** = retrospective, blog, wiki, fan analysis.

---

## 1. How Spider-Man 2 (2004) swinging worked, and what its designer said

### Takeaway
[SM2] swinging was a pendulum on a rope constraint: webs were attached to real world geometry found by ray casts, there were no sky anchors, gravity was set to about 10x Earth's, and momentum carried between swings. Designer Jamie Fristrom says the whole project was about making a hard mechanic playable enough to keep players in "flow". The fantasy ("people wanted to be Spider-Man") beat realism wherever the two clashed.

### Cited Findings
**Who and origin**
- [SM2] Jamie Fristrom was technical director and designer on Treyarch's Spider-Man 2. He says he was "the one who originally prototyped its ground-breaking swinging mechanic." (PRIMARY, author bio) — [Gamasutra author page](https://www.gamasutra.com/author/jamie-fristrom); [PlayStation Blog EU](https://blog.eu.playstation.com/2016/06/27/energy-hook-is-coming-to-playstation-4-on-5th-july/)
- [SM2] Fristrom felt Treyarch's 2002 Spider-Man did not capture the character's movement. He built prototypes on his own time, and these became the basis for SM2. (PRIMARY, GDC 2019 talk coverage) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] He started prototyping about a third of the way into Spider-Man 1, then shelved it until SM2. On the earlier games he said: "You weren't sure what his webs were attaching to exactly." He wanted something "more 'realistic,' but without making it too hard to control." (PRIMARY, interview) — [Warpzoned 2013](https://warpzoned.com/2013/02/jamie-fristroms-swingin-career-from-spider-man-to-energy-hook-an-interview)
- [SM2] Wikipedia says he cited *Rocket Jockey* as an inspiration. Programmer Andrei Pokrovsky worked with him on ray casting to map attachable points automatically, because placing points by hand in early prototypes was too hard. Fristrom demoed it to Activision executives, including COO Ron Doornink, who approved it. (SECONDARY, wiki) — [Wikipedia: Spider-Man 2 (2004)](https://en.wikipedia.org/wiki/Spider-Man_2_(2004_video_game))
- [SM2] Development was partly hidden from management: "There were several months of us telling our bosses 'Don't look at it yet! Don't look at it yet!'". The director added, "Our bosses would have stopped us," if the game were being made today. (PRIMARY quote, headline only; the full article could not be retrieved) — [GamesRadar](https://www.gamesradar.com/games/open-world/our-bosses-would-have-stopped-us-if-ps2s-spider-man-was-made-today-says-director-there-were-several-months-of-us-telling-our-bosses-dont-look-at-it-yet-dont-look-at-it-yet/)

**Physics model**
- [SM2] Gravity is about 10x Earth normal. Fristrom said this was the only way to give the game's speed an exciting, dynamic feel. Spider-Man can jump about five storeys and steer in mid-air. (PRIMARY, GDC 2019 via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] Webs attach to points in the world, not the sky, so the swing behaves as a pendulum. The team started with realism and then backed off it: "people wanted to be Spider-Man," and "webs attached to the sky" broke that fantasy. Players accepted many physical impossibilities as long as the game felt right. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] Attach points evolved. Early prototypes placed anchors on building corners only, and adding more anchors reduced player confusion. The final system cast rays "like feelers", and any surface a ray hit became a swing point. Tuning variables included air resistance, jump height and wind sound effects. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2 / Energy Hook] Implementation, in Fristrom's own tutorial: the web is a constraint, not a spring force. Treat the tether as "an invisible circular or spherical wall". Each frame, if the avatar is beyond `tetherLength`, pull it back onto the sphere and apply the same velocity projection used for sliding along a wall. Integration is plain Euler with gravity plus player input. (PRIMARY) — [Tuts+ / Envato, Fristrom](https://code.tutsplus.com/swinging-physics-for-player-movement-as-seen-in-spider-man-2-and-energy-hook--gamedev-8782t)
- [SM2 / Energy Hook] More detail from the same tutorial:
  - A rigid rope leaves `tetherLength` alone. An elastic web shortens it as the player nears the anchor, which takes up slack.
  - For springiness, keep a `desiredLength` and ease `currentLength` toward it.
  - If the anchor is low, shorten the tether gradually so the player clears the ground. "You can't just shorten it over one frame though, because then they'll suddenly snap into the air."
  - Attach points come from rays cast "out relative to the character".
  - SM2's web-wrapping rule had three cases. Too close to an outcropping, the web broke. At middle distance it wrapped, by raycasting along the rope each frame and adding a new attach point at the hit. Far away, it passed through.
  - Further tips: detect and clamp extreme velocities after position snaps; orient the body "up" along the rope and "forward" along velocity; allow mid-air steering; play a recovery animation on wall impact or keep the avatar off walls.

  (PRIMARY) — [Tuts+ / Envato, Fristrom](https://code.tutsplus.com/swinging-physics-for-player-movement-as-seen-in-spider-man-2-and-energy-hook--gamedev-8782t)
- [SM2] Wall behaviour: Spider-Man no longer sticks to walls automatically when he brushes them. Fristrom called this one of the biggest improvements over the prototype. Surfer-style and wall-run animations sell the illusion when he passes close to a surface without touching it. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] Fristrom on level design: "I had all these level design ideas that didn't work, because he could just crawl anywhere." (PRIMARY) — [Warpzoned](https://warpzoned.com/2013/02/jamie-fristroms-swingin-career-from-spider-man-to-energy-hook-an-interview)

**Difficulty, flow and tutorial**
- [SM2] The GDC 2019 session ("Classic Game Design Postmortem: Swinging with Spider-Man") says swinging mechanics tend "to err on the side of too challenging," which knocks players out of flow. Much of SM2's development was finding ways to make a very difficult mechanic accessible. Listed topics: physics, controls, flow, ease of use, cosmetics, tutorializing. The talk also compares SM2 with *Bionic Commando Rearmed* and Insomniac's 2018 *Spider-Man*. (PRIMARY) — [GDC Vault](https://gdcvault.com/play/1025725/Classic-Game-Design-Postmortem-Swinging); free recording: [YouTube](https://www.youtube.com/watch?v=5T1hnau158M)
- [SM2] The target was a Csikszentmihalyi-style flow state. Fristrom advised leaving scores, achievements and levelling out of early prototypes, because they skew playtest data. The movement should be fun for its own sake. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] Some playtesters ran to objectives at street level instead of swinging. Bruce Campbell's mocking narrator voice-over pushed them back into the air, and Fristrom said players responded by trying harder. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] The team's "biggest worry was that it was still too difficult to control". They feared movie-game buyers "wouldn't want to put in the effort to get past the learning curve." Even so: "We all thought it was really cool. The testers loved it." (PRIMARY) — [Warpzoned](https://warpzoned.com/2013/02/jamie-fristroms-swingin-career-from-spider-man-to-energy-hook-an-interview)
- [SM2] Some players struggled with control but still enjoyed the unpredictable swinging. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)

**Upgrades and controls**
- [SM2] Purchasable upgrades such as higher and longer jumps were designed for experienced players and ramp difficulty gradually. Fristrom said these were the first extrinsic motivators the team added, and only after the core mechanic was solid. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] There are 8 Swing Speed levels, costing 50 Hero Points at level 1 up to 50,000 at level 8, each needing the previous level. Web Zip costs 1,000 points and is performed by pulling "Web Swing" while holding "Sprint". (SECONDARY, GameSpot walkthrough via search snippet) — [GameSpot walkthrough](https://www.gamespot.com/articles/spider-man-2-walkthrough/1100-6102603/)
- [SM2] A charged jump: swing back and forth while holding X to charge a "web-slingshot". (SECONDARY, GameFAQs guide via search snippet) — [GameFAQs](https://gamefaqs.gamespot.com/ps2/914915-spider-man-2/faqs/31036)
- [SM2] Only the console versions (PS2, Xbox, GameCube) have the physics swing. On PC, webs "can only attach … to glowing orbs that float in the sky." The PSP version reused the 2002 engine, where Spider-Man swings only forward in a straight line. (SECONDARY, wiki) — [Wikipedia](https://en.wikipedia.org/wiki/Spider-Man_2_(2004_video_game))

### Inferences
- The most portable lessons from [SM2] for a web-based (Three.js) game:
  - Use a **rope constraint plus velocity projection**, not a spring.
  - Use **exaggerated gravity of about 10x** so arcs are fast and snappy, and pair it with a high jump.
  - Find anchors with **ray-cast feelers onto real geometry**.
  - **Shorten the tether gradually** near the ground.
  - **Don't auto-stick to walls.** Use near-miss animations instead.
  - Add **mid-air steering**.
  - Gate speed upgrades behind mastery and add them after the core feels good.
- Fristrom's framing of fantasy over realism, with accessibility as the hard part, suggests tuning should start from what feels like Spider-Man rather than physical accuracy.

### Gaps
- The exact SM2 button mapping (swing on R2 or R1, which hand fires) is not confirmed by a primary source. Search results gave conflicting or fan-port-derived mappings.
- No numerical tuning values (rope length, max speed, air drag, release boost) were found. The GDC recording likely holds more detail but was not transcribed here.
- The full GamesRadar interview body could not be fetched (truncated or 403).
- The Push Square report of Fristrom playing Insomniac's game returned 403. ComicBook.com only paraphrases his reaction: the swinging "felt familiar, and was easy to pick up," and the writer summarizes that "he digs it". — [ComicBook.com](https://comicbook.com/gaming/news/marvels-spider-man-ps4-video-spider-man-2-web-swinging-director/)

---

## 2. What later games changed and how it was received

### Takeaway
Later games traded SM2's manual physics for accessibility or new verbs:
- [USM] slimmed and slowed the swing.
- [WoS] made traversal flow into air and wall combat, with web-zip and web-strike.
- [ASM] added Web Rush, a bullet-time point-and-go dash, but let webs attach to the sky.
- [ASM2] went back to building anchors and mapped each trigger to a hand.
- [SD] and [EoT] were linear and de-emphasized swinging.

Critics usually liked each game's swinging in isolation but kept measuring it against SM2 and finding it lacking.

### Cited Findings
**Ultimate Spider-Man (2005)**
- [USM] GameSpot: it keeps SM2's open city, but swinging "feels less compelling than before". Players can no longer fire multiple webs, only standard single webs plus a web-boost shot for long leaps. (REVIEW, via search summary) — [GameSpot USM review](https://gamespot.com/reviews/ultimate-spider-man-review/1900-6134396/)
- [USM] Game Revolution: running around the city is the best part of the game but less fun than SM2. (REVIEW) — [GameRevolution](https://www.gamerevolution.com/review/35945-ultimate-spider-review)
- [USM] Impulse Gamer: "everything seems to have been slowed down a lot". (REVIEW) — [Impulse Gamer](https://impulsegamer.com/xboxultimatespiderman.html)
- [USM] Dissent: Slashdot's reviewer called web-swinging one of the most entertaining travel modes in any game. (REVIEW) — [Slashdot](https://games.slashdot.org/story/05/10/07/1343240/review-ultimate-spider-man)

**Web of Shadows (2008)**
- [WoS] Spider-Man can web-swing, web-zip and wall-crawl. Combat happens on the ground, on walls and in the air. "Web strike" fires a line to the nearest enemy and yanks Spider-Man into an attack. Spider-sense locks the camera onto targets. A 3D map shows vertical position. (SECONDARY, wiki) — [Wikipedia: WoS](https://en.wikipedia.org/wiki/Spider-Man:_Web_of_Shadows)
- [WoS] GameSpot called moving around Manhattan easy and "very liberating", praised the wind sounds as the best accompaniment to swinging, and said fights with airborne enemies were thrilling because the camera gives a strong sense of altitude. (REVIEW) — [GameSpot WoS review](https://gamespot.com/reviews/spider-man-web-of-shadows-review/1900-6200030/)
- [WoS] GamesRadar called web swinging the most enjoyable part of the game, despite a bland city. (REVIEW) — [GamesRadar](https://www.gamesradar.com/spider-man-web-of-shadows-review/2)
- [WoS] Giant Bomb said the game is at its best when it mixes ground, mid-air and wall combat, and noted the "zip-splat" swing sound effects. (REVIEW) — [Giant Bomb](https://giantbomb.com/reviews/spider-man-web-of-shadows-review)
- [WoS] Camera complaints: IGN said the lock-on camera detaches, which makes mid-air fights hard. CinemaBlend said the camera is hard to control with lock-on while swinging. Kotaku listed the camera as a major problem. (REVIEW) — [Wikipedia reception summary](https://en.wikipedia.org/wiki/Spider-Man:_Web_of_Shadows); [CinemaBlend](https://cinemablend.com/games/Review-Spider-Man-Web-Shadows-13381.html); [Kotaku](https://kotaku.com/spider-man-web-of-shadows-review-a-tangled-web-5072703)

**The Amazing Spider-Man (2012)**
- [ASM] Web Rush is a bullet-time mechanic. Holding a button slows time and highlights points. On release, Spider-Man moves automatically to the chosen point, or attacks a targeted enemy or object. (SECONDARY, wiki) — [Wikipedia: ASM](https://en.wikipedia.org/wiki/The_Amazing_Spider-Man_(2012_video_game))
- [ASM] Kotaku's GDC 2012 preview: "One button press sends you jumping and somersaulting to that place". It called this semi-automatic locomotion, compared it to Catwoman in Arkham City, and noted a camera "closer to Spider-Man than in previous games" with dramatic angles showing his feet nearly grazing the pavement. (REVIEW/preview) — [Kotaku](https://kotaku.com/finally-the-amazing-spider-man-game-swings-back-to-the-5893258)
- [ASM] Reception: Game Informer said swinging is "still a thrill" but found Web Rush "undeniably cool to watch" rather than a game changer. GameZone noted that Spidey can attach webs almost anywhere, "even in wide open park areas" (webs to nowhere). CGM said the swinging feels great and the controls are intuitive. (REVIEW, via search summary) — [Game Informer](https://gameinformer.com/games/the_amazing_spider-man/b/xbox360/archive/2012/06/26/this-spider-man-is-swinging-on-cobwebs); [GameZone](https://gamezone.com/reviews/the-amazing-spider-man-review); [CGM](https://www.cgmagonline.com/review/the-amazing-spiderman/)
- [ASM] Beenox head Dee Brown said the team took cues from the Batman games but approached Spider-Man differently. (PRIMARY via wiki) — [Wikipedia: ASM](https://en.wikipedia.org/wiki/The_Amazing_Spider-Man_(2012_video_game))

**The Amazing Spider-Man 2 (2014)**
- [ASM2] Each trigger is mapped to one of Spider-Man's arms. Webs attach to actual buildings and objects rather than an invisible point in mid-air, which creative director Thomas Wilson demonstrated. Executive producer Stephane Gravel said the web-head "now attaches to actual objects in the environment" (the first game allowed "swinging off clouds"). Web Rush returned. (PRIMARY via news coverage and search summary) — [Siliconera](https://www.siliconera.com/check-amazing-spider-man-2-games-new-web-swinging-mechanics/); [Pure Xbox interview](https://www.purexbox.com/news/2014/04/interview_beenox_spins_a_web_of_details_about_the_amazing_spider_man_2); [BamSmackPow](https://bamsmackpow.com/2014/03/12/web-slinging-updated-amazing-spider-man-2-game/)
- [ASM2] Reception was mixed. One review said Beenox "definitely improved the swinging but it's still nowhere near as good as" SM2. Another called it unpolished and confusing. (REVIEW, via search summary) — [New Game Network](https://www.newgamenetwork.com/article/1054/the-amazing-spider-man-2-review/); [MonsterVine](https://monstervine.com/2014/05/the-amazing-spider-man-2-review/)
- [ASM2] A fan analysis says ASM2's webs "do not employ collision for the web itself," so unlike SM2 they don't wrap around ledges. (SECONDARY) — [On The CRT Screen](https://onthecrtscreen.wordpress.com/2015/07/07/locomotion-and-momentum-in-spider-man-2/)

**Shattered Dimensions (2010) / Edge of Time (2011)**
- [SD] Kotaku: no huge open world, but level navigation is engaging. Its swinging "has nothing on Spider-Man 2, the ultimate web-swinging game," though it "gets the job done". Empire said it lacks SM2's "dizzying sense of freedom". (REVIEW, via search summary) — [Kotaku SD](https://kotaku.com/spider-man-shattered-dimensions-review-broken-mirrors-453106343); [Empire](https://www.empireonline.com/gaming/reviews/spider-man-shattered-dimensions-review/)
- [EoT] Game Informer: web swinging is "rarely touched on" because the game is set inside the Alchemax facility. Destructoid said Beenox "pulled everything back". (REVIEW) — [Game Informer](https://gameinformer.com/games/spider-man_edge_of_time/b/ps3/archive/2011/10/06/the-great-locked-door-caper.aspx); [Destructoid](https://destructoid.com/?p=116628)

**Fristrom on the direction later games took**
- He acknowledged that later games did "a more Arkham City like thing, where you just press a button and it swings for you," and said "Probably most people who just want a movie-game want that." His own principle: "Fun first." For his indie game Energy Hook he deliberately limited tools (a jetpack cooldown after jumps) so traversal takes effort. (PRIMARY) — [Warpzoned](https://warpzoned.com/2013/02/jamie-fristroms-swingin-career-from-spider-man-to-energy-hook-an-interview)

### Inferences
- Over these games the swing became more automatic and more cinematic, but less skill-based.
- The two most criticized simplifications were sky or cloud anchors ([ASM]) and a weaker, slower swing ([USM]). Beenox's U-turn to building anchors in [ASM2] suggests the developers heard that criticism.
- Point-to-point verbs ([WoS] web-zip and web-strike, [ASM] Web Rush) were well received as additions, not as replacements for the swing.

### Gaps
- No primary Beenox postmortem was found on why ASM1 allowed sky anchors. The Pure Xbox interview body returned 403.
- No developer statements from Shaba or Treyarch were found about WoS swing tuning or auto-swing.
- Whether [USM] or [WoS] had an "auto-swing" or automatic-height assist could not be confirmed from sources.

---

## 3. Mechanics that gave skill expression and reward

### Takeaway
[SM2]'s reward loop came from a high skill ceiling. The tools were release timing (boost on the descent), a charged web-slingshot from standstill, swing boost, web-zip, wall-sprinting to recover momentum, and buyable speed and trick upgrades. Together they made players feel they were "becoming a better Spider-Man". Momentum carried between swings, so good play compounded.

### Cited Findings
- [SM2] Webs attach to solid objects and momentum is conserved between swings. The system is "an organic, high skill cap form of movement" with wide control over movement and jump height. (SECONDARY, fan analysis) — [On The CRT Screen](https://onthecrtscreen.wordpress.com/2015/07/07/locomotion-and-momentum-in-spider-man-2/)
- [SM2] Speed-building tools are the web-slingshot, web-boost, web-zip and wall-sprinting. With the web-slingshot, charge time, web position and launch angle decide the result. Boosting on the descent gives the most forward momentum, and the swing-boost-jump rhythm is "one of the fastest ways around the city." Web-zip and wall-sprint correct bad swings, and efficient travel mixes swinging with wall-sprinting. (SECONDARY) — [On The CRT Screen](https://onthecrtscreen.wordpress.com/2015/07/07/locomotion-and-momentum-in-spider-man-2/)
- [SM2] "Momentum really is key". Players timed web releases to gain speed and steer, and "A combination of triggers, analog sticks, and face buttons" was needed. Upgrades added "more speed, more tricks, and a boost mechanic," making players feel they were "becoming a better Spider-Man." (SECONDARY) — [Game Rant](https://gamerant.com/spider-man-2-2004-game-web-swinging-combat-pizza-minigame-great/)
- [SM2] There was an easy swinging mode, but the full-control option is "still well supported". (SECONDARY) — [On The CRT Screen](https://onthecrtscreen.wordpress.com/2015/07/07/locomotion-and-momentum-in-spider-man-2/)
- [SM2] Upgrades such as higher and longer jumps came only after the core felt good, aimed at experienced players. Fristrom kept extrinsic rewards (scores, achievements) out of prototypes. (PRIMARY) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [SM2] Fristrom's tutorial suggests rewarding clean swings, for example costing "style points" for hitting walls, as an alternative to punishing collisions. (PRIMARY) — [Tuts+](https://code.tutsplus.com/swinging-physics-for-player-movement-as-seen-in-spider-man-2-and-energy-hook--gamedev-8782t)
- [ASM2] Per-hand triggers (left trigger = left hand, right trigger = right hand) add a manual alternating rhythm. Each shot connects to surfaces at a suitable height and distance. (PRIMARY via coverage) — [Siliconera](https://www.siliconera.com/check-amazing-spider-man-2-games-new-web-swinging-mechanics/)

### Inferences
- Skill-expression levers worth copying:
  - A release-timing window, with more forward speed if released on the upswing or past the bottom of the arc.
  - A charge-and-launch for starting from standstill.
  - A boost that is strongest on the descent.
  - A quick zip to recover from mistakes.
  - Wall-run conversion that keeps momentum.
  - Momentum carried between swings, so chained good swings stack speed while a crash loses it.
- Unlocking speed in tiers (8 swing-speed levels) gives a long-term sense of growth.

### Gaps
- Exact release-boost formulas and the size of the timing window in SM2 are undocumented.
- No primary source details the SM2 trick system (air tricks for points), beyond the "more tricks" mention.

---

## 4. Camera and sense of speed

### Takeaway
Sources on camera are thin. [SM2] got its sense of speed mainly from exaggerated gravity plus tuned air resistance and wind audio. [ASM] moved the camera closer, with dramatic near-ground angles. [WoS] was praised for its sense of altitude but criticized for lock-on camera problems.

### Cited Findings
- [SM2] The 10x gravity was chosen specifically so the speed "would have that exciting dynamic feel". Air resistance and wind sound effects were explicit tuning variables. (PRIMARY via Thumbsticks) — [Thumbsticks](https://www.thumbsticks.com/bruce-campbell-players-swing-spider-man-2/)
- [ASM] The camera sits "closer to Spider-Man than in previous games". Dramatic angles show "his feet nearly grazing the pavement," which makes traversal feel tense. (REVIEW/preview) — [Kotaku](https://kotaku.com/finally-the-amazing-spider-man-game-swings-back-to-the-5893258)
- [WoS] The camera keeps the action in frame and gives a "strong sense of altitude" in air fights, and wind sounds were praised. But the lock-on camera detaches and is hard to control while swinging. (REVIEW) — [GameSpot](https://gamespot.com/reviews/spider-man-web-of-shadows-review/1900-6200030/); [Wikipedia reception](https://en.wikipedia.org/wiki/Spider-Man:_Web_of_Shadows)
- [WoS] "Zip-splat" web sound effects were part of the swing feel. (REVIEW) — [Giant Bomb](https://giantbomb.com/reviews/spider-man-web-of-shadows-review)

### Inferences
- Speed feel in these games came as much from audio (wind rising with velocity, a crisp web-fire "zip/thwip") and near-ground framing as from raw velocity. That is cheap to implement and does not cost frame rate.
- A closer camera that frames the ground rushing past ([ASM]) makes moderate speeds feel faster.

### Gaps
- No primary source describes SM2's camera behaviour: FOV changes with speed, look-ahead, or how it handles the bottom of the arc.
- No source documents FOV-kick or motion-blur use in any of these games.

---

## 5. Common criticisms, and why SM2 became the benchmark

### Takeaway
Players and critics treat [SM2] as the benchmark because:
- Webs needed real anchors.
- Momentum was conserved and could be built through skill.
- Mistakes mattered.
- It "lived up to memory" on replay.

Recurring complaints about later games:
- Sky or cloud webs ([ASM])
- Slower, less compelling swinging ([USM])
- Too automatic, "press a button and it swings for you"
- Camera problems ([WoS])
- Linear levels that sideline swinging ([SD], [EoT])

The flip side of SM2 is a steep learning curve that its own designer worried about.

### Cited Findings
- [SM2] Critics praised the swinging most of all, because webs had to hit real buildings rather than the sky, and the game is often ranked among the best Spider-Man games. (SECONDARY, wiki) — [Wikipedia](https://en.wikipedia.org/wiki/Spider-Man_2_(2004_video_game))
- [SM2] "It delighted me to see that the web-swinging lived up to memory." "Subsequent games struggle to recreate this level of control." The game "gives the player enough to get to that fun as fast as possible." Criticism: outside movement, "Combat is mediocre," and side activities are repetitive. (SECONDARY) — [On The CRT Screen](https://onthecrtscreen.wordpress.com/2015/07/07/locomotion-and-momentum-in-spider-man-2/)
- [SM2] Fans in a 2023 discussion said SM2's swinging is better than the PlayStation (Insomniac) games. (SECONDARY, fan opinion) — [GamingBible](https://gamingbible.com/news/spiderman-2-fans-say-2004-web-swinging-is-better-than-spiderman-ps5-617426-20230710)
- [SM2] Downsides: the complex controls and harsher penalties "could be a bit of a turn-off for modern players". Game Rant also claims "fall damage was present". (SECONDARY; the fall-damage claim is unverified, and I could not confirm it from another source) — [Game Rant](https://gamerant.com/spider-man-2-2004-game-web-swinging-combat-pizza-minigame-great/)
- [SM2] Fristrom himself: the "biggest worry was that it was still too difficult to control". (PRIMARY) — [Warpzoned](https://warpzoned.com/2013/02/jamie-fristroms-swingin-career-from-spider-man-to-energy-hook-an-interview)
- [ASM] Webs to nowhere: Spidey can attach "even in wide open park areas". (REVIEW) — [GameZone](https://gamezone.com/reviews/the-amazing-spider-man-review). Beenox reversed this in [ASM2], where webs attach to actual objects and no longer to clouds. — [BamSmackPow](https://bamsmackpow.com/2014/03/12/web-slinging-updated-amazing-spider-man-2-game/)
- [USM] Less compelling and slower than SM2. — [GameSpot](https://gamespot.com/reviews/ultimate-spider-man-review/1900-6134396/); [Impulse Gamer](https://impulsegamer.com/xboxultimatespiderman.html)
- [SD] / [EoT] Linear spaces: "nothing on Spider-Man 2, the ultimate web-swinging game". — [Kotaku](https://kotaku.com/spider-man-shattered-dimensions-review-broken-mirrors-453106343)
- Insomniac's 2018 game is widely called "a love letter to" SM2, which "established what a 3D Spider-Man game should play like". (SECONDARY, writer opinion) — [ComicBook.com](https://comicbook.com/gaming/news/marvels-spider-man-ps4-video-spider-man-2-web-swinging-director/)

### Inferences
- The benchmark qualities are:
  - Real anchors that make the city matter.
  - Pendulum momentum the player builds and keeps.
  - A skill ceiling with recovery tools.
  - Speed that is earned.
- The common failure modes are:
  - Anchors that ignore geometry.
  - Auto-swing that removes timing.
  - A slow or floaty feel.
  - A camera that fights the player.
- A balanced design should keep SM2's physics but soften the learning curve, as Fristrom's GDC talk framed it:
  - Generous anchor search (ray feelers, more anchors).
  - Gradual ground-clearance tether shortening.
  - No auto wall-stick.
  - Mid-air steering.
  - Optionally an assist mode, as SM2 did with its easy mode.

### Gaps
- The terms "too floaty" and "losing momentum" were not found in sourced criticism of a specific game in this pass. They are commonly heard in fan discussion but are not cited here.
- There is no quantitative player data (e.g. how many players used the easy mode).
