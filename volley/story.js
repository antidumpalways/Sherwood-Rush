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
  // Each battle: how hard it is, what to do, the scene before it and the one after winning it.
  const BATTLES = [
    { rank: "Easy · 2/10", goal: "Defend the hunting gate.",
      before: ["The Sheriff's scouts have discovered a hidden entrance into Sherwood Forest. Behind its wooden gates, innocent villagers and outlaw families have found shelter from the crown.", "What was once a peaceful refuge is now the kingdom's first line of resistance. With enemy soldiers approaching, a lone archer climbs the watchtower and prepares to defend the gate."],
      after: ["The first attack has been defeated. But among the abandoned weapons lies a map revealing another route into the forest. The Sheriff is already sending reinforcements."] },
    { rank: "Medium · 5/10", goal: "Protect the secret passage.",
      before: ["Deep within Sherwood stands an ancient oak, its hollow trunk concealing a secret passage used by the outlaws for generations.", "The Sheriff's forces have discovered the passage. Rather than attacking openly, they emerge from the surrounding woodland, hoping to overwhelm its defenders before help can arrive."],
      after: ["The passage remains secure, allowing the outlaws to retreat safely. Unfortunately, the enemy has discovered the location of their main encampment."] },
    { rank: "Hard · 7/10", goal: "Hold the camp until the evacuation is complete.",
      before: ["Smoke rises above the outlaw camp. The Sheriff has ordered his soldiers to burn every shelter and destroy the rebellion's supplies.", "Families scramble toward the forest while the defenders desperately gather their weapons. The archer must protect the camp long enough for the evacuation to succeed."],
      after: ["The last families escape into the woodland. Furious that his army has failed, the Sheriff abandons his orders and marches into Sherwood himself."] },
    { rank: "Boss battle · 6/10", goal: "Defeat the Sheriff.",
      before: ["The Sheriff of Nottingham has never tolerated defiance.", "Standing before the forest gate, surrounded by his remaining soldiers, he offers the archer one final chance to surrender. The answer comes in the form of a drawn bow.", "For the first time, the Sheriff must face the rebellion himself."],
      after: ["Defeated and humiliated, the Sheriff retreats toward Nottingham. His abandoned correspondence reveals that the Black Knight has seized control of the River Valley, cutting off food and supplies to the surrounding villages.", "The rebellion can no longer remain hidden in Sherwood."] },
    { rank: "Moderate · 4/10", goal: "Protect the village from the soldiers.",
      before: ["The archer arrives at a riverside village where the people survive on little more than what remains of their harvest.", "The Black Knight's soldiers return each evening to confiscate supplies. Tonight, however, the villagers will no longer stand alone."],
      after: ["For the first time in months, the villagers keep their harvest. They offer supplies to the rebellion and reveal that the fortified Forest Bridge is the only safe route toward Nottingham."] },
    { rank: "Hard · 8/10", goal: "Defend the captured bridge.",
      before: ["The old stone bridge once connected the villages of the valley. Now its fortified tower serves as a military checkpoint.", "The outlaws seize the entrance, but enemy horns echo from the opposite bank. An entire company has been ordered to reclaim the crossing."],
      after: ["The crossing belongs to the rebellion. As the survivors celebrate, a strange green mist begins drifting downstream. Something unnatural is moving through the valley."] },
    { rank: "Medium · 6/10", goal: "Survive the cursed assault.",
      before: ["Beneath the moonlight, an unnatural green mist spreads across the riverbanks.", "Soldiers emerge from the darkness, moving with a strange determination. Their eyes glow faintly, and they continue advancing even after suffering wounds that would stop ordinary men.", "The archer realizes that Nottingham's troubles extend far beyond the greed of its rulers."],
      after: ["When the final enchanted soldier falls, the mist begins to fade. Among the remains of the enemy camp, the archer discovers the royal crest of Sir Guy.", "Before he can investigate further, the Black Knight arrives."] },
    { rank: "Boss battle · 8/10", goal: "Defeat the Black Knight.",
      before: ["The Black Knight stands beneath the moon, his enormous shield bearing the scars of countless battles.", "No warrior has ever broken through his defenses. No soldier has dared challenge his authority.", "Now, with the rebellion threatening the road to Nottingham, the kingdom's most feared guardian raises his shield against a single archer."],
      after: ["The Black Knight's shield falls into the mud. With his army scattered, the River Valley is finally free.", "Beyond the northern hills, Nottingham Castle stands against the burning horizon. All roads now lead to Sir Guy."] },
    { rank: "Medium · 6/10", goal: "Hold the captured outer gate.",
      before: ["Under cover of darkness, the outlaws seize Nottingham's outer gate.", "Their victory is short-lived. Warning bells ring throughout the castle, and the royal guards begin marching toward the captured entrance.", "The archer must turn the castle's own defenses against its army."],
      after: ["The royal guards fail to reclaim the entrance. The rebellion establishes its first stronghold within Nottingham's defenses, bringing the castle within reach."] },
    { rank: "Very hard · 9/10", goal: "Defend the captured encampment.",
      before: ["Beyond the outer walls lies the royal military encampment, filled with weapons, powder barrels and the kingdom's remaining reserves.", "The rebels capture its defensive position, but Sir Guy's elite soldiers surround the camp before the supplies can be secured.", "Losing this position would leave the rebellion without the resources needed to continue."],
      after: ["The royal reserves fall into rebel hands. With his remaining forces unable to stop the uprising, Sir Guy begins gathering his enchanted army for one final assault."] },
    { rank: "Extreme · 10/10", goal: "Survive the final siege.",
      before: ["Night falls over Nottingham, but the battlefield does not grow quiet.", "Green flames illuminate the castle towers as Sir Guy summons the last of his enchanted forces. Every surviving regiment marches toward the rebel defenses.", "The archer watches an endless line of torches emerging from the darkness. If the gate falls tonight, the rebellion will fall with it."],
      after: ["Dawn approaches. The battlefield grows silent as Sir Guy's last army collapses.", "The castle gates slowly open. A figure wearing a golden crown steps into the light, surrounded by an unnatural green flame."] },
    { rank: "Final boss · 10/10", goal: "Defeat Sir Guy and liberate Nottingham.",
      before: ["Sir Guy stands before the archer, his golden crown glowing with stolen power.", "He speaks of order, loyalty and the strength of the kingdom, yet behind him lie the ruined lives of the people he once swore to protect.", "The rebellion has survived the Sheriff, the Black Knight and the might of Nottingham's armies.", "One final arrow now stands between tyranny and freedom."],
      after: ["The final arrow strikes. Sir Guy's crown shatters against the stone, and the green flames disappear into the morning sky.", "The castle bells ring once more, not as a warning, but as a declaration of freedom."] }
  ];
  const EPILOGUE = { name: "A Legend Is Born", art: "assets/art/room-explorer.jpg", text: ["The people returned to their homes. The villages rebuilt their bridges, replanted their fields, and reopened their markets.", "No statue was raised for the young archer. No crown was placed upon his head.", "Instead, he returned to Sherwood, where the wind carried stories of the outlaw who stood against an entire kingdom.", "Nottingham was free.", "And the legend of Sherwood had only just begun."] };
  return {
    PROLOGUE, REALMS, TITLES, BATTLES, EPILOGUE,
    titleOf: level => TITLES[level - 1] ?? "",
    realmOf: level => REALMS.find(realm => level >= realm.levels[0] && level <= realm.levels[1]) ?? null
  };
})();
