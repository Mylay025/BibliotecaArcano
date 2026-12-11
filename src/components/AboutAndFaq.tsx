import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const TRADITIONS = [
  {
    name: 'Alquimia e Hermetismo',
    summary:
      'Tratados simbólicos da Grande Obra, princípios herméticos e diagramas tradicionais restaurados para estudo moderno.',
  },
  {
    name: 'Magia e Grimórios',
    summary:
      'Obras clássicas de magia cerimonial, confecção de sigilos, pantáculos planetários e rituais comparados.',
  },
  {
    name: 'Cabala e Gnose',
    summary:
      'Estudos sobre a Árvore da Vida, textos gnósticos antigos, cosmologia dos éons e filosofia iniciática.',
  },
];

const FAQS = [
  {
    question: 'Como recebo meus e-books?',
    answer:
      'Assim que o pagamento PIX é confirmado, seus livros são liberados imediatamente na própria tela de confirmação, com botões individuais de download para cada obra adquirida.',
  },
  {
    question: 'Quanto tempo demora para liberar o download?',
    answer:
      'A verificação do pagamento ocorre automaticamente a cada poucos segundos. Na maioria das transações PIX, a liberação acontece em menos de 10 segundos após a compensação.',
  },
  {
    question: 'Preciso criar uma conta ou informar dados pessoais?',
    answer:
      'Não. A Biblioteca Arcano funciona sem login, sem cadastro, sem senha e sem exigir e-mail ou documentos. Basta escolher os livros, gerar o PIX e baixar na mesma tela.',
  },
  {
    question: 'Posso comprar vários livros de uma vez?',
    answer:
      'Sim. Você pode adicionar quantos títulos desejar à sacola antes de finalizar o pedido, pagando tudo em um único PIX pelo Mercado Pago.',
  },
  {
    question: 'Posso acessar meus livros novamente?',
    answer:
      'Sim. Ao aprovar o pagamento, você recebe um link privado e uma chave exclusiva do pedido. Caso feche a página, basta usar esse link ou abrir "Recuperar Pedido" e informar o código e a chave.',
  },
  {
    question: 'Quais são os formatos disponíveis?',
    answer:
      'As obras da Biblioteca Arcano são disponibilizadas em formatos digitais compatíveis com celulares, tablets, computadores e leitores digitais.',
  },
  {
    question: 'O que acontece se meu pagamento não for confirmado?',
    answer:
      'Enquanto o PIX estiver pendente, os downloads permanecem bloqueados. Se a cobrança expirar ou for cancelada sem pagamento, nenhuma taxa é cobrada e você pode gerar um novo pedido quando quiser.',
  },
];

export const AboutAndFaq: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="acervo"
      className="py-12 sm:py-16 bg-[#131210] border-t border-[#C69A43]/15"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12 sm:space-y-16">
        {/* Traditions & Edition Quality */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs text-[#C69A43]">Curadoria Editorial</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#E7DDC9] text-balance">
              Preservação digital de textos raros e clássicos
            </h2>
            <p className="text-sm sm:text-base text-[#E7DDC9]/75 leading-relaxed">
              Cada título da Biblioteca Arcano é revisado tipograficamente para manter a
              clareza de leitura sem perder a sobriedade das edições históricas.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {TRADITIONS.map((item) => (
              <div
                key={item.name}
                className="p-5 rounded-lg bg-[#181614] border border-[#C69A43]/20 space-y-2"
              >
                <h3 className="font-display text-base font-semibold text-[#C69A43]">
                  {item.name}
                </h3>
                <p className="text-xs sm:text-sm text-[#E7DDC9]/75 leading-relaxed">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* FAQ Section */}
        <div id="perguntas" className="pt-10 border-t border-[#C69A43]/15 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-2">
            <p className="text-xs text-[#C69A43]">Dúvidas Frequentes</p>
            <h2 className="font-display text-2xl font-semibold text-[#E7DDC9]">
              Sobre acesso, PIX e entrega
            </h2>
            <p className="text-sm text-[#E7DDC9]/70">
              Informações diretas sobre pagamento via PIX, liberação automática e
              recuperação de pedidos.
            </p>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#C69A43]/15 border-y border-[#C69A43]/15">
            {FAQS.map((faq, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={faq.question} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="w-full min-h-[48px] py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43] rounded-sm"
                  >
                    <span className="text-sm sm:text-base font-medium text-[#E7DDC9]">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#C69A43] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-sm text-[#E7DDC9]/75 leading-relaxed max-w-2xl">
                      {faq.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
