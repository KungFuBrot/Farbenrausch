// The works in the gallery. `make` is called when one is opened.
import { Garden } from './garden.js';
import { Silk } from './silk.js';
import { Marble } from './marble.js';
import { Coral } from './coral.js';
import { Starlings } from './starlings.js';
import { Polar } from './polar.js';

export const WORKS = [
  {
    id: 'garden', make: Garden, palette: 'peony', de: 'Tuschegarten', en: 'Ink garden',
    about: ['Blumen aus Tinte wachsen auf nassem Papier und verlaufen langsam.', 'Flowers of ink grow on wet paper and slowly run.'],
    hint: ['Tippen pflanzt eine Blume, Wischen ist der Wind', 'Tap to plant a flower, swipe to be the wind'],
    again: ['Neuer Garten', 'New garden'],
  },
  {
    id: 'polar', make: Polar, palette: 'aurora', de: 'Polarnacht', en: 'Polar night',
    about: ['Nordlichter über einem stillen See.', 'Northern lights over a still lake.'],
    hint: ['Wischen biegt das Licht, Tippen schickt eine Sternschnuppe', 'Swipe to bend the light, tap for a shooting star'],
    again: ['Andere Berge', 'Other mountains'],
  },
  {
    id: 'marble', make: Marble, palette: 'saffron', de: 'Marmorpapier', en: 'Marbled paper',
    about: ['Farbtropfen auf Wasser, mit feinen Kämmen gezogen.', 'Drops of paint on water, drawn with fine combs.'],
    hint: ['Tippen tropft, Halten lässt wachsen, Wischen zieht Muster', 'Tap to drip, hold to grow, swipe to draw patterns'],
    again: ['Neuer Bogen', 'New sheet'],
  },
  {
    id: 'silk', make: Silk, palette: 'neon', de: 'Sternenseide', en: 'Star silk',
    about: ['Ein Schleier aus Millionen Punkten, die alle derselben kleinen Formel folgen.', 'A veil of millions of points that all follow the same small formula.'],
    hint: ['Wischen verformt den Schleier, zwei Finger drehen ihn', 'Swipe to bend the veil, use two fingers to turn it'],
    again: ['Andere Form', 'Another form'],
  },
  {
    id: 'coral', make: Coral, palette: 'reef', de: 'Korallenriff', en: 'Coral reef',
    about: ['Zwei Stoffe fressen einander und wachsen dabei zu einem Riff.', 'Two substances feed on each other and grow into a reef.'],
    hint: ['Wischen und Tippen setzen neue Korallen', 'Swipe and tap to plant new corals'],
    again: ['Andere Art', 'Another species'],
  },
  {
    id: 'starlings', make: Starlings, palette: 'embers', de: 'Starenschwarm', en: 'Starlings',
    about: ['Tausende Vögel tanzen im Abendhimmel.', 'Thousands of birds dance in the evening sky.'],
    hint: ['Dein Finger ist der Falke', 'Your finger is the hawk'],
    again: ['Andere Figur', 'Another figure'],
  },
];
