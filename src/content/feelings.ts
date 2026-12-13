import type { ChordQuality } from '../core/theory';

export interface SongReference {
  title: string;
  artist: string;
}

export interface QualityFeeling {
  /** Palabras clave de la sensación, para chips o etiquetas. */
  moods: string[];
  /** Una o dos frases que describen cómo suena. */
  description: string;
  /** Dos o tres canciones donde se oye el acorde. */
  references: SongReference[];
}

/** Redacción propia. Las referencias son canciones donde esta calidad es fácil de reconocer. */
export const FEELINGS: Record<ChordQuality, QualityFeeling> = {
  major: {
    moods: ['luminoso', 'estable', 'abierto'],
    description:
      'Suena firme y despejado, como un punto de llegada. La tercera mayor aporta una sensación de claridad que no pide resolver nada.',
    references: [
      { title: 'Let It Be', artist: 'The Beatles' },
      { title: 'Oda a la alegría', artist: 'Ludwig van Beethoven' },
      { title: 'Happy', artist: 'Pharrell Williams' },
    ],
  },
  minor: {
    moods: ['melancólico', 'íntimo', 'sombrío'],
    description:
      'Baja un semitono la tercera y el ánimo cambia: el acorde se vuelve introspectivo, con un punto de nostalgia o de tensión contenida.',
    references: [
      { title: 'Greensleeves', artist: 'Tradicional' },
      { title: 'Zombie', artist: 'The Cranberries' },
      { title: 'Nothing Else Matters', artist: 'Metallica' },
    ],
  },
  diminished: {
    moods: ['inestable', 'tenso', 'misterioso'],
    description:
      'Dos terceras menores seguidas dejan un acorde sin suelo firme. Suena inquieto y pide moverse hacia un acorde más estable.',
    references: [
      { title: 'Because', artist: 'The Beatles' },
      { title: 'Michelle', artist: 'The Beatles' },
    ],
  },
  augmented: {
    moods: ['suspendido', 'onírico', 'expectante'],
    description:
      'La quinta sube un semitono y el acorde queda flotando, sin dirección clara. Suena a pregunta abierta, a ensueño o a sorpresa.',
    references: [
      { title: "It's My Party", artist: 'Lesley Gore' },
      { title: 'School Days', artist: 'Chuck Berry' },
    ],
  },
  sus2: {
    moods: ['abierto', 'flotante', 'ambiguo'],
    description:
      'La segunda ocupa el lugar de la tercera y el acorde no es ni mayor ni menor. Suena ancho y despejado, con algo en suspenso.',
    references: [
      { title: 'Message in a Bottle', artist: 'The Police' },
      { title: 'What I Am', artist: 'Edie Brickell & New Bohemians' },
    ],
  },
  sus4: {
    moods: ['expectante', 'luminoso', 'sin resolver'],
    description:
      'La cuarta toma el sitio de la tercera y tira hacia ella. Suena a espera, a puerta entreabierta, y casi siempre se resuelve en el acorde mayor o menor de la misma raíz.',
    references: [
      { title: 'Wonderwall', artist: 'Oasis' },
      { title: 'Pinball Wizard', artist: 'The Who' },
    ],
  },
  dominant7: {
    moods: ['tenso', 'bluesero', 'con ganas de resolver'],
    description:
      'Una tercera mayor con séptima menor: el acorde pide moverse. Es la tensión que quiere volver a casa y también el color natural del blues.',
    references: [
      { title: 'Johnny B. Goode', artist: 'Chuck Berry' },
      { title: 'Hound Dog', artist: 'Elvis Presley' },
    ],
  },
  major7: {
    moods: ['soñador', 'elegante', 'suave'],
    description:
      'La séptima mayor queda a un semitono de la octava y deja un roce dulce, sin aspereza. Suena sofisticado, a jazz suave y a bossa nova.',
    references: [
      { title: 'Garota de Ipanema', artist: 'Tom Jobim y Stan Getz' },
      { title: 'Fly Me to the Moon', artist: 'Frank Sinatra' },
    ],
  },
  minor7: {
    moods: ['cálido', 'nocturno', 'relajado'],
    description:
      'Un acorde menor al que la séptima le quita dramatismo. Suena más abierto y tranquilo, con ese tono de madrugada que domina el jazz y el soul.',
    references: [
      { title: 'So What', artist: 'Miles Davis' },
      { title: 'Autumn Leaves', artist: 'Nat King Cole' },
    ],
  },
  halfDiminished7: {
    moods: ['inquieto', 'nocturno', 'interrogante'],
    description:
      'Una disminuida con séptima menor. Suena misterioso, como una pregunta que se queda en el aire; en tono menor prepara la dominante.',
    references: [
      { title: 'Autumn Leaves', artist: 'Nat King Cole' },
      { title: 'Stella by Starlight', artist: 'Victor Young' },
    ],
  },
  diminished7: {
    moods: ['dramático', 'de suspense', 'simétrico'],
    description:
      'Cuatro notas separadas por terceras menores iguales: sin un centro claro, suena a suspense. Sirve de puente entre un acorde y el siguiente.',
    references: [
      { title: 'Friends in Low Places', artist: 'Garth Brooks' },
      { title: 'My Sweet Lord', artist: 'George Harrison' },
    ],
  },
  add9: {
    moods: ['brillante', 'moderno', 'amplio'],
    description:
      'Un acorde mayor con la novena añadida y sin séptima. Suena abierto y luminoso, con el brillo de la guitarra del pop y del rock.',
    references: [
      { title: 'Sweet Home Alabama', artist: 'Lynyrd Skynyrd' },
      { title: 'Message in a Bottle', artist: 'The Police' },
    ],
  },
};

/** Lo que cambia al poner en el bajo una nota distinta de la raíz (acordes tipo C/E). */
export const BASS_FEELING: Pick<QualityFeeling, 'moods' | 'description'> = {
  moods: ['con movimiento', 'melódico'],
  description:
    'Una nota grave distinta de la raíz cambia el peso del acorde: con la tercera suena más ligero y en marcha, con la quinta queda a punto de caer. Si los bajos bajan o suben por grados, forman una melodía propia.',
};

export function feelingOf(quality: ChordQuality): QualityFeeling {
  return FEELINGS[quality];
}

/** Calidades con las que conviene contrastar cada una. Las triadas se comparan entre sí. */
export const COMPARE_WITH: Record<ChordQuality, readonly ChordQuality[]> = {
  major: ['minor', 'diminished', 'augmented'],
  minor: ['major', 'diminished', 'augmented'],
  diminished: ['major', 'minor', 'augmented'],
  augmented: ['major', 'minor', 'diminished'],
  sus2: ['major', 'sus4', 'minor'],
  sus4: ['major', 'sus2', 'minor'],
  dominant7: ['major', 'major7', 'minor7'],
  major7: ['major', 'dominant7', 'minor7'],
  minor7: ['minor', 'dominant7', 'major7'],
  halfDiminished7: ['minor7', 'diminished7', 'diminished'],
  diminished7: ['diminished', 'halfDiminished7', 'dominant7'],
  add9: ['major', 'major7', 'sus2'],
};
