import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { CATEGORIES, formatBRL } from '../data/ebooks';
import { CategoryId, Ebook } from '../types/ebook';
import { BookCover } from './BookCover';

export type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'title-asc';

interface CatalogSectionProps {
  ebooks: Ebook[];
  cartBookIds: Set<string>;
  onSelectBook: (ebook: Ebook) => void;
  onAddToCart: (ebook: Ebook) => void;
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  ebooks,
  cartBookIds,
  onSelectBook,
  onAddToCart,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const filteredBooks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = ebooks.filter((book) => {
      const matchesCategory =
        selectedCategory === 'todos' || book.categoryId === selectedCategory;

      if (!matchesCategory) return false;
      if (!query) return true;

      return (
        book.title.toLowerCase().includes(query) ||
        book.subtitle.toLowerCase().includes(query) ||
        book.description.toLowerCase().includes(query) ||
        book.categoryLabel.toLowerCase().includes(query)
      );
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'price-asc':
        sorted.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'title-asc':
        sorted.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
        break;
      case 'featured':
      default:
        // Keep curated initial catalog order
        break;
    }

    return sorted;
  }, [ebooks, selectedCategory, searchQuery, sortBy]);

  return (
    <section id="catalogo" className="py-10 sm:py-14 lg:py-16 bg-[#101010]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6 sm:space-y-8">
        {/* Section Heading + Search & Sort */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#C69A43]/15 pb-5">
          <div className="space-y-1.5">
            <p className="text-xs text-[#C69A43]">Acervo Digital</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#E7DDC9]">
              Catálogo de Obras
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-64">
              <Search
                className="w-4 h-4 text-[#C69A43]/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar título ou tema..."
                aria-label="Buscar e-books por título ou tema"
                className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-md bg-[#181614] border border-[#C69A43]/25 focus:border-[#C69A43] text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/45 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#E7DDC9]/60 hover:text-[#E7DDC9] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Sort Select */}
            <div className="relative flex items-center">
              <SlidersHorizontal
                className="w-4 h-4 text-[#C69A43]/80 absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Ordenar catálogo"
                className="w-full sm:w-auto min-h-[40px] pl-9 pr-8 py-2 rounded-md bg-[#181614] border border-[#C69A43]/25 focus:border-[#C69A43] text-sm text-[#E7DDC9] focus:outline-none cursor-pointer"
              >
                <option value="featured">Ordem do Acervo</option>
                <option value="price-asc">Menor Preço</option>
                <option value="price-desc">Maior Preço</option>
                <option value="title-asc">Título (A–Z)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Interactive Category Tabs */}
        <div id="categorias" className="space-y-3">
          <div
            role="tablist"
            aria-label="Filtrar obras por categoria"
            className="flex items-center gap-2 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap"
          >
            {CATEGORIES.map((category) => {
              const isActive = selectedCategory === category.id;
              return (
                <button
                  key={category.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => setSelectedCategory(category.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43] ${
                    isActive
                      ? 'bg-[#54252C] text-[#E7DDC9] border border-[#C69A43]/60'
                      : 'bg-[#171513] text-[#E7DDC9]/75 border border-[#C69A43]/15 hover:border-[#C69A43]/40 hover:text-[#E7DDC9]'
                  }`}
                >
                  {category.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-[#E7DDC9]/60 tabular-nums">
            Exibindo {filteredBooks.length} {filteredBooks.length === 1 ? 'obra' : 'obras'}
          </p>
        </div>

        {/* Catalog Grid: Strictly 2 columns side-by-side on mobile, 3 on tablet, 4 on desktop */}
        {filteredBooks.length === 0 ? (
          <div className="py-14 px-6 text-center rounded-lg border border-[#C69A43]/20 bg-[#151412] space-y-3">
            <p className="font-display text-lg text-[#E7DDC9]">
              Nenhuma obra encontrada para esta seleção
            </p>
            <p className="text-sm text-[#E7DDC9]/65">
              Ajuste o termo de busca ou selecione todas as categorias do acervo.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('todos');
                setSearchQuery('');
              }}
              className="inline-flex items-center justify-center min-h-[40px] px-5 py-2 rounded-md bg-[#C69A43] text-[#101010] text-sm font-semibold hover:bg-[#d5aa53] transition-colors cursor-pointer"
            >
              Mostrar Todo o Catálogo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-6">
            {filteredBooks.map((ebook) => {
              const inCart = cartBookIds.has(ebook.id);

              return (
                <article
                  key={ebook.id}
                  className="group flex flex-col h-full rounded-lg bg-[#161412] border border-[#C69A43]/20 hover:border-[#C69A43]/55 transition-all duration-200 hover:-translate-y-0.5 overflow-hidden"
                >
                  {/* Cover stage */}
                  <button
                    type="button"
                    onClick={() => onSelectBook(ebook)}
                    aria-label={`Ver detalhes de ${ebook.title}`}
                    className="w-full p-2.5 sm:p-4 bg-[#12110f] border-b border-[#C69A43]/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C69A43]"
                  >
                    <div className="transition-transform duration-200 group-hover:scale-[1.02]">
                      <BookCover
                        title={ebook.title}
                        subtitle={ebook.subtitle}
                        motif={ebook.motif}
                        spineTone={ebook.spineTone}
                        coverImage={ebook.coverImage}
                      />
                    </div>
                  </button>

                  {/* Card Details: Identical field order across all cards */}
                  <div className="flex flex-col flex-1 justify-between p-2.5 sm:p-4 gap-2.5 sm:gap-3">
                    <div className="space-y-1 sm:space-y-1.5">
                      {/* Quiet unboxed metadata */}
                      <p className="text-[11px] sm:text-xs text-[#C69A43] truncate">
                        {ebook.categoryLabel}
                      </p>

                      {/* Book Title */}
                      <h3 className="font-display text-[13px] sm:text-base font-semibold text-[#E7DDC9] leading-snug line-clamp-2">
                        <button
                          type="button"
                          onClick={() => onSelectBook(ebook)}
                          className="text-left hover:text-[#C69A43] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
                        >
                          {ebook.title}
                        </button>
                      </h3>

                      {/* Concise Description */}
                      <p className="text-[11px] sm:text-[13px] text-[#E7DDC9]/75 leading-relaxed line-clamp-2 sm:line-clamp-3">
                        {ebook.description}
                      </p>
                    </div>

                    {/* Price & Purchase CTA aligned at bottom */}
                    <div className="pt-2 border-t border-[#C69A43]/15 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-baseline justify-between sm:block">
                        <span className="text-sm sm:text-base font-semibold text-[#C69A43] tabular-nums">
                          {formatBRL(ebook.price)}
                        </span>
                        <span className="sm:hidden text-[10px] text-[#E7DDC9]/55">
                          {ebook.formats}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAddToCart(ebook)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 sm:px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43] ${
                          inCart
                            ? 'bg-[#54252C] text-[#E7DDC9] border border-[#C69A43]/50 hover:bg-[#642c35]'
                            : 'bg-[#C69A43] text-[#101010] hover:bg-[#d5aa53]'
                        }`}
                      >
                        {inCart ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#C69A43]" aria-hidden="true" />
                            <span>Na Sacola</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Adicionar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
