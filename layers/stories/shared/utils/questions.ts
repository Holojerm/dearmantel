// The questions a family can ask someone, one a month. Written for this and
// cut by a second editor: a question that every other product asks, or that
// anyone could answer without thinking, is not here. A question that touches a
// sensitive subject is never offered until the family says it may be, and one
// that assumes a life someone did not have is never offered at all.
//
// An id is kept with each question once it is asked, so ids never change and a
// question that is dropped leaves its id unused.

export const STORY_SUBJECTS = [
  'loss',
  'death',
  'estrangement',
  'secrets',
  'romance',
  'body',
  'money',
  'moving',
  'war',
  'birth',
  'faith',
] as const
export type StorySubject = (typeof STORY_SUBJECTS)[number]

/** What a question takes for granted about someone's life. */
export const STORY_HAD = ['parents', 'partner', 'children', 'siblings'] as const
export type StoryHad = (typeof STORY_HAD)[number]

export interface LibraryQuestion {
  id: string
  theme: string
  /** Asks for more than an afternoon's answer. */
  deep?: true
  /** Needs no memory: opinions, senses, know-how, the room in front of them. */
  gentle?: true
  touches?: readonly StorySubject[]
  assumes?: readonly StoryHad[]
  ask: string
  help?: string
}

export const LIBRARY: readonly LibraryQuestion[] = [
  {
    id: 'nothing-in-the-house',
    theme: 'home',
    touches: ['money'],
    ask: 'What got cooked at your house when there was nothing in the house?',
    help: 'Who cooked it, and did anybody complain?',
  },
  {
    id: 'disliked-dish',
    theme: 'home',
    ask: 'Which dish kept turning up on your table for years, though nobody liked it?',
    help: 'Who finally said so?',
  },
  {
    id: 'tea-or-coffee',
    theme: 'home',
    ask: 'What is the right way to make a cup of coffee, or tea, and who in this family gets it wrong?',
    help: 'Name names.',
  },
  {
    id: 'front-door',
    theme: 'home',
    ask: 'Walk us in through the front door of a house you knew as a child. What is on the left?',
    help: 'Keep walking until you find somewhere to sit down.',
  },
  {
    id: 'drawer',
    theme: 'home',
    touches: ['secrets'],
    ask: 'Which drawer or cupboard were you not allowed to open, and what was in it?',
    help: 'How do you know?',
  },
  {
    id: 'do-not-throw-away',
    theme: 'home',
    touches: ['death'],
    ask: 'What do you own that we would throw away by mistake, and should not?',
    help: 'Where is it now?',
  },
  {
    id: 'height-of-elegance',
    theme: 'home',
    ask: 'What did you once own that you thought was the height of elegance?',
    help: 'What became of it?',
  },
  {
    id: 'followed-you',
    theme: 'home',
    touches: ['moving'],
    ask: 'What has followed you from house to house without ever being any use?',
    help: 'Why do you still have it?',
  },
  {
    id: 'table-rule',
    theme: 'home',
    assumes: ['parents'],
    ask: 'Which rule from the table you grew up at would you bring back tomorrow?',
    help: 'Which of us would break it first?',
  },
  {
    id: 'sound-all-right',
    theme: 'home',
    ask: 'What sound meant that everything was all right in your house?',
    help: 'Who or what was making it?',
  },
  {
    id: 'whose-chair',
    theme: 'home',
    assumes: ['parents'],
    ask: 'Who had their own chair when you were growing up, and what happened if you sat in it?',
  },
  {
    id: 'leave-out-of-the-recipe',
    theme: 'home',
    ask: 'What do you leave out when somebody asks you for a recipe?',
    help: 'You can put it back in now.',
  },
  {
    id: 'family-word',
    theme: 'home',
    ask: 'What do we say in this family that nobody outside it would understand?',
    help: 'Who started it?',
  },
  {
    id: 'best-lie',
    theme: 'mischief',
    touches: ['secrets'],
    ask: 'What is the best lie you ever told?',
    help: 'Does anybody still believe it?',
  },
  {
    id: 'bad-influence',
    theme: 'mischief',
    ask: 'Out of you and your best friend, who was the bad influence?',
    help: 'Give us the evidence.',
  },
  {
    id: 'got-the-blame',
    theme: 'mischief',
    touches: ['secrets'],
    ask: 'Who got the blame for something that was really you?',
    help: 'Do they know yet?',
  },
  {
    id: 'knew-all-along',
    theme: 'mischief',
    touches: ['secrets'],
    assumes: ['children'],
    ask: 'What did your children think they were hiding from you?',
    help: 'How long did you let them think it?',
  },
  {
    id: 'stolen-apple',
    theme: 'mischief',
    ask: 'What did you once steal? An apple counts.',
    help: 'Would you do it again?',
  },
  {
    id: 'bank-robbery',
    theme: 'mischief',
    ask: 'If this family had to rob a bank, who would you want beside you, and who would you leave at home?',
    help: 'Who drives?',
  },
  {
    id: 'after-dark',
    theme: 'mischief',
    ask: 'When you were small, what did you do at night when everybody thought you were asleep?',
  },
  {
    id: 'never-gave-back',
    theme: 'mischief',
    ask: 'What did you borrow and never give back?',
    help: 'Whose is it, by rights?',
  },
  {
    id: 'worst-job',
    theme: 'work',
    ask: 'Which job were you worst at?',
    help: 'How long before anybody noticed?',
  },
  {
    id: 'paid-more',
    theme: 'work',
    deep: true,
    touches: ['money'],
    ask: 'Who got paid more than you for doing the job worse?',
    help: 'Did you ever say so?',
  },
  {
    id: 'hands-know',
    theme: 'work',
    gentle: true,
    ask: 'What do your hands know how to do that ours never learned?',
    help: 'Tell us how, slowly enough that we could try.',
  },
  {
    id: 'hid-broke',
    theme: 'work',
    deep: true,
    touches: ['money', 'secrets'],
    ask: 'When money was really short, what did you do so that nobody would know?',
  },
  {
    id: 'cross-the-street',
    theme: 'work',
    ask: 'Tell us about a boss you would still cross the street to avoid.',
  },
  {
    id: 'talked-out',
    theme: 'work',
    deep: true,
    ask: 'What did you want to be, before somebody talked you out of it?',
    help: 'Who did the talking?',
  },
  {
    id: 'never-thanked',
    theme: 'work',
    deep: true,
    ask: 'What did you do for years that nobody ever thanked you for?',
  },
  {
    id: 'own-shop',
    theme: 'work',
    gentle: true,
    ask: 'If you had your own little store, what would you sell, and what kind of customer would you throw out?',
  },
  {
    id: 'learned-from-bad',
    theme: 'work',
    ask: 'What did you learn by watching somebody do it badly?',
    help: 'Did they know you were watching?',
  },
  {
    id: 'nearly-married',
    theme: 'love',
    touches: ['romance'],
    ask: 'Who did you nearly marry instead?',
    help: 'How close did it come?',
  },
  {
    id: 'after-the-wedding',
    theme: 'love',
    touches: ['romance', 'secrets'],
    assumes: ['partner'],
    ask: 'What did you not mention until it was too late for them to call off the wedding?',
    help: 'How did they take it?',
  },
  {
    id: 'long-argument',
    theme: 'love',
    touches: ['romance', 'loss'],
    assumes: ['partner'],
    ask: 'What did you and your other half argue about for years and never settle?',
    help: 'Say who was right.',
  },
  {
    id: 'up-the-wall',
    theme: 'love',
    deep: true,
    touches: ['romance', 'loss', 'death'],
    assumes: ['partner'],
    ask: 'What noise did your other half make that drove you up the wall, and that you would give anything to hear again?',
  },
  {
    id: 'heart-breaker',
    theme: 'love',
    touches: ['romance'],
    ask: 'Whose heart did you break?',
    help: 'Did you know at the time?',
  },
  {
    id: 'family-verdict',
    theme: 'love',
    touches: ['romance', 'estrangement'],
    assumes: ['parents', 'partner'],
    ask: 'What did your family say about the person you chose, before they got used to them?',
  },
  {
    id: 'best-dancer',
    theme: 'love',
    touches: ['romance'],
    ask: 'Who was the best dancer you ever held on to?',
    help: 'What was playing?',
  },
  {
    id: 'banned-game',
    theme: 'childhood',
    ask: 'What game did you play as a child that would never be allowed now?',
    help: 'What were the rules?',
  },
  {
    id: 'how-far',
    theme: 'childhood',
    ask: 'How far from home were you allowed to go by yourself, and how far did you really go?',
  },
  {
    id: 'hated-clothes',
    theme: 'childhood',
    ask: 'What were you made to wear that you hated?',
    help: 'Who made you?',
  },
  {
    id: 'teachers-wrong',
    theme: 'childhood',
    ask: 'What did a teacher once say about you that was dead wrong?',
  },
  {
    id: 'children-knew',
    theme: 'childhood',
    deep: true,
    touches: ['secrets'],
    ask: 'What did you know as a child that the grown-ups did not know you knew?',
  },
  {
    id: 'two-versions',
    theme: 'childhood',
    touches: ['estrangement', 'loss'],
    assumes: ['siblings'],
    ask: 'What story do you and your brothers or sisters each tell differently?',
    help: 'Give us the correct one.',
  },
  {
    id: 'the-favourite',
    theme: 'childhood',
    touches: ['estrangement'],
    assumes: ['parents', 'siblings'],
    ask: 'Out of you and your brothers and sisters, who was the favorite? Be honest.',
    help: 'How could you tell?',
  },
  {
    id: 'bed-shared',
    theme: 'childhood',
    ask: 'Whose kicking or snoring did you have to sleep next to as a child?',
    help: 'How did you fight back?',
  },
  {
    id: 'wanted-badly',
    theme: 'childhood',
    touches: ['money'],
    ask: 'What did you want so badly as a child that you can still see it?',
    help: 'Did you ever get it?',
  },
  {
    id: 'sick-day',
    theme: 'childhood',
    touches: ['body'],
    assumes: ['parents'],
    ask: 'What did you get when you were home sick as a child that you never got otherwise?',
  },
  {
    id: 'mother-angry',
    theme: 'parents',
    assumes: ['parents'],
    ask: 'What did your mother say when she was angry? Word for word.',
    help: 'Do any of us say it?',
  },
  {
    id: 'father-alone',
    theme: 'parents',
    touches: ['secrets'],
    assumes: ['parents'],
    ask: 'What did your father do when he thought nobody was looking?',
  },
  {
    id: 'never-talked-about',
    theme: 'parents',
    deep: true,
    touches: ['secrets'],
    assumes: ['parents'],
    ask: 'What did your parents stop talking about when you came into the room?',
    help: 'How did you find out?',
  },
  {
    id: 'relative-nobody-mentions',
    theme: 'parents',
    deep: true,
    touches: ['estrangement', 'secrets'],
    ask: 'Tell us about the relative nobody mentions.',
    help: 'What reason were you given?',
  },
  {
    id: 'wrong-lesson',
    theme: 'parents',
    assumes: ['parents'],
    ask: 'What did your mother or father swear was true that turned out to be wrong?',
    help: 'And what did you laugh at that turned out to be right?',
  },
  {
    id: 'catch-yourself',
    theme: 'parents',
    assumes: ['parents'],
    ask: 'What do you catch yourself doing that one of your parents used to do?',
    help: 'Do you try to stop?',
  },
  {
    id: 'not-quite-true',
    theme: 'parents',
    touches: ['secrets'],
    ask: 'What story does this family tell about itself that is not quite true?',
    help: 'What really happened?',
  },
  {
    id: 'brought-with-them',
    theme: 'parents',
    deep: true,
    touches: ['moving', 'war'],
    ask: 'Who in this family came from far away, and what did they bring that made no sense to bring?',
    help: 'Where is it now?',
  },
  {
    id: 'stopped-being-sure',
    theme: 'children',
    assumes: ['children'],
    ask: 'What were you absolutely sure about, until you had children?',
    help: 'How long did it last?',
  },
  {
    id: 'swore-never-to-say',
    theme: 'children',
    assumes: ['children'],
    ask: 'What did you swear you would never say to your children, and then hear yourself say?',
  },
  {
    id: 'they-broke-it',
    theme: 'children',
    assumes: ['children'],
    ask: 'What did one of your children break that you never quite got over?',
    help: 'Does the guilty one know?',
  },
  {
    id: 'in-front-of-company',
    theme: 'children',
    assumes: ['children'],
    ask: 'What did one of your children say in front of company that still makes you want to hide?',
  },
  {
    id: 'last-child-first-child',
    theme: 'children',
    assumes: ['children'],
    ask: 'What did you let your youngest do that your oldest would never have gotten away with?',
    help: 'If you only had one, what did you give up on?',
  },
  {
    id: 'had-enough',
    theme: 'children',
    deep: true,
    assumes: ['children'],
    ask: 'When your children were small, what did you do on the days when you had had enough?',
    help: 'Where did you go, if only for five minutes?',
  },
  {
    id: 'hour-before',
    theme: 'children',
    touches: ['birth', 'body', 'loss'],
    assumes: ['children'],
    ask: 'What were you in the middle of when your first child decided to arrive?',
    help: 'Did you ever finish it?',
  },
  {
    id: 'before-they-talked',
    theme: 'children',
    touches: ['birth', 'loss'],
    assumes: ['children'],
    ask: 'What was already plain about each of your children before they could even talk?',
    help: 'Were you right?',
  },
  {
    id: 'nonsense-now',
    theme: 'children',
    gentle: true,
    ask: 'What do parents do now that you think is nonsense?',
    help: 'You may look straight at us.',
  },
  {
    id: 'baby-to-sleep',
    theme: 'children',
    gentle: true,
    touches: ['birth', 'loss'],
    assumes: ['children'],
    ask: 'How do you get a baby to sleep?',
    help: 'If there is a song, sing it.',
  },
  {
    id: 'long-way-from-home',
    theme: 'places',
    touches: ['moving'],
    ask: 'When did you first feel a long way from home?',
    help: 'How far was it, really?',
  },
  {
    id: 'gone-from-town',
    theme: 'places',
    ask: 'What is gone from your town that we should have seen?',
    help: 'What stands there now?',
  },
  {
    id: 'coldest',
    theme: 'places',
    ask: 'When were you the coldest you have ever been?',
    help: 'How did you get warm?',
  },
  {
    id: 'frightening-driver',
    theme: 'places',
    ask: 'Who was the most frightening driver you ever sat beside?',
    help: 'Where were you going?',
  },
  {
    id: 'not-on-any-sign',
    theme: 'places',
    ask: 'What do you know about your town that is not on any sign?',
    help: 'Who told you?',
  },
  {
    id: 'left-behind',
    theme: 'places',
    touches: ['moving', 'loss'],
    ask: 'What did you leave behind in a place you moved away from, and still think about?',
    help: 'Who do you suppose has it now?',
  },
  {
    id: 'came-to-nothing',
    theme: 'times',
    touches: ['war'],
    ask: 'When you were young, what was everybody afraid of that came to nothing?',
    help: 'What should they have been afraid of?',
  },
  {
    id: 'news-got-wrong',
    theme: 'times',
    deep: true,
    touches: ['war'],
    ask: 'What do the history books get wrong about a time you lived through?',
  },
  {
    id: 'war-in-the-house',
    theme: 'times',
    deep: true,
    touches: ['war', 'loss', 'death'],
    ask: 'What did a war bring into your house, or take out of it?',
  },
  { id: 'hot-nights', theme: 'times', ask: 'Where did everybody sleep on the hottest nights?' },
  {
    id: 'telephone',
    theme: 'times',
    ask: 'Where was the telephone when you were growing up, and who listened in?',
    help: 'What did you do about it?',
  },
  {
    id: 'machine-fight',
    theme: 'times',
    gentle: true,
    ask: 'Which machine in your house would you fight us for?',
    help: 'What would you hate to do without it?',
  },
  {
    id: 'bad-advice',
    theme: 'opinions',
    gentle: true,
    ask: 'What is the worst advice people give with a straight face?',
  },
  {
    id: 'wrong-thirty-years',
    theme: 'opinions',
    ask: 'What were you wrong about for thirty years?',
    help: 'Who put you right?',
  },
  {
    id: 'good-word',
    theme: 'opinions',
    gentle: true,
    ask: 'What is a perfectly good word that nobody uses anymore?',
    help: 'Use it on one of us.',
  },
  {
    id: 'pretend-not-to-hear',
    theme: 'opinions',
    gentle: true,
    touches: ['body'],
    ask: 'What do you pretend not to hear?',
  },
  {
    id: 'never-saw-the-point',
    theme: 'opinions',
    gentle: true,
    ask: 'What does everybody else seem to love that you have never seen the point of?',
  },
  {
    id: 'manners',
    theme: 'opinions',
    gentle: true,
    ask: 'Which manners matter, and which are only for show?',
  },
  {
    id: 'before-ten',
    theme: 'opinions',
    gentle: true,
    ask: 'What should every child be able to do before they are ten?',
    help: 'And what can wait?',
  },
  {
    id: 'somebody-is-lying',
    theme: 'opinions',
    gentle: true,
    ask: 'How can you tell when somebody is lying to you?',
    help: 'What gives them away?',
  },
  {
    id: 'best-insult',
    theme: 'opinions',
    ask: 'What is the best insult you ever heard?',
    help: 'Was it aimed at you?',
  },
  {
    id: 'worst-neighbour',
    theme: 'opinions',
    ask: 'What did your worst neighbor do?',
    help: 'What would they say about you?',
  },
  {
    id: 'long-sermon',
    theme: 'opinions',
    gentle: true,
    touches: ['faith'],
    ask: 'Where does your mind go during a long sermon, or a long speech?',
  },
  {
    id: 'long-goodbye',
    theme: 'opinions',
    gentle: true,
    ask: 'How long should it take to say goodbye at the front door?',
    help: 'What is the proper way to do it?',
  },
  {
    id: 'funniest-friend',
    theme: 'friends',
    ask: 'Who could make you laugh when you were not supposed to, and where did it happen?',
    help: 'What set you off?',
  },
  {
    id: 'silly-reason',
    theme: 'friends',
    deep: true,
    touches: ['estrangement', 'loss'],
    ask: 'Which friend did you lose over something small?',
    help: 'What would you say to them now?',
  },
  {
    id: 'turned-up',
    theme: 'friends',
    deep: true,
    touches: ['loss'],
    ask: 'When things went wrong, who came to your door?',
    help: 'What did they bring, or do?',
  },
  {
    id: 'would-have-loved',
    theme: 'friends',
    deep: true,
    touches: ['loss', 'death'],
    ask: 'Who would we have loved that we never got to meet?',
    help: 'What would they have made of us?',
  },
  {
    id: 'kept-letter',
    theme: 'friends',
    touches: ['loss', 'romance'],
    ask: 'Which letter have you never been able to throw away?',
    help: 'Will you read us one line of it?',
  },
  {
    id: 'mirror-at-twenty',
    theme: 'self',
    touches: ['body'],
    ask: 'What did you think was wrong with your looks when you were twenty?',
    help: 'What do you see in the photographs now?',
  },
  {
    id: 'haircut',
    theme: 'self',
    ask: 'Tell us about a haircut you lived to regret.',
    help: 'Whose idea was it?',
  },
  {
    id: 'fun-since-sixty',
    theme: 'self',
    ask: 'What is the most fun you have had since you were old enough to know better?',
  },
  {
    id: 'better-now',
    theme: 'self',
    gentle: true,
    touches: ['body'],
    ask: 'What is better about being the age you are?',
    help: 'You do not have to be polite.',
  },
  { id: 'stopped-doing', theme: 'self', ask: 'What did you stop doing one day and never miss?' },
  {
    id: 'cannot-sit-still',
    theme: 'self',
    gentle: true,
    ask: 'What song makes it impossible to sit still? Sing us a line.',
    help: 'Nobody is keeping score.',
  },
  {
    id: 'once-won',
    theme: 'self',
    ask: 'What did you once win, and where is the prize now?',
    help: 'Did you deserve it?',
  },
  {
    id: 'glad-not-to-get',
    theme: 'self',
    ask: 'What did you once want with all your heart, and are glad now that you never got?',
    help: 'When did you change your mind?',
  },
  {
    id: 'ask-me-more',
    theme: 'self',
    ask: 'What question should somebody have asked you by now?',
    help: 'Go ahead and answer it.',
  },
  {
    id: 'still-talk-to',
    theme: 'hard',
    deep: true,
    touches: ['loss', 'death', 'faith'],
    ask: 'Who do you still talk to, though they are not here?',
    help: 'What did you tell them last?',
  },
  {
    id: 'said-after-a-death',
    theme: 'hard',
    deep: true,
    touches: ['loss', 'death'],
    ask: 'What did somebody say or do after a death that really helped?',
    help: 'And what did not?',
  },
  {
    id: 'never-forgave',
    theme: 'hard',
    deep: true,
    touches: ['estrangement'],
    ask: 'What have you never forgiven?',
    help: 'You can say no to this one.',
  },
  {
    id: 'if-they-picked-up',
    theme: 'hard',
    deep: true,
    touches: ['estrangement', 'loss', 'death'],
    ask: 'Who would you call tomorrow if you knew they would pick up?',
  },
  {
    id: 'worst-year',
    theme: 'hard',
    deep: true,
    touches: ['loss', 'death'],
    ask: 'In your worst year, what small thing kept you going?',
    help: 'You do not have to say which year it was.',
  },
  {
    id: 'who-will-argue',
    theme: 'hard',
    touches: ['death', 'money', 'estrangement'],
    ask: 'Which of your things will we argue over, and who should win?',
  },
  {
    id: 'funeral-music',
    theme: 'hard',
    touches: ['death'],
    ask: 'What must not be played at your funeral?',
    help: 'And what had better be?',
  },
  {
    id: 'not-sorry',
    theme: 'hard',
    deep: true,
    touches: ['estrangement'],
    ask: 'What are you not sorry for, though people thought you should be?',
  },
  {
    id: 'toast',
    theme: 'gentle',
    gentle: true,
    ask: 'What is the best thing to put on toast?',
    help: 'And how dark should the toast be?',
  },
  {
    id: 'window',
    theme: 'gentle',
    gentle: true,
    ask: 'Look out of the window. What is worth watching out there?',
  },
  {
    id: 'make-a-bed',
    theme: 'gentle',
    gentle: true,
    ask: 'How should a bed be made?',
    help: 'What do people get wrong?',
  },
  {
    id: 'kitchen-music',
    theme: 'gentle',
    gentle: true,
    ask: 'What music belongs in a kitchen?',
    help: 'You can hum it.',
  },
  {
    id: 'picnic',
    theme: 'gentle',
    gentle: true,
    ask: 'What would you pack if you were taking all of us on a picnic?',
    help: 'And what should we leave at home?',
  },
  { id: 'rainy-day', theme: 'gentle', gentle: true, ask: 'What is a rainy day good for?' },
  {
    id: 'dog-names',
    theme: 'gentle',
    gentle: true,
    ask: 'What is a good name for a dog, and what is a bad one?',
  },
  {
    id: 'flowers-worth-it',
    theme: 'gentle',
    gentle: true,
    ask: 'Which flowers are worth the trouble?',
    help: 'And which are not?',
  },
  {
    id: 'snow-coming',
    theme: 'gentle',
    gentle: true,
    ask: 'How can you tell when the weather is about to turn?',
  },
  {
    id: 'bad-day',
    theme: 'gentle',
    gentle: true,
    ask: 'What should you say to someone who has had a bad day?',
    help: 'And what should nobody say?',
  },
  {
    id: 'cats',
    theme: 'gentle',
    gentle: true,
    ask: 'What is your honest opinion of cats?',
    help: 'And of the people who keep them?',
  },
  {
    id: 'good-soup',
    theme: 'gentle',
    gentle: true,
    ask: 'What makes a good soup?',
    help: 'What should never go in it?',
  },
  {
    id: 'pick-a-tomato',
    theme: 'gentle',
    gentle: true,
    ask: 'How do you pick a good tomato?',
    help: 'What does it feel like in your hand?',
  },
  {
    id: 'change-this-room',
    theme: 'gentle',
    gentle: true,
    ask: 'Look around this room. What would you change if nobody could stop you?',
    help: 'And what stays exactly where it is?',
  },
  {
    id: 'look-at-your-hands',
    theme: 'objects',
    touches: ['body'],
    ask: 'Look at your hands. Pick one mark on them and tell us how it got there.',
  },
  {
    id: 'nearest-drawer',
    theme: 'objects',
    gentle: true,
    ask: 'Open the nearest drawer. What is the strangest thing in it?',
    help: 'Hold it up and tell us about it.',
  },
  {
    id: 'outside-the-picture',
    theme: 'objects',
    touches: ['loss'],
    ask: 'Take one photograph off the wall. What was going on just outside the picture?',
    help: 'Who was holding the camera?',
  },
  {
    id: 'wearing-today',
    theme: 'objects',
    gentle: true,
    ask: 'What are you wearing today that nobody else is allowed to borrow?',
  },
  {
    id: 'puzzle-a-stranger',
    theme: 'objects',
    gentle: true,
    touches: ['body'],
    ask: 'What is beside your bed that would puzzle a stranger?',
  },
  {
    id: 'holiday-went-wrong',
    theme: 'seasons',
    ask: 'Which big family day went completely wrong?',
    help: 'Who tells it best?',
  },
  {
    id: 'pretend-to-like',
    theme: 'seasons',
    ask: 'What present did you have to pretend to like?',
    help: 'Was it from one of us?',
  },
  {
    id: 'first-warm-day',
    theme: 'seasons',
    gentle: true,
    ask: 'What should a person do on the first warm day of the year?',
  },
  {
    id: 'stayed-too-long',
    theme: 'seasons',
    ask: 'Which visitor always stayed too long, and how did you get them to leave?',
  },
]

/** The first twelve months: twelve themes, no sensitive subject, nothing assumed. */
export const FIRST_TWELVE = [
  'tea-or-coffee',
  'how-far',
  'dog-names',
  'stayed-too-long',
  'good-word',
  'telephone',
  'funniest-friend',
  'hands-know',
  'bank-robbery',
  'gone-from-town',
  'nearest-drawer',
  'ask-me-more',
] as const

/** What a family has said about the person who is asked. */
export interface StoryCare {
  /** Subjects the family has said may be asked about. Every other one is left alone. */
  open: StorySubject[]
  /** What they did not have, or would not want to be asked about. */
  without: StoryHad[]
  /** Only questions that need no memory. */
  gentleOnly: boolean
}

export const CAREFUL: StoryCare = { open: [], without: [], gentleOnly: false }

const byId = new Map(LIBRARY.map((question) => [question.id, question]))
export const libraryQuestion = (id: string): LibraryQuestion | null => byId.get(id) ?? null

export const mayAsk = (question: LibraryQuestion, care: StoryCare): boolean =>
  (!care.gentleOnly || question.gentle === true) &&
  (question.touches ?? []).every((subject) => care.open.includes(subject)) &&
  (question.assumes ?? []).every((had) => !care.without.includes(had))

/**
 * The questions to fill `count` months with, given those asked or queued
 * already. The first twelve come first; after them, one theme at a time, so
 * that no two months running are about the same thing. A question that touches
 * a subject is never put in for a family, even once the subject may be asked
 * about: somebody chooses it.
 */
export function fillQuestions(
  care: StoryCare,
  taken: readonly string[],
  count: number,
): LibraryQuestion[] {
  const used = new Set(taken)
  const free = (question: LibraryQuestion) =>
    !used.has(question.id) && !question.touches?.length && mayAsk(question, care)
  const first = FIRST_TWELVE.map((id) => byId.get(id)!).filter(free)
  const themes = new Map<string, LibraryQuestion[]>()
  for (const question of LIBRARY) {
    if (!free(question) || first.includes(question)) continue
    themes.set(question.theme, [...(themes.get(question.theme) ?? []), question])
  }
  const rest: LibraryQuestion[] = []
  while ([...themes.values()].some((left) => left.length)) {
    for (const left of themes.values()) {
      const next = left.shift()
      if (next) rest.push(next)
    }
  }
  return [...first, ...rest].slice(0, count)
}
