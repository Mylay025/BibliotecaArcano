export interface ServerCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  price: number;
  formats: string;
  driveFileIdEnvVar: string;
  legacyDeliveryEnvVar: string;
  spineTone: 'obsidian' | 'burgundy' | 'charcoal' | 'oxblood';
  motif: string;
  coverImage?: string;
}

export const SERVER_CATALOG: ServerCatalogItem[] = [
  {
    id: 'o-caibalion',
    title: 'O Caibalion',
    subtitle: 'Os Sete Princípios Herméticos',
    description:
      'Tratado clássico da filosofia hermética atribuído aos Três Iniciados, apresentando os sete princípios fundamentais do universo.',
    price: 24.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_CAIBALION',
    legacyDeliveryEnvVar: 'DELIVERY_URL_CAIBALION',
    spineTone: 'obsidian',
    motif: 'caibalion',
    coverImage: '/assets/aistudio/O_Caibalion_capa_877fcf76.png',
  },
  {
    id: 'numero-xi',
    title: 'Número XI',
    subtitle: 'Simbologia e Chaves Numéricas',
    description:
      'Estudo aprofundado sobre o significado oculto do número onze nas tradições iniciáticas e sistemas simbólicos antigos.',
    price: 19.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_NUMERO_XI',
    legacyDeliveryEnvVar: 'DELIVERY_URL_NUMERO_XI',
    spineTone: 'burgundy',
    motif: 'numero-xi',
    coverImage: '/assets/aistudio/N_mero_XI_capa_d1def0a1.jpg',
  },
  {
    id: 'livro-gnostico',
    title: 'Livro Gnóstico',
    subtitle: 'Evangelhos Apócrifos e Pleroma',
    description:
      'Compêndio comentado dos tratados gnósticos, explorando a gênese espiritual, os éons, Sophia e a busca pela gnose interior.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_GNOSTICO',
    legacyDeliveryEnvVar: 'DELIVERY_URL_GNOSTICO',
    spineTone: 'charcoal',
    motif: 'gnostico',
    coverImage: '/assets/aistudio/livro_gnostico_capa_544543b7.jpg',
  },
  {
    id: 'curso-esoterico-de-cabala',
    title: 'Curso Esotérico de Cabala',
    subtitle: 'As Dez Sephiroth e os Caminhos',
    description:
      'Uma jornada pelos mistérios da Cabala, dos Arcanos do Tarot e dos símbolos sagrados. A obra aborda os 22 Arcanos Maiores, suas interpretações espirituais, os caminhos da iniciação, a alquimia interior, o despertar da consciência e as correspondências entre números, forças cósmicas e a evolução do ser humano.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_CABALA',
    legacyDeliveryEnvVar: 'DELIVERY_URL_CABALA',
    spineTone: 'obsidian',
    motif: 'cabala',
    coverImage: '/assets/aistudio/Curso_Esot_rico_de_Cabala_capa_b3422946.jpg',
  },
  {
    id: 'livro-alquimico',
    title: 'Livro Alquímico',
    subtitle: 'A Grande Obra e as Sete Operações',
    description:
      'Manual simbólico e filosófico das operações alquímicas: calcinação, dissolução, conjunção e a transmutação da consciência.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_ALQUIMIA',
    legacyDeliveryEnvVar: 'DELIVERY_URL_ALQUIMIA',
    spineTone: 'burgundy',
    motif: 'alquimico',
    coverImage: '/assets/aistudio/Livro_Alqu_mico_a_grande_obra_capa_046e9380.png',
  },
  {
    id: 'o-livro-da-lei',
    title: 'O Livro da Lei',
    subtitle: 'Liber AL vel Legis',
    description:
      'Texto central da tradição thelêmica acompanhado de notas contextuais e estrutura completa dos três capítulos.',
    price: 39.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_LIVRO_LEI',
    legacyDeliveryEnvVar: 'DELIVERY_URL_LIVRO_LEI',
    spineTone: 'oxblood',
    motif: 'livro-da-lei',
    coverImage: '/assets/aistudio/O_livro_da_lei_capa_4f46725b.png',
  },
  {
    id: 'biblia-etiope',
    title: 'Bíblia Etíope',
    subtitle: 'Cânon Completo e Livros de Enoque',
    description:
      'Edição dedicada às tradições do cânon etíope, reunindo Enoque, Jubileus e textos apócrifos preservados no oriente cristão.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_BIBLIA_ETIOPE',
    legacyDeliveryEnvVar: 'DELIVERY_URL_BIBLIA_ETIOPE',
    spineTone: 'charcoal',
    motif: 'biblia-etiope',
    coverImage: '/assets/aistudio/Biblia_et_ope_capa_3b2089cc.png',
  },
  {
    id: 'exorcismo-ritual-romano',
    title: 'Exorcismo – Ritual Romano',
    subtitle: 'Ritus Exorcizandi Obsessos a Daemonio',
    description:
      'Documento histórico de referência litúrgica, apresentando as fórmulas clássicas, orações e o contexto eclesiástico do rito.',
    price: 29.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_EXORCISMO',
    legacyDeliveryEnvVar: 'DELIVERY_URL_EXORCISMO',
    spineTone: 'burgundy',
    motif: 'exorcismo',
    coverImage: '/assets/aistudio/exorcismo_ritual_romano_capa_b2cbe9f3.png',
  },
  {
    id: 'a-chave-de-salomao',
    title: 'A Chave de Salomão',
    subtitle: 'Clavicula Salomonis',
    description:
      'Grimório medieval essencial da tradição salomônica, com estudo sobre pantáculos planetários, horas mágicas e preparações rituais.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_CHAVE_SALOMAO',
    legacyDeliveryEnvVar: 'DELIVERY_URL_CHAVE_SALOMAO',
    spineTone: 'obsidian',
    motif: 'chave-salomao',
    coverImage: '/assets/aistudio/A_Chave_de_Salom_o_capa_3d86a1c5.png',
  },
  {
    id: 'magia-com-sigilos',
    title: 'Magia com Sigilos',
    subtitle: 'Geometria da Intenção e Sistemas Simbólicos',
    description:
      'Guia prático e teórico sobre construção de sigilos, alfabetos do desejo, condensação simbólica e ativação ritualística.',
    price: 24.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_SIGILOS',
    legacyDeliveryEnvVar: 'DELIVERY_URL_SIGILOS',
    spineTone: 'charcoal',
    motif: 'sigilos',
    coverImage: '/assets/aistudio/Magia_com_sigilos_capa_fb1dac58.png',
  },
  {
    id: 'livro-proibido-feitiços-daemons',
    title: 'Livro Proibido dos Feitiços Daemons',
    subtitle: 'Catálogo das 72 Hierarquias e Selos',
    description:
      'Estudo comparativo da tradicão goética e dos antigos grimórios europeus, analisando selos, correspondências e simbologia histórica.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_DAEMONS',
    legacyDeliveryEnvVar: 'DELIVERY_URL_DAEMONS',
    spineTone: 'oxblood',
    motif: 'daemons',
    coverImage: '/assets/aistudio/O_livro_proibido_dos_feiti_os_daemons_capa_e05696e1.png',
  },
  {
    id: 'magia-de-sangue-rituais',
    title: 'Magia de Sangue, Rituais e Feitiços Esotéricos',
    subtitle: 'Simbologia Vital e Pactos Simbólicos',
    description:
      'Obra analítica sobre o simbolismo do elemento vital nas antigas tradições esotéricas, consagrações e interpretações históricas.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_MAGIA_SANGUE',
    legacyDeliveryEnvVar: 'DELIVERY_URL_MAGIA_SANGUE',
    spineTone: 'burgundy',
    motif: 'magia-sangue',
    coverImage: '/assets/aistudio/Magia_de_Sangue_capa_db208269.png',
  },
  {
    id: 'os-72-daemons-da-goetia',
    title: 'Os 72 Daemons da Goetia',
    subtitle: 'Lemegeton — Ars Goetia Completa',
    description:
      'Compêndio dedicado aos 72 espíritos descritos na Ars Goetia do Lemegeton, reunindo selos tradicionais, hierarquias, correspondências planetárias e registros históricos da magia cerimonial.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_72_DAEMONS',
    legacyDeliveryEnvVar: 'DELIVERY_URL_72_DAEMONS',
    spineTone: 'oxblood',
    motif: 'goetia-72',
    coverImage: '/assets/aistudio/os_72_daemons_da_goetia_dedd7788.jpg',
  },
  {
    id: 'alta-magia-angelical',
    title: 'Alta Magia Angelical',
    subtitle: 'Da Teoria à Prática',
    description:
      'Um compêndio dedicado à tradição da magia angelical e à nobre arte da invocação dos anjos. A obra explora conceitos, fundamentos e práticas relacionadas ao universo angelical, apresentando conhecimentos esotéricos sobre hierarquias celestiais, rituais, invocações e conexão espiritual. Uma leitura voltada aos interessados em aprofundar seus estudos sobre alta magia e tradições ocultistas. Por Frater Dalton R.F. — O.G.B.',
    price: 49.9,
    formats: 'PDF · EPUB',
    driveFileIdEnvVar: 'DRIVE_FILE_ID_MAGIA_ANGELICAL',
    legacyDeliveryEnvVar: 'DELIVERY_URL_MAGIA_ANGELICAL',
    spineTone: 'burgundy',
    motif: 'magia-angelical',
    coverImage: '/src/assets/images/alta_magia_angelical_capa_1798550997017.jpg',
  },
];

export const CATALOG_BY_ID = new Map<string, ServerCatalogItem>(
  SERVER_CATALOG.map((item) => [item.id, item])
);

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

/**
 * Extracts a clean Google Drive File ID whether the admin configured
 * a raw File ID (e.g. "1AbC...") or a full Drive share/open URL.
 */
export function extractGoogleDriveFileId(rawValue: string | undefined | null): string | null {
  const value = rawValue?.trim();
  if (!value) return null;

  if (DRIVE_ID_REGEX.test(value)) {
    return value;
  }

  try {
    const parsed = new URL(value);
    const idParam = parsed.searchParams.get('id')?.trim();
    if (idParam && DRIVE_ID_REGEX.test(idParam)) {
      return idParam;
    }
    const pathMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,120})/);
    if (pathMatch?.[1] && DRIVE_ID_REGEX.test(pathMatch[1])) {
      return pathMatch[1];
    }
  } catch {
    return null;
  }

  return null;
}

export function resolveEnvDriveFileIdForBook(bookId: string): {
  fileId: string | null;
  envVar: string | null;
} {
  const item = CATALOG_BY_ID.get(bookId);
  if (!item) {
    return { fileId: null, envVar: null };
  }

  const fromPrimary = extractGoogleDriveFileId(process.env[item.driveFileIdEnvVar]);
  if (fromPrimary) {
    return { fileId: fromPrimary, envVar: item.driveFileIdEnvVar };
  }

  const fromLegacy = extractGoogleDriveFileId(process.env[item.legacyDeliveryEnvVar]);
  if (fromLegacy) {
    return { fileId: fromLegacy, envVar: item.driveFileIdEnvVar };
  }

  return { fileId: null, envVar: item.driveFileIdEnvVar };
}
