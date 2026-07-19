// Team & roster data for Wiggle Ball. Rosters are generated once from a fixed
// seed per team so stats/names are flavorful but perfectly stable across sessions.
window.WB = window.WB || {};

WB.Teams = (function () {
  const FIRST_NAMES = [
    'Zip', 'Buzz', 'Rusty', 'Ace', 'Ginger', 'Tank', 'Dusty', 'Scooter', 'Biscuit',
    'Wren', 'Marbles', 'Doc', 'Skeeter', 'Junebug', 'Coop', 'Peewee', 'Sparky',
    'Nacho', 'Boomer', 'Pixel', 'Chip', 'Frankie', 'Lulu', 'Otto', 'Waffles',
    'Dizzy', 'Momo', 'Ranger', 'Squid', 'Turbo',
  ];
  const LAST_NAMES = [
    'Vasquez', 'O\'Malley', 'Nakamura', 'Okafor', 'Petrov', 'Delgado', 'Nguyen',
    'Kowalski', 'Fitzgerald', 'Haas', 'Ibarra', 'Sato', 'Larsson', 'McAllister',
    'Reyes', 'Adeyemi', 'Bianchi', 'Doyle', 'Esparza', 'Falk',
  ];

  const TEAM_DEFS = [
    { id: 'worms', name: 'Wiggle Worms', abbr: 'WGL', primary: '#4CAF50', secondary: '#173d18', seed: 1001 },
    { id: 'sharks', name: 'Static Sharks', abbr: 'STS', primary: '#00bcd4', secondary: '#023047', seed: 2002 },
    { id: 'gators', name: 'Neon Gators', abbr: 'NEG', primary: '#e040fb', secondary: '#3a0d5e', seed: 3003 },
    { id: 'pirates', name: 'Pixel Pirates', abbr: 'PXP', primary: '#f44336', secondary: '#241414', seed: 4004 },
    { id: 'rockets', name: 'Rusty Rockets', abbr: 'RUR', primary: '#ff9800', secondary: '#3e2413', seed: 5005 },
    { id: 'vipers', name: 'Voltage Vipers', abbr: 'VLT', primary: '#ffeb3b', secondary: '#2e2b04', seed: 6006 },
  ];

  const POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function buildRoster(def) {
    const rng = WB.mulberry32(WB.hashString(def.id) ^ def.seed);
    const usedNames = new Set();
    function makeName() {
      let name;
      let tries = 0;
      do {
        name = `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`;
        tries++;
      } while (usedNames.has(name) && tries < 30);
      usedNames.add(name);
      return name;
    }

    const batters = POSITIONS.map((pos, i) => {
      // Give each roster a mild archetype spread so lineups feel distinct.
      const archRoll = rng();
      let contact, power, speed;
      if (archRoll < 0.33) { // contact hitter
        contact = 60 + rng() * 30; power = 25 + rng() * 35; speed = 45 + rng() * 40;
      } else if (archRoll < 0.66) { // slugger
        contact = 35 + rng() * 30; power = 60 + rng() * 35; speed = 25 + rng() * 35;
      } else { // speedster / all-around
        contact = 45 + rng() * 30; power = 30 + rng() * 30; speed = 55 + rng() * 40;
      }
      return {
        name: makeName(),
        pos,
        order: i + 1,
        contact: Math.round(clamp(contact, 20, 95)),
        power: Math.round(clamp(power, 15, 95)),
        speed: Math.round(clamp(speed, 20, 95)),
      };
    });

    const pitcher = {
      name: makeName(),
      control: Math.round(clamp(45 + rng() * 45, 35, 92)),
      stuff: Math.round(clamp(45 + rng() * 45, 35, 92)),
    };

    return { batters, pitcher };
  }

  const teams = TEAM_DEFS.map((def) => {
    const roster = buildRoster(def);
    return { ...def, ...roster };
  });

  return {
    all() { return teams; },
    byId(id) { return teams.find((t) => t.id === id) || null; },
    ratingAvg(team, key) {
      const sum = team.batters.reduce((s, b) => s + b[key], 0);
      return Math.round(sum / team.batters.length);
    },
  };
})();
