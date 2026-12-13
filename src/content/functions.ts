import type { Degree, FunctionTone, KeyMode, KeySignature } from '../core/theory';

/** Nombre, forma y token de color de cada familia. La forma acompaña siempre al color. */
export const TONE_INFO: Record<FunctionTone, { label: string; glyph: string; color: string }> = {
  tonic: { label: 'Tónica', glyph: '●', color: 'var(--pl-fn-tonic)' },
  subdominant: { label: 'Subdominante', glyph: '▲', color: 'var(--pl-fn-subdominant)' },
  dominant: { label: 'Dominante', glyph: '■', color: 'var(--pl-fn-dominant)' },
  relative: { label: 'Relativo', glyph: '◆', color: 'var(--pl-fn-relative)' },
  borrowed: { label: 'Prestado', glyph: '★', color: 'var(--pl-fn-borrowed)' },
};

/** "3 bemoles", "1 sostenido" o "sin alteraciones". */
export function signatureText(signature: KeySignature): string {
  if (signature.kind === 'none') return 'sin alteraciones';
  const noun =
    signature.kind === 'sharps'
      ? signature.count === 1
        ? 'sostenido'
        : 'sostenidos'
      : signature.count === 1
        ? 'bemol'
        : 'bemoles';
  return `${signature.count} ${noun}`;
}

export interface DegreeMove {
  /** Grado al que suele ir el acorde. */
  degree: Degree;
  reason: string;
}

export interface DegreeInfo {
  /** Título corto: "Tónica, la casa". */
  title: string;
  description: string;
  /** Resoluciones habituales, de la más común a la menos. */
  moves: DegreeMove[];
}

/** Qué hace cada familia en la frase armónica: reposo, preparación o tensión. */
export const TONE_ROLE: Record<FunctionTone, string> = {
  tonic: 'Reposo',
  subdominant: 'Preparación',
  dominant: 'Tensión',
  relative: 'Reposo suave (sustituye a la tónica)',
  borrowed: 'Color prestado',
};

/** Redacción propia. En menor, el grado 5 se comenta con su versión mayor (la armónica). */
export const DEGREE_INFO: Record<KeyMode, Record<Degree, DegreeInfo>> = {
  major: {
    1: {
      title: 'Tónica, la casa',
      description:
        'Aquí empieza y acaba casi todo. Suena estable y no pide ir a ninguna parte, por eso hace de punto de partida y de llegada.',
      moves: [
        { degree: 4, reason: 'se aleja de casa con calma' },
        { degree: 5, reason: 'sube la tensión antes de volver' },
        { degree: 6, reason: 'cambia a un color más melancólico sin salir de la tónica' },
        { degree: 2, reason: 'abre el camino hacia la dominante (ii-V-I)' },
      ],
    },
    2: {
      title: 'Subdominante que prepara',
      description:
        'Un acorde menor que abre el camino hacia la dominante. Suena a movimiento previo, y de ahí sale el ii-V-I del jazz.',
      moves: [
        { degree: 5, reason: 'la resolución más habitual (ii-V-I)' },
        { degree: 7, reason: 'mantiene la tensión con una disminuida' },
      ],
    },
    3: {
      title: 'Relativo de la tónica',
      description:
        'Comparte dos notas con la tónica y suena a ella con un matiz más suave. Hace de puente entre la tónica y la subdominante.',
      moves: [
        { degree: 4, reason: 'puente suave hacia la subdominante, como en el canon' },
        { degree: 6, reason: 'se queda en el terreno de la tónica' },
      ],
    },
    4: {
      title: 'Subdominante, alejarse',
      description:
        'Se aleja de la tónica sin tensión fuerte. Suena abierto y esperanzado; puede volver a casa o preparar la dominante.',
      moves: [
        { degree: 5, reason: 'prepara la dominante' },
        { degree: 1, reason: 'cadencia plagal, el "amén" de los himnos' },
      ],
    },
    5: {
      title: 'Dominante, la tensión',
      description:
        'Es la tensión máxima de la tonalidad. Contiene la nota sensible, que sube un semitono hasta la tónica y pide resolver.',
      moves: [
        { degree: 1, reason: 'cadencia auténtica: vuelve a casa y descansa' },
        {
          degree: 6,
          reason: 'cadencia rota: promete casa y llega a un lugar parecido, más triste',
        },
      ],
    },
    6: {
      title: 'Relativo, la tónica sombría',
      description:
        'Es la tónica con ánimo melancólico: comparte dos notas con el primer grado. Muchas canciones pop lo usan como hogar alternativo.',
      moves: [
        { degree: 4, reason: 'descenso muy común (vi-IV)' },
        { degree: 2, reason: 'entra en el camino hacia la dominante' },
        { degree: 5, reason: 'sube la tensión' },
      ],
    },
    7: {
      title: 'Dominante inestable',
      description:
        'Es una disminuida: suena tensa y sin suelo, y pide resolver por semitono en la tónica. Funciona como una dominante sin raíz.',
      moves: [
        { degree: 1, reason: 'resolución natural: la sensible sube a la tónica' },
        { degree: 3, reason: 'alternativa dentro de la secuencia de quintas descendentes' },
      ],
    },
  },
  minor: {
    1: {
      title: 'Tónica, la casa en menor',
      description:
        'Es el reposo con un color más oscuro que en mayor y el centro desde el que se mide todo lo demás.',
      moves: [
        { degree: 4, reason: 'se aleja con tono dramático' },
        { degree: 5, reason: 'sube la tensión (con tercera mayor resuelve con más fuerza)' },
        { degree: 6, reason: 'sube a la sexta, que suena épica o trágica' },
        { degree: 7, reason: 'baja por grados, como en la cadencia andaluza' },
      ],
    },
    2: {
      title: 'Subdominante tensa',
      description:
        'Una disminuida sobre el segundo grado: prepara la dominante con un tono inquieto. Es el ii-V-i de los temas en menor.',
      moves: [{ degree: 5, reason: 'la resolución habitual' }],
    },
    3: {
      title: 'Relativo mayor',
      description:
        'Es el acorde mayor que comparte todas las notas con la tónica menor. Aporta luz a la tonalidad sin salir de ella.',
      moves: [
        { degree: 6, reason: 'sigue hacia la sexta' },
        { degree: 7, reason: 'baja un escalón' },
      ],
    },
    4: {
      title: 'Subdominante sombría',
      description:
        'Se aleja de casa con un tono dramático. Es el acorde que da peso a las baladas en menor.',
      moves: [
        { degree: 5, reason: 'prepara la dominante' },
        { degree: 1, reason: 'cadencia plagal menor' },
      ],
    },
    5: {
      title: 'Dominante',
      description:
        'En menor natural es un acorde menor con una tensión suave. En la práctica se sube su tercera para obtener un V mayor, que resuelve con fuerza en la tónica.',
      moves: [
        { degree: 1, reason: 'cadencia auténtica en menor' },
        { degree: 6, reason: 'cadencia rota hacia la sexta' },
      ],
    },
    6: {
      title: 'Subdominante luminosa',
      description:
        'Mayor sobre el sexto grado: suena amplia, épica o esperanzada. Prepara la dominante o sigue la línea descendente.',
      moves: [
        { degree: 7, reason: 'continúa la línea descendente' },
        { degree: 5, reason: 'prepara la dominante, como en la cadencia andaluza' },
      ],
    },
    7: {
      title: 'Dominante modal',
      description:
        'Mayor sobre el séptimo grado natural: empuja hacia la tónica sin la tensión de una sensible. Es habitual en el rock y en sucesiones como i-VII-VI.',
      moves: [
        { degree: 1, reason: 'vuelve a casa sin mucha tensión' },
        { degree: 3, reason: 'salta a la relativa mayor' },
      ],
    },
  },
};

export const BORROWED_TEXT =
  'Este acorde no pertenece a la escala de la tonalidad. Se toma prestado de otro modo o tonalidad para dar un color distinto y suele durar poco antes de volver a un acorde de la escala.';
