import { amazon } from './amazon.js'
import { atlantic } from './atlantic.js'
import { cerrado } from './cerrado.js'
import { caatinga } from './caatinga.js'
import { pantanal } from './pantanal.js'
import { pampa } from './pampa.js'

export const brazil = [...amazon, ...atlantic, ...cerrado, ...caatinga, ...pantanal, ...pampa]
export const brazilPhotos = {
  'Geonoma schottiana': [
    'Useful Tropical Plants',
    'https://tropical.theferns.info/image.php?id=Geonoma+schottiana',
  ],
  'Croton blanchetianus': [
    'Field Museum',
    'https://plantidtools.fieldmuseum.org/pt/rrc/catalogue/3117823',
  ],
  'Aristida laevis': ['Flora Digital', 'https://floradigital.ufsc.br/open_sp.php?img=7701'],
  'Commiphora leptophloeos': ['Wikipedia', 'https://pt.wikipedia.org/wiki/Commiphora_leptophloeos'],
  'Cyperus giganteus': ['Flora Digital', 'https://floradigital.ufsc.br/open_sp.php?img=9777'],
}
