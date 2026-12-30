import React from 'react';

interface FooterProps {
  onOpenRecovery: () => void;
  onOpenAdmin?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenRecovery,
  onOpenAdmin,
}) => {
  return (
    <footer className="bg-[#0d0c0b] border-t border-[#C69A43]/20 py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="font-display text-base font-semibold text-[#E7DDC9]">
            Biblioteca Arcano
          </p>
          <p className="text-xs text-[#E7DDC9]/60">
            Conhecimento além do convencional · Edições digitais em PDF e EPUB
          </p>
        </div>

        <nav
          aria-label="Links do rodapé"
          className="flex flex-wrap items-center gap-5 text-xs text-[#E7DDC9]/70"
        >
          <a href="#catalogo" className="hover:text-[#C69A43] transition-colors">
            Catálogo
          </a>
          <a href="#categorias" className="hover:text-[#C69A43] transition-colors">
            Categorias
          </a>
          <a href="#acervo" className="hover:text-[#C69A43] transition-colors">
            Curadoria
          </a>
          <a href="#perguntas" className="hover:text-[#C69A43] transition-colors">
            Perguntas Frequentes
          </a>
          <button
            type="button"
            onClick={onOpenRecovery}
            className="text-[#C69A43] hover:underline cursor-pointer"
          >
            Recuperar Pedido
          </button>
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-[#E7DDC9]/45 hover:text-[#C69A43] transition-colors cursor-pointer"
            >
              Admin
            </button>
          )}
        </nav>

        <p className="text-xs text-[#E7DDC9]/50 tabular-nums">
          © {new Date().getFullYear()} Biblioteca Arcano
        </p>
      </div>
    </footer>
  );
};
