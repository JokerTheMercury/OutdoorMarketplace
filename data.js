/*
 * OutdoorMarketplace: DEMO SEED DATA.
 * Every user, listing, thread and message here is a sample written for the demo.
 * Brand names are only used to show how listings and threads are tagged; no opinions here are real reviews.
 */
window.SEED = {
  me: { id: "u-me", name: "You (demo)", province: "Bangkok" },

  users: [
    { id: "u-me", name: "You (demo)", province: "Bangkok" },
    { id: "u-ploy", name: "Ploy (sample)", province: "Chiang Mai" },
    { id: "u-tee", name: "Tee (sample)", province: "Bangkok" },
    { id: "u-nok", name: "Nok (sample)", province: "Krabi" },
    { id: "u-arm", name: "Arm (sample)", province: "Nakhon Ratchasima" },
    { id: "u-fah", name: "Fah (sample)", province: "Phuket" }
  ],

  categories: {
    shelter: "Tents & shelter", packs: "Packs & bags", footwear: "Footwear", clothing: "Clothing",
    climbing: "Climbing", cooking: "Cooking", sleep: "Sleep", lights: "Lights & electronics", other: "Other"
  },
  conditions: ["New", "Like new", "Good", "Used", "Needs repair"],
  provinces: ["Bangkok", "Chiang Mai", "Chiang Rai", "Krabi", "Phuket", "Nakhon Ratchasima", "Kanchanaburi", "Khon Kaen", "Songkhla", "Other"],
  boardTopics: { brands: "Brands", gear: "Gear talk", trips: "Trips & places", trade: "Trade tips" },

  listings: [
    { id: "L1", kind: "sell", title: "2-person backpacking tent, used 4 nights", brand: "Naturehike", cat: "shelter", cond: "Like new", price: 2400, province: "Chiang Mai", seller: "u-ploy", daysAgo: 0,
      body: "Bought for Doi Inthanon in December and used four nights. No tears, the fly has been seam-sealed. Comes with footprint and stuff sack.", icon: "tent" },
    { id: "L2", kind: "exchange", title: "Climbing shoes EU 41, want EU 42", brand: "La Sportiva", cat: "climbing", cond: "Good", exchangeFor: "Same model or similar in EU 42", province: "Bangkok", seller: "u-tee", daysAgo: 1,
      body: "Too tight for me. Rubber still has plenty left, never resoled. Happy to swap at a Bangkok gym.", icon: "shoe" },
    { id: "L3", kind: "wanted", title: "Looking for a 40–50 L trekking pack", brand: "Any", cat: "packs", cond: "Good", price: 2000, province: "Krabi", seller: "u-nok", daysAgo: 1,
      body: "For a week on the Andaman islands. Budget up to ฿2,000. Must have a rain cover or room for one.", icon: "pack" },
    { id: "L4", kind: "sell", title: "Down jacket, size M", brand: "Uniqlo", cat: "clothing", cond: "Used", price: 600, province: "Bangkok", seller: "u-tee", daysAgo: 2,
      body: "Worn on two trips to Japan. Small stain on the cuff, otherwise fine. Packs into its own bag.", icon: "jacket" },
    { id: "L5", kind: "sell", title: "Canister stove with windscreen", brand: "MSR", cat: "cooking", cond: "Good", price: 1500, province: "Nakhon Ratchasima", seller: "u-arm", daysAgo: 3,
      body: "Works perfectly, igniter fine. Gas not included (can't ship it). Pick-up near Khao Yai or I can post the stove only.", icon: "stove" },
    { id: "L6", kind: "sell", title: "Headlamp 400 lm, rechargeable", brand: "Petzl", cat: "lights", cond: "Like new", price: 1200, province: "Phuket", seller: "u-fah", daysAgo: 3,
      body: "Bought two by mistake. Used once for a night snorkel walk. Box and USB cable included.", icon: "lamp" },
    { id: "L7", kind: "exchange", title: "Synthetic sleeping bag (comfort 10 °C)", brand: "Decathlon", cat: "sleep", cond: "Good", exchangeFor: "A sleeping pad, or ฿700", province: "Chiang Mai", seller: "u-ploy", daysAgo: 4,
      body: "Too warm for most Thai trips. Washed, no smells.", icon: "bag" },
    { id: "L8", kind: "sell", title: "Trail running shoes EU 43", brand: "Salomon", cat: "footwear", cond: "Used", price: 1100, province: "Chiang Rai", seller: "u-arm", daysAgo: 5,
      body: "About 200 km on them. Grip still good on dry trail, getting thin on the heel.", icon: "shoe" },
    { id: "L9", kind: "wanted", title: "Crash pad for Chiang Mai bouldering", brand: "Any", cat: "climbing", cond: "Used", price: 2500, province: "Chiang Mai", seller: "u-ploy", daysAgo: 6,
      body: "Any decent pad is fine. Can pick up anywhere in Chiang Mai.", icon: "pad" },
    { id: "L10", kind: "sell", title: "Camp chairs, set of two", brand: "Coleman", cat: "other", cond: "Needs repair", price: 300, province: "Bangkok", seller: "u-tee", daysAgo: 8,
      body: "One chair has a bent leg (still usable). Selling both together.", icon: "chair" },
    { id: "L11", kind: "sell", title: "Quickdraws ×6", brand: "Black Diamond", cat: "climbing", cond: "Good", price: 1800, province: "Krabi", seller: "u-nok", daysAgo: 9, sold: true,
      body: "Retired from Railay sport climbing. No sharp edges, gates snap shut. Sold to a member, kept here for the record.", icon: "draw" },
    { id: "L12", kind: "sell", title: "Daypack 25 L with rain cover", brand: "Osprey", cat: "packs", cond: "Like new", price: 2200, province: "Phuket", seller: "u-fah", daysAgo: 10,
      body: "Used on three day hikes. All zips and buckles fine.", icon: "pack" }
  ],

  threads: [
    { id: "T1", topic: "brands", brand: "Naturehike", title: "Naturehike tents in rainy season: how do they hold up?", author: "u-nok", daysAgo: 0,
      body: "Planning to camp in Khao Sok in July. Anyone pitched one in heavy rain? Did you need to seam-seal it?",
      replies: [
        { author: "u-ploy", daysAgo: 0, body: "Sample reply: I sealed the fly seams before my first trip. Check the floor seams too." },
        { author: "u-arm", daysAgo: 0, body: "Sample reply: bring a footprint, campsites there get muddy." }
      ] },
    { id: "T2", topic: "trade", brand: "", title: "How do you check used climbing gear before buying?", author: "u-tee", daysAgo: 1,
      body: "Buying draws and a harness second hand. What should I look at, and what should I never buy used?",
      replies: [
        { author: "u-nok", daysAgo: 1, body: "Sample reply: look for wear grooves on biners and frayed slings. Many people never buy used ropes or harnesses with unknown history." }
      ] },
    { id: "T3", topic: "brands", brand: "Salomon", title: "Trail shoe sizing: true to size for Thai feet?", author: "u-arm", daysAgo: 2,
      body: "Wide feet here. Do people size up?",
      replies: [] },
    { id: "T4", topic: "trips", brand: "", title: "Doi Luang Chiang Dao: what to pack in December", author: "u-ploy", daysAgo: 3,
      body: "Going in December with a guide. How cold does it get at the top at night?",
      replies: [
        { author: "u-fah", daysAgo: 2, body: "Sample reply: bring a warm layer and a sleeping bag rated well below 15 °C." }
      ] },
    { id: "T5", topic: "gear", brand: "Petzl", title: "Rechargeable vs AAA headlamps on long treks", author: "u-fah", daysAgo: 5,
      body: "Do you carry a power bank, or stick with AAA so you can buy batteries at 7-Eleven?",
      replies: [] }
  ],

  conversations: [
    { id: "C1", listing: "L7", with: "u-ploy", messages: [
      { from: "u-me", daysAgo: 1, body: "Hi! Would you swap the sleeping bag for a foam pad?" },
      { from: "u-ploy", daysAgo: 1, body: "Sample reply: yes, a foam pad works. Where are you based?" }
    ] }
  ]
};
