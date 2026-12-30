export type CategoryId =
  | 'todos'
  | 'magia-grimorios'
  | 'demonologia-rituais'
  | 'alquimia'
  | 'cabala-hermetismo'
  | 'gnose-filosofia'
  | 'estudos-tradicoes';

export type CoverMotif =
  | 'caibalion'
  | 'numero-xi'
  | 'gnostico'
  | 'cabala'
  | 'alquimico'
  | 'livro-da-lei'
  | 'biblia-etiope'
  | 'exorcismo'
  | 'chave-salomao'
  | 'sigilos'
  | 'daemons'
  | 'magia-sangue'
  | 'goetia-72'
  | 'magia-angelical';

export interface Ebook {
  id: string;
  title: string;
  subtitle: string;
  categoryId: Exclude<CategoryId, 'todos'>;
  categoryLabel: string;
  description: string;
  longDescription: string;
  price: number;
  pages?: number;
  formats: string;
  editionNote: string;
  featured?: boolean;
  motif: CoverMotif;
  spineTone: 'obsidian' | 'burgundy' | 'charcoal' | 'oxblood';
  coverImage?: string;
  chapters: string[];
}

export interface CartItem {
  ebook: Ebook;
  quantity: number;
}

export interface CategoryOption {
  id: CategoryId;
  label: string;
}
