export const biomes = Object.freeze({
    tomb:      { roof: 4.1, fog: '#251923', sky: '#241821', range: 26, boundary: 'ashlar', floor: 'stone' },
    hospital:  { roof: 2.75, fog: '#223639', sky: '#293e40', range: 33, boundary: 'tiles', floor: 'tiles' },
    foundry:   { roof: 5.8, fog: '#3d231e', sky: '#2e1d24', range: 33, boundary: 'steel', floor: 'rail' },
    sewer:    { roof: 2.45, fog: '#263724', sky: '#253025', range: 20, boundary: 'masonry', floor: 'channel' },
    hotel:    { roof: 3.7, fog: '#2f172b', sky: '#281723', range: 29, boundary: 'paneling', floor: 'carpet' },
    frost:    { roof: 3.9, fog: '#40546e', sky: '#212e45', range: 28, boundary: 'snow', floor: 'snow', open: ['Portão nevado','Jardim congelado','Pátio do sino'] },
    forest:   { roof: 2.9, fog: '#24372d', sky: '#1b2d2f', range: 23, boundary: 'trees', floor: 'earth', outdoor: true, enclosed: ['Cabana'] },
    airfield: { roof: 6.5, fog: '#3f323b', sky: '#332b40', range: 37, boundary: 'fence', floor: 'runway', open: ['Pista','Cargas'] },
    harbor:   { roof: 3.2, fog: '#324352', sky: '#273644', range: 28, boundary: 'coast', floor: 'planks', outdoor: true, enclosed: ['Mercado','Casa das marés'] },
    cave:     { roof: 4.7, fog: '#2c2140', sky: '#221932', range: 21, boundary: 'crystal', floor: 'earth' },
    cathedral:{ roof: 7.5, fog: '#362641', sky: '#2c2037', range: 35, boundary: 'glass', floor: 'mosaic' }
});

export function openToSky(biome, room) {
    return biome.outdoor ? !biome.enclosed?.includes(room) : Boolean(biome.open?.includes(room));
}
