import React, { useState } from 'react';
import { ArrowDownRight, BookOpen, KeyRound } from 'lucide-react';

interface HeroProps {
  totalBooks: number;
  onExploreCatalog: () => void;
  onOpenRecovery: () => void;
}

export const Hero: React.FC<HeroProps> = ({
  totalBooks,
  onExploreCatalog,
  onOpenRecovery,
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      id="topo"
      className="relative border-b border-[#C69A43]/15 bg-[#101010] overflow-hidden"
    >
      {/* Subtle burgundy & gold radial ambiance */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background:
            'radial-gradient(circle at 75% 30%, rgba(84, 37, 44, 0.38), transparent 52%), radial-gradient(circle at 18% 80%, rgba(198, 154, 67, 0.08), transparent 48%)',
        }}
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left editorial column */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 py-2">
            <div className="space-y-4 sm:space-y-5">
              <p className="text-xs sm:text-sm text-[#C69A43] tracking-wide">
                Biblioteca Digital de Tradições Ocultas · {totalBooks} obras selecionadas
              </p>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[46px] font-semibold leading-[1.12] tracking-tight text-[#E7DDC9] text-balance max-w-2xl">
                Conhecimento além do convencional em edições digitais restauradas
              </h1>

              <p className="text-sm sm:text-base text-[#E7DDC9]/80 leading-relaxed max-w-xl">
                Grimórios clássicos, tratados de alquimia, cabala hermética, textos gnósticos e
                estudos rituais reunidos em um catálogo curado. Leitura imediata em PDF e EPUB
                com diagramação fiel e simbolismo preservado.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onExploreCatalog}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
                >
                  <span>Explorar Catálogo</span>
                  <ArrowDownRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <a
                  href="#acervo"
                  className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-md border border-[#C69A43]/35 hover:border-[#C69A43] text-[#E7DDC9] text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
                >
                  Sobre as Edições
                </a>
              </div>

              <div>
                <button
                  type="button"
                  onClick={onOpenRecovery}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-[#54252C]/70 hover:bg-[#54252C] border border-[#C69A43]/40 hover:border-[#C69A43] text-[#E7DDC9] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
                >
                  <KeyRound className="w-4 h-4 text-[#C69A43]" aria-hidden="true" />
                  <span>Recuperar Pedido</span>
                </button>
              </div>
            </div>

            {/* Clean unboxed pillars strip */}
            <div className="pt-4 border-t border-[#C69A43]/15 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#E7DDC9]/65">
              <span>Alquimia</span>
              <span aria-hidden="true" className="text-[#C69A43]/60">·</span>
              <span>Magia e Grimórios</span>
              <span aria-hidden="true" className="text-[#C69A43]/60">·</span>
              <span>Cabala</span>
              <span aria-hidden="true" className="text-[#C69A43]/60">·</span>
              <span>Gnose e Filosofia</span>
              <span aria-hidden="true" className="text-[#C69A43]/60">·</span>
              <span>Entrega Digital Instantânea</span>
            </div>
          </div>

          {/* Right visual showcase featuring the user's attached emblem */}
          <div className="lg:col-span-5 flex">
            <div className="relative w-full rounded-lg overflow-hidden border border-[#C69A43]/30 bg-[#141210] shadow-[0_24px_48px_-16px_rgba(0,0,0,0.9)] flex items-center justify-center min-h-[280px] sm:min-h-[340px]">
              {!imgError ? (
                <img
                  src="/src/assets/images/biblioteca_arcano_emblem_1796824640843.jpg"
                  alt="Biblioteca Arcano — Conhecimento Além do Convencional: Alquimia, Magia, Cabala, Filosofia e Esoterismo"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-8 text-center gap-3">
                  <BookOpen className="w-10 h-10 text-[#C69A43]" aria-hidden="true" />
                  <p className="font-display text-xl text-[#E7DDC9]">Biblioteca Arcano</p>
                  <p className="text-xs text-[#C69A43]">Conhecimento Além do Convencional</p>
                </div>
              )}
              <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-[#C69A43]/20" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
