// Looks for the archer. They never change a rule, so ranked runs stay fair.
// Until Funtico keeps the inventory, they open from the campaign progress saved on this device.
(() => {
  "use strict";

  const SLOTS = { cloak: "Cloak", trail: "Arrow trail", bow: "Bow", banner: "Banner" };

  // level: the campaign level that opens it; stars: the total stars that open it.
  const ITEMS = [
    { id: "cloak_greenwood", slot: "cloak", name: "Greenwood Cloak", colors: { cloth: 0x3f7a34, cape: 0x8c2a1c, quill: 0xc0392b } },
    { id: "cloak_sheriff", slot: "cloak", name: "Sheriff's Crimson", level: 4, colors: { cloth: 0x9b1c1c, cape: 0x2b1a12, quill: 0xf2c14e } },
    { id: "cloak_legend", slot: "cloak", name: "Legend of Sherwood", stars: 36, colors: { cloth: 0xc9971f, cape: 0x1f5c2e, quill: 0xfff4d6 } },
    { id: "bow_yew", slot: "bow", name: "Yew Bow", colors: { bow: 0x6b4421 } },
    { id: "bow_blackknight", slot: "bow", name: "Black Knight's Bow", level: 8, colors: { bow: 0x1c1c22 } },
    { id: "trail_none", slot: "trail", name: "No trail", colors: {} },
    { id: "trail_flaming", slot: "trail", name: "Flaming Fletching", level: 12, colors: { trail: 0xff8a2a } },
    { id: "banner_none", slot: "banner", name: "No banner", colors: {} },
    { id: "banner_guy", slot: "banner", name: "Guy's Banner", level: 11, colors: { banner: 0x2d3f8a } }
  ];

  // Christmas looks. Holly Banner is a gift for the season; sold and platform looks stay with their owner all year.
  ITEMS.push(
    { id: "cloak_santa", slot: "cloak", name: "Santa Costume", season: true, sold: true, colors: { cloth: 0xc0261c, cape: 0xf6f4ee, quill: 0xffffff }, look: { outfit: "santa" } },
    { id: "cloak_reindeer", slot: "cloak", name: "Reindeer Costume", season: true, sold: true, colors: { cloth: 0x8a5a2c, cape: 0x5a3716, quill: 0xe8d2ac }, look: { outfit: "reindeer" } },
    { id: "cloak_ice", slot: "cloak", name: "Frost Warden", season: true, platform: true, colors: { cloth: 0x2f86c9, cape: 0xbfe9ff, quill: 0xffffff }, look: { outfit: "ice" } },
    { id: "bow_candy", slot: "bow", name: "Candy Cane Bow", season: true, sold: true, colors: { bow: 0xd63a3a }, look: { bowStyle: "candy" } },
    { id: "trail_snow", slot: "trail", name: "Snowfall Trail", season: true, platform: true, colors: { trail: 0x3d8fe0 }, look: { trailStyle: "snow" } },
    { id: "banner_holly", slot: "banner", name: "Holly Banner", season: true, colors: { banner: 0x1f6b34 }, look: { bannerStyle: "holly" } }
  );

  // Shop looks that stay on sale all year, and two more for Christmas.
  // later: kept out of the inventory until Funtico has a product for it.
  ITEMS.push(
    { id: "cloak_raven", slot: "cloak", name: "Raven Outlaw", sold: true, later: true, colors: { cloth: 0x2a2833, cape: 0x17151f, quill: 0x6f6aa8 }, look: { outfit: "raven" } },
    { id: "cloak_guard", slot: "cloak", name: "Royal Guard", platform: true, later: true, colors: { cloth: 0xd9a520, cape: 0xa81f24, quill: 0xfff1c2 }, look: { outfit: "guard" } },
    { id: "cloak_forest", slot: "cloak", name: "Forest Spirit", platform: true, later: true, colors: { cloth: 0x2f6b3c, cape: 0x1d4a2c, quill: 0xb8ff7a }, look: { outfit: "forest" } },
    { id: "bow_dragon", slot: "bow", name: "Dragon Bow", sold: true, later: true, colors: { bow: 0x1f7a5a }, look: { bowStyle: "dragon" } },
    { id: "trail_phoenix", slot: "trail", name: "Phoenix Trail", platform: true, later: true, colors: { trail: 0xff5a14 }, look: { trailStyle: "phoenix" } },
    { id: "banner_lion", slot: "banner", name: "Lion Banner", sold: true, later: true, colors: { banner: 0x9b1c1c }, look: { bannerStyle: "lion" } },
    { id: "cloak_snowman", slot: "cloak", name: "Snowman Archer", season: true, sold: true, later: true, colors: { cloth: 0xf4f7fb, cape: 0xc0261c, quill: 0xffffff }, look: { outfit: "snowman" } },
    { id: "bow_ginger", slot: "bow", name: "Gingerbread Bow", season: true, sold: true, later: true, colors: { bow: 0xa8642c }, look: { bowStyle: "ginger" } }
  );

  const total = stars => Object.values(stars ?? {}).reduce((sum, value) => sum + value, 0);
  const festive = () => Boolean(globalThis.VolleyFestive?.on);
  // TEMPORARY, for filming: every look can be worn by everyone. Set back to false afterwards.
  const OPEN_LOOKS = true;

  // granted: the ids Funtico says the player owns.
  const owns = (item, stars, granted) => OPEN_LOOKS ? true
    : item.sold || item.platform ? Boolean(granted?.includes(item.id))
    : item.season ? festive()
    : item.level ? (stars?.[item.level] ?? 0) > 0 : item.stars ? total(stars) >= item.stars : true;

  // The item worn in each slot; anything not owned falls back to the first of its slot.
  function worn(progress) {
    return Object.fromEntries(Object.keys(SLOTS).map(slot => {
      const chosen = ITEMS.find(item => item.id === progress?.equipped?.[slot] && item.slot === slot && owns(item, progress.stars, progress.granted));
      return [slot, chosen ?? ITEMS.find(item => item.slot === slot)];
    }));
  }

  // Colours, plus the shape of a look where it has one.
  const colors = progress => Object.assign({}, ...Object.values(worn(progress)).flatMap(item => [item.colors, item.look ?? {}]));

  // Season looks leave the list after the season, unless the player owns them.
  const listed = progress => ITEMS.filter(item => !item.season || festive() || ((item.sold || item.platform) && owns(item, progress?.stars, progress?.granted)));

  globalThis.VolleyCosmetics = Object.freeze({ SLOTS, ITEMS, listed, owns, total, worn, colors });
})();
