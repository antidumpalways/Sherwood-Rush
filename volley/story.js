// The campaign story. The titles here are only what players read: the level names in
// action-sim.js stay as they are, because Funtico matches a player's progress by name.
globalThis.SherwoodStory = (() => {
  const PROLOGUE = {
    name: "The Kingdom Under Shadow",
    art: "assets/art/room-explorer.jpg",
    text: [
      "Nottingham has fallen to Sir Guy, a cruel lord who wields an old and forbidden magic. No one remembers where he learned it. Everyone remembers the first village that refused him.",
      "With the Sheriff and the Black Knight at his side, he crushes the people, holds every trade road, and sends soldiers into the woods to hunt anyone who dares to resist.",
      "In Sherwood Forest there is a young archer who has never missed. To the rebels around the campfire, and to every family going hungry, that bow is the last hope left."
    ]
  };
  const REALMS = [
    {
      chapter: "CHAPTER I · THE OUTLAW'S RISE",
      name: "Sherwood Forest", scenery: "forest", art: "assets/art/room-contender.jpg", map: "assets/art/map-forest.jpg", stops: [2, 5, 8, 13], road: [[1.7,51.6],[5.0,54.2],[12.5,56.9],[20.8,55.7],[27.5,57.2],[32.5,58.9],[40.0,57.2],[46.7,58.9],[54.6,60.5],[63.3,56.3],[69.2,56.3],[75.4,57.5],[80.8,55.7],[86.7,54.7],[92.5,51.6],[95.8,45.6]], levels: [1, 4],
      lore: [
        "This is where the rebellion begins. Beneath the old oaks the outlaws built a camp with a few tents, one watchtower and a wooden hunting gate across the only road in.",
        "The Sheriff has found the hiding place. He does not mean to arrest anyone: he means to burn the camp to the ground, so that no village will dare to feed a rebel again. You have to hold the forest."
      ],
      epilogue: [
        "The Sheriff fled with his red feather in the mud, and the forest is still standing.",
        "A wounded soldier talked before dawn: the king's army has sealed the trade road through the River Valley. Nothing moves there now, not even bread."
      ]
    },
    {
      chapter: "CHAPTER II · THE BROKEN KINGDOM",
      name: "River Valley", scenery: "river", art: "assets/art/room-challenger.jpg", map: "assets/art/map-river.jpg", stops: [2, 6, 8, 12], road: [[0.8,35.2],[10.0,38.2],[17.1,40.4],[23.3,44.1],[31.7,40.4],[37.5,38.5],[51.7,37.9],[64.2,40.6],[70.0,43.8],[79.6,48.3],[81.2,53.8],[84.2,58.2],[88.3,59.9],[94.2,64.1]], levels: [5, 8],
      lore: [
        "The valley once fed the whole county. Now its villages are cut off from one another, their stores are emptied by soldiers, and the mills turn with nothing to grind.",
        "The river road is the way back to life, and the Black Knight stands on it. Help the villagers take it back, one crossing at a time."
      ],
      epilogue: [
        "The Black Knight's shield split, and the boats came down the river full of grain for the first time in a year.",
        "The road to Nottingham is open. But the green mist did not leave with the knight. Whatever moves those soldiers lives inside the castle."
      ]
    },
    {
      chapter: "CHAPTER III · THE SIEGE OF NOTTINGHAM",
      name: "Nottingham Castle", scenery: "castle", art: "assets/art/room-champion.jpg", map: "assets/art/map-castle.jpg", stops: [2, 5, 8, 11], road: [[2.5,76.9],[8.3,72.0],[17.1,66.1],[25.0,67.3],[35.8,65.0],[39.2,60.1],[42.1,54.5],[41.2,51.2],[49.2,48.3],[53.3,46.0],[55.4,43.3],[57.5,40.3]], levels: [9, 12],
      lore: [
        "Outer gate, royal camp, inner walls: the archer and the rebels must take them in turn, with villagers from the valley marching behind them.",
        "Above it all, in the highest tower, a light burns that is not fire. Sir Guy has called every soldier he has left to stand between you and it."
      ],
      epilogue: [
        "When Sir Guy fell, the light in the tower went out. Men who had fought for him all year looked at their own hands as if waking from a long dream.",
        "Nottingham is free. The bells ring from the castle to the last mill on the river, and in Sherwood they are already arguing about who loosed the final arrow."
      ]
    }
  ];
  const TITLES = [
    "Hunting Gate", "Ancient Oak", "Outlaw Camp", "Sheriff's Ambush",
    "Riverside Village", "Forest Bridge", "Cursed Waters", "The Iron Guardian",
    "The Outer Gate", "Royal Encampment", "Night Siege", "The Fallen Crown"
  ];
  // The scene before each battle: what has happened, and what waits.
  const SCENES = [
    ["Boots on the forest road, before the birds are awake. The Sheriff's spearmen have come to test how many are guarding the hunting gate.", "Today the answer is one. Make it enough."],
    ["The survivors ran home and returned with shields. They push deeper, into the heart of the forest, where the oldest oak stands.", "An arrow from the front only rings off the iron. Move, find the side, and make them turn."],
    ["They have found the camp. Sappers are carrying black powder toward the tents, where the children are still asleep.", "One good arrow and the powder goes off early. Choose who is standing nearby when it does."],
    ["The Sheriff has come himself, red feather and all, with his bowmen aiming where you stand. He has a rope ready and your name on it.", "A red line on the ground means a shot is coming. Slip through it, and send him running from your forest."],
    ["The first village on the river has not eaten properly in a month. Now bowmen line its roofs to take what is left.", "Stand still too long and they will have you. Loose, move, loose again."],
    ["One crossing joins the two halves of the valley. The Sheriff's fastest men are running to reach it first.", "They stop to take breath before they charge. That breath is yours."],
    ["A green mist lies on the water, and the men you struck down are getting to their feet again with empty eyes.", "This is Sir Guy's magic. Find the healers first. Everything else can wait."],
    ["The Black Knight stands where the river road ends. Men say the armour has not been opened since Guy gave it to him.", "Arrows slide from him like rain. Be patient, keep your distance, and do not let him close."],
    ["The outer gate of Nottingham. Every kind of soldier the county has is waiting behind it, under Sir Guy's colours.", "There is no trick to this one. Take the gate, then hold it, and keep holding."],
    ["The elite of the royal army sleep in these tents. You strike after dark, before they can form their lines.", "They march faster at night. Watch for the glint of iron and the hiss of a fuse."],
    ["The counterattack comes all at once, the largest yet, and Sir Guy rides at its head with magic burning around him.", "He calls for more whenever he is pressed, and his bolts fill the air. Do not stop moving."],
    ["This is the night they will sing about, or the night no one is left to sing. Guy has set the crown on his own head and drawn all his power into it.", "Twelve waves, and the false king at the end of them. Break the crown."]
  ];
  return {
    PROLOGUE, REALMS, TITLES, SCENES,
    titleOf: level => TITLES[level - 1] ?? "",
    realmOf: level => REALMS.find(realm => level >= realm.levels[0] && level <= realm.levels[1]) ?? null
  };
})();
