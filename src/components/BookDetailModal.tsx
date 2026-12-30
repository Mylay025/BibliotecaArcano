import React, { useEffect } from 'react';
import { BookOpen, Check, Plus, ShoppingBag, X } from 'lucide-react';
import { formatBRL } from '../data/ebooks';
import { Ebook } from '../types/ebook';
import { BookCover } from './BookCover';

interface BookDetailModalProps {
  ebook: Ebook | null;
  inCart: boolean;
  onClose: () => void;
  onAddToCart: (ebook: Ebook) => void;
  onBuyNow: (ebook: Ebook) => void;
}

export const BookDetailModal: React.FC<BookDetailModalProps> = ({
  ebook,
  inCart,
  onClose,
  onAddToCart,
  onBuyNow,
}) => {
  useEffect(() => {
    if (!ebook) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ebook, onClose]);

  if (!ebook) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-book-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-xl sm:rounded-xl bg-[#161412] border border-[#C69A43]/35 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes da obra"
          className="absolute top-3 right-3 z-10 w-10 h-10 inline-flex items-center justify-center rounded-md bg-[#101010]/80 hover:bg-[#54252C] text-[#E7DDC9] border border-[#C69A43]/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="p-5 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Left Cover Column */}
          <div className="md:col-span-5 max-w-[220px] sm:max-w-[260px] mx-auto w-full">
            <BookCover
              title={ebook.title}
              subtitle={ebook.subtitle}
              motif={ebook.motif}
              spineTone={ebook.spineTone}
              coverImage={ebook.coverImage}
            />
          </div>

          {/* Right Contiguous Purchase & Synopsis Module */}
          <div className="md:col-span-7 flex flex-col gap-4">
            <div className="space-y-1.5 pr-8">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#C69A43]">
                <span>{ebook.categoryLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{ebook.editionNote}</span>
              </div>

              <h2
                id="modal-book-title"
                className="font-display text-2xl sm:text-3xl font-semibold text-[#E7DDC9] leading-tight"
              >
                {ebook.title}
              </h2>
              <p className="text-sm text-[#C69A43]/90">{ebook.subtitle}</p>
            </div>

            <p className="text-sm text-[#E7DDC9]/80 leading-relaxed">
              {ebook.longDescription}
            </p>

            {/* Unboxed Spec Strip */}
            <div className="py-3 border-y border-[#C69A43]/15 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#E7DDC9]/75 tabular-nums">
              {ebook.pages ? (
                <>
                  <span>{ebook.pages} páginas</span>
                  <span aria-hidden="true" className="text-[#C69A43]/50">·</span>
                </>
              ) : null}
              <span>Formatos: {ebook.formats}</span>
              <span aria-hidden="true" className="text-[#C69A43]/50">·</span>
              <span>Download imediato</span>
            </div>

            {/* Table of Contents */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#C69A43] flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Estrutura da Obra</span>
              </p>
              <ol className="space-y-1 text-xs sm:text-sm text-[#E7DDC9]/75 list-decimal list-inside">
                {ebook.chapters.map((chapter) => (
                  <li key={chapter} className="leading-snug">
                    {chapter}
                  </li>
                ))}
              </ol>
            </div>

            {/* Price & Primary Actions */}
            <div className="pt-4 mt-2 border-t border-[#C69A43]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="block text-xs text-[#E7DDC9]/60">Valor da edição digital</span>
                <span className="text-2xl font-semibold text-[#C69A43] tabular-nums">
                  {formatBRL(ebook.price)}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => onAddToCart(ebook)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-md border border-[#C69A43]/45 hover:border-[#C69A43] bg-[#54252C] hover:bg-[#662d35] text-[#E7DDC9] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
                >
                  {inCart ? (
                    <>
                      <Check className="w-4 h-4 text-[#C69A43]" aria-hidden="true" />
                      <span>Na Sacola</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Adicionar à Sacola</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onBuyNow(ebook)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
                >
                  <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                  <span>Comprar Agora</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
