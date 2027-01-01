import crypto from 'crypto';
import { SECURITY_QUESTIONS, normalizeSecurityAnswerInput } from '../src/lib/securityQuestions.js';

interface SeedCreatorDef {
  firstName: string;
  lastName: string;
  username: string;
  birthDate: string;
  gender: string;
  broadLocation: string;
  bio: string;
  interests: string[];
  photoUrl: string;
  coverUrl: string;
  vibeScore: number;
  postCaptions: Array<{ text: string; mediaUrl?: string; category: string }>;
  reelCaption: { text: string; mediaUrl: string; songTitle: string; songArtist: string };
  storyCaptions: Array<{ text: string; mediaUrl?: string; gradient: string }>;
}

const SEED_CREATORS: SeedCreatorDef[] = [
  {
    firstName: 'Aline',
    lastName: 'Mukamana',
    username: 'aline_mukamana',
    birthDate: '2007-04-12',
    gender: 'female',
    broadLocation: 'Kigali, Rwanda',
    bio: 'Bedroom producer & lo-fi beats maker. Always chasing warm chords.',
    interests: ['Music', 'Production', 'Lo-fi', 'Coffee'],
    photoUrl: '/seed/studio-music.jpg',
    coverUrl: '/seed/sunset-crew.jpg',
    vibeScore: 148,
    postCaptions: [
      {
        text: 'Finally finished mixing the late-night beat I started on Sunday. Headphones on and tell me what mood it gives! #music #producer #kigali',
        mediaUrl: '/seed/studio-music.jpg',
        category: 'Music',
      },
      {
        text: 'Afternoon reset at the corner cafe with my sketchbook and an iced latte. Best way to beat creative block. #study #coffee #vibes',
        mediaUrl: '/seed/coffee-study.jpg',
        category: 'Lifestyle',
      },
    ],
    reelCaption: {
      text: '60-second chord loop from my bedroom desk setup #beats #studio #reels',
      mediaUrl: '/seed/studio-music.jpg',
      songTitle: 'Midnight Lime Loop',
      songArtist: 'Aline M.',
    },
    storyCaptions: [
      { text: 'New drum kit sounding crisp tonight!', mediaUrl: '/seed/studio-music.jpg', gradient: 'lime-night' },
      { text: 'Drop your favorite study track right now', gradient: 'lime-night' },
    ],
  },
  {
    firstName: 'David',
    lastName: 'Nkurunziza',
    username: 'david_nkurunziza',
    birthDate: '2006-09-21',
    gender: 'male',
    broadLocation: 'Nairobi, Kenya',
    bio: 'Sunrise hikes, winding roads, and weekend film photography.',
    interests: ['Travel', 'Photography', 'Nature', 'Hiking'],
    photoUrl: '/seed/green-hills.jpg',
    coverUrl: '/seed/green-hills.jpg',
    vibeScore: 132,
    postCaptions: [
      {
        text: 'Woke up at 5:15 AM just to catch the mist lifting over the hills. Worth every minute of lost sleep. #travel #sunrise #nature',
        mediaUrl: '/seed/green-hills.jpg',
        category: 'Travel',
      },
    ],
    reelCaption: {
      text: 'Morning fog rolling over the valley road #explore #landscape #reels',
      mediaUrl: '/seed/green-hills.jpg',
      songTitle: 'Golden Ridge',
      songArtist: 'Nairobi Echo',
    },
    storyCaptions: [
      { text: 'Early morning road trip views', mediaUrl: '/seed/green-hills.jpg', gradient: 'emerald-glow' },
    ],
  },
  {
    firstName: 'Maya',
    lastName: 'Haddad',
    username: 'maya_haddad',
    birthDate: '2008-01-19',
    gender: 'female',
    broadLocation: 'Amman, Jordan',
    bio: 'Thrift finds, varsity jackets, and weekend street fits.',
    interests: ['Fashion', 'Streetwear', 'Photography', 'Art'],
    photoUrl: '/seed/street-fashion.jpg',
    coverUrl: '/seed/art-canvas.jpg',
    vibeScore: 164,
    postCaptions: [
      {
        text: 'Pulled out the sage green varsity jacket since the breeze finally feels like spring. Yay or nay? #fashion #streetwear #ootd',
        mediaUrl: '/seed/street-fashion.jpg',
        category: 'Fashion',
      },
      {
        text: 'Golden hour hangs with the best crew after exams. Needed this laugh more than anything. #friends #weekend #goldenhour',
        mediaUrl: '/seed/sunset-crew.jpg',
        category: 'Lifestyle',
      },
    ],
    reelCaption: {
      text: '3 effortless ways to style one vintage jacket #ootd #style #reels',
      mediaUrl: '/seed/street-fashion.jpg',
      songTitle: 'Sunny Avenue',
      songArtist: 'Velvet Walk',
    },
    storyCaptions: [
      { text: 'Walked 12k steps hunting for vinyl & jackets today', mediaUrl: '/seed/street-fashion.jpg', gradient: 'sunset-lime' },
      { text: 'What color palette should I wear next?', gradient: 'violet-dark' },
    ],
  },
  {
    firstName: 'Lucas',
    lastName: 'Fernandez',
    username: 'lucas_fernandez',
    birthDate: '2007-07-03',
    gender: 'male',
    broadLocation: 'Madrid, Spain',
    bio: 'Skating till the streetlights turn on. Film camera always in my bag.',
    interests: ['Skateboarding', 'Film', 'Music', 'Sports'],
    photoUrl: '/seed/skate-evening.jpg',
    coverUrl: '/seed/sunset-crew.jpg',
    vibeScore: 121,
    postCaptions: [
      {
        text: 'That pink sunset hit the skatepark right as I landed my cleanest ollie of the week. #skate #sunset #film',
        mediaUrl: '/seed/skate-evening.jpg',
        category: 'Sports',
      },
    ],
    reelCaption: {
      text: 'Last light session at the concrete bowl #skatepark #sunset #reels',
      mediaUrl: '/seed/skate-evening.jpg',
      songTitle: 'Pink Curb',
      songArtist: 'Coastline Tape',
    },
    storyCaptions: [
      { text: 'Sky looked unreal tonight at 7:40pm', mediaUrl: '/seed/skate-evening.jpg', gradient: 'sunset-lime' },
    ],
  },
  {
    firstName: 'Grace',
    lastName: 'Uwimana',
    username: 'grace_uwimana',
    birthDate: '2006-11-28',
    gender: 'female',
    broadLocation: 'Kigali, Rwanda',
    bio: 'Point guard, night-court shooter, and sneaker collector.',
    interests: ['Basketball', 'Fitness', 'Sneakers', 'Music'],
    photoUrl: '/seed/basketball-dusk.jpg',
    coverUrl: '/seed/basketball-dusk.jpg',
    vibeScore: 155,
    postCaptions: [
      {
        text: 'No excuses when the streetlights come on. 150 free throws and full-court sprints done! #basketball #training #grit',
        mediaUrl: '/seed/basketball-dusk.jpg',
        category: 'Sports',
      },
    ],
    reelCaption: {
      text: 'Late evening handles drill under the lights #hoops #grind #reels',
      mediaUrl: '/seed/basketball-dusk.jpg',
      songTitle: 'Overtime Flow',
      songArtist: 'Court Eight',
    },
    storyCaptions: [
      { text: 'Game day Friday — wish us luck!', mediaUrl: '/seed/basketball-dusk.jpg', gradient: 'lime-night' },
      { text: 'Drop your pre-game hype song below', gradient: 'ocean-dark' },
    ],
  },
  {
    firstName: 'Chloe',
    lastName: 'Bennett',
    username: 'chloe_bennett',
    birthDate: '2008-03-14',
    gender: 'female',
    broadLocation: 'Bristol, UK',
    bio: 'Acrylic textures, messy palettes, and sketchbook doodles.',
    interests: ['Painting', 'Art', 'Design', 'Coffee'],
    photoUrl: '/seed/art-canvas.jpg',
    coverUrl: '/seed/art-canvas.jpg',
    vibeScore: 139,
    postCaptions: [
      {
        text: 'Layering palette-knife blues and warm oranges until the canvas finally clicked. Love sunny studio mornings! #art #painting #creative',
        mediaUrl: '/seed/art-canvas.jpg',
        category: 'Art',
      },
    ],
    reelCaption: {
      text: 'Palette knife color blend in real time #acrylic #artprocess #reels',
      mediaUrl: '/seed/art-canvas.jpg',
      songTitle: 'Sunday Canvas',
      songArtist: 'Brush & Tea',
    },
    storyCaptions: [
      { text: 'Studio desk is chaos but the painting is alive', mediaUrl: '/seed/art-canvas.jpg', gradient: 'emerald-glow' },
    ],
  },
  {
    firstName: 'Noah',
    lastName: 'Mensah',
    username: 'noah_mensah',
    birthDate: '2006-05-08',
    gender: 'male',
    broadLocation: 'Accra, Ghana',
    bio: 'Learning full-stack dev & shipping small weekend apps.',
    interests: ['Coding', 'Tech', 'Gaming', 'Music'],
    photoUrl: '/seed/tech-desk.jpg',
    coverUrl: '/seed/tech-desk.jpg',
    vibeScore: 144,
    postCaptions: [
      {
        text: 'Late-night coding session powered by ginger tea and my lime desk lamp. Finally fixed that annoying bug! #coding #studentdev #tech',
        mediaUrl: '/seed/tech-desk.jpg',
        category: 'Tech',
      },
      {
        text: 'Honest question: do you study better in total silence or with instrumental playlists? #study #poll #school',
        category: 'Lifestyle',
      },
    ],
    reelCaption: {
      text: 'Night desk setup that keeps me focused for 3 hours straight #desksetup #coding #reels',
      mediaUrl: '/seed/tech-desk.jpg',
      songTitle: 'Compile & Chill',
      songArtist: 'Late Shift Beats',
    },
    storyCaptions: [
      { text: 'Shipping a tiny side project before midnight', mediaUrl: '/seed/tech-desk.jpg', gradient: 'lime-night' },
    ],
  },
  {
    firstName: 'Sofia',
    lastName: 'Morales',
    username: 'sofia_morales',
    birthDate: '2007-12-01',
    gender: 'female',
    broadLocation: 'Bogota, Colombia',
    bio: 'Homemade brunch recipes, iced smoothies, and sunny kitchens.',
    interests: ['Cooking', 'Food', 'Lifestyle', 'Photography'],
    photoUrl: '/seed/food-plate.jpg',
    coverUrl: '/seed/food-plate.jpg',
    vibeScore: 129,
    postCaptions: [
      {
        text: 'Saturday brunch at home: avocado toast with roasted tomatoes, fresh herbs, and icy mango smoothies. Who wants a plate? #food #brunch #homemade',
        mediaUrl: '/seed/food-plate.jpg',
        category: 'Food',
      },
    ],
    reelCaption: {
      text: '5-minute mango mint smoothie + crispy toast #recipe #food #reels',
      mediaUrl: '/seed/food-plate.jpg',
      songTitle: 'Citrus Morning',
      songArtist: 'Kitchen Radio',
    },
    storyCaptions: [
      { text: 'Homemade beats takeout every weekend', mediaUrl: '/seed/food-plate.jpg', gradient: 'sunset-lime' },
    ],
  },
  {
    firstName: 'Kevin',
    lastName: 'Habimana',
    username: 'kevin_habimana',
    birthDate: '2006-02-23',
    gender: 'male',
    broadLocation: 'Kigali, Rwanda',
    bio: 'Rooftop laughs, varsity track, and playlist curation.',
    interests: ['Running', 'Music', 'Friends', 'Movies'],
    photoUrl: '/seed/sunset-crew.jpg',
    coverUrl: '/seed/green-hills.jpg',
    vibeScore: 118,
    postCaptions: [
      {
        text: 'Nothing beats catching up with everyone at sunset after a long school week. Grateful for this circle. #friends #kigali #sunset',
        mediaUrl: '/seed/sunset-crew.jpg',
        category: 'Lifestyle',
      },
    ],
    reelCaption: {
      text: 'Golden hour rooftop moments with the crew #friends #memories #reels',
      mediaUrl: '/seed/sunset-crew.jpg',
      songTitle: 'Golden Rooftop',
      songArtist: 'Kigali Collective',
    },
    storyCaptions: [
      { text: 'Best evening of the month hands down', mediaUrl: '/seed/sunset-crew.jpg', gradient: 'sunset-lime' },
    ],
  },
  {
    firstName: 'Hannah',
    lastName: 'Osei',
    username: 'hannah_osei',
    birthDate: '2008-06-17',
    gender: 'female',
    broadLocation: 'Toronto, Canada',
    bio: 'Journal pages, cozy cafes, and book club picks.',
    interests: ['Books', 'Journaling', 'Coffee', 'Study'],
    photoUrl: '/seed/coffee-study.jpg',
    coverUrl: '/seed/coffee-study.jpg',
    vibeScore: 136,
    postCaptions: [
      {
        text: 'Sunday checklist: finish chapter 7, sketch in the notebook, and enjoy one quiet iced latte before Monday starts. #study #journal #books',
        mediaUrl: '/seed/coffee-study.jpg',
        category: 'Study',
      },
    ],
    reelCaption: {
      text: 'Cozy cafe study session aesthetic #studywithme #cafe #reels',
      mediaUrl: '/seed/coffee-study.jpg',
      songTitle: 'Warm Page',
      songArtist: 'Paper & Bean',
    },
    storyCaptions: [
      { text: 'Current read: 10/10 would recommend', gradient: 'emerald-glow' },
    ],
  },
  {
    firstName: 'Daniel',
    lastName: 'Kim',
    username: 'daniel_kim',
    birthDate: '2007-08-30',
    gender: 'male',
    broadLocation: 'Seoul, South Korea',
    bio: 'Chess club captain, keyboard modder, and late-night coder.',
    interests: ['Chess', 'Tech', 'Coding', 'Gaming'],
    photoUrl: '/seed/tech-desk.jpg',
    coverUrl: '/seed/tech-desk.jpg',
    vibeScore: 141,
    postCaptions: [
      {
        text: 'Finally broke 1400 rating after practicing endgames every night this month. Drop your username if you want a quick match! #chess #gaming #focus',
        mediaUrl: '/seed/tech-desk.jpg',
        category: 'Gaming',
      },
    ],
    reelCaption: {
      text: 'Quick look at my minimalist study & chess desk #setup #tech #reels',
      mediaUrl: '/seed/tech-desk.jpg',
      songTitle: 'Endgame Pulse',
      songArtist: 'Seoul Lo-Fi',
    },
    storyCaptions: [
      { text: 'Who wants a 5-minute blitz game?', gradient: 'lime-night' },
    ],
  },
  {
    firstName: 'Nadia',
    lastName: 'Benali',
    username: 'nadia_benali',
    birthDate: '2006-10-05',
    gender: 'female',
    broadLocation: 'Casablanca, Morocco',
    bio: 'Digital illustration, vibrant color theory, and street cafés.',
    interests: ['Art', 'Illustration', 'Fashion', 'Travel'],
    photoUrl: '/seed/art-canvas.jpg',
    coverUrl: '/seed/street-fashion.jpg',
    vibeScore: 127,
    postCaptions: [
      {
        text: 'Experimenting with bright citrus and cobalt accents today. Art hits different when you stop overthinking. #illustration #color #art',
        mediaUrl: '/seed/art-canvas.jpg',
        category: 'Art',
      },
    ],
    reelCaption: {
      text: 'Color palette inspiration straight from the studio #painting #design #reels',
      mediaUrl: '/seed/art-canvas.jpg',
      songTitle: 'Azure Brush',
      songArtist: 'Nadia B.',
    },
    storyCaptions: [
      { text: 'New sketchbook arrived today', gradient: 'violet-dark' },
    ],
  },
  {
    firstName: 'Samuel',
    lastName: 'Ishimwe',
    username: 'samuel_ishimwe',
    birthDate: '2007-01-27',
    gender: 'male',
    broadLocation: 'Musanze, Rwanda',
    bio: 'Hiking volcanoes, drone landscapes, and Afrobeat playlists.',
    interests: ['Hiking', 'Travel', 'Music', 'Nature'],
    photoUrl: '/seed/green-hills.jpg',
    coverUrl: '/seed/green-hills.jpg',
    vibeScore: 150,
    postCaptions: [
      {
        text: 'Musanze mornings never disappoint. Crisp air, green ridges, and zero stress. #rwanda #hiking #nature',
        mediaUrl: '/seed/green-hills.jpg',
        category: 'Travel',
      },
    ],
    reelCaption: {
      text: 'Golden sunrise winding through the hills #travel #morning #reels',
      mediaUrl: '/seed/green-hills.jpg',
      songTitle: 'Volcano Dawn',
      songArtist: 'Northern Mist',
    },
    storyCaptions: [
      { text: 'Trail report: chilly but stunning!', mediaUrl: '/seed/green-hills.jpg', gradient: 'emerald-glow' },
    ],
  },
  {
    firstName: 'Zara',
    lastName: 'Patel',
    username: 'zara_patel',
    birthDate: '2008-04-09',
    gender: 'female',
    broadLocation: 'London, UK',
    bio: 'Matcha lover, film photos, and weekend city walks.',
    interests: ['Photography', 'Food', 'Fashion', 'Travel'],
    photoUrl: '/seed/food-plate.jpg',
    coverUrl: '/seed/sunset-crew.jpg',
    vibeScore: 124,
    postCaptions: [
      {
        text: 'Brunch spread with my sister before heading out for vintage shopping. Simple Sundays are underrated. #sunday #brunch #food',
        mediaUrl: '/seed/food-plate.jpg',
        category: 'Food',
      },
    ],
    reelCaption: {
      text: 'Easy weekend brunch table goals #brunch #lifestyle #reels',
      mediaUrl: '/seed/food-plate.jpg',
      songTitle: 'Morning Toast',
      songArtist: 'Sunlit Trio',
    },
    storyCaptions: [
      { text: 'Mango smoothie > everything today', mediaUrl: '/seed/food-plate.jpg', gradient: 'sunset-lime' },
    ],
  },
  {
    firstName: 'Ethan',
    lastName: 'Brooks',
    username: 'ethan_brooks',
    birthDate: '2007-03-22',
    gender: 'male',
    broadLocation: 'Austin, USA',
    bio: 'Skate clips, thrift tees, and indie rock drums.',
    interests: ['Skateboarding', 'Music', 'Video', 'Fashion'],
    photoUrl: '/seed/skate-evening.jpg',
    coverUrl: '/seed/skate-evening.jpg',
    vibeScore: 112,
    postCaptions: [
      {
        text: 'Swapped out my worn wheels and spent 3 hours cruising at the park before dark. #skate #music #weekend',
        mediaUrl: '/seed/skate-evening.jpg',
        category: 'Sports',
      },
    ],
    reelCaption: {
      text: 'Evening roll around the park with the crew #skate #indie #reels',
      mediaUrl: '/seed/skate-evening.jpg',
      songTitle: 'Wheels on Concrete',
      songArtist: 'Static Youth',
    },
    storyCaptions: [
      { text: 'New wheels glide like butter', gradient: 'ocean-dark' },
    ],
  },
  {
    firstName: 'Clarisse',
    lastName: 'Ingabire',
    username: 'clarisse_ingabire',
    birthDate: '2006-07-15',
    gender: 'female',
    broadLocation: 'Kigali, Rwanda',
    bio: 'Vocalist, songwriting notes, and positive daily energy.',
    interests: ['Singing', 'Music', 'Fashion', 'Friends'],
    photoUrl: '/seed/studio-music.jpg',
    coverUrl: '/seed/street-fashion.jpg',
    vibeScore: 158,
    postCaptions: [
      {
        text: 'Recording raw harmonies with headphones on and fairy lights glowing. Dropping a teaser soon! #singing #music #studio',
        mediaUrl: '/seed/studio-music.jpg',
        category: 'Music',
      },
    ],
    reelCaption: {
      text: 'Behind the mic recording a new chorus #vocals #studio #reels',
      mediaUrl: '/seed/studio-music.jpg',
      songTitle: 'Soft Glow',
      songArtist: 'Clarisse I.',
    },
    storyCaptions: [
      { text: 'Studio night #3 — sounding so good!', mediaUrl: '/seed/studio-music.jpg', gradient: 'lime-night' },
    ],
  },
  {
    firstName: 'Mateo',
    lastName: 'Silva',
    username: 'mateo_silva',
    birthDate: '2007-11-11',
    gender: 'male',
    broadLocation: 'Lisbon, Portugal',
    bio: 'Pickup hoops, sunny streets, and coastal sunset snaps.',
    interests: ['Basketball', 'Travel', 'Photography', 'Music'],
    photoUrl: '/seed/basketball-dusk.jpg',
    coverUrl: '/seed/sunset-crew.jpg',
    vibeScore: 120,
    postCaptions: [
      {
        text: 'Best 3v3 runs always happen right when the sky turns deep blue. Good games tonight! #basketball #sports #crew',
        mediaUrl: '/seed/basketball-dusk.jpg',
        category: 'Sports',
      },
    ],
    reelCaption: {
      text: 'Twilight fast break energy on the outdoor court #basketball #reels',
      mediaUrl: '/seed/basketball-dusk.jpg',
      songTitle: 'Blue Hour Bounce',
      songArtist: 'Lisbon Street',
    },
    storyCaptions: [
      { text: 'Running it back tomorrow at 5pm', gradient: 'ocean-dark' },
    ],
  },
  {
    firstName: 'Amira',
    lastName: 'Youssef',
    username: 'amira_youssef',
    birthDate: '2008-02-04',
    gender: 'female',
    broadLocation: 'Cairo, Egypt',
    bio: 'Architecture sketches, cafe notebooks, and minimalist outfits.',
    interests: ['Design', 'Architecture', 'Coffee', 'Fashion'],
    photoUrl: '/seed/street-fashion.jpg',
    coverUrl: '/seed/coffee-study.jpg',
    vibeScore: 134,
    postCaptions: [
      {
        text: 'Sunny afternoon walks always spark the best design ideas. Loving green tones this season. #design #style #walk',
        mediaUrl: '/seed/street-fashion.jpg',
        category: 'Fashion',
      },
    ],
    reelCaption: {
      text: 'Walking through the sunlit street in my favorite jacket #fashion #reels',
      mediaUrl: '/seed/street-fashion.jpg',
      songTitle: 'Leafy Walk',
      songArtist: 'Daydream Dept',
    },
    storyCaptions: [
      { text: 'Moodboard updated for spring!', gradient: 'emerald-glow' },
    ],
  },
  {
    firstName: 'Jordan',
    lastName: 'Taylor',
    username: 'jordan_taylor',
    birthDate: '2006-08-19',
    gender: 'non-binary',
    broadLocation: 'Melbourne, Australia',
    bio: 'Indie playlists, rooftop sunsets, and board-game nights.',
    interests: ['Music', 'Gaming', 'Friends', 'Coffee'],
    photoUrl: '/seed/sunset-crew.jpg',
    coverUrl: '/seed/sunset-crew.jpg',
    vibeScore: 116,
    postCaptions: [
      {
        text: 'Reminder to text your friends and make plans for the weekend. Real laughs beat scrolling every time. #friends #community #vibes',
        mediaUrl: '/seed/sunset-crew.jpg',
        category: 'Lifestyle',
      },
    ],
    reelCaption: {
      text: 'POV: golden hour laughs with your favorite people #friends #reels',
      mediaUrl: '/seed/sunset-crew.jpg',
      songTitle: 'Stay Til Dusk',
      songArtist: 'Harbor Friends',
    },
    storyCaptions: [
      { text: 'Weekend check-in: how is your energy 1–10?', gradient: 'lime-night' },
    ],
  },
  {
    firstName: 'Esther',
    lastName: 'Kamau',
    username: 'esther_kamau',
    birthDate: '2007-05-25',
    gender: 'female',
    broadLocation: 'Kampala, Uganda',
    bio: 'Study notes, iced lattes, and creative writing drafts.',
    interests: ['Writing', 'Study', 'Coffee', 'Books'],
    photoUrl: '/seed/coffee-study.jpg',
    coverUrl: '/seed/art-canvas.jpg',
    vibeScore: 146,
    postCaptions: [
      {
        text: 'Wrote 1,200 words for my short story today with just a notebook, pen, and iced coffee. Consistency feels great! #writing #study #coffee',
        mediaUrl: '/seed/coffee-study.jpg',
        category: 'Study',
      },
    ],
    reelCaption: {
      text: 'Slow afternoon journaling & iced coffee routine #journaling #reels',
      mediaUrl: '/seed/coffee-study.jpg',
      songTitle: 'Notebook Drift',
      songArtist: 'Quiet Corner',
    },
    storyCaptions: [
      { text: 'Drop a prompt for my next short story!', mediaUrl: '/seed/coffee-study.jpg', gradient: 'sunset-lime' },
    ],
  },
];

export function seedCommunityData(
  db: any,
  hashPassword: (pwd: string) => string,
  hashSecretValue: (val: string) => string
): { accountsAdded: number; postsAdded: number; reelsAdded: number; storiesAdded: number; followsAdded: number } {
  let accountsAdded = 0;
  let postsAdded = 0;
  let reelsAdded = 0;
  let storiesAdded = 0;
  let followsAdded = 0;

  const nowMs = Date.now();
  const seedAccounts: any[] = [];

  // 1. Ensure 20 realistic member accounts exist without ever modifying existing accounts
  for (let i = 0; i < SEED_CREATORS.length; i += 1) {
    const def = SEED_CREATORS[i];
    const uname = def.username.toLowerCase();
    let existing = db.accounts.find((a: any) => String(a.username || '').toLowerCase() === uname);
    if (!existing) {
      const createdAt = new Date(nowMs - (30 - i) * 24 * 3600 * 1000).toISOString();
      const randPassword = crypto.randomBytes(18).toString('base64url');
      const secQ = SECURITY_QUESTIONS[i % SECURITY_QUESTIONS.length];
      const secAns = crypto.randomBytes(10).toString('hex');
      existing = {
        uid: `u_seed_${uname}`,
        firstName: def.firstName,
        lastName: def.lastName,
        username: uname,
        displayName: `${def.firstName} ${def.lastName}`,
        email: `${uname}@community.teenconn.local`,
        phone: `+25078000${String(1000 + i)}`,
        emailVerified: false,
        phoneVerified: false,
        tokenVersion: 0,
        birthDate: def.birthDate,
        gender: def.gender,
        bio: def.bio,
        broadLocation: def.broadLocation,
        photoUrl: def.photoUrl,
        coverUrl: def.coverUrl,
        isPrivate: false,
        isVerified: i % 4 === 0,
        role: 'member',
        status: 'active',
        interests: def.interests,
        contactsSynced: false,
        onboardingDone: true,
        passwordHash: hashPassword(randPassword),
        securityQuestion: secQ,
        securityAnswerHash: hashSecretValue(normalizeSecurityAnswerInput(secAns)),
        securityQuestionUpdatedAt: createdAt,
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        vibeScore: def.vibeScore,
        vibeCreativity: Math.round(def.vibeScore * 0.45),
        vibeSocial: Math.round(def.vibeScore * 0.35),
        vibeConversations: Math.round(def.vibeScore * 0.2),
        vibeFaceOffs: 0,
        vibeLive: 0,
        createdAt,
        updatedAt: createdAt,
      };
      db.accounts.push(existing);
      accountsAdded += 1;
    }
    seedAccounts.push(existing);
  }

  const sampleComments = [
    'This vibe is unreal!',
    'Love the colors on this one.',
    'Wait I need to try this weekend!',
    'Saving this for inspiration.',
    'So clean, keep creating!',
    'Count me in next time!',
  ];

  // 2. Ensure realistic Posts, Reels, and active 24h Stories for each creator
  for (let i = 0; i < SEED_CREATORS.length; i += 1) {
    const def = SEED_CREATORS[i];
    const acc = seedAccounts[i];
    const friendA = seedAccounts[(i + 1) % seedAccounts.length];
    const friendB = seedAccounts[(i + 3) % seedAccounts.length];
    const friendC = seedAccounts[(i + 5) % seedAccounts.length];

    // Posts (1–2 per creator)
    def.postCaptions.forEach((pDef, pIdx) => {
      const postId = `p_seed_${def.username}_${pIdx + 1}`;
      if (!db.posts.some((p: any) => p.id === postId)) {
        const createdAt = new Date(nowMs - ((i * 2 + pIdx + 1) * 47) * 60 * 1000).toISOString();
        const tags = (pDef.text.match(/#([a-z0-9_]{2,30})/gi) || []).map((t) => t.slice(1).toLowerCase());
        const likers = [friendA.uid, friendB.uid, friendC.uid];
        db.posts.push({
          id: postId,
          authorId: acc.uid,
          authorName: acc.displayName,
          authorUsername: acc.username,
          authorPhotoUrl: acc.photoUrl || '',
          kind: 'post',
          content: pDef.text,
          mediaUrl: pDef.mediaUrl || '',
          mediaType: pDef.mediaUrl ? 'image' : 'none',
          filterPreset: 'none',
          imageEdit: null,
          textOverlay: null,
          music: null,
          category: pDef.category,
          visibility: 'public',
          status: 'active',
          allowDownload: true,
          originalPostId: '',
          originalAuthorUsername: '',
          tags,
          likesCount: likers.length,
          commentsCount: 1,
          repostsCount: 0,
          savesCount: 1,
          likedBy: likers,
          savedBy: [friendB.uid],
          comments: [
            {
              id: `c_seed_${def.username}_${pIdx + 1}`,
              authorId: friendA.uid,
              authorName: friendA.displayName,
              authorUsername: friendA.username,
              authorPhotoUrl: friendA.photoUrl || '',
              content: sampleComments[(i + pIdx) % sampleComments.length],
              likesCount: 1,
              likedBy: [acc.uid],
              createdAt: new Date(nowMs - ((i + pIdx + 1) * 20) * 60 * 1000).toISOString(),
            },
          ],
          createdAt,
          updatedAt: createdAt,
        });
        postsAdded += 1;
      }
    });

    // Reel (1 per creator)
    const reelId = `r_seed_${def.username}_1`;
    if (!db.posts.some((p: any) => p.id === reelId)) {
      const createdAt = new Date(nowMs - ((i + 1) * 53) * 60 * 1000).toISOString();
      const tags = (def.reelCaption.text.match(/#([a-z0-9_]{2,30})/gi) || []).map((t) => t.slice(1).toLowerCase());
      const likers = [friendA.uid, friendB.uid];
      db.posts.push({
        id: reelId,
        authorId: acc.uid,
        authorName: acc.displayName,
        authorUsername: acc.username,
        authorPhotoUrl: acc.photoUrl || '',
        kind: 'reel',
        content: def.reelCaption.text,
        mediaUrl: def.reelCaption.mediaUrl,
        mediaType: 'image',
        filterPreset: 'none',
        imageEdit: null,
        textOverlay: null,
        music: {
          title: def.reelCaption.songTitle,
          artist: def.reelCaption.songArtist,
          artworkUrl: def.reelCaption.mediaUrl,
          previewUrl: '',
          durationSec: 30,
        },
        category: 'Reels',
        visibility: 'public',
        status: 'active',
        allowDownload: true,
        originalPostId: '',
        originalAuthorUsername: '',
        tags,
        likesCount: likers.length,
        commentsCount: 1,
        repostsCount: 0,
        savesCount: 0,
        likedBy: likers,
        savedBy: [],
        comments: [
          {
            id: `rc_seed_${def.username}_1`,
            authorId: friendC.uid,
            authorName: friendC.displayName,
            authorUsername: friendC.username,
            authorPhotoUrl: friendC.photoUrl || '',
            content: sampleComments[(i + 2) % sampleComments.length],
            likesCount: 0,
            likedBy: [],
            createdAt: new Date(nowMs - ((i + 1) * 15) * 60 * 1000).toISOString(),
          },
        ],
        createdAt,
        updatedAt: createdAt,
      });
      reelsAdded += 1;
    }

    // Active Stories (1–2 per creator, valid for 24 hours)
    def.storyCaptions.forEach((sDef, sIdx) => {
      const storyId = `st_seed_${def.username}_${sIdx + 1}`;
      if (!db.stories.some((s: any) => s.id === storyId)) {
        const createdAt = new Date(nowMs - ((i + sIdx * 2) * 18) * 60 * 1000);
        const expiresAt = new Date(createdAt.getTime() + 24 * 3600 * 1000);
        db.stories.push({
          id: storyId,
          authorId: acc.uid,
          authorName: acc.displayName,
          authorUsername: acc.username,
          authorPhotoUrl: acc.photoUrl || '',
          authorVibeScore: acc.vibeScore || 0,
          mediaUrl: sDef.mediaUrl || '',
          mediaType: sDef.mediaUrl ? 'image' : 'text',
          caption: sDef.text,
          gradient: sDef.gradient,
          imageEdit: null,
          textOverlay: null,
          music: null,
          includeLyrics: false,
          lyricsSnippet: '',
          lyricsStyle: null,
          likedBy: [friendA.uid],
          mentions: [],
          visibility: 'public',
          status: 'active',
          reactionsCount: 1,
          viewers: [],
          comments: [],
          expiresAt: expiresAt.toISOString(),
          createdAt: createdAt.toISOString(),
        });
        storiesAdded += 1;
      }
    });

    // Update creator's post count accurately
    acc.postsCount = db.posts.filter((p: any) => p.authorId === acc.uid && p.status === 'active').length;
  }

  // 3. Seed realistic follow relationships among the 20 creators
  for (let i = 0; i < seedAccounts.length; i += 1) {
    const follower = seedAccounts[i];
    for (const offset of [1, 2, 4]) {
      const target = seedAccounts[(i + offset) % seedAccounts.length];
      if (!target || target.uid === follower.uid) continue;
      const exists = db.follows.some(
        (f: any) => f.followerId === follower.uid && f.followingId === target.uid
      );
      if (!exists) {
        db.follows.push({
          id: `fl_seed_${follower.uid}_${target.uid}`,
          followerId: follower.uid,
          followingId: target.uid,
          createdAt: new Date(nowMs - (i + offset) * 3600 * 1000).toISOString(),
        });
        followsAdded += 1;
      }
    }
  }

  // Keep follow counts accurate on seeded accounts
  for (const acc of seedAccounts) {
    acc.followersCount = db.follows.filter((f: any) => f.followingId === acc.uid).length;
    acc.followingCount = db.follows.filter((f: any) => f.followerId === acc.uid).length;
  }

  // Sort posts newest-first so Home & Reels feeds look fresh immediately
  if (postsAdded > 0 || reelsAdded > 0) {
    db.posts.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  return { accountsAdded, postsAdded, reelsAdded, storiesAdded, followsAdded };
}
