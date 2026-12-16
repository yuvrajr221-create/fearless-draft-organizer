const fallbackNames = `Aatrox|Ahri|Akali|Akshan|Alistar|Ambessa|Amumu|Anivia|Annie|Aphelios|Ashe|Aurelion Sol|Aurora|Azir|Bard|Bel'Veth|Blitzcrank|Brand|Braum|Briar|Caitlyn|Camille|Cassiopeia|Cho'Gath|Corki|Darius|Diana|Dr. Mundo|Draven|Ekko|Elise|Evelynn|Ezreal|Fiddlesticks|Fiora|Fizz|Galio|Gangplank|Garen|Gnar|Gragas|Graves|Gwen|Hecarim|Heimerdinger|Hwei|Illaoi|Irelia|Ivern|Janna|Jarvan IV|Jax|Jayce|Jhin|Jinx|K'Sante|Kai'Sa|Kalista|Karma|Karthus|Kassadin|Katarina|Kayle|Kayn|Kennen|Kha'Zix|Kindred|Kled|Kog'Maw|LeBlanc|Lee Sin|Leona|Lillia|Lissandra|Lucian|Lulu|Lux|Malphite|Malzahar|Maokai|Master Yi|Mel|Milio|Miss Fortune|Mordekaiser|Morgana|Naafiri|Nami|Nasus|Nautilus|Neeko|Nidalee|Nilah|Nocturne|Nunu & Willump|Olaf|Orianna|Ornn|Pantheon|Poppy|Pyke|Qiyana|Quinn|Rakan|Rammus|Rek'Sai|Rell|Renata Glasc|Renekton|Rengar|Riven|Rumble|Ryze|Samira|Sejuani|Senna|Seraphine|Sett|Shaco|Shen|Shyvana|Singed|Sion|Sivir|Skarner|Smolder|Sona|Soraka|Swain|Sylas|Syndra|Tahm Kench|Taliyah|Talon|Taric|Teemo|Thresh|Tristana|Trundle|Tryndamere|Twisted Fate|Twitch|Udyr|Urgot|Varus|Vayne|Veigar|Vel'Koz|Vex|Vi|Viego|Viktor|Vladimir|Volibear|Warwick|Wukong|Xayah|Xerath|Xin Zhao|Yasuo|Yone|Yorick|Yunara|Yuumi|Zac|Zed|Zeri|Ziggs|Zilean|Zoe|Zyra`.split('|');

const base = 'https://ddragon.leagueoflegends.com';

// Curated lane positions, not Data Dragon's champion class tags.
const roleNames = {
  Top: `Aatrox|Akali|Akshan|Ambessa|Aurora|Camille|Cho'Gath|Darius|Dr. Mundo|Fiora|Gangplank|Garen|Gnar|Gragas|Gwen|Illaoi|Irelia|Jax|Jayce|K'Sante|Kayle|Kennen|Kled|Malphite|Maokai|Mordekaiser|Nasus|Olaf|Ornn|Pantheon|Poppy|Quinn|Renekton|Rengar|Riven|Rumble|Sett|Shen|Singed|Sion|Skarner|Tahm Kench|Teemo|Trundle|Tryndamere|Udyr|Urgot|Vayne|Vladimir|Volibear|Warwick|Wukong|Yasuo|Yone|Yorick|Zac`,
  Jungle: `Amumu|Bel'Veth|Brand|Briar|Diana|Ekko|Elise|Evelynn|Fiddlesticks|Gragas|Graves|Gwen|Hecarim|Ivern|Jarvan IV|Jax|Karthus|Kayn|Kha'Zix|Kindred|Lee Sin|Lillia|Maokai|Master Yi|Morgana|Naafiri|Nidalee|Nocturne|Nunu & Willump|Olaf|Poppy|Rammus|Rek'Sai|Rengar|Sejuani|Shaco|Shyvana|Skarner|Taliyah|Talon|Trundle|Udyr|Vi|Viego|Volibear|Warwick|Wukong|Xin Zhao|Zac|Zyra`,
  Mid: `Ahri|Akali|Akshan|Anivia|Annie|Aurelion Sol|Aurora|Azir|Cassiopeia|Corki|Diana|Ekko|Fizz|Galio|Gragas|Heimerdinger|Hwei|Irelia|Karma|Kassadin|Katarina|LeBlanc|Lissandra|Lucian|Lux|Malzahar|Mel|Naafiri|Neeko|Orianna|Pantheon|Qiyana|Rumble|Ryze|Smolder|Swain|Sylas|Syndra|Taliyah|Talon|Tristana|Twisted Fate|Veigar|Vel'Koz|Vex|Viktor|Vladimir|Xerath|Yasuo|Yone|Zed|Ziggs|Zilean|Zoe`,
  Bot: `Aphelios|Ashe|Caitlyn|Corki|Draven|Ezreal|Jhin|Jinx|Kai'Sa|Kalista|Karthus|Kog'Maw|Lucian|Miss Fortune|Nilah|Samira|Senna|Seraphine|Sivir|Smolder|Swain|Tristana|Twitch|Varus|Vayne|Veigar|Xayah|Yasuo|Yunara|Zeri|Ziggs`,
  Support: `Alistar|Ashe|Bard|Blitzcrank|Brand|Braum|Galio|Heimerdinger|Hwei|Janna|Karma|Leona|Lulu|Lux|Maokai|Milio|Morgana|Nami|Nautilus|Neeko|Pantheon|Pyke|Rakan|Rell|Renata Glasc|Senna|Seraphine|Sona|Soraka|Swain|Tahm Kench|Taric|Thresh|Vel'Koz|Xerath|Yuumi|Zilean|Zyra`,
};

const rolesByName = new Map();
for (const [role, names] of Object.entries(roleNames)) {
  for (const name of names.split('|')) {
    if (!rolesByName.has(name)) rolesByName.set(name, []);
    rolesByName.get(name).push(role);
  }
}

function rolesFor(name) {
  return [...(rolesByName.get(name) || [])];
}

function createChampionCache() {
  let champions = fallbackNames.map((name) => ({ name, icon: null, roles: rolesFor(name) }));
  let loading;

  function load(fetcher = fetch) {
    if (loading) return loading;
    loading = (async () => {
      try {
        const getJson = async (url) => {
          const response = await fetcher(url, { signal: AbortSignal.timeout(5000) });
          if (!response.ok) throw new Error('Data Dragon request failed');
          return response.json();
        };
        const versions = await getJson(`${base}/api/versions.json`);
        const version = versions?.[0];
        if (!Array.isArray(versions) || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid version');
        const data = await getJson(`${base}/cdn/${version}/data/en_US/champion.json`);
        if (!data?.data || typeof data.data !== 'object' || Array.isArray(data.data)) throw new Error('Invalid champions');
        const entries = Object.values(data.data);
        if (!entries.length || entries.some((entry) => typeof entry?.name !== 'string' || !entry.name.trim() || typeof entry.image?.full !== 'string' || !entry.image.full.trim())) throw new Error('Invalid champions');
        champions = entries.map((entry) => ({
          name: entry.name,
          icon: `${base}/cdn/${version}/img/champion/${encodeURIComponent(entry.image.full)}`,
          roles: rolesFor(entry.name),
        }));
      } catch (error) {
        // Keep the local fallback if Data Dragon is unavailable or invalid.
      }
    })();
    return loading;
  }

  return { load, get: () => champions };
}

module.exports = Object.assign(createChampionCache(), { createChampionCache });