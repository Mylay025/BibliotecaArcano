import React from 'react';
import { ShoppingBag } from 'lucide-react';

interface HeaderProps {
  cartCount: number;
  onOpenCart: () => void;
}

export const Header: React.FC<HeaderProps> = ({ cartCount, onOpenCart }) => {
  return (
    <header className="sticky top-0 z-40 w-full bg-[#101010]/95 backdrop-blur-md border-b border-[#C69A43]/20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Title */}
        <a
          href="#topo"
          className="font-display text-base sm:text-lg font-semibold tracking-wider text-[#E7DDC9] hover:text-[#C69A43] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43] rounded-sm"
        >
          Biblioteca Arcano
        </a>

        {/* Zone 2: Primary Navigation Links */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#E7DDC9]/80"
        >
          <a
            href="#catalogo"
            className="hover:text-[#C69A43] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Catálogo
          </a>
          <a
            href="#categorias"
            className="hover:text-[#C69A43] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Categorias
          </a>
          <a
            href="#acervo"
            className="hover:text-[#C69A43] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Acervo
          </a>
          <a
            href="#perguntas"
            className="hover:text-[#C69A43] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Perguntas
          </a>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Abrir sacola com ${cartCount} ${cartCount === 1 ? 'item' : 'itens'}`}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-md bg-[#54252C] hover:bg-[#6a2f38] text-[#E7DDC9] border border-[#C69A43]/40 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
          >
            <ShoppingBag className="w-4 h-4 text-[#C69A43]" aria-hidden="true" />
            <span>Sacola</span>
            <span className="tabular-nums text-[#C69A43] font-semibold">({cartCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
};
