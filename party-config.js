/* =====================================================================
   TINY STARS STAFF CHRISTMAS CELEBRATION — THE PARTY SLIDESHOW
   The reception TV shows this page instead of the usual slides on the
   days listed in index.html (CONFIG.party.days). Everything you can
   change is in this file: the names, award titles and messages,
   and how long each kind of slide stays up. party.html (the TV) and
   control.html (the phone remote) both read it.

   The order: welcome, then one page per person in the order of the
   list below (the same order as the printed certificates), then the
   photos and thank-you pages.

   At the ceremony, with the TV remote:
     Up      the first person's page comes up and stays
     Right   the next person        Left   the one before
     Select  play by itself again (or hold the page that is up)
     Down    the page a little smaller (when the TV cuts off its edges)

   From a phone: open the remote's link (control.html with its key),
   tap a name and that person's page comes up on the TV.
   ===================================================================== */
const PARTY = {
  event: "Annual Staff Christmas Celebration",
  year: "2026",
  centre: "Tiny Stars Daycare & OSC",
  timeZone: "America/Regina",          // Alberta time (see index.html)

  // seconds each kind of slide stays up when it plays by itself. The photo slides change every 7 seconds;
  // the pages with words to read stay longer. The whole loop is about 38 minutes, the 70 photo slides 8 of them.
  seconds: { welcome: 26, award: 45, photos: 7, letter: 30, thanks: 20, wishes: 24, roll: 34 },
  photoSlides: 70,                     // how many photo slides in a loop
  photoSwap: 3.5,                      // on the welcome page the photos keep changing while it stays up: one photo every so many seconds

  // The look of the welcome page and of the thank-you pages, "A" to "D".
  // Welcome: A photos at the sides, B a row of team photos below, C an invitation card, D everyone's name.
  // Thank you: A the words alone, B with team photos, C with the many reasons, D with everyone's name.
  welcomeStyle: "A",
  thanksStyle: "A",

  // Photos of the team (the "Tiny Stars team memory" cards in the Drive folder "Christmas photo cards for the TV":
  // team day, Halloween, field trips, the first snow). The photo slides show mostly the team: these cards and the
  // class photos with their educators, about four pictures in every five. To add one: a wide card in the same
  // size in that folder, and its file id here.
  teamPhotos: [
    "1J6L_mbEifX3l3zPRmm1CTx0BJxm5eecE", "1AAyUd3vsvKxOJRDmTGQH4BfKIV3Y_rrI", "1LIa4043dwjRH2gPwYH2NlzTBJOIw31HW",
    "1led5LdN7nusHlQW8zkcrY6CEuKFuL84o", "1huzwh0pmSZryWfSPGZ7zyNFUSbitp_SQ", "1L6FIIuiEp6ezJl8HiSq_1bG0Y_icTEHp",
    "1Tx_uKQteicMvYECDgSwoiF9eu8y0wCq8", "1sW_2CzxytxNc_6cSUpxvyT21NpjflxRf", "1zZjOBdEeCJGcZoHGYmPLZkMvcCHqtBHB",
    "1CYuGYPQ_eDjdEg_FvH-IR1HFKN6gh37Q", "1OYfgYiTXEF3tatX-wSUCVGS1wcps5_Oe", "1GC-RjAMsZV4m4NYPrLbf5FRUs5LvOnnf",
    "1giZVCx05AyTrpI1UDUme5WHelyarlusH", "193MGrJzL-mmwX-AAjk6_nEu1F-7qed64", "1a504isZ-kUROtFUUsT8gaNV8J3FeyzDE",
    "1D2rSNDtl0xvLjXyKzoXeXsIm2D2soELT", "1cW1HotuEHc0gYAloHrulE6vhWK7zh2pW", "1MPaxGM6ZZV73umni0KHQ2GynoxR-GOe4",
    "1QTX2Jv4nIR_bn7-DKzMDEh9K5ZWhnEuI", "1vuT2ZfuodwXtWMT7AK-UywB5-EBk_Hme", "19nC8qZktqsrq9NI_pO5qIbaLmbC7jMiH",
    "1EC_pWvxHnDXDPsbLoA84EEVz-N3EaaMh", "1p1421mSu0xPMGtcImCRdiRrwBjJlbrtV"
  ],

  // The memories video. It plays on the TV when "Play memories video" is tapped on the phone remote.
  // It is kept in this (public) repository only as encrypted pieces; only the phone remote's link can open it.
  // parts: how many pieces (m-01.bin ... in the folder named in path). A new film: new pieces in a new folder, and v one higher.
  video: { path: "assets/memories2/m-", parts: 36, v: 2 },          // the long film (3 min 20); the first, two-minute one is in assets/memories

  // The size of the page on the TV, in percent of the screen (70 to 100). 100 fills the screen. The party TV
  // enlarges its picture and cuts off the edges, so the page is drawn smaller to fit. A TV can also be set
  // by itself: the Down key on its remote, or Smaller / Bigger on the phone remote (the TV remembers it).
  fit: 84,

  // Photos come from the same Google Drive feed as the usual TV ("All tinystars"), so nothing
  // is stored here. On a day the feed is not showing the Christmas photo shoot, the party asks
  // for one of these days instead.
  feed: "https://script.google.com/macros/s/AKfycbwGgOxEgSPli_8ZgGHWldHk1LWD44RA1yWECYlajjvgeYTyTLAJOrr0IODsQcSouPD2/exec",
  photoDays: ["2026-12-21", "2026-12-18", "2026-12-22", "2026-12-23", "2026-12-17", "2026-12-16", "2026-12-24", "2026-12-19"],

  // The phone remote (control.html). The phone signs every command with a private key that is only in the
  // remote's link, never in this repository; the TV checks the signature with this public key (x, y), so
  // only someone with the link can change what is on the TV. Commands travel through free public message
  // brokers (party-relay.js keeps a line open to each of them); "topic" is the channel both sides use.
  // Delete this block to switch the phone remote off.
  remote: {
    brokers: ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"],
    topic: "tinystars-party-iuI22Scyc7dT5pu33zTt",
    x: "uYODwqME2LdWWGSRJGJJ35YlkSVENGRj5_xtcikLjso",
    y: "7Oag2MN_THzIUbBH2PVXvPQQVm7RXdxXvQGz4ZkU8Ew"
  },

  // Everyone's award: first name, award title, message (first names only: this page is public).
  // Each person gets one page with their name, their lines and their certificate, in this order.
  staff: [
    ["Alan", "Silent Charmer", "You never need many words. Your calm presence, gentle humour and quiet kindness win over children and colleagues alike, every single day."],
    ["Dina", "The Hair Goals", "Always polished, always radiant. You bring style, confidence and sparkle to every day, and the same care shows in all you do for our children."],
    ["Elin", "The Practicum Princess", "You stepped into your practicum with grace, curiosity and a full heart. The care you show while learning tells us what a wonderful educator you are becoming."],
    ["Stella", "The OSC Dreamer", "You bring imagination and big ideas to our out-of-school care program. Thank you for dreaming big for our school-age children and making their time here memorable."],
    ["Amandeep", "The Beloved Newcomer", "It feels as though you have always been part of our family. In a short time, your warmth has earned the love and trust of children, parents and the whole team."],
    ["Amber", "The Wonder Woman", "Whatever the day brings, you meet it with strength, heart and a smile. You do it all, and somehow make the remarkable look effortless."],
    ["Amelia", "The Creative Spark", "Your imagination turns ordinary days into something special. The fresh ideas and creative touches you bring fill our rooms with colour and wonder."],
    ["Baljit", "The Task Champion", "No task is too big, too small or too last-minute for you. Your reliability and quiet determination keep our days running beautifully."],
    ["Candice", "Passion with Purpose", "You pour genuine passion into everything you do, and there is always purpose behind it. The children feel that care in every activity you lead."],
    ["Dona", "The Appointment Princess", "Your calendar may be the busiest in the building, yet you always show up for the children with a full heart and give us your very best."],
    ["Emma", "The Baby Magnet", "Little ones light up the moment you walk in. Your gentle voice and patient arms make our tiniest stars feel safe, settled and deeply loved."],
    ["Meenakshi", "The Helping Heart", "You are always the first to offer a hand, long before anyone asks. Your generous spirit lifts the children and every colleague lucky enough to work beside you."],
    ["Sylvie", "Shilbie the Great", "A name said with a smile by everyone who knows you. The love, laughter and greatness you bring into every room make each day better."],
    ["Antonina", "The Blooming Mama", "You care for every child with a mother’s warmth, patience and joy. Our classrooms bloom because of you, and we are cheering you on, always."],
    ["Gigi", "The Graceful One", "You move through even the most hectic moments with calm and grace. Your gentle manner sets the tone for the children and steadies everyone around you."],
    ["Jomitha", "The Kindness Ambassador", "Kindness is the language you speak best. Through every gentle word and thoughtful gesture, you show our children what it means to care for others."],
    ["Harshit", "The Office Comedian", "Your humour makes the hard days lighter and the good days better. Tiny Stars would be a far quieter, far less cheerful place without you."],
    ["Kyla", "The Compassionate Educator", "You see the feelings behind every little face and answer them with patience. Children carry the compassion you teach for years to come."],
    ["Gurshuran", "The Dedicated Newcomer", "You arrived ready to learn and gave your whole heart from the very first day. Your dedication has already made a real difference to our children and our team."],
    ["Parminder", "The Versatile Educator", "Any room, any age group, any challenge: you step in and shine. Your flexibility and skill make you invaluable to every classroom."],
    ["Ramandeep", "The Remarkable Educator", "Your work with the children is nothing short of remarkable. Creativity, care and high standards are part of everything you do."],
    ["Sarvjit", "The Dedicated Educator", "Day after day, you give the children your full attention and your very best. Yours is the steady dedication every family hopes to find."],
    ["J’lyn", "The Inspiring Educator", "Your enthusiasm is contagious. You inspire children to be curious and brave, and you inspire your colleagues to bring that same spark to their work."],
    ["Sabrina", "The Thoughtful Creator", "You put real thought into everything you create. The care behind your ideas shows in every detail, and the children feel it in all you make for them.", "burgundy"],
    ["Niketaben", "The Master Chef", "Everything you cook is made with love, and the empty plates prove it. You bring people together and fill our centre with the comfort of home."],
    ["Manisha", "The Exemplary Educator", "You lead by example in everything you do. Your professionalism, warmth and attention to detail set a standard we are proud to call our own."],
    ["Ravita", "The Diligent Educator", "Nothing escapes your careful attention. Your thorough, thoughtful work keeps our children safe, happy and learning each day."],
    ["Krysten", "The Dynamic Duo Partner", "Great teams are built on partners like you. Your trust, teamwork and good humour make your classroom partnership truly shine."],
    ["Heather", "The Standard of Excellence", "You set the bar and then quietly raise it. Your consistency, knowledge and care show all of us what excellence in early learning looks like."],
    ["Navjot", "The Parent Favourite", "Families light up when they see you at the door. Your warm welcomes and open, honest communication help every parent feel at ease."],
    ["Rachel", "The Reliable One", "Whatever the day brings, we know we can count on you. Your dependability gives the children security and the whole team peace of mind."],
    ["Gurinder", "The Visionary Educator", "You see what each child could become and what our centre could be. Your fresh ideas and big-picture thinking keep us moving forward."],
    ["Gurpreet", "The Tiny Tornado Tamer", "Where others see chaos, you see energy waiting for direction. You guide our liveliest little ones with patience, humour and calm."],
    ["Rebecca", "The Classroom Commander", "Your classroom runs with confidence, order and plenty of heart. You lead the children with clear direction and genuine warmth."],
    ["Jasjit", "The Heart Behind It All", "Everything good about Tiny Stars begins with your care. Thank you for leading with heart, believing in every one of us and making this centre a family."]
  ]
};
