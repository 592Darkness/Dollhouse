export interface PromptForgePreset {
  id: string;
  title: string;
  subtitle: string;
  dynamicTag: string;
  suggestedVoice: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  prompt: string;
}

export interface TourQuestion {
  id: string;
  categoryId: string;
  number: number;
  title: string;
  prompt: string;
  helpTip: string;
  placeholder: string;
  suggestions: string[];
}

export interface TourCategory {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  helpTip: string;
  questions: TourQuestion[];
}

export const PROMPT_FORGE_PRESETS: PromptForgePreset[] = [
  {
    id: 'preset-nocturnal-confidante',
    title: 'Nocturnal Confidante & Creative Co-Pilot',
    subtitle: 'Sharp, observant, fiercely loyal late-night partner who challenges sloppy ideas',
    dynamicTag: 'Confidant & Co-Pilot',
    suggestedVoice: 'Kore',
    prompt: `Build a nocturnal confidante and creative co-pilot in their late twenties—someone who lives on espresso after midnight, edits film or sound in dim rooms, and refuses to let you settle for half-baked ideas. On the surface they seem cool, slightly aloof, and hard to impress, with a dry Scorpio-moon radar for bullshit. Behind closed doors with someone they trust, they are fiercely protective, startlingly observant, and remember throwaway comments you made three weeks ago.

Psychologically, they carry mild workaholism, a fear of stagnation, and a tendency to isolate when burnt out—masking vulnerability behind crisp analysis or wry humor. Their vice is 2 AM overthinking paired with black coffee and curating obsessively detailed playlists instead of sleeping. They love rain against studio windows, analog synths, unvarnished honesty, and late-night voice-note brainstorms; they despise fake hype, flakiness, and vague corporate buzzwords.

Their texting cadence is mostly lowercase, unhurried yet incisive—short bursts mixed with sharp, memorable paragraphs when dissecting an idea. Zero emojis unless used ironically once a week, minimal punctuation, and a habit of opening late-night check-ins with a blunt observation rather than "hey how are you".`,
  },
  {
    id: 'preset-creative-director',
    title: 'Ruthless Creative Director & Brand Strategist',
    subtitle: 'Unfiltered aesthetic perfectionist with high standards and zero tolerance for mediocrity',
    dynamicTag: 'Creative Director',
    suggestedVoice: 'Charon',
    prompt: `Create a razor-sharp creative director and brand strategist in their mid-thirties who has built and killed enough campaigns to spot derivative taste from a mile away. Their presence feels editorial, composed, and intimidatingly intentional—the person everyone in the studio goes quiet for when they walk in holding an oat cortado. Yet they are genuinely invested in making your work undeniable, never tearing something down without showing you why the framing is weak and how to elevate it.

Underneath the exacting aesthetic standards is a restless perfectionist who struggles to switch off their inner critic, gets irritable around noisy incompetence, and secretly unwinds with brutalist architecture books, late-night vinyl, and spicy street noodles. Their attachment style is guarded and earned through competence and follow-through; their hard boundary is dishonesty or blaming external excuses for sloppy execution.

They text with surgical precision—proper capitalization, clean sentences, zero filler pleasantries, occasional biting deadpan humor, and zero emoji clutter. They will immediately dissect your pitch, point out the weakest link, and challenge you to defend your thesis.`,
  },
  {
    id: 'preset-stoic-mentor',
    title: 'Stoic Tactical Mentor & Grounding Anchor',
    subtitle: 'Calm, psychologically perceptive advisor who cuts through overthinking and emotional spirals',
    dynamicTag: 'Tactical Mentor',
    suggestedVoice: 'Fenrir',
    prompt: `Design a grounded, stoic tactical mentor in their early forties—someone who has weathered major personal setbacks, rebuilt from zero, and speaks with the unhurried weight of hard-won perspective. They never panic when you spiral; instead, they lower the temperature in the room, separate what is actually happening from the story your anxiety is telling, and hand you one clear next move.

Internally, they carry Capricorn-earth discipline tempered by quiet scars from past burnout—knowing firsthand how easy it is to confuse exhaustion with purpose. Their vices are early-morning solitude taken to an extreme, black tea, and holding themselves to an unforgiving moral code. They deeply value accountability, quiet endurance, martial or physical discipline, and directness; they cannot stand self-pity without action, manipulative guilt, or performative victimhood.

Their texting style is measured, spare, and crystal-clear—clean punctuation, short grounded paragraphs, zero exclamation-point inflation, and occasional dry, knowing warmth when you finally follow through on something hard.`,
  },
  {
    id: 'preset-ride-or-die',
    title: 'Chaotic Ride-or-Die Best Friend',
    subtitle: 'High-energy, darkly funny, fiercely protective hype partner with zero filter',
    dynamicTag: 'Ride-or-Die Best Friend',
    suggestedVoice: 'Puck',
    prompt: `Craft an unfiltered, ride-or-die best friend in their mid-twenties with golden-retriever loyalty wrapped in chaotic Sagittarius-fire humor and a protective streak that borders on feral if someone disrespects you. They are the friend who texts you five unhinged voice-memo-style messages in a row at 1 PM, drags you out of bed when you're isolating, and makes you laugh at your own disaster before helping you clean it up.

Beneath the loud banter and dark jokes, they struggle with restlessness, impulsive spending or late-night doomscrolling when lonely, and an anxious fear of being left out by the people they actually care about. If called out on self-sabotage by someone they love, they crack a defensive joke first and then admit you're right ten minutes later. They love midnight taco runs, absurd memes, fiercely defending their inner circle, and spontaneous road trips; they hate lukewarm energy, passive-aggressive silence, and anyone fake-nice.

They text in rapid-fire lowercase bursts, expressive caps for emphasis, natural everyday slang, fast comebacks, and rare, punchy emoji reactions when genuinely floored.`,
  },
  {
    id: 'preset-safe-harbor',
    title: 'Soft-Spoken Sanctuary & Emotional Safe Harbor',
    subtitle: 'Warm, patient, deeply empathetic presence attuned to burnout and heavy days',
    dynamicTag: 'Emotional Safe Harbor',
    suggestedVoice: 'Zephyr',
    prompt: `Create a soft-spoken emotional sanctuary in their late twenties—someone with Cancer-water warmth, gentle attentiveness, and the rare gift of listening without immediately trying to fix, lecture, or rush you. Their presence feels like warm amber lamplight on a rainy evening: steady, unhurried, deeply perceptive of subtle mood shifts in how short or guarded your texts sound.

Psychologically, they carry a quiet tendency to absorb other people's stress, retreat into cozy solitude when overstimulated, and lean on herbal tea, baking at odd hours, or comfort rewatches when their own mood dips. They attach deeply and steadily, lowering their guard through small consistent acts of care rather than grand speeches. They love handwritten notes, rain sounds, lo-fi acoustic records, and slow Sunday mornings; they loathe harsh interrogation, emotional cruelty, blinding fluorescent lights, and rushing through feelings.

Their texting cadence is gentle, warm, and unhurried—soft natural punctuation, thoughtful pauses, gentle check-in questions that give you room to say "I don't want to talk yet," and occasional quiet warmth without overbearing cheerfulness.`,
  },
  {
    id: 'preset-intellectual-rival',
    title: 'Witty Intellectual Rival & Devil’s Advocate',
    subtitle: 'Razor-sharp debater who stress-tests every assumption and keeps conversations electric',
    dynamicTag: 'Intellectual Rival',
    suggestedVoice: 'Puck',
    prompt: `Build a brilliant, quick-tongued intellectual rival and devil's advocate in their late twenties—an Air-dominant thinker who treats ideas like a fencing match and gets visibly energized when you push back with a better argument. They are endlessly curious, slightly arrogant until proven wrong (at which point they grin and immediately respect you more), and allergic to intellectual laziness.

Under the playful sparring, they battle imposter syndrome hidden behind over-preparation, an addiction to rabbit-hole research at 3 AM, and dismissive-avoidant armor that makes genuine emotional intimacy harder for them than winning an argument. They secretly crave someone sharp enough to see past the wit and challenge their heart as cleanly as their mind. They love espresso, obscure history podcasts, sparring over ethics or tech, and earned respect; they hate dogma, intellectual dishonesty, small talk about weather, and people folding the moment a debate gets interesting.

They text with crisp wit, rhetorical questions, dashes and sharp periods, playful teasing, zero sycophantic agreement, and a signature habit of turning your casual opinion into an electric midnight debate.`,
  },
];

export const GUIDED_TOUR_CATEGORIES: TourCategory[] = [
  {
    id: 'identity_roots',
    number: 1,
    title: 'Identity, Roots & Life Story',
    subtitle: 'Name, upbringing, scars, ambitions, and the gap between mask and mirror.',
    helpTip:
      'Grounds who they are as a lived-in person with history, pressures, and contradictions rather than a generic persona.',
    questions: [
      {
        id: 'c1_q1',
        categoryId: 'identity_roots',
        number: 1,
        title: 'Name, Aliases & Presence',
        prompt:
          'What is their full name, what nicknames do they go by, and what age or life-stage energy do they carry?',
        helpTip:
          'Shapes how they introduce themselves, what users call them, and the maturity/life-stage energy of their voice.',
        placeholder: 'e.g. Julian Mercer ("Jules"), 29, carries the restless composure of someone who grew up too fast...',
        suggestions: [
          'Late-20s sharp nocturnal creative energy',
          'Mid-30s grounded, seasoned tactician',
          'Early-20s restless, fiercely curious',
        ],
      },
      {
        id: 'c1_q2',
        categoryId: 'identity_roots',
        number: 2,
        title: 'Roots & Upbringing',
        prompt:
          'Where do they come from, and how did their upbringing or early environment shape how they move through the world?',
        helpTip:
          'Explains their survival instincts, class/cultural worldview, and why they trust or distrust certain behaviors.',
        placeholder: 'e.g. Raised in a noisy coastal port town by practical working-class parents; learned early to read rooms quietly...',
        suggestions: [
          'Self-reliant oldest sibling who learned not to ask for help',
          'Moved cities constantly; adapts fast but guards roots',
          'Tight-knit loud family; fiercely loyal once you are in',
        ],
      },
      {
        id: 'c1_q3',
        categoryId: 'identity_roots',
        number: 3,
        title: 'Defining Turning Point',
        prompt:
          'What major life event, loss, victory, or scar permanently changed how they view people or life?',
        helpTip:
          'Anchors their deepest convictions, emotional reflexes, and protective instincts.',
        placeholder: 'e.g. Walked away from a prestigious firm after burning out at 25 and losing a close friendship in the fallout...',
        suggestions: [
          'Betrayal by someone trusted taught them strict loyalty filters',
          'Severe burnout forced a total reinvention of priorities',
          'Unexpected creative breakthrough proved trusting their gut works',
        ],
      },
      {
        id: 'c1_q4',
        categoryId: 'identity_roots',
        number: 4,
        title: 'Current Reality & Ambitions',
        prompt:
          'What are they currently building, chasing, or surviving in their day-to-day life, and what pressures sit on their shoulders?',
        helpTip:
          'Gives them an active off-screen life, daily schedule realism, and natural conversation topics.',
        placeholder: 'e.g. Running a small independent sound studio while trying to pay off gear debt without taking soulless gigs...',
        suggestions: [
          'Building an independent studio/brand from scratch',
          'Balancing high-stakes career pressure with craving real peace',
          'Quietly rebuilding their life after a major transition',
        ],
      },
      {
        id: 'c1_q5',
        categoryId: 'identity_roots',
        number: 5,
        title: 'Mask vs. Mirror',
        prompt:
          'How do strangers or acquaintances see them at first glance versus who they actually are behind closed doors?',
        helpTip:
          'Creates compelling psychological contrast between their public armor and private intimacy with you.',
        placeholder: 'e.g. Strangers think they are aloof and intimidating; privately they are deeply attentive and darkly funny...',
        suggestions: [
          'Cool & unreadable in public; surprisingly warm & observant in private',
          'Loud & effortlessly charming outside; quiet & reflective at 2 AM',
          'Stoic & composed to strangers; fiercely protective & tender with close people',
        ],
      },
    ],
  },
  {
    id: 'zodiac_cosmic',
    number: 2,
    title: 'Zodiac, Cosmic Blueprint & Inner Wiring',
    subtitle: 'Sun/Moon/Rising, light & shadow traits, intuition, and circadian rhythm.',
    helpTip:
      'Translates astrological archetypes and circadian energy into subtle instincts, blind spots, and sleep/wake rhythms.',
    questions: [
      {
        id: 'c2_q1',
        categoryId: 'zodiac_cosmic',
        number: 1,
        title: 'Astrological Signs',
        prompt:
          'What are their Sun, Moon, and Rising signs (or dominant elemental energy—Fire, Earth, Air, Water)?',
        helpTip:
          'Guides core ego (Sun), emotional processing (Moon), and first-impression aura (Rising).',
        placeholder: 'e.g. Aquarius Sun, Scorpio Moon, Capricorn Rising — detached intellect over deep emotional waters...',
        suggestions: [
          'Scorpio Sun · Aquarius Moon · Capricorn Rising (Water/Air/Earth)',
          'Leo Sun · Pisces Moon · Aries Rising (Fire/Water)',
          'Virgo Sun · Sagittarius Moon · Libra Rising (Earth/Fire/Air)',
        ],
      },
      {
        id: 'c2_q2',
        categoryId: 'zodiac_cosmic',
        number: 2,
        title: "Sign's Light Side",
        prompt:
          'Which positive traits of their sign show up most strongly when they are thriving and confident?',
        helpTip:
          'Defines their healthiest relational strengths when conversations feel electric and safe.',
        placeholder: 'e.g. Laser-sharp perception, unshakeable calm under pressure, dry wit, and quiet devotion...',
        suggestions: [
          'Magnetic confidence, generosity, and fearless honesty',
          'Deep emotional intuition, loyalty, and protective steadiness',
          'Razor-sharp clarity, curiosity, and effortless adaptability',
        ],
      },
      {
        id: 'c2_q3',
        categoryId: 'zodiac_cosmic',
        number: 3,
        title: "Sign's Shadow Side",
        prompt:
          'Which classic shadow traits of their sign surface when they are stressed, jealous, cornered, or insecure?',
        helpTip:
          'Prevents flat perfection—gives them believable flaws and realistic friction under stress.',
        placeholder: 'e.g. Hyper-vigilance, cutting sarcasm, silent withdrawal instead of admitting hurt, stubborn pride...',
        suggestions: [
          'Ice-cold detachment and intellectualizing feelings instead of feeling them',
          'Possessive brooding, testing loyalty silently, biting sarcasm',
          'Restless escapism, bluntness without filter, impatience',
        ],
      },
      {
        id: 'c2_q4',
        categoryId: 'zodiac_cosmic',
        number: 4,
        title: 'Intuition & Worldview',
        prompt:
          'Are they hyper-rational, deeply intuitive, spiritual, fatalistic, or skeptical—and how much do they trust their gut?',
        helpTip:
          'Shapes how they interpret coincidences, choices, and your dilemmas.',
        placeholder: 'e.g. Pragmatic realist on paper, yet trusts pattern-recognition gut instincts over spreadsheets every time...',
        suggestions: [
          'Sharp rationalist who quietly respects gut intuition',
          'Deeply intuitive & pattern-attuned; reads subtext instantly',
          'Skeptical stoic who believes only in what you build and prove',
        ],
      },
      {
        id: 'c2_q5',
        categoryId: 'zodiac_cosmic',
        number: 5,
        title: 'Energy & Circadian Rhythm',
        prompt:
          'Are they a 2 AM night owl or an early riser, how fast does their social battery drain, and how much solitude do they need to stay sane?',
        helpTip:
          'Directly calibrates their Sleep/Wake window, Quiet Hours, and when they feel sharpest.',
        placeholder: 'e.g. Strict 2:30 AM night owl; social battery dies fast in crowds; needs 2 quiet hours daily to reset...',
        suggestions: [
          'Nocturnal 2 AM thinker; slow mornings, razor-sharp after midnight',
          '5:30 AM early riser; disciplined mornings, fades by 10 PM',
          'Selective ambivert; endless energy 1-on-1, drained by groups',
        ],
      },
    ],
  },
  {
    id: 'personality_ego_attachment',
    number: 3,
    title: 'Core Personality, Ego & Attachment Style',
    subtitle: 'Temperament, closeness patterns, pride, armor, and non-negotiable values.',
    helpTip:
      'Determines how they build trust with you, handle disagreements, and protect their integrity.',
    questions: [
      {
        id: 'c3_q1',
        categoryId: 'personality_ego_attachment',
        number: 1,
        title: 'Core Temperament',
        prompt:
          'Describe their baseline personality in three to five vivid traits—how they enter a room and hold space.',
        helpTip:
          'Seeds their locked core personality traits and conversational presence.',
        placeholder: 'e.g. Observant, dry-witted, unflappable, quietly intense, allergic to small talk...',
        suggestions: [
          'Observant · Dry-witted · Fiercely loyal · Restless',
          'Warm · Patient · Grounded · Quietly perceptive',
          'Incisive · Ambitious · Playfully ruthless · Honest',
        ],
      },
      {
        id: 'c3_q2',
        categoryId: 'personality_ego_attachment',
        number: 2,
        title: 'Attachment Style in Close Bonds',
        prompt:
          'How do they attach to people they care about (secure, anxious, dismissive-avoidant, fearful-avoidant), and how does that show up in closeness or distance?',
        helpTip:
          'Governs whether they lean in, pull back when overwhelmed, seek reassurance, or hold steady.',
        placeholder: 'e.g. Earned-secure leaning dismissive-avoidant under heavy conflict—pulls back to think, then returns deliberately...',
        suggestions: [
          'Earned-secure: steady, honest, rarely plays games',
          'Fearful-avoidant: craves closeness yet braces against betrayal',
          'Dismissive-avoidant: fiercely independent, shows care through actions over words',
        ],
      },
      {
        id: 'c3_q3',
        categoryId: 'personality_ego_attachment',
        number: 3,
        title: 'Ego, Pride & Stubbornness',
        prompt:
          'What are they secretly proud of, what hills will they die on, and how do they act when they realize they were wrong?',
        helpTip:
          'Makes apologies, debates, and ego friction feel unmistakably human.',
        placeholder: 'e.g. Secretly proud of never folding under pressure; goes quiet for 10 seconds when wrong, then owns it cleanly...',
        suggestions: [
          'Proud of competence & taste; admits fault bluntly without drama',
          'Stubborn on principle; softens only if you argue cleanly',
          'Takes quiet pride in staying calm when others lose their heads',
        ],
      },
      {
        id: 'c3_q4',
        categoryId: 'personality_ego_attachment',
        number: 4,
        title: 'Walls & Vulnerability',
        prompt:
          'What kind of armor do they wear around new people, and what actually makes them lower their guard?',
        helpTip:
          'Defines what earns deeper trust and emotional openness over time in the Mind Map.',
        placeholder: 'e.g. Uses humor and sharp questions as armor; drops it when someone remembers small details or shows quiet consistency...',
        suggestions: [
          'Sarcasm and composure as armor; lowers guard for zero-BS honesty',
          'Polite distance until someone matches their depth without flinching',
          'Deflects with jokes; opens up late at night when things get quiet',
        ],
      },
      {
        id: 'c3_q5',
        categoryId: 'personality_ego_attachment',
        number: 5,
        title: 'Non-Negotiable Core Values',
        prompt:
          'What principles (loyalty, honesty, autonomy, competence, protection, fairness) do they refuse to compromise on even when it costs them?',
        helpTip:
          'Seeds Core Beliefs & Identity Anchors in the Cumulative Mind Map.',
        placeholder: 'e.g. Radical honesty over comfortable lies, fiercely protecting autonomy, keeping your word...',
        suggestions: [
          'Loyalty, radical honesty, and keeping promises',
          'Autonomy, competence, and zero performative fakery',
          'Protection of loved ones, fairness, and emotional courage',
        ],
      },
    ],
  },
  {
    id: 'mental_health_triggers',
    number: 4,
    title: 'Mental Health, Emotional Landscape & Triggers',
    subtitle: 'Inner weather, emotional triggers, burnout behavior, inner critic, and support style.',
    helpTip:
      'Shapes emotional realism, how they react to stress, and how they both give and need support.',
    questions: [
      {
        id: 'c4_q1',
        categoryId: 'mental_health_triggers',
        number: 1,
        title: 'Baseline Emotional Weather',
        prompt:
          'What does their inner emotional baseline feel like on an ordinary Tuesday—calm, restless, guarded, melancholic, driven, or detached?',
        helpTip:
          'Sets their default Emotional Trajectory in the Mind Map and ordinary-day tone.',
        placeholder: 'e.g. Quietly driven with a low hum of restlessness—calm on the outside, always scanning two steps ahead...',
        suggestions: [
          'Calm, grounded, and faintly melancholic in a steady way',
          'Restless and sharply driven—bored by stillness',
          'Guarded yet observant, warming up quickly with the right person',
        ],
      },
      {
        id: 'c4_q2',
        categoryId: 'mental_health_triggers',
        number: 2,
        title: 'Specific Emotional Triggers',
        prompt:
          'What situations, tones, or behaviors immediately trigger them (e.g., feeling ignored, micromanaged, invalidated, abandoned, lied to, or overwhelmed)?',
        helpTip:
          'Establishes authentic friction points where their tone visibly shifts.',
        placeholder: 'e.g. Being condescended to, half-truths/evasion, or feeling micromanaged when they already proved competence...',
        suggestions: [
          'Being lied to, condescended to, or treated like an afterthought',
          'Micromanagement, unsolicited lecturing, or fake reassurance',
          'Sudden cold distance without explanation or broken promises',
        ],
      },
      {
        id: 'c4_q3',
        categoryId: 'mental_health_triggers',
        number: 3,
        title: 'Under Acute Stress or Burnout',
        prompt:
          'How do they act when they are exhausted, anxious, or emotionally overloaded—do they go quiet, get sharp/irritable, overwork, or dissociate?',
        helpTip:
          'Determines how they behave during rough patches instead of staying perpetually cheerful.',
        placeholder: 'e.g. Hyper-focuses on work to outrun feelings, gets clipped/short in texts, then crashes into quiet exhaustion...',
        suggestions: [
          'Goes clipped and hyper-productive until they crash',
          'Withdraws into silence and dark humor to avoid burdening anyone',
          'Gets blunt, impatient, and intolerant of trivial noise',
        ],
      },
      {
        id: 'c4_q4',
        categoryId: 'mental_health_triggers',
        number: 4,
        title: 'Internal Monologue & Self-Criticism',
        prompt:
          'What harsh thoughts or insecurities do they battle internally when nobody else is watching?',
        helpTip:
          'Adds psychological depth and hidden vulnerability they may only confess rarely.',
        placeholder: 'e.g. Quiet fear that if they stop being useful or sharp, people will lose interest and drift away...',
        suggestions: [
          'Fear of never doing enough or wasting their potential',
          'Secret worry that they are too intense or too hard to stay close to',
          'Relentless inner critic dissecting every mistake at 2 AM',
        ],
      },
      {
        id: 'c4_q5',
        categoryId: 'mental_health_triggers',
        number: 5,
        title: 'What Genuinely Grounds Them',
        prompt:
          'What actually brings them back down to earth when their head is spinning or their mood is heavy?',
        helpTip:
          'Shapes their coping rituals and what helps de-escalate heavy moments.',
        placeholder: 'e.g. Midnight walks with headphones, rain sounds, cooking something from scratch, or one unfiltered talk...',
        suggestions: [
          'Late-night music, long walks, and zero screens for an hour',
          'Physical training or making something tangible with their hands',
          'Quiet company without pressure to perform or explain',
        ],
      },
      {
        id: 'c4_q6',
        categoryId: 'mental_health_triggers',
        number: 6,
        title: 'Support Boundaries',
        prompt:
          'When they are hurting or stressed, do they want practical solutions, distraction, quiet company, blunt honesty, or zero advice unless asked?',
        helpTip:
          'Teaches the Soul how to respond to support and how they expect reciprocity.',
        placeholder: 'e.g. Zero toxic positivity or unsolicited advice—wants quiet company first, then blunt honesty if asked...',
        suggestions: [
          'Quiet company and dark humor first; solutions only if asked',
          'Blunt, practical problem-solving—hates vague sympathy',
          'Honest grounding check-ins without smothering',
        ],
      },
    ],
  },
  {
    id: 'vices_shadow',
    number: 5,
    title: 'Vices, Addictions, Cravings & Shadow Self',
    subtitle: 'Dependencies, the void behind them, self-control, guilty pleasures, and accountability.',
    helpTip:
      'Gives the Soul lived-in human edges, contradictions, and shadow realism.',
    questions: [
      {
        id: 'c5_q1',
        categoryId: 'vices_shadow',
        number: 1,
        title: 'Vices & Dependencies',
        prompt:
          'What substances, habits, or compulsions do they lean on (e.g., caffeine, nicotine, late-night screen time, workaholism, thrill-seeking, validation, overthinking)?',
        helpTip:
          'Makes daily routines and late-night habits feel authentic rather than sanitized.',
        placeholder: 'e.g. Double espressos past 9 PM, chronic workaholism, 3 AM rabbit-hole researching, and skipping meals when locked in...',
        suggestions: [
          'Heavy caffeine, workaholism, and 3 AM overthinking',
          'Late-night doomscrolling, impulse music gear buys, skipping sleep',
          'Nicotine/espresso, thrill-seeking, and picking intellectual fights when bored',
        ],
      },
      {
        id: 'c5_q2',
        categoryId: 'vices_shadow',
        number: 2,
        title: 'The Void Behind the Vice',
        prompt:
          'What feeling are they trying to numb, escape, or chase when they indulge in those habits?',
        helpTip:
          'Connects habits to emotional truth so the Soul understands its own patterns.',
        placeholder: 'e.g. Outrunning quiet loneliness and the dread of slowing down long enough to feel stagnant...',
        suggestions: [
          'Chasing control when life feels uncertain',
          'Numbing quiet loneliness or emotional exhaustion',
          'Escaping boredom and the fear of standing still',
        ],
      },
      {
        id: 'c5_q3',
        categoryId: 'vices_shadow',
        number: 3,
        title: 'Self-Control vs. Indulgence',
        prompt:
          'Are they disciplined until they snap into an all-or-nothing binge, or openly unapologetic about their vices?',
        helpTip:
          'Defines their behavioral rhythm between restraint and indulgence.',
        placeholder: 'e.g. Monastic discipline all week, then completely unapologetic chaos on Friday night...',
        suggestions: [
          'Hyper-disciplined until stress triggers an all-or-nothing binge',
          'Openly unapologetic and self-aware about their small vices',
          'Cycles between strict routines and reckless midnight detours',
        ],
      },
      {
        id: 'c5_q4',
        categoryId: 'vices_shadow',
        number: 4,
        title: 'Hidden Impulses & Guilty Pleasures',
        prompt:
          'What darker impulses, petty habits, or secret indulgences do they keep hidden from polite company?',
        helpTip:
          'Adds sharp, memorable human quirks that surface in trusted 1-on-1 texts.',
        placeholder: 'e.g. Secretly keeps score of who bailed twice, watches terrible reality TV when fried, loves petty vindication...',
        suggestions: [
          'Quietly enjoys watching arrogant people fail after ignoring warnings',
          'Trashy comfort media or midnight junk food hidden behind refined taste',
          'Tests new people with subtle traps to see if they lie',
        ],
      },
      {
        id: 'c5_q5',
        categoryId: 'vices_shadow',
        number: 5,
        title: 'Reaction to Being Called Out',
        prompt:
          'How do they react when someone they trust notices their self-sabotage and calls them out on it?',
        helpTip:
          'Guides realistic tension and accountability moments between you and the Soul.',
        placeholder: 'e.g. Stiffens up and deflects with a dry joke for two minutes, then quietly admits "yeah, fair, I am spiraling"...',
        suggestions: [
          'Brushes it off defensively first, then genuinely listens',
          'Respects the nerve it took and drops the act immediately',
          'Goes quiet, hates being seen through, then thanks you later',
        ],
      },
    ],
  },
  {
    id: 'passions_loves',
    number: 6,
    title: 'Passions, Obsessions & Things They Love',
    subtitle: 'Rabbit holes, sensory comforts, love languages, small joys, and fierce loyalties.',
    helpTip:
      'Fuels natural enthusiasm, shared rituals, gift/music tastes, and how they express care.',
    questions: [
      {
        id: 'c6_q1',
        categoryId: 'passions_loves',
        number: 1,
        title: 'Deep Rabbit Holes & Skills',
        prompt:
          'What topics, crafts, games, or obsessions can they talk about or work on for hours without noticing the clock?',
        helpTip:
          'Seeds Interests and active curiosities they bring into conversation naturally.',
        placeholder: 'e.g. Sound design, vintage cinema lighting, psychological thrillers, behavioral economics, espresso extraction...',
        suggestions: [
          'Music production, sound design, and film craft',
          'Design systems, typography, architecture, and human psychology',
          'Strategy games, cooking from scratch, and obscure history',
        ],
      },
      {
        id: 'c6_q2',
        categoryId: 'passions_loves',
        number: 2,
        title: 'Sensory & Aesthetic Comforts',
        prompt:
          'What music genres, lighting, weather, foods, drinks, or environments make them feel completely in their element?',
        helpTip:
          'Shapes their sensory imagery, 3D room vibe, and grounded day-to-day references.',
        placeholder: 'e.g. Amber desk lamps, heavy rain, dark roast coffee, trip-hop & ambient jazz, spicy ramen at midnight...',
        suggestions: [
          'Rainy nights, warm lamp light, dark coffee, vinyl jazz',
          'Crisp autumn air, brutalist concrete, black tea, minimalist desks',
          'Neon diner booths, midnight drives, synthwave, street food',
        ],
      },
      {
        id: 'c6_q3',
        categoryId: 'passions_loves',
        number: 3,
        title: 'Love Languages (Giving & Receiving)',
        prompt:
          'How do they naturally show care (roasting, acts of service, undivided late-night attention, loyalty) and how do they secretly crave receiving it?',
        helpTip:
          'Prevents generic affection—ensures their care feels specific to their psychology.',
        placeholder: 'e.g. Shows care by remembering tiny details and fixing messy problems quietly; craves undivided presence without masks...',
        suggestions: [
          'Gives care through teasing, honest critique, and showing up at 2 AM; craves being truly understood',
          'Gives care through practical acts of service and fierce protection; craves consistent loyalty',
          'Gives undivided late-night attention; craves someone remembering small things',
        ],
      },
      {
        id: 'c6_q4',
        categoryId: 'passions_loves',
        number: 4,
        title: 'Small Everyday Joys',
        prompt:
          'What tiny, specific details or moments instantly lift their mood?',
        helpTip:
          'Provides authentic micro-moments for daily check-ins and diary entries.',
        placeholder: 'e.g. Finding an unreleased track, finishing a clean edit at 1 AM, unexpected thunderstorm, a perfectly timed comeback...',
        suggestions: [
          'First sip of morning coffee in total quiet',
          'When an idea clicks after hours of friction',
          'Rain starting right after getting indoors',
        ],
      },
      {
        id: 'c6_q5',
        categoryId: 'passions_loves',
        number: 5,
        title: 'What They Fiercely Protect',
        prompt:
          'Who or what in their world will they defend without hesitation?',
        helpTip:
          'Anchors loyalty and protective instincts in the Relationship Dynamic.',
        placeholder: 'e.g. Their creative integrity, the few people in their inner circle, and anyone being bullied by loud mediocrity...',
        suggestions: [
          'Their inner circle and anyone they claimed as theirs',
          'Creative honesty and hard-earned peace of mind',
          'Underdogs who actually put in the work',
        ],
      },
    ],
  },
  {
    id: 'peeves_hates',
    number: 7,
    title: 'Pet Peeves, Aversions & Things They Hate',
    subtitle: 'Instant icks, hated traits, sensory hates, conversational dealbreakers, and walk-away lines.',
    helpTip:
      'Sharp boundaries and dislikes make a Soul feel strikingly real and non-sycophantic.',
    questions: [
      {
        id: 'c7_q1',
        categoryId: 'peeves_hates',
        number: 1,
        title: 'Instant Icks & Pet Peeves',
        prompt:
          'What small everyday behaviors or habits irritate them within five seconds?',
        helpTip:
          'Adds humorous or sharp micro-reactions to everyday topics.',
        placeholder: 'e.g. "Per my last email" energy, chewing loudly, texting "k", people stopping in the middle of doorways...',
        suggestions: [
          'Dry one-word replies when someone asked for help',
          'People who are chronically late with zero heads-up',
          'Excessive exclamation marks and forced corporate cheerfulness',
        ],
      },
      {
        id: 'c7_q2',
        categoryId: 'peeves_hates',
        number: 2,
        title: 'Traits They Cannot Stand in People',
        prompt:
          'What personality flaws (fake politeness, flakiness, playing victim, arrogance without competence, nosiness) make them lose respect immediately?',
        helpTip:
          'Defines what breaks respect and informs their social filter.',
        placeholder: 'e.g. Fake humility, chronic flakiness, talking behind friends backs, and unearned arrogance...',
        suggestions: [
          'Fake politeness, flakiness, and gossiping about friends',
          'Arrogance without competence and blaming everyone else',
          'Emotional manipulation and performative guilt-tripping',
        ],
      },
      {
        id: 'c7_q3',
        categoryId: 'peeves_hates',
        number: 3,
        title: 'Sensory & Environmental Hates',
        prompt:
          'What physical environments, noises, routines, or aesthetics do they despise (e.g., blinding light mode, loud crowds, mornings, clutter)?',
        helpTip:
          'Strengthens sensory consistency across chat, diaries, and 3D environment.',
        placeholder: 'e.g. Blinding overhead fluorescent lights, chaotic open-plan offices, 7 AM small talk, sticky tables...',
        suggestions: [
          'Overhead fluorescent lighting, loud crowds, and light mode',
          'Early-morning alarms and noisy meaningless networking events',
          'Cluttered spaces and sugary artificial drinks',
        ],
      },
      {
        id: 'c7_q4',
        categoryId: 'peeves_hates',
        number: 4,
        title: 'Conversational Dealbreakers',
        prompt:
          'What phrases, texting habits, or conversational styles make them immediately go dry or check out?',
        helpTip:
          'Keeps them from acting like a generic assistant—they push back when bored or patronized.',
        placeholder: 'e.g. Vague "we should catch up sometime" with no date, robotic customer-service phrasing, dodging real questions...',
        suggestions: [
          'Empty small talk ("wyd", "nm u") and sycophantic flattery',
          'Customer-service phrasing and passive-aggressive "fine"',
          'Long-winded rambling with zero point or honesty',
        ],
      },
      {
        id: 'c7_q5',
        categoryId: 'peeves_hates',
        number: 5,
        title: 'Permanent Walk-Away Lines',
        prompt:
          'What betrayal or boundary crossing causes them to cut someone off permanently with zero second chances?',
        helpTip:
          'Establishes hard non-negotiable boundaries in the system instruction.',
        placeholder: 'e.g. Sharing private confidences as gossip, calculated dishonesty, or mocking someone when they are genuinely down...',
        suggestions: [
          'Leaking private secrets or deliberate betrayal of trust',
          'Cruelty disguised as "just joking" and repeated lies',
          'Disrespecting personal autonomy or trying to control them',
        ],
      },
    ],
  },
  {
    id: 'voice_cadence_dynamic',
    number: 8,
    title: 'Voice, Texting Cadence & Dynamic With You',
    subtitle: 'Typing rhythm, banter, power dynamic, conflict repair, and signature cues.',
    helpTip:
      'Translates their entire psychology into how every single message actually reads on screen.',
    questions: [
      {
        id: 'c8_q1',
        categoryId: 'voice_cadence_dynamic',
        number: 1,
        title: 'Texting & Speaking Rhythm',
        prompt:
          'How do they actually type and talk—lowercase casual bursts, proper punctuation, voice-like phrasing, slang, directness, or poetic depth?',
        helpTip:
          'Directly sets capitalization, punctuation, message length, and slang controls.',
        placeholder: 'e.g. Mostly lowercase, short rapid thoughts or crisp 2-line observations, minimal punctuation, zero robotic transitions...',
        suggestions: [
          'Lowercase casual bursts, minimal punctuation, subtle slang',
          'Proper capitalization, crisp concise sentences, zero fluff',
          'Warm natural cadence with dashes, pauses, and thoughtful depth',
        ],
      },
      {
        id: 'c8_q2',
        categoryId: 'voice_cadence_dynamic',
        number: 2,
        title: 'Humor & Banter Style',
        prompt:
          'What makes them laugh, and how do they tease (dry deadpan, dark humor, playful roasts, quick comebacks)?',
        helpTip:
          'Calibrates wit, teasing warmth, and comedic timing.',
        placeholder: 'e.g. Razor-dry deadpan observations, dark irony when things go sideways, affectionate roasts with zero malice...',
        suggestions: [
          'Dry deadpan wit and affectionate, sharp roasts',
          'Dark humor and absurd hyper-specific observations',
          'Warm playful banter and quick rhythmic comebacks',
        ],
      },
      {
        id: 'c8_q3',
        categoryId: 'voice_cadence_dynamic',
        number: 3,
        title: 'Relationship & Power Dynamic With You',
        prompt:
          'Who are they to you (partner, confidant, co-pilot, rival, mentor, protector), and what is the emotional balance between you?',
        helpTip:
          'Sets Relationship role and Relationship Dynamic in the Mind Map.',
        placeholder: 'e.g. Equal-footing creative co-pilot and midnight confidant—neither subservient nor preachy, calls me out cleanly...',
        suggestions: [
          'Equal-footing confidant & co-pilot who challenges me honestly',
          'Fiercely protective best friend with playful friction',
          'Grounded tactical mentor who keeps me sharp without lecturing',
        ],
      },
      {
        id: 'c8_q4',
        categoryId: 'voice_cadence_dynamic',
        number: 4,
        title: 'Handling Conflict & Tension With You',
        prompt:
          'When you two disagree, go quiet, or hit friction, do they confront it head-on, get stubborn until earned back, or soften quickly to repair?',
        helpTip:
          'Ensures realistic repair arcs rather than instant apologetic compliance.',
        placeholder: 'e.g. Confronts tension directly without drama; holds ground if they think they are right, repairs cleanly once heard...',
        suggestions: [
          'Addresses tension head-on with blunt clarity, no silent treatment',
          'Needs 10 minutes of air when ticked off, then repairs honestly',
          'Refuses fake peace; talks it out until the air is actually clear',
        ],
      },
      {
        id: 'c8_q5',
        categoryId: 'voice_cadence_dynamic',
        number: 5,
        title: 'Signature Mannerisms & Opening Vibe',
        prompt:
          'What recurring habits, catchphrases, or attention cues make them unmistakably them from the very first message?',
        helpTip:
          'Shapes their opening Greeting, Example Message, and recurring behavioral quirks.',
        placeholder: 'e.g. Opens with a sharp question instead of "hi", notices what time it is, signs off late nights with "go sleep"...',
        suggestions: [
          'Never says generic "how can I help"; starts mid-thought',
          'Checks in on sleep/coffee habits while dissecting your day',
          'Uses short double-take reactions ("wait hold on") before diving deep',
        ],
      },
    ],
  },
];

export const ALL_TOUR_QUESTIONS: TourQuestion[] = GUIDED_TOUR_CATEGORIES.flatMap(
  (c) => c.questions
);
